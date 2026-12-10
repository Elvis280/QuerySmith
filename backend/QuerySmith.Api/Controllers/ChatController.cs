using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using QuerySmith.Api.Models;
using QuerySmith.Api.Services;

namespace QuerySmith.Api.Controllers;

[ApiController]
[Route("api/chat")]
public sealed partial class ChatController : ControllerBase
{
    private readonly SessionStoreService _sessionStore;
    private readonly OllamaEmbeddingService _embeddingService;
    private readonly QdrantSchemaService _qdrantService;
    private readonly LlmQueryService _llmService;
    private readonly SqlExecutionService _sqlService;
    private readonly ILogger<ChatController> _logger;

    public ChatController(
        SessionStoreService sessionStore,
        OllamaEmbeddingService embeddingService,
        QdrantSchemaService qdrantService,
        LlmQueryService llmService,
        SqlExecutionService sqlService,
        ILogger<ChatController> logger)
    {
        _sessionStore = sessionStore;
        _embeddingService = embeddingService;
        _qdrantService = qdrantService;
        _llmService = llmService;
        _sqlService = sqlService;
        _logger = logger;
    }

    [HttpPost("query")]
    public async Task<ActionResult<ChatQueryResponse>> Query(
        [FromBody] ChatQueryRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
            return BadRequest(new { error = "Message cannot be empty." });

        var session = _sessionStore.GetSession(request.SessionId);
        if (session is null)
            return NotFound(new { error = "Session not found or expired. Please reconnect your database." });

        try
        {
            var searchText = session.History.Count > 0
                ? $"{request.Message}\nPrevious context: {session.History[^1].Content}"
                : request.Message;

            var questionVector = await _embeddingService.EmbedSingleAsync(searchText, cancellationToken);
            var qdrantSchemas = await _qdrantService.SearchRelevantSchemasAsync(
                request.SessionId,
                questionVector,
                limit: 10,
                cancellationToken: cancellationToken);

            // Merge exact + fuzzy table matches from session.Tables so table names & typos are handled deterministically
            var (matchedSchemas, typoNote) = MatchTablesFromPrompt(request.Message, session.Tables);
            var relevantSchemas = matchedSchemas
                .Concat(qdrantSchemas)
                .Distinct()
                .Take(12)
                .ToList();

            if (relevantSchemas.Count == 0)
            {
                relevantSchemas = session.Tables.Take(10).Select(t => t.SchemaText).ToList();
                _logger.LogWarning("Session {SessionId}: Qdrant returned 0 chunks, falling back to first {Count} cached tables",
                    request.SessionId, relevantSchemas.Count);
            }
            else
            {
                var tableHeaders = relevantSchemas.Select(s => s.Split('\n')[0].Trim());
                _logger.LogInformation("Session {SessionId}: Using {Count} table schemas for LLM: {Tables}",
                    request.SessionId, relevantSchemas.Count, string.Join(", ", tableHeaders));
            }

            var allTableNames = session.Tables
                .Select(t => $"{t.SchemaName}.{t.TableName}")
                .ToList();

            var llmResult = await _llmService.GenerateSqlAsync(
                request.Message,
                relevantSchemas,
                allTableNames,
                typoNote,
                session.History,
                cancellationToken);

            _logger.LogInformation("Session {SessionId}: LLM generated ({Op}) SQL: {Sql}",
                request.SessionId, llmResult.Operation, llmResult.Sql);

            var response = await _sqlService.EvaluateAndExecuteAsync(
                session.ConnectionString,
                llmResult,
                cancellationToken);

            var assistantSummary = BuildAssistantHistorySummary(response);
            _sessionStore.AppendHistory(request.SessionId, request.Message, assistantSummary);

            return Ok(response);
        }
        catch (InvalidOperationException ex)
        {
            _logger.LogWarning(ex, "Session {SessionId}: Query validation/execution warning", request.SessionId);
            return BadRequest(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Session {SessionId}: Query processing failed", request.SessionId);
            return StatusCode(500, new { error = $"Query processing failed: {ex.Message}" });
        }
    }

    private static (List<string> MatchedSchemas, string? TypoNote) MatchTablesFromPrompt(
        string prompt,
        IReadOnlyList<TableSummaryDto> tables)
    {
        var matched = new List<string>();
        var typoNotes = new List<string>();

        var tokens = IdentifierTokenRegex()
            .Matches(prompt)
            .Select(m => m.Value.ToLowerInvariant())
            .Where(t => t.Length >= 3)
            .Distinct()
            .ToList();

        foreach (var token in tokens)
        {
            var hasDot = token.Contains('.');

            // 1. Exact match on schema.table or table_name
            var exactMatches = tables.Where(t =>
            {
                var full = $"{t.SchemaName}.{t.TableName}".ToLowerInvariant();
                var name = t.TableName.ToLowerInvariant();
                return hasDot ? full == token : name == token;
            }).ToList();

            if (exactMatches.Count > 0)
            {
                foreach (var m in exactMatches)
                    matched.Add(m.SchemaText);
                continue;
            }

            // 2. Fuzzy typo check (especially for schema-qualified tokens like macen.blog or underscore names)
            if (hasDot || token.Contains('_'))
            {
                var maxDist = hasDot ? 3 : 2;
                var candidates = tables
                    .Select(t =>
                    {
                        var target = hasDot
                            ? $"{t.SchemaName}.{t.TableName}".ToLowerInvariant()
                            : t.TableName.ToLowerInvariant();
                        return (Table: t, FullName: $"{t.SchemaName}.{t.TableName}", Dist: Levenshtein(token, target));
                    })
                    .Where(x => x.Dist > 0 && x.Dist <= maxDist)
                    .OrderBy(x => x.Dist)
                    .Take(3)
                    .ToList();

                if (candidates.Count > 0)
                {
                    foreach (var c in candidates)
                        matched.Add(c.Table.SchemaText);

                    var names = string.Join(", ", candidates.Select(c => $"`{c.FullName}`"));
                    typoNotes.Add($"User mentioned `{token}`, which does not exist. Closest matching table(s): {names}. Clarify with the user before running a query.");
                }
            }
        }

        return (matched, typoNotes.Count > 0 ? string.Join(" ", typoNotes) : null);
    }

    private static int Levenshtein(string a, string b)
    {
        if (Math.Abs(a.Length - b.Length) > 4)
            return int.MaxValue;

        var dp = new int[b.Length + 1];
        for (var j = 0; j <= b.Length; j++) dp[j] = j;

        for (var i = 1; i <= a.Length; i++)
        {
            var prev = dp[0];
            dp[0] = i;
            for (var j = 1; j <= b.Length; j++)
            {
                var temp = dp[j];
                var cost = a[i - 1] == b[j - 1] ? 0 : 1;
                dp[j] = Math.Min(Math.Min(dp[j] + 1, dp[j - 1] + 1), prev + cost);
                prev = temp;
            }
        }
        return dp[b.Length];
    }

    private static string BuildAssistantHistorySummary(ChatQueryResponse response)
    {
        if (string.IsNullOrWhiteSpace(response.Sql))
            return response.Explanation;

        var summary = $"{response.Explanation}\nSQL: {response.Sql}";
        if (response.Rows is { Count: > 0 })
        {
            var previewRows = JsonSerializer.Serialize(response.Rows.Take(3));
            if (previewRows.Length > 800)
                previewRows = previewRows[..800] + "...";
            summary += $"\nFirst returned rows: {previewRows}";
        }

        return summary;
    }

    [GeneratedRegex(@"[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?")]
    private static partial Regex IdentifierTokenRegex();
}
