using System.Net;
using System.Net.Sockets;
using Npgsql;

namespace QuerySmith.Api.Security;

public static class UriSafetyValidator
{
    public static NpgsqlConnectionStringBuilder ParseAndValidate(
        string databaseUri,
        bool allowPrivateNetworks,
        int commandTimeoutSeconds)
    {
        if (string.IsNullOrWhiteSpace(databaseUri))
        {
            throw new ArgumentException("Database URI cannot be empty.");
        }

        var trimmed = databaseUri.Trim();
        NpgsqlConnectionStringBuilder builder;

        if (trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
            {
                throw new ArgumentException("Invalid PostgreSQL URI format.");
            }

            if (string.IsNullOrWhiteSpace(uri.Host))
            {
                throw new ArgumentException("Database URI must include a host.");
            }

            builder = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.Port > 0 ? uri.Port : 5432,
                Database = uri.AbsolutePath.TrimStart('/'),
            };

            if (!string.IsNullOrEmpty(uri.UserInfo))
            {
                var parts = uri.UserInfo.Split(':', 2);
                builder.Username = Uri.UnescapeDataString(parts[0]);
                if (parts.Length > 1)
                {
                    builder.Password = Uri.UnescapeDataString(parts[1]);
                }
            }

            // Parse optional query params like ?sslmode=require
            if (!string.IsNullOrEmpty(uri.Query))
            {
                var queryParams = uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries);
                foreach (var param in queryParams)
                {
                    var kv = param.Split('=', 2);
                    if (kv.Length == 2 && kv[0].Equals("sslmode", StringComparison.OrdinalIgnoreCase))
                    {
                        if (Enum.TryParse<SslMode>(kv[1], ignoreCase: true, out var sslMode))
                        {
                            builder.SslMode = sslMode;
                        }
                    }
                }
            }
        }
        else
        {
            throw new ArgumentException("Database URI must start with postgres:// or postgresql://");
        }

        if (string.IsNullOrWhiteSpace(builder.Database))
        {
            throw new ArgumentException("Database URI must specify a database name.");
        }

        if (!allowPrivateNetworks)
        {
            ValidatePublicHost(builder.Host!);
        }

        // Prevent arbitrary user URIs from exhausting server connection pools
        // and skip pg_proc/pg_type catalog loading on restricted/serverless Postgres roles.
        // Add +5s buffer over Postgres statement_timeout so 57014 fires cleanly before socket timeout.
        builder.Pooling = false;
        builder.Timeout = 10;
        builder.CommandTimeout = commandTimeoutSeconds + 5;
        builder.ServerCompatibilityMode = ServerCompatibilityMode.NoTypeLoading;

        return builder;
    }

    private static void ValidatePublicHost(string host)
    {
        if (host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Connections to localhost are disabled in this environment.");
        }

        var addresses = Dns.GetHostAddresses(host);
        foreach (var addr in addresses)
        {
            if (IsPrivateOrLinkLocal(addr))
            {
                throw new InvalidOperationException($"Connections to private/internal IP '{addr}' are not allowed.");
            }
        }
    }

    private static bool IsPrivateOrLinkLocal(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip))
            return true;

        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            return ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6UniqueLocal;
        }

        var bytes = ip.GetAddressBytes();
        return bytes[0] switch
        {
            10 => true,
            127 => true,
            169 when bytes[1] == 254 => true, // Cloud metadata / link-local
            172 when bytes[1] >= 16 && bytes[1] <= 31 => true,
            192 when bytes[1] == 168 => true,
            0 => true,
            _ => false
        };
    }
}
