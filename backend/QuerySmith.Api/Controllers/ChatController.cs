using System.Text.Json;
using System.Text.RegularExpressions;
using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Services;
using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Controllers;

[ApiController]
[Route("api/chat")]
public sealed partial class ChatController : ControllerBase
{
    private const int MaxContextTables = 12;

    private readonly SessionStoreService _sessionStore;
    private readonly UserStoreService _userStore;
    private readonly IEmbeddingService _embeddingService;
    private readonly IVectorSchemaService _vectorService;
    private readonly ILlmQueryService _llmService;
    private readonly SqlExecutionService _sqlService;
    private readonly VectorStoreOptions _vectorOptions;
    private readonly ILogger<ChatController> _logger;

    public ChatController(
        SessionStoreService sessionStore,
        UserStoreService userStore,
        IEmbeddingService embeddingService,
        IVectorSchemaService vectorService,
        ILlmQueryService llmService,
        SqlExecutionService sqlService,
        IOptions<QuerySmithOptions> options,
        ILogger<ChatController> logger)
    {
        _sessionStore = sessionStore;
        _userStore = userStore;
        _embeddingService = embeddingService;
        _vectorService = vectorService;
        _llmService = llmService;
        _sqlService = sqlService;
        _vectorOptions = options.Value.VectorStore;
        _logger = logger;
    }

    [EnableRateLimiting("query")]
    [HttpPost("query")]
    public async Task<ActionResult<ChatQueryResponse>> Query(
        [FromBody] ChatQueryRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Message))
            return BadRequest(new { error = "Message cannot be empty." });

        var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        var session = _sessionStore.GetSession(request.SessionId);
        if (session is null)
            return NotFound(new { error = "Session not found or expired. Please reconnect your database." });
        if (!SessionStoreService.IsOwnedBy(session, currentUser?.Id))
            return StatusCode(403, new { error = "You do not have access to this session." });

        try
        {
            if (session.Tables.Count == 0)
            {
                return Ok(EmptyResponse(
                    $"The connected database **{session.DatabaseName}** currently has no tables or views to query. Create or seed some tables first, then reconnect."));
            }

            var sw = Stopwatch.StartNew();
            long embedMs = 0, vectorMs = 0;

            var (matchedSchemas, typoNote) = MatchTablesFromPrompt(request.Message, session.Tables);
            IReadOnlyList<string> relevantSchemas;

            if (session.Tables.Count <= MaxContextTables)
            {
                // All tables already fit in LLM context; skip Gemini question embedding + pgvector round-trip.
                relevantSchemas = session.Tables.Select(t => t.SchemaText).ToList();
            }
            else
            {
                var searchText = session.History.Count > 0
                    ? $"{request.Message}\nPrevious context: {session.History[^1].Content}"
                    : request.Message;

                var questionVector = await _embeddingService.EmbedSingleAsync(searchText, cancellationToken);
                embedMs = sw.ElapsedMilliseconds;

                var vectorChunks = await _vectorService.SearchRelevantSchemasAsync(
                    session.VectorSessionId,
                    session.DatabaseId,
                    questionVector,
                    limit: _vectorOptions.DefaultTopK,
                    cancellationToken: cancellationToken);
                vectorMs = sw.ElapsedMilliseconds - embedMs;

                // Merge exact + fuzzy table matches with pgvector semantic results
                var seedSchemas = matchedSchemas
                    .Concat(vectorChunks.Select(c => c.SchemaContent))
                    .Distinct()
                    .ToList();

                if (seedSchemas.Count == 0)
                {
                    _logger.LogWarning(
                        "Session {SessionId} (DB {DatabaseId}): pgvector and lexical matching returned 0 schemas for '{Message}'.",
                        request.SessionId, session.DatabaseId, request.Message);

                    var sampleNames = string.Join(", ", session.Tables.Take(10).Select(t => $"`{t.SchemaName}.{t.TableName}`"));
                    var clarification = $"I couldn't find any matching tables in **{session.DatabaseName}** for that question. " +
                        $"Could you clarify which table you're asking about? Available tables include: {sampleNames}.";

                    _sessionStore.AppendHistory(request.SessionId, request.Message, clarification);

                    return Ok(EmptyResponse(clarification));
                }

                // Expand 1-hop foreign-key relationships so JOINs have full context
                relevantSchemas = ExpandForeignKeySchemas(seedSchemas, session.Tables, MaxContextTables);
            }

            var tableHeaders = relevantSchemas.Select(s => s.Split('\n')[0].Trim());
            _logger.LogInformation("Session {SessionId} (DB {DatabaseId}): Using {Count} table schemas for LLM: {Tables}",
                request.SessionId, session.DatabaseId, relevantSchemas.Count, string.Join(", ", tableHeaders));

            var allTableNames = session.Tables
                .Select(t => $"{t.SchemaName}.{t.TableName}")
                .ToList();

            var llmStart = sw.ElapsedMilliseconds;
            var llmResult = await _llmService.GenerateSqlAsync(
                request.Message,
                relevantSchemas,
                allTableNames,
                typoNote,
                session.History,
                cancellationToken);
            var llmMs = sw.ElapsedMilliseconds - llmStart;

            _logger.LogInformation("Session {SessionId}: LLM generated ({Op}) SQL: {Sql}",
                request.SessionId, llmResult.Operation, llmResult.Sql);

            var sqlStart = sw.ElapsedMilliseconds;
            var (forceChart, requestedChartType) = DetectChartRequest(request.Message);
            var response = await _sqlService.EvaluateAndExecuteAsync(
                session.ConnectionString,
                llmResult,
                cancellationToken,
                forceChart,
                requestedChartType);
            var sqlMs = sw.ElapsedMilliseconds - sqlStart;

            _logger.LogInformation(
                "Session {SessionId}: Query timings — Embed={EmbedMs}ms, Vector={VectorMs}ms, LLM={LlmMs}ms, SQL={SqlMs}ms, Total={TotalMs}ms",
                request.SessionId, embedMs, vectorMs, llmMs, sqlMs, sw.ElapsedMilliseconds);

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
            return StatusCode(500, new { error = "Query processing failed. Please try again later." });
        }
    }

    private static (bool ForceChart, string? ChartType) DetectChartRequest(string message)
    {
        if (string.IsNullOrWhiteSpace(message))
            return (false, null);

        var lower = message.ToLowerInvariant();
        var asksForChart =
            lower.Contains("chart") ||
            lower.Contains("graph") ||
            lower.Contains("plot") ||
            lower.Contains("visualize") ||
            lower.Contains("visualise") ||
            lower.Contains("histogram");

        if (!asksForChart)
            return (false, null);

        if (lower.Contains("pie"))
            return (true, "pie");
        if (lower.Contains("line") || lower.Contains("trend"))
            return (true, "line");
        if (lower.Contains("bar"))
            return (true, "bar");

        return (true, null);
    }

    private static ChatQueryResponse EmptyResponse(string explanation) => new(
        IsWrite: false,
        Sql: string.Empty,
        Explanation: explanation,
        Columns: null,
        Rows: null,
        Truncated: false,
        Chart: null,
        EstimatedRowsAffected: null,
        Warning: null
    );

    private static IReadOnlyList<string> ExpandForeignKeySchemas(
        IReadOnlyList<string> seedSchemaTexts,
        IReadOnlyList<TableSummaryDto> allTables,
        int maxTables = MaxContextTables)
    {
        var byFullName = allTables.ToDictionary(
            t => $"{t.SchemaName}.{t.TableName}".ToLowerInvariant(),
            t => t);

        var selected = new List<string>(seedSchemaTexts);
        var selectedSet = new HashSet<string>(seedSchemaTexts, StringComparer.Ordinal);

        var seedTables = allTables.Where(t => selectedSet.Contains(t.SchemaText)).ToList();

        // Outgoing FKs: tables referenced by seed tables
        foreach (var table in seedTables)
        {
            foreach (var col in table.Columns)
            {
                if (selected.Count >= maxTables)
                    return selected;

                if (string.IsNullOrWhiteSpace(col.ForeignKeyTarget))
                    continue;

                var targetTableName = col.ForeignKeyTarget.Split('(')[0].Trim().ToLowerInvariant();
                if (byFullName.TryGetValue(targetTableName, out var targetTable) &&
                    selectedSet.Add(targetTable.SchemaText))
                {
                    selected.Add(targetTable.SchemaText);
                }
            }
        }

        // Incoming FKs: tables that reference any seed table
        var seedFullNames = seedTables
            .Select(t => $"{t.SchemaName}.{t.TableName}".ToLowerInvariant())
            .ToHashSet();

        foreach (var table in allTables)
        {
            if (selected.Count >= maxTables)
                break;

            if (selectedSet.Contains(table.SchemaText))
                continue;

            var referencesSeed = table.Columns.Any(c =>
                !string.IsNullOrWhiteSpace(c.ForeignKeyTarget) &&
                seedFullNames.Contains(c.ForeignKeyTarget.Split('(')[0].Trim().ToLowerInvariant()));

            if (referencesSeed && selectedSet.Add(table.SchemaText))
            {
                selected.Add(table.SchemaText);
            }
        }

        return selected;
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
