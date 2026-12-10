using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Security;
using QuerySmith.Api.Services;

namespace QuerySmith.Api.Controllers;

[ApiController]
[Route("api/connections")]
public sealed class ConnectionController : ControllerBase
{
    private readonly PostgresSchemaService _schemaService;
    private readonly OllamaEmbeddingService _embeddingService;
    private readonly QdrantSchemaService _qdrantService;
    private readonly SessionStoreService _sessionStore;
    private readonly SecurityOptions _security;
    private readonly ILogger<ConnectionController> _logger;

    public ConnectionController(
        PostgresSchemaService schemaService,
        OllamaEmbeddingService embeddingService,
        QdrantSchemaService qdrantService,
        SessionStoreService sessionStore,
        IOptions<QuerySmithOptions> options,
        ILogger<ConnectionController> logger)
    {
        _schemaService = schemaService;
        _embeddingService = embeddingService;
        _qdrantService = qdrantService;
        _sessionStore = sessionStore;
        _security = options.Value.Security;
        _logger = logger;
    }

    [HttpPost("connect")]
    public async Task<ActionResult<ConnectResponse>> Connect(
        [FromBody] ConnectRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var connBuilder = UriSafetyValidator.ParseAndValidate(
                request.DatabaseUri,
                _security.AllowPrivateNetworkConnections,
                _security.CommandTimeoutSeconds);

            var sw = Stopwatch.StartNew();
            var connectionString = connBuilder.ConnectionString;
            var tables = await _schemaService.ExtractSchemaAsync(connectionString, cancellationToken);
            var schemaMs = sw.ElapsedMilliseconds;

            var sessionId = _sessionStore.CreateSession(
                connectionString,
                connBuilder.Database ?? "postgres",
                tables);

            if (tables.Count > 0)
            {
                sw.Restart();
                var texts = tables.Select(t => t.SchemaText).ToList();
                var vectors = await _embeddingService.EmbedBatchAsync(texts, cancellationToken);
                var embedMs = sw.ElapsedMilliseconds;

                sw.Restart();
                await _qdrantService.UpsertTableSchemasAsync(sessionId, tables, vectors, cancellationToken);
                var qdrantMs = sw.ElapsedMilliseconds;

                _logger.LogInformation(
                    "Session {SessionId}: extracted {TableCount} tables in {SchemaMs}ms, embedded in {EmbedMs}ms, upserted to Qdrant in {QdrantMs}ms",
                    sessionId, tables.Count, schemaMs, embedMs, qdrantMs);
            }

            return Ok(new ConnectResponse(
                SessionId: sessionId,
                DatabaseName: connBuilder.Database ?? "postgres",
                IndexedTablesCount: tables.Count,
                Tables: tables
            ));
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
            return StatusCode(500, new { error = $"Failed to connect or index schema: {ex.Message}" });
        }
    }

    [HttpGet("{sessionId}/tables")]
    public ActionResult<IReadOnlyList<TableSummaryDto>> GetTables(string sessionId)
    {
        var session = _sessionStore.GetSession(sessionId);
        if (session is null)
            return NotFound(new { error = "Session not found or expired." });

        return Ok(session.Tables);
    }

    [HttpDelete("{sessionId}")]
    [HttpPost("{sessionId}/disconnect")]
    public async Task<IActionResult> Disconnect(string sessionId, CancellationToken cancellationToken)
    {
        _sessionStore.RemoveSession(sessionId);
        await _qdrantService.DeleteSessionSchemasAsync(sessionId, cancellationToken);
        return NoContent();
    }
}
