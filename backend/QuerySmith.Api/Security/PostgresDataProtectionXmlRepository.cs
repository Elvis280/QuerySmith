using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Npgsql;

namespace QuerySmith.Api.Security;

/// <summary>
/// Persists ASP.NET Core Data Protection XML keys in PostgreSQL so encrypted
/// user database URIs remain decryptable across deployments and restarts.
/// </summary>
public sealed class PostgresDataProtectionXmlRepository : IXmlRepository
{
    private readonly string _connectionString;
    private readonly ILogger<PostgresDataProtectionXmlRepository> _logger;
    private volatile bool _tableEnsured;
    private readonly object _initLock = new();

    public PostgresDataProtectionXmlRepository(
        string connectionString,
        ILogger<PostgresDataProtectionXmlRepository> logger)
    {
        var trimmed = (connectionString ?? string.Empty).Trim();
        var csb = trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
                  trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase)
            ? UriSafetyValidator.ParseAndValidate(trimmed, allowPrivateNetworks: true, commandTimeoutSeconds: 15)
            : new NpgsqlConnectionStringBuilder(trimmed) { Timeout = 10, CommandTimeout = 20 };
        _connectionString = csb.ConnectionString;
        _logger = logger;
    }

    public IReadOnlyCollection<XElement> GetAllElements()
    {
        try
        {
            EnsureTable();
            using var conn = new NpgsqlConnection(_connectionString);
            conn.Open();
            using var cmd = new NpgsqlCommand("SELECT xml FROM data_protection_keys ORDER BY id;", conn);
            using var reader = cmd.ExecuteReader();
            var list = new List<XElement>();
            while (reader.Read())
            {
                list.Add(XElement.Parse(reader.GetString(0)));
            }
            return list;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to load Data Protection keys from PostgreSQL.");
            throw;
        }
    }

    public void StoreElement(XElement element, string friendlyName)
    {
        EnsureTable();
        using var conn = new NpgsqlConnection(_connectionString);
        conn.Open();
        using var cmd = new NpgsqlCommand(
            "INSERT INTO data_protection_keys (friendly_name, xml) VALUES (@name, @xml);",
            conn);
        cmd.Parameters.AddWithValue("name", friendlyName);
        cmd.Parameters.AddWithValue("xml", element.ToString(SaveOptions.DisableFormatting));
        cmd.ExecuteNonQuery();
    }

    private void EnsureTable()
    {
        if (_tableEnsured) return;
        lock (_initLock)
        {
            if (_tableEnsured) return;
            using var conn = new NpgsqlConnection(_connectionString);
            conn.Open();
            using var cmd = new NpgsqlCommand("""
                CREATE TABLE IF NOT EXISTS data_protection_keys (
                    id SERIAL PRIMARY KEY,
                    friendly_name TEXT NOT NULL,
                    xml TEXT NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """, conn);
            cmd.ExecuteNonQuery();
            _tableEnsured = true;
        }
    }
}
