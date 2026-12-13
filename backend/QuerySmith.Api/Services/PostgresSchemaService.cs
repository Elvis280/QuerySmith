using System.Text;
using Npgsql;
using NpgsqlTypes;
using QuerySmith.Api.Models;

namespace QuerySmith.Api.Services;

public sealed class PostgresSchemaService
{
    private static readonly HashSet<string> PostgresSystemSchemas = new(StringComparer.OrdinalIgnoreCase)
    {
        "pg_catalog",
        "information_schema",
        "pg_toast"
    };

    private static readonly HashSet<string> PlatformManagedSchemas = new(StringComparer.OrdinalIgnoreCase)
    {
        // Supabase
        "auth", "storage", "realtime", "supabase_functions", "supabase_migrations",
        "extensions", "graphql", "graphql_public", "pgsodium", "pgsodium_masks",
        "vault", "net", "cron", "pgtle",
        // Neon / RDS / Heroku / Citus / Timescale / Poolers
        "neon_auth", "rdsadmin", "heroku_ext", "pgbouncer", "repack",
        "timescaledb_information", "citus", "columnar"
    };

    private static (bool IsSystemOrPlatform, string? Reason) ClassifySchema(string schemaName)
    {
        if (PostgresSystemSchemas.Contains(schemaName) ||
            schemaName.StartsWith("pg_temp_", StringComparison.OrdinalIgnoreCase) ||
            schemaName.StartsWith("pg_toast_temp_", StringComparison.OrdinalIgnoreCase))
        {
            return (true, "PostgreSQL system schema");
        }

        if (PlatformManagedSchemas.Contains(schemaName) ||
            schemaName.StartsWith("_timescaledb_", StringComparison.OrdinalIgnoreCase))
        {
            return (true, "Platform-managed schema");
        }

        return (false, null);
    }

    public async Task<IReadOnlyList<SchemaInfoDto>> DiscoverSchemasAsync(
        string connectionString,
        CancellationToken cancellationToken = default)
    {
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync(cancellationToken);
        return await DiscoverSchemasCoreAsync(conn, cancellationToken);
    }

    private static async Task<IReadOnlyList<SchemaInfoDto>> DiscoverSchemasCoreAsync(
        NpgsqlConnection conn,
        CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT
                n.nspname AS schema_name,
                COUNT(c.oid) FILTER (WHERE c.relkind IN ('r', 'p', 'v'))::int AS table_count
            FROM pg_catalog.pg_namespace n
            LEFT JOIN pg_catalog.pg_class c ON c.relnamespace = n.oid
            GROUP BY n.nspname
            ORDER BY n.nspname;
            """;

        var schemas = new List<SchemaInfoDto>();
        await using var cmd = new NpgsqlCommand(sql, conn);
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);

        while (await reader.ReadAsync(cancellationToken))
        {
            var name = reader.GetString(0);
            var tableCount = reader.GetInt32(1);
            var (isRestricted, reason) = ClassifySchema(name);

            schemas.Add(new SchemaInfoDto(
                Name: name,
                TableCount: tableCount,
                IsSystemOrPlatform: isRestricted,
                SelectedByDefault: !isRestricted,
                CategoryReason: reason
            ));
        }

        return schemas
            .OrderByDescending(s => s.SelectedByDefault)
            .ThenBy(s => s.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<IReadOnlyList<TableSummaryDto>> ExtractSchemaAsync(
        string connectionString,
        IReadOnlyCollection<string>? selectedSchemas = null,
        CancellationToken cancellationToken = default)
    {
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync(cancellationToken);

        string[] targetSchemas;
        if (selectedSchemas is { Count: > 0 })
        {
            targetSchemas = selectedSchemas
                .Where(s => !string.IsNullOrWhiteSpace(s))
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToArray();
        }
        else
        {
            var discovered = await DiscoverSchemasCoreAsync(conn, cancellationToken);
            targetSchemas = discovered
                .Where(s => s.SelectedByDefault)
                .Select(s => s.Name)
                .ToArray();
        }

        if (targetSchemas.Length == 0)
            return [];

        // 1. Fetch tables + approximate row count from pg_class filtered to selected schemas
        const string tablesSql = """
            SELECT
                n.nspname AS schema_name,
                c.relname AS table_name,
                GREATEST(c.reltuples::bigint, 0) AS estimated_rows
            FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind IN ('r', 'p', 'v')
              AND n.nspname = ANY(@schemas)
            ORDER BY n.nspname, c.relname;
            """;

        var tables = new List<(string Schema, string Table, long EstRows)>();
        await using (var cmd = new NpgsqlCommand(tablesSql, conn))
        {
            cmd.Parameters.Add("schemas", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = targetSchemas;
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                tables.Add((
                    reader.GetString(0),
                    reader.GetString(1),
                    reader.GetInt64(2)
                ));
            }
        }

        if (tables.Count == 0)
            return [];

        // 2. Fetch PK and FK constraints in one fast pass over pg_constraint
        const string constraintsSql = """
            SELECT
                n.nspname AS table_schema,
                c.relname AS table_name,
                a.attname AS column_name,
                con.contype::text AS constraint_type,
                fn.nspname || '.' || fc.relname || '(' || fa.attname || ')' AS fk_target
            FROM pg_catalog.pg_constraint con
            JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
            JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
            LEFT JOIN pg_catalog.pg_class fc ON fc.oid = con.confrelid
            LEFT JOIN pg_catalog.pg_namespace fn ON fn.oid = fc.relnamespace
            LEFT JOIN LATERAL unnest(con.confkey) WITH ORDINALITY AS fk(attnum, ord) ON con.contype = 'f' AND fk.ord = k.ord
            LEFT JOIN pg_catalog.pg_attribute fa ON fa.attrelid = fc.oid AND fa.attnum = fk.attnum
            WHERE con.contype IN ('p', 'f')
              AND n.nspname = ANY(@schemas);
            """;

        var pkSet = new HashSet<(string Schema, string Table, string Column)>();
        var fkMap = new Dictionary<(string Schema, string Table, string Column), string>();

        await using (var cmd = new NpgsqlCommand(constraintsSql, conn))
        {
            cmd.Parameters.Add("schemas", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = targetSchemas;
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var key = (reader.GetString(0), reader.GetString(1), reader.GetString(2));
                var conType = reader.GetString(3);
                if (conType == "p")
                {
                    pkSet.Add(key);
                }
                else if (conType == "f" && !reader.IsDBNull(4))
                {
                    fkMap.TryAdd(key, reader.GetString(4));
                }
            }
        }

        // 3. Fetch all columns directly from pg_attribute filtered to selected schemas
        const string columnsSql = """
            SELECT
                n.nspname AS table_schema,
                c.relname AS table_name,
                a.attname AS column_name,
                pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
                NOT a.attnotnull AS is_nullable
            FROM pg_catalog.pg_attribute a
            JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind IN ('r', 'p', 'v')
              AND n.nspname = ANY(@schemas)
              AND a.attnum > 0
              AND NOT a.attisdropped
            ORDER BY n.nspname, c.relname, a.attnum;
            """;

        var columnsByTable = new Dictionary<(string Schema, string Table), List<ColumnSummaryDto>>();
        await using (var cmd = new NpgsqlCommand(columnsSql, conn))
        {
            cmd.Parameters.Add("schemas", NpgsqlDbType.Array | NpgsqlDbType.Text).Value = targetSchemas;
            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var schema = reader.GetString(0);
                var table = reader.GetString(1);
                var colName = reader.GetString(2);
                var tableKey = (schema, table);
                var colKey = (schema, table, colName);

                if (!columnsByTable.TryGetValue(tableKey, out var list))
                {
                    list = [];
                    columnsByTable[tableKey] = list;
                }

                list.Add(new ColumnSummaryDto(
                    Name: colName,
                    DataType: reader.GetString(3),
                    IsNullable: reader.GetBoolean(4),
                    IsPrimaryKey: pkSet.Contains(colKey),
                    ForeignKeyTarget: fkMap.GetValueOrDefault(colKey)
                ));
            }
        }

        var result = new List<TableSummaryDto>(tables.Count);
        foreach (var (schema, table, estRows) in tables)
        {
            var cols = columnsByTable.GetValueOrDefault((schema, table)) ?? [];
            var schemaText = BuildSchemaText(schema, table, estRows, cols);
            result.Add(new TableSummaryDto(schema, table, estRows, cols, schemaText));
        }

        return result;
    }

    private static string BuildSchemaText(
        string schema,
        string table,
        long estRows,
        IReadOnlyList<ColumnSummaryDto> columns)
    {
        var sb = new StringBuilder();
        sb.AppendLine($"Table: {schema}.{table} (approx {estRows} rows)");
        sb.AppendLine("Columns:");
        foreach (var col in columns)
        {
            var flags = new List<string>();
            if (col.IsPrimaryKey) flags.Add("PRIMARY KEY");
            if (!col.IsNullable) flags.Add("NOT NULL");
            if (!string.IsNullOrEmpty(col.ForeignKeyTarget)) flags.Add($"REFERENCES {col.ForeignKeyTarget}");
            var suffix = flags.Count > 0 ? $" [{string.Join(", ", flags)}]" : "";
            sb.AppendLine($"  - {col.Name} ({col.DataType}){suffix}");
        }
        return sb.ToString().TrimEnd();
    }
}
