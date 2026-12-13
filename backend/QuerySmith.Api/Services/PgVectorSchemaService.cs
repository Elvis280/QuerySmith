using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using Npgsql;
using NpgsqlTypes;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Services;

public sealed partial class PgVectorSchemaService : IVectorSchemaService, IAsyncDisposable
{
    public const string SampleSessionId = "__sample__";
    public const string SampleDatabaseId = "__sample_public__";

    private readonly NpgsqlDataSource _dataSource;
    private readonly VectorStoreOptions _options;
    private readonly ILogger<PgVectorSchemaService> _logger;
    private readonly string _tableName;
    private volatile bool _schemaInitialized;
    private readonly SemaphoreSlim _initLock = new(1, 1);

    public PgVectorSchemaService(
        IOptions<QuerySmithOptions> options,
        ILogger<PgVectorSchemaService> logger)
    {
        _options = options.Value.VectorStore;
        _logger = logger;

        if (string.IsNullOrWhiteSpace(_options.ConnectionString))
        {
            throw new InvalidOperationException("QuerySmith:VectorStore:ConnectionString is not configured.");
        }

        if (!SafeIdentifierRegex().IsMatch(_options.TableName))
        {
            throw new ArgumentException($"Invalid VectorStore table name '{_options.TableName}'.");
        }

        _tableName = _options.TableName;
        var connStr = _options.ConnectionString.Trim();
        if (connStr.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
            connStr.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            var csb = Security.UriSafetyValidator.ParseAndValidate(
                connStr,
                allowPrivateNetworks: true,
                commandTimeoutSeconds: 30);
            csb.Pooling = true;
            connStr = csb.ConnectionString;
        }

        var builder = new NpgsqlDataSourceBuilder(connStr);
        _dataSource = builder.Build();
    }

    public async Task EnsureSchemaAsync(CancellationToken cancellationToken = default)
    {
        if (_schemaInitialized)
            return;

        await _initLock.WaitAsync(cancellationToken);
        try
        {
            if (_schemaInitialized)
                return;

            await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
            var sql = $"""
                CREATE EXTENSION IF NOT EXISTS vector;

                CREATE TABLE IF NOT EXISTS {_tableName} (
                    id UUID PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    database_id TEXT NOT NULL,
                    table_name TEXT NOT NULL,
                    schema_content TEXT NOT NULL,
                    embedding vector({_options.VectorDimensions}) NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    expires_at TIMESTAMPTZ NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_{_tableName}_session_db
                    ON {_tableName} (session_id, database_id);

                CREATE INDEX IF NOT EXISTS idx_{_tableName}_expires_at
                    ON {_tableName} (expires_at);

                CREATE INDEX IF NOT EXISTS idx_{_tableName}_embedding_hnsw
                    ON {_tableName} USING hnsw (embedding vector_cosine_ops);
                """;

            await using var cmd = new NpgsqlCommand(sql, conn);
            await cmd.ExecuteNonQueryAsync(cancellationToken);

            _schemaInitialized = true;
            _logger.LogInformation("Initialized pgvector table '{TableName}' ({Dimensions} dims).",
                _tableName, _options.VectorDimensions);
        }
        finally
        {
            _initLock.Release();
        }
    }

    public async Task UpsertTableSchemasAsync(
        string sessionId,
        string databaseId,
        IReadOnlyList<TableSummaryDto> tables,
        IReadOnlyList<float[]> vectors,
        DateTimeOffset expiresAt,
        CancellationToken cancellationToken = default)
    {
        if (tables.Count != vectors.Count)
            throw new ArgumentException("Tables count must match vectors count.");

        if (tables.Count == 0)
            return;

        await EnsureSchemaAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        await using var tx = await conn.BeginTransactionAsync(cancellationToken);

        // Replace any prior vectors for this exact (session_id, database_id)
        await using (var deleteCmd = new NpgsqlCommand(
            $"DELETE FROM {_tableName} WHERE session_id = @sessionId AND database_id = @databaseId;",
            conn, tx))
        {
            deleteCmd.Parameters.AddWithValue("sessionId", sessionId);
            deleteCmd.Parameters.AddWithValue("databaseId", databaseId);
            await deleteCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        // Bulk insert using unnest() arrays in a single parameterized SQL round-trip
        var ids = new Guid[tables.Count];
        var sessionIds = new string[tables.Count];
        var databaseIds = new string[tables.Count];
        var tableNames = new string[tables.Count];
        var contents = new string[tables.Count];
        var vectorLiterals = new string[tables.Count];
        var expirations = new DateTime[tables.Count];
        var expUtc = expiresAt.UtcDateTime;

        for (var i = 0; i < tables.Count; i++)
        {
            ValidateVectorDimension(vectors[i]);
            ids[i] = Guid.NewGuid();
            sessionIds[i] = sessionId;
            databaseIds[i] = databaseId;
            tableNames[i] = $"{tables[i].SchemaName}.{tables[i].TableName}";
            contents[i] = tables[i].SchemaText;
            vectorLiterals[i] = FormatVectorLiteral(vectors[i]);
            expirations[i] = expUtc;
        }

        var insertSql = $"""
            INSERT INTO {_tableName} (id, session_id, database_id, table_name, schema_content, embedding, expires_at)
            SELECT u.id, u.session_id, u.database_id, u.table_name, u.schema_content, u.embedding::vector, u.expires_at
            FROM UNNEST(
                @ids,
                @sessionIds,
                @databaseIds,
                @tableNames,
                @contents,
                @embeddings,
                @expiresAts
            ) AS u(id, session_id, database_id, table_name, schema_content, embedding, expires_at);
            """;

        await using (var insertCmd = new NpgsqlCommand(insertSql, conn, tx))
        {
            insertCmd.Parameters.Add("ids", NpgsqlDbType.Array | NpgsqlDbType.Uuid).Value = ids;
            insertCmd.Parameters.Add("sessionIds", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = sessionIds;
            insertCmd.Parameters.Add("databaseIds", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = databaseIds;
            insertCmd.Parameters.Add("tableNames", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = tableNames;
            insertCmd.Parameters.Add("contents", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = contents;
            insertCmd.Parameters.Add("embeddings", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = vectorLiterals;
            insertCmd.Parameters.Add("expiresAts", NpgsqlDbType.Array | NpgsqlDbType.TimestampTz).Value = expirations;
            await insertCmd.ExecuteNonQueryAsync(cancellationToken);
        }

        await tx.CommitAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<RetrievedSchemaChunk>> SearchRelevantSchemasAsync(
        string sessionId,
        string databaseId,
        float[] queryVector,
        int limit = 10,
        CancellationToken cancellationToken = default)
    {
        ValidateVectorDimension(queryVector);
        await EnsureSchemaAsync(cancellationToken);

        var sql = $"""
            SELECT table_name, schema_content
            FROM {_tableName}
            WHERE session_id = @sessionId
              AND database_id = @databaseId
              AND expires_at > NOW()
            ORDER BY embedding <=> @queryVector::vector
            LIMIT @limit;
            """;

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("sessionId", sessionId);
        cmd.Parameters.AddWithValue("databaseId", databaseId);
        cmd.Parameters.AddWithValue("queryVector", FormatVectorLiteral(queryVector));
        cmd.Parameters.AddWithValue("limit", Math.Clamp(limit, 1, 50));

        var results = new List<RetrievedSchemaChunk>();
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            results.Add(new RetrievedSchemaChunk(
                TableName: reader.GetString(0),
                SchemaContent: reader.GetString(1)));
        }

        return results;
    }

    public async Task<bool> HasEmbeddingsAsync(
        string sessionId,
        string databaseId,
        CancellationToken cancellationToken = default)
    {
        await EnsureSchemaAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand(
            $"SELECT EXISTS (SELECT 1 FROM {_tableName} WHERE session_id = @sessionId AND database_id = @databaseId AND expires_at > NOW());",
            conn);
        cmd.Parameters.AddWithValue("sessionId", sessionId);
        cmd.Parameters.AddWithValue("databaseId", databaseId);
        var result = await cmd.ExecuteScalarAsync(cancellationToken);
        return result is true;
    }

    public async Task DeleteDatabaseAsync(
        string sessionId,
        string databaseId,
        CancellationToken cancellationToken = default)
    {
        if (sessionId == SampleSessionId || databaseId == SampleDatabaseId)
            return;

        await EnsureSchemaAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand(
            $"DELETE FROM {_tableName} WHERE session_id = @sessionId AND database_id = @databaseId;",
            conn);
        cmd.Parameters.AddWithValue("sessionId", sessionId);
        cmd.Parameters.AddWithValue("databaseId", databaseId);
        await cmd.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task DeleteSessionAsync(string sessionId, CancellationToken cancellationToken = default)
    {
        if (sessionId == SampleSessionId)
            return;

        await EnsureSchemaAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand(
            $"DELETE FROM {_tableName} WHERE session_id = @sessionId;",
            conn);
        cmd.Parameters.AddWithValue("sessionId", sessionId);
        await cmd.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task<int> DeleteExpiredAsync(CancellationToken cancellationToken = default)
    {
        await EnsureSchemaAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand(
            $"DELETE FROM {_tableName} WHERE expires_at <= NOW();",
            conn);
        return await cmd.ExecuteNonQueryAsync(cancellationToken);
    }

    private void ValidateVectorDimension(float[] vector)
    {
        if (vector.Length != _options.VectorDimensions)
        {
            throw new InvalidOperationException(
                $"Vector dimension mismatch: expected {_options.VectorDimensions}, got {vector.Length}.");
        }
    }

    private static string FormatVectorLiteral(float[] vector)
    {
        var sb = new StringBuilder(vector.Length * 10);
        sb.Append('[');
        for (var i = 0; i < vector.Length; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append(vector[i].ToString("G9", CultureInfo.InvariantCulture));
        }
        sb.Append(']');
        return sb.ToString();
    }

    public ValueTask DisposeAsync() => _dataSource.DisposeAsync();

    [GeneratedRegex(@"^[A-Za-z_][A-Za-z0-9_]*$")]
    private static partial Regex SafeIdentifierRegex();
}
