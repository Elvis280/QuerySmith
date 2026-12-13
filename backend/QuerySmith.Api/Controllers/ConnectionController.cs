using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Npgsql;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Security;
using QuerySmith.Api.Services;
using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Controllers;

[ApiController]
[Route("api/connections")]
public sealed class ConnectionController : ControllerBase
{
    private static readonly SemaphoreSlim SampleSeedLock = new(1, 1);

    private readonly PostgresSchemaService _schemaService;
    private readonly IEmbeddingService _embeddingService;
    private readonly IVectorSchemaService _vectorService;
    private readonly SessionStoreService _sessionStore;
    private readonly SecurityOptions _security;
    private readonly SampleDatabaseOptions _sampleDb;
    private readonly ILogger<ConnectionController> _logger;

    public ConnectionController(
        PostgresSchemaService schemaService,
        IEmbeddingService embeddingService,
        IVectorSchemaService vectorService,
        SessionStoreService sessionStore,
        IOptions<QuerySmithOptions> options,
        ILogger<ConnectionController> logger)
    {
        _schemaService = schemaService;
        _embeddingService = embeddingService;
        _vectorService = vectorService;
        _sessionStore = sessionStore;
        _security = options.Value.Security;
        _sampleDb = options.Value.SampleDatabase;
        _logger = logger;
    }

    private string SampleSchemaName => string.IsNullOrWhiteSpace(_sampleDb.SchemaName) ? "public" : _sampleDb.SchemaName;

    [HttpPost("discover-schemas")]
    public Task<ActionResult<DiscoverSchemasResponse>> DiscoverSchemas(
        [FromBody] DiscoverSchemasRequest request,
        CancellationToken cancellationToken) =>
        ExecuteConnectionActionAsync<DiscoverSchemasResponse>(async () =>
        {
            var connBuilder = UriSafetyValidator.ParseAndValidate(
                request.DatabaseUri,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            var schemas = await _schemaService.DiscoverSchemasAsync(connBuilder.ConnectionString, cancellationToken);
            return Ok(new DiscoverSchemasResponse(
                DatabaseName: connBuilder.Database ?? "postgres",
                Schemas: schemas
            ));
        }, "Failed to discover schemas");

    [HttpPost("connect-sample")]
    public Task<ActionResult<ConnectResponse>> ConnectSample(
        [FromBody] ConnectSampleRequest? request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_sampleDb.ConnectionString))
        {
            return Task.FromResult<ActionResult<ConnectResponse>>(
                BadRequest(new { error = "Sample database is not configured on the server." }));
        }

        return ExecuteConnectionActionAsync(async () =>
        {
            var connBuilder = UriSafetyValidator.ParseAndValidate(
                _sampleDb.ConnectionString,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            return await ConnectInternalAsync(
                connBuilder,
                [SampleSchemaName],
                request?.SessionId,
                isSample: true,
                cancellationToken);
        }, "Failed to connect to sample database");
    }

    [HttpPost("connect")]
    public Task<ActionResult<ConnectResponse>> Connect(
        [FromBody] ConnectRequest request,
        CancellationToken cancellationToken) =>
        ExecuteConnectionActionAsync(async () =>
        {
            var connBuilder = UriSafetyValidator.ParseAndValidate(
                request.DatabaseUri,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            var sampleSchema = SampleSchemaName;
            var isSample = IsSampleConnection(connBuilder) && IsSampleOnlySchema(request.SelectedSchemas, sampleSchema);

            return await ConnectInternalAsync(
                connBuilder,
                isSample ? [sampleSchema] : request.SelectedSchemas,
                request.SessionId,
                isSample,
                cancellationToken);
        }, "Failed to connect or index schema");

    private async Task<ActionResult<T>> ExecuteConnectionActionAsync<T>(
        Func<Task<ActionResult<T>>> action,
        string failureMessage)
    {
        try
        {
            return await action();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "{FailureMessage}.", failureMessage);
            return StatusCode(500, new { error = $"{failureMessage}: {ex.Message}" });
        }
    }

    private async Task<ActionResult<ConnectResponse>> ConnectInternalAsync(
        NpgsqlConnectionStringBuilder connBuilder,
        IReadOnlyList<string>? selectedSchemas,
        string? requestedSessionId,
        bool isSample,
        CancellationToken cancellationToken)
    {
        var sw = Stopwatch.StartNew();
        var connectionString = connBuilder.ConnectionString;
        var databaseName = connBuilder.Database ?? "postgres";

        // 1. Extract schema first (filtering to SelectedSchemas or excluding system/platform schemas by default);
        //    if this fails, any existing session/embeddings remain untouched.
        var tables = await _schemaService.ExtractSchemaAsync(
            connectionString, selectedSchemas, cancellationToken);
        var schemaMs = sw.ElapsedMilliseconds;

        var existingSession = !string.IsNullOrWhiteSpace(requestedSessionId)
            ? _sessionStore.GetSession(requestedSessionId)
            : null;

        var databaseId = isSample
            ? PgVectorSchemaService.SampleDatabaseId
            : Guid.NewGuid().ToString("N");
        string sessionId;
        var vectorSessionId = isSample ? PgVectorSchemaService.SampleSessionId : string.Empty;

        if (existingSession is not null)
        {
            sessionId = requestedSessionId!;
            if (!isSample)
                vectorSessionId = sessionId;
        }
        else
        {
            sessionId = _sessionStore.CreateSession(
                connectionString,
                databaseName,
                databaseId,
                tables,
                isSample ? PgVectorSchemaService.SampleSessionId : null);
            if (!isSample)
                vectorSessionId = sessionId;
        }

        // 2. For the sample DB, reuse persistent Neon pgvector embeddings and skip Gemini embedding if already stored.
        if (tables.Count > 0)
        {
            if (isSample)
            {
                await EnsureSampleEmbeddingsAsync(tables, schemaMs, cancellationToken);
            }
            else
            {
                var (embedMs, vectorMs) = await EmbedAndUpsertTablesAsync(
                    vectorSessionId,
                    databaseId,
                    tables,
                    DateTimeOffset.UtcNow.Add(_sessionStore.SlidingTtl),
                    cancellationToken);

                _logger.LogInformation(
                    "Session {SessionId} (DB {DatabaseId}): extracted {TableCount} tables in {SchemaMs}ms, embedded via Gemini in {EmbedMs}ms, stored in pgvector in {VectorMs}ms",
                    sessionId, databaseId, tables.Count, schemaMs, embedMs, vectorMs);
            }
        }

        // 3. Only after new connection, extraction, embedding, and pgvector storage all succeeded:
        //    switch the active database on the session and delete the previous database's embeddings.
        if (existingSession is not null)
        {
            var previousDatabaseId = _sessionStore.SwitchDatabase(
                sessionId,
                connectionString,
                databaseName,
                databaseId,
                tables,
                vectorSessionId);

            if (!string.IsNullOrWhiteSpace(previousDatabaseId)
                && previousDatabaseId != databaseId
                && previousDatabaseId != PgVectorSchemaService.SampleDatabaseId)
            {
                await _vectorService.DeleteDatabaseAsync(sessionId, previousDatabaseId, cancellationToken);
                _logger.LogInformation(
                    "Session {SessionId}: switched database from {OldDatabaseId} to {NewDatabaseId} and cleaned up previous embeddings.",
                    sessionId, previousDatabaseId, databaseId);
            }
        }

        return Ok(new ConnectResponse(
            SessionId: sessionId,
            DatabaseName: databaseName,
            IndexedTablesCount: tables.Count,
            Tables: tables
        ));
    }

    private async Task EnsureSampleEmbeddingsAsync(
        IReadOnlyList<TableSummaryDto> tables,
        long schemaMs,
        CancellationToken cancellationToken)
    {
        if (await _vectorService.HasEmbeddingsAsync(
                PgVectorSchemaService.SampleSessionId,
                PgVectorSchemaService.SampleDatabaseId,
                cancellationToken))
        {
            _logger.LogInformation(
                "Sample DB: reused cached Neon pgvector embeddings for {TableCount} public tables (schema extracted in {SchemaMs}ms, skipped Gemini embedding).",
                tables.Count, schemaMs);
            return;
        }

        await SampleSeedLock.WaitAsync(cancellationToken);
        try
        {
            if (await _vectorService.HasEmbeddingsAsync(
                    PgVectorSchemaService.SampleSessionId,
                    PgVectorSchemaService.SampleDatabaseId,
                    cancellationToken))
            {
                _logger.LogInformation(
                    "Sample DB: reused cached Neon pgvector embeddings for {TableCount} public tables.",
                    tables.Count);
                return;
            }

            var neverExpires = new DateTimeOffset(9999, 12, 31, 23, 59, 59, TimeSpan.Zero);
            var (embedMs, vectorMs) = await EmbedAndUpsertTablesAsync(
                PgVectorSchemaService.SampleSessionId,
                PgVectorSchemaService.SampleDatabaseId,
                tables,
                neverExpires,
                cancellationToken);

            _logger.LogInformation(
                "Sample DB: extracted {TableCount} public tables in {SchemaMs}ms, embedded via Gemini in {EmbedMs}ms, stored permanently in Neon pgvector in {VectorMs}ms.",
                tables.Count, schemaMs, embedMs, vectorMs);
        }
        finally
        {
            SampleSeedLock.Release();
        }
    }

    private bool IsSampleConnection(NpgsqlConnectionStringBuilder candidate)
    {
        if (string.IsNullOrWhiteSpace(_sampleDb.ConnectionString))
            return false;

        try
        {
            var sample = UriSafetyValidator.ParseAndValidate(
                _sampleDb.ConnectionString,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            return string.Equals(candidate.Host, sample.Host, StringComparison.OrdinalIgnoreCase)
                && candidate.Port == sample.Port
                && string.Equals(candidate.Database, sample.Database, StringComparison.OrdinalIgnoreCase)
                && string.Equals(candidate.Username, sample.Username, StringComparison.Ordinal);
        }
        catch
        {
            return false;
        }
    }

    private async Task<(long EmbedMs, long VectorMs)> EmbedAndUpsertTablesAsync(
        string vectorSessionId,
        string databaseId,
        IReadOnlyList<TableSummaryDto> tables,
        DateTimeOffset expiresAt,
        CancellationToken cancellationToken)
    {
        var sw = Stopwatch.StartNew();
        var texts = tables.Select(t => t.SchemaText).ToList();
        var vectors = await _embeddingService.EmbedBatchAsync(texts, cancellationToken);
        var embedMs = sw.ElapsedMilliseconds;

        sw.Restart();
        await _vectorService.UpsertTableSchemasAsync(
            vectorSessionId, databaseId, tables, vectors, expiresAt, cancellationToken);
        var vectorMs = sw.ElapsedMilliseconds;

        return (embedMs, vectorMs);
    }

    private static bool IsSampleOnlySchema(IReadOnlyList<string>? selectedSchemas, string sampleSchema)
    {
        if (selectedSchemas is null || selectedSchemas.Count == 0)
            return true;

        return selectedSchemas.Count == 1
            && string.Equals(selectedSchemas[0], sampleSchema, StringComparison.OrdinalIgnoreCase);
    }

    [HttpDelete("{sessionId}")]
    [HttpPost("{sessionId}/disconnect")]
    public async Task<IActionResult> Disconnect(string sessionId, CancellationToken cancellationToken)
    {
        _sessionStore.RemoveSession(sessionId);
        await _vectorService.DeleteSessionAsync(sessionId, cancellationToken);
        return NoContent();
    }
}
