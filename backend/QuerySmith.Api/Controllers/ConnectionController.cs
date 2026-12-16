using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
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
    private readonly UserStoreService _userStore;
    private readonly SecurityOptions _security;
    private readonly SampleDatabaseOptions _sampleDb;
    private readonly ILogger<ConnectionController> _logger;

    public ConnectionController(
        PostgresSchemaService schemaService,
        IEmbeddingService embeddingService,
        IVectorSchemaService vectorService,
        SessionStoreService sessionStore,
        UserStoreService userStore,
        IOptions<QuerySmithOptions> options,
        ILogger<ConnectionController> logger)
    {
        _schemaService = schemaService;
        _embeddingService = embeddingService;
        _vectorService = vectorService;
        _sessionStore = sessionStore;
        _userStore = userStore;
        _security = options.Value.Security;
        _sampleDb = options.Value.SampleDatabase;
        _logger = logger;
    }

    private string SampleSchemaName => string.IsNullOrWhiteSpace(_sampleDb.SchemaName) ? "public" : _sampleDb.SchemaName;

    [EnableRateLimiting("connect")]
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

    [EnableRateLimiting("connect")]
    [HttpPost("connect-sample")]
    public Task<ActionResult<ConnectResponse>> ConnectSample(
        [FromBody] ConnectSampleRequest? request,
        CancellationToken cancellationToken)
    {
        var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        if (currentUser is null || !currentUser.IsTestUser)
        {
            return Task.FromResult<ActionResult<ConnectResponse>>(
                StatusCode(403, new { error = "Sample database is accessible through the Test User account. Please sign in as Test User." }));
        }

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
                _sampleDb.ConnectionString,
                [SampleSchemaName],
                request?.SessionId,
                isSample: true,
                currentUser,
                existingSavedId: null,
                cancellationToken);
        }, "Failed to connect to sample database");
    }

    [EnableRateLimiting("connect")]
    [HttpPost("connect")]
    public Task<ActionResult<ConnectResponse>> Connect(
        [FromBody] ConnectRequest request,
        CancellationToken cancellationToken) =>
        ExecuteConnectionActionAsync(async () =>
        {
            var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
            var connBuilder = UriSafetyValidator.ParseAndValidate(
                request.DatabaseUri,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            var sampleSchema = SampleSchemaName;
            var originalHost = UriSafetyValidator.ExtractHost(request.DatabaseUri);
            var isSample = IsSampleConnection(connBuilder, originalHost) && IsSampleOnlySchema(request.SelectedSchemas, sampleSchema);
            var effectiveSchemas = isSample ? [sampleSchema] : request.SelectedSchemas;

            if (currentUser is not null)
            {
                var candidateDbId = isSample
                    ? PgVectorSchemaService.SampleDatabaseId
                    : UserStoreService.ComputeUserDatabaseId(connBuilder, effectiveSchemas, originalHost);
                if (await _userStore.ExistsUserDatabaseAsync(currentUser.Id, candidateDbId, cancellationToken))
                {
                    return Conflict(new
                    {
                        error = "This database is already saved to your account. Connect to it from Saved Databases, or delete it first to save again."
                    });
                }
            }

            return await ConnectInternalAsync(
                connBuilder,
                request.DatabaseUri.Trim(),
                effectiveSchemas,
                request.SessionId,
                isSample,
                currentUser,
                existingSavedId: null,
                cancellationToken);
        }, "Failed to connect or index schema");

    [HttpGet("saved")]
    public async Task<ActionResult<IReadOnlyList<SavedDatabaseDto>>> GetSavedDatabases(CancellationToken cancellationToken)
    {
        var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        if (currentUser is null)
            return Unauthorized(new { error = "Please sign in to view saved databases." });

        var records = await _userStore.GetUserDatabasesAsync(currentUser.Id, cancellationToken);
        var vectorSessionId = UserStoreService.GetUserVectorSessionId(currentUser.Id);
        var result = new List<SavedDatabaseDto>(records.Count);

        foreach (var rec in records)
        {
            var checkSessionId = rec.IsSample ? PgVectorSchemaService.SampleSessionId : vectorSessionId;
            var cached = await _vectorService.HasEmbeddingsAsync(checkSessionId, rec.DatabaseId, cancellationToken);
            result.Add(new SavedDatabaseDto(
                Id: rec.Id.ToString("D"),
                DatabaseId: rec.DatabaseId,
                DatabaseName: rec.DatabaseName,
                MaskedUri: rec.MaskedUri,
                SelectedSchemas: rec.SelectedSchemas,
                IsSample: rec.IsSample,
                HasCachedEmbeddings: cached,
                LastConnectedAt: rec.LastConnectedAt));
        }

        return Ok(result);
    }

    [EnableRateLimiting("connect")]
    [HttpPost("saved/{savedId:guid}/connect")]
    public Task<ActionResult<ConnectResponse>> ConnectSavedDatabase(
        Guid savedId,
        [FromBody] ConnectSavedDatabaseRequest? request,
        CancellationToken cancellationToken) =>
        ExecuteConnectionActionAsync(async () =>
        {
            var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
            if (currentUser is null)
                return Unauthorized(new { error = "Please sign in to connect a saved database." });

            var saved = await _userStore.GetUserDatabaseAsync(currentUser.Id, savedId, cancellationToken);
            if (saved is null)
                return NotFound(new { error = "Saved database not found." });

            var effectiveUri = saved.DecryptedUri;
            var healSampleUri = false;
            if (string.IsNullOrWhiteSpace(effectiveUri))
            {
                if (saved.IsSample && !string.IsNullOrWhiteSpace(_sampleDb.ConnectionString))
                {
                    effectiveUri = _sampleDb.ConnectionString;
                    healSampleUri = true;
                }
                else
                {
                    return BadRequest(new { error = "Saved connection URI could not be decrypted. Please delete this saved database and reconnect with your URI." });
                }
            }

            var connBuilder = UriSafetyValidator.ParseAndValidate(
                effectiveUri,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            return await ConnectInternalAsync(
                connBuilder,
                effectiveUri,
                saved.SelectedSchemas,
                request?.SessionId,
                saved.IsSample,
                currentUser,
                existingSavedId: healSampleUri ? null : saved.Id,
                cancellationToken);
        }, "Failed to connect to saved database");

    [HttpDelete("saved/{savedId:guid}")]
    public async Task<IActionResult> DeleteSavedDatabase(Guid savedId, CancellationToken cancellationToken)
    {
        var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        if (currentUser is null)
            return Unauthorized(new { error = "Please sign in to delete a saved database." });

        var deleted = await _userStore.DeleteUserDatabaseAsync(currentUser.Id, savedId, cancellationToken);
        if (deleted is null)
            return NotFound(new { error = "Saved database not found." });

        if (!deleted.IsSample)
        {
            var vectorSessionId = UserStoreService.GetUserVectorSessionId(currentUser.Id);
            await _vectorService.DeleteDatabaseAsync(vectorSessionId, deleted.DatabaseId, cancellationToken);
        }

        return NoContent();
    }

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
            return StatusCode(500, new { error = $"{failureMessage}. Please try again later." });
        }
    }

    private async Task<ActionResult<ConnectResponse>> ConnectInternalAsync(
        NpgsqlConnectionStringBuilder connBuilder,
        string rawUri,
        IReadOnlyList<string>? selectedSchemas,
        string? requestedSessionId,
        bool isSample,
        AuthenticatedUser? currentUser,
        Guid? existingSavedId,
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

        var previousSession = !string.IsNullOrWhiteSpace(requestedSessionId)
            ? _sessionStore.GetSession(requestedSessionId)
            : null;
        if (previousSession is not null && !SessionStoreService.IsOwnedBy(previousSession, currentUser?.Id))
        {
            return StatusCode(403, new { error = "You do not have access to this session." });
        }

        var originalHost = UriSafetyValidator.ExtractHost(rawUri);
        var isPersistentUserDb = !isSample && currentUser is not null;
        var databaseId = isSample
            ? PgVectorSchemaService.SampleDatabaseId
            : isPersistentUserDb
                ? UserStoreService.ComputeUserDatabaseId(connBuilder, selectedSchemas, originalHost)
                : Guid.NewGuid().ToString("N");

        var persistentVectorSessionId = isSample
            ? PgVectorSchemaService.SampleSessionId
            : isPersistentUserDb
                ? UserStoreService.GetUserVectorSessionId(currentUser!.Id)
                : null;

        var sessionId = _sessionStore.CreateSession(
            connectionString,
            databaseName,
            databaseId,
            tables,
            persistentVectorSessionId,
            currentUser?.Id);
        var vectorSessionId = persistentVectorSessionId ?? sessionId;

        // 2. For the sample DB or a signed-in user's saved DB, reuse persistent Neon pgvector embeddings.
        if (tables.Count > 0)
        {
            if (isSample)
            {
                await EnsureSampleEmbeddingsAsync(tables, schemaMs, cancellationToken);
            }
            else if (isPersistentUserDb)
            {
                if (await _vectorService.HasEmbeddingsAsync(vectorSessionId, databaseId, cancellationToken))
                {
                    _logger.LogInformation(
                        "User {UserId} (DB {DatabaseId}): reused cached Neon pgvector embeddings for {TableCount} tables (extracted in {SchemaMs}ms, skipped Gemini embedding).",
                        currentUser!.Id, databaseId, tables.Count, schemaMs);
                }
                else
                {
                    var neverExpires = new DateTimeOffset(9999, 12, 31, 23, 59, 59, TimeSpan.Zero);
                    var (embedMs, vectorMs) = await EmbedAndUpsertTablesAsync(
                        vectorSessionId,
                        databaseId,
                        tables,
                        neverExpires,
                        cancellationToken);

                    _logger.LogInformation(
                        "User {UserId} (DB {DatabaseId}): extracted {TableCount} tables in {SchemaMs}ms, embedded via Gemini in {EmbedMs}ms, stored permanently in Neon pgvector in {VectorMs}ms",
                        currentUser!.Id, databaseId, tables.Count, schemaMs, embedMs, vectorMs);
                }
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

        // Save or touch connection in Neon for signed-in users
        string? savedDatabaseId = existingSavedId?.ToString("D");
        if (currentUser is not null)
        {
            if (existingSavedId is not null)
            {
                await _userStore.TouchUserDatabaseAsync(currentUser.Id, databaseId, cancellationToken);
            }
            else
            {
                var savedSchemas = selectedSchemas is { Count: > 0 }
                    ? selectedSchemas
                    : tables.Select(t => t.SchemaName).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                var savedGuid = await _userStore.SaveUserDatabaseAsync(
                    currentUser.Id,
                    databaseId,
                    isSample ? "Sample PostgreSQL" : databaseName,
                    rawUri,
                    savedSchemas,
                    isSample,
                    cancellationToken);
                savedDatabaseId = savedGuid.ToString("D");
            }
        }

        // 3. Only after new session, extraction, embedding, and pgvector storage all succeeded:
        //    clean up the caller's previous owned session and its ephemeral embeddings.
        if (previousSession is not null && !string.IsNullOrWhiteSpace(requestedSessionId))
        {
            _sessionStore.RemoveSession(requestedSessionId);
            if (!previousSession.VectorSessionId.StartsWith("user-", StringComparison.Ordinal)
                && previousSession.DatabaseId != PgVectorSchemaService.SampleDatabaseId)
            {
                await _vectorService.DeleteSessionAsync(requestedSessionId, cancellationToken);
            }
        }

        return Ok(new ConnectResponse(
            SessionId: sessionId,
            DatabaseName: databaseName,
            IndexedTablesCount: tables.Count,
            Tables: tables,
            SavedDatabaseId: savedDatabaseId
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

    private bool IsSampleConnection(NpgsqlConnectionStringBuilder candidate, string? candidateOriginalHost = null)
    {
        if (string.IsNullOrWhiteSpace(_sampleDb.ConnectionString))
            return false;

        try
        {
            var sample = UriSafetyValidator.ParseAndValidate(
                _sampleDb.ConnectionString,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);
            var sampleHost = UriSafetyValidator.ExtractHost(_sampleDb.ConnectionString);
            var hostMatches = !string.IsNullOrWhiteSpace(candidateOriginalHost) && !string.IsNullOrWhiteSpace(sampleHost)
                ? string.Equals(candidateOriginalHost, sampleHost, StringComparison.OrdinalIgnoreCase)
                : string.Equals(candidate.Host, sample.Host, StringComparison.OrdinalIgnoreCase);

            return hostMatches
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
        var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        var session = _sessionStore.GetSession(sessionId);
        if (session is not null && !SessionStoreService.IsOwnedBy(session, currentUser?.Id))
        {
            return StatusCode(403, new { error = "You do not have access to this session." });
        }

        _sessionStore.RemoveSession(sessionId);
        await _vectorService.DeleteSessionAsync(sessionId, cancellationToken);
        return NoContent();
    }
}
