using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using Npgsql;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;

namespace QuerySmith.Api.Services;

public sealed partial class SqlExecutionService
{
    private static readonly string[] ReadPrefixes = ["SELECT", "WITH", "SHOW", "EXPLAIN", "VALUES"];
    private static readonly string[] WriteKeywords =
    [
        "INSERT", "UPDATE", "DELETE", "MERGE", "UPSERT",
        "ALTER", "DROP", "TRUNCATE", "CREATE", "GRANT", "REVOKE", "VACUUM", "REINDEX"
    ];

    private readonly SecurityOptions _security;

    public SqlExecutionService(IOptions<QuerySmithOptions> options)
    {
        _security = options.Value.Security;
    }

    public async Task<ChatQueryResponse> EvaluateAndExecuteAsync(
        string connectionString,
        LlmSqlResult llmResult,
        CancellationToken cancellationToken = default,
        bool forceChart = false,
        string? requestedChartType = null)
    {
        var sql = llmResult.Sql.Trim().TrimEnd(';').Trim();

        if (llmResult.Operation.Equals("CHAT", StringComparison.OrdinalIgnoreCase) && string.IsNullOrWhiteSpace(sql))
        {
            return new ChatQueryResponse(
                IsWrite: false,
                Sql: string.Empty,
                Explanation: llmResult.Explanation,
                Columns: null,
                Rows: null,
                Truncated: false,
                Chart: null,
                EstimatedRowsAffected: null,
                Warning: null
            );
        }

        EnsureSingleStatement(sql);

        var isWrite = ClassifyAsWrite(sql, llmResult.Operation);

        if (isWrite)
        {
            var estimatedRows = await EstimateWriteImpactAsync(connectionString, sql, cancellationToken);
            var impactText = estimatedRows.HasValue
                ? $"is estimated to affect {estimatedRows.Value} row(s)"
                : "could not have its row impact estimated";
            return new ChatQueryResponse(
                IsWrite: true,
                Sql: sql,
                Explanation: llmResult.Explanation,
                Columns: null,
                Rows: null,
                Truncated: false,
                Chart: null,
                EstimatedRowsAffected: estimatedRows,
                Warning: $"This query is a write operation and {impactText}. For safety, QuerySmith does not execute write queries automatically—please review and run it in your database client."
            );
        }

        var (columns, rows, truncated) = await ExecuteReadOnlyAsync(connectionString, sql, cancellationToken);
        var chart = llmResult.Chart;
        if (forceChart && columns.Count >= 2 && rows.Count > 0)
        {
            if (chart is null || !chart.Recommended || string.Equals(chart.Type, "none", StringComparison.OrdinalIgnoreCase))
            {
                var (xKey, yKey) = InferChartAxes(columns, rows);
                chart = new ChartRecommendationDto(
                    Recommended: true,
                    Type: requestedChartType ?? "bar",
                    XKey: xKey,
                    YKey: yKey);
            }
            else if (!string.IsNullOrWhiteSpace(requestedChartType))
            {
                chart = chart with { Type = requestedChartType };
            }
        }
        else if (chart is not null && chart.Recommended && (truncated || rows.Count > 50 || (chart.Type == "pie" && rows.Count > 10)))
        {
            chart = chart with { Recommended = false, Type = "none" };
        }

        return new ChatQueryResponse(
            IsWrite: false,
            Sql: sql,
            Explanation: llmResult.Explanation,
            Columns: columns,
            Rows: rows,
            Truncated: truncated,
            Chart: chart,
            EstimatedRowsAffected: null,
            Warning: null
        );
    }

    private async Task<(IReadOnlyList<string> Columns, IReadOnlyList<Dictionary<string, object?>> Rows, bool Truncated)> ExecuteReadOnlyAsync(
        string connectionString,
        string sql,
        CancellationToken cancellationToken)
    {
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync(cancellationToken);
        await using var tx = await conn.BeginTransactionAsync(cancellationToken);

        await using (var guardCmd = new NpgsqlCommand(
            $"SET TRANSACTION READ ONLY; SET LOCAL statement_timeout = '{_security.CommandTimeoutSeconds * 1000}';",
            conn, tx))
        {
            await guardCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        var columns = new List<string>();
        var rows = new List<Dictionary<string, object?>>();
        var truncated = false;

        await using (var cmd = new NpgsqlCommand(sql, conn, tx))
        {
            try
            {
                await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
                columns.AddRange(Enumerable.Range(0, reader.FieldCount).Select(reader.GetName));

                while (await reader.ReadAsync(cancellationToken))
                {
                    if (rows.Count >= _security.MaxReadRows)
                    {
                        truncated = true;
                        break;
                    }

                    var row = new Dictionary<string, object?>(columns.Count);
                    for (var i = 0; i < columns.Count; i++)
                    {
                        row[columns[i]] = reader.IsDBNull(i) ? null : reader.GetValue(i);
                    }
                    rows.Add(row);
                }
            }
            catch (PostgresException ex) when (ex.SqlState == "57014")
            {
                throw new InvalidOperationException(
                    $"Query timed out after {_security.CommandTimeoutSeconds}s because it scanned too much data. Try adding a WHERE filter or narrowing the query.");
            }
            catch (NpgsqlException ex) when (ex.InnerException is TimeoutException or IOException)
            {
                throw new InvalidOperationException(
                    $"Database connection timed out while reading results after {_security.CommandTimeoutSeconds}s. Try narrowing the query with a WHERE filter.");
            }
        }

        await tx.RollbackAsync(cancellationToken);
        return (columns, rows, truncated);
    }

    private static async Task<long?> EstimateWriteImpactAsync(
        string connectionString,
        string sql,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var conn = new NpgsqlConnection(connectionString);
            await conn.OpenAsync(cancellationToken);
            await using var tx = await conn.BeginTransactionAsync(cancellationToken);

            // EXPLAIN (FORMAT JSON) does not modify data, and we still roll back the transaction
            await using var cmd = new NpgsqlCommand($"EXPLAIN (FORMAT JSON) {sql}", conn, tx);
            var jsonResult = await cmd.ExecuteScalarAsync(cancellationToken) as string;
            await tx.RollbackAsync(cancellationToken);

            if (string.IsNullOrWhiteSpace(jsonResult))
                return null;

            using var doc = JsonDocument.Parse(jsonResult);
            var plan = doc.RootElement[0].GetProperty("Plan");

            // For UPDATE/DELETE, PostgreSQL's root ModifyTable node reports Plan Rows = 0;
            // the actual estimated row count lives in its child scan node(s) under "Plans".
            if (plan.TryGetProperty("Node Type", out var nodeType) &&
                nodeType.GetString() == "ModifyTable" &&
                plan.TryGetProperty("Plans", out var subPlans) &&
                subPlans.GetArrayLength() > 0)
            {
                long total = 0;
                foreach (var child in subPlans.EnumerateArray())
                {
                    if (child.TryGetProperty("Plan Rows", out var childRows))
                    {
                        total += Math.Max(0, (long)Math.Round(childRows.GetDouble()));
                    }
                }
                return total;
            }

            if (plan.TryGetProperty("Plan Rows", out var planRows))
            {
                return Math.Max(0, (long)Math.Round(planRows.GetDouble()));
            }
        }
        catch
        {
            // DDL statements (ALTER/DROP/CREATE) or failed EXPLAIN plans have no row estimate
        }

        return null;
    }

    private static (string XKey, string YKey) InferChartAxes(
        IReadOnlyList<string> columns,
        IReadOnlyList<Dictionary<string, object?>> rows)
    {
        var firstRow = rows[0];
        var yKey = columns.FirstOrDefault(c => firstRow.TryGetValue(c, out var v) && v is sbyte or byte or short or ushort or int or uint or long or ulong or float or double or decimal)
            ?? columns[1];
        var xKey = columns.FirstOrDefault(c => !string.Equals(c, yKey, StringComparison.Ordinal))
            ?? columns[0];
        return (xKey, yKey);
    }

    private static void EnsureSingleStatement(string sql)
    {
        // Strip single-quoted string literals before checking for semicolons
        var withoutStrings = SingleQuotedLiteralRegex().Replace(sql, "''");
        if (withoutStrings.Contains(';'))
        {
            throw new InvalidOperationException("Multi-statement SQL queries are not permitted.");
        }
    }

    private static bool ClassifyAsWrite(string sql, string llmOperation)
    {
        var stripped = LeadingCommentsRegex().Replace(sql, string.Empty).TrimStart();
        var firstWordMatch = FirstWordRegex().Match(stripped);
        var firstWord = firstWordMatch.Success ? firstWordMatch.Value.ToUpperInvariant() : string.Empty;

        if (!ReadPrefixes.Contains(firstWord))
            return true;

        // Even inside a CTE (WITH ...), check if any write keyword appears as a standalone token
        var upperSql = SingleQuotedLiteralRegex().Replace(stripped, "''").ToUpperInvariant();
        foreach (var kw in WriteKeywords)
        {
            if (Regex.IsMatch(upperSql, $@"\b{kw}\b"))
                return true;
        }

        return llmOperation.Equals("WRITE", StringComparison.OrdinalIgnoreCase);
    }

    [GeneratedRegex(@"'([^']|'')*'")]
    private static partial Regex SingleQuotedLiteralRegex();

    [GeneratedRegex(@"^(\s*--[^\r\n]*[\r\n]+|\s*/\*[\s\S]*?\*/\s*)*")]
    private static partial Regex LeadingCommentsRegex();

    [GeneratedRegex(@"^[A-Za-z]+")]
    private static partial Regex FirstWordRegex();
}
