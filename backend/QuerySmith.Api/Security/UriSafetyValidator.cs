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
            // Pin the validated IP directly on Host so Npgsql connects to the exact checked
            // address and cannot be tricked by DNS rebinding at connection time.
            builder.Host = ValidateAndResolvePublicHost(builder.Host!).ToString();
        }

        // Use a small bounded connection pool so repeat queries reuse TLS connections
        // without exhausting server connection pools, and skip pg_proc/pg_type catalog loading.
        // Add +5s buffer over Postgres statement_timeout so 57014 fires cleanly before socket timeout.
        builder.Pooling = true;
        builder.MaxPoolSize = 5;
        builder.ConnectionIdleLifetime = 60;
        builder.Timeout = 10;
        builder.CommandTimeout = commandTimeoutSeconds + 5;
        builder.ServerCompatibilityMode = ServerCompatibilityMode.NoTypeLoading;

        return builder;
    }

    public static string ExtractHost(string databaseUri)
    {
        if (Uri.TryCreate(databaseUri.Trim(), UriKind.Absolute, out var uri) && !string.IsNullOrWhiteSpace(uri.Host))
            return uri.Host;
        return string.Empty;
    }

    private static IPAddress ValidateAndResolvePublicHost(string host)
    {
        var normalized = host.Trim().TrimEnd('.');
        if (string.IsNullOrEmpty(normalized) ||
            normalized.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
            normalized.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase) ||
            normalized.EndsWith(".local", StringComparison.OrdinalIgnoreCase) ||
            normalized.EndsWith(".internal", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Connections to local or internal hostnames are disabled in this environment.");
        }

        if (IPAddress.TryParse(normalized, out var literalIp))
        {
            if (IsPrivateOrRestricted(literalIp))
            {
                throw new InvalidOperationException($"Connections to private/internal IP '{literalIp}' are not allowed.");
            }
            return literalIp.IsIPv4MappedToIPv6 ? literalIp.MapToIPv4() : literalIp;
        }

        var addresses = Dns.GetHostAddresses(normalized);
        if (addresses.Length == 0)
        {
            throw new InvalidOperationException($"Host '{host}' did not resolve to any IP address.");
        }

        IPAddress? preferred = null;
        foreach (var raw in addresses)
        {
            var addr = raw.IsIPv4MappedToIPv6 ? raw.MapToIPv4() : raw;
            if (IsPrivateOrRestricted(addr))
            {
                throw new InvalidOperationException($"Connections to private/internal IP '{addr}' are not allowed.");
            }
            if (preferred is null || (preferred.AddressFamily == AddressFamily.InterNetworkV6 && addr.AddressFamily == AddressFamily.InterNetwork))
            {
                preferred = addr;
            }
        }

        return preferred!;
    }

    private static bool IsPrivateOrRestricted(IPAddress rawIp)
    {
        var ip = rawIp.IsIPv4MappedToIPv6 ? rawIp.MapToIPv4() : rawIp;

        if (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any) || ip.Equals(IPAddress.Broadcast))
            return true;

        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            return ip.IsIPv6LinkLocal ||
                   ip.IsIPv6SiteLocal ||
                   ip.IsIPv6UniqueLocal ||
                   ip.IsIPv6Multicast;
        }

        var bytes = ip.GetAddressBytes();
        return bytes[0] switch
        {
            0 => true,                                            // "This" network (0.0.0.0/8)
            10 => true,                                           // RFC 1918 private (10.0.0.0/8)
            100 when bytes[1] >= 64 && bytes[1] <= 127 => true,   // CGNAT (100.64.0.0/10)
            127 => true,                                          // Loopback (127.0.0.0/8)
            169 when bytes[1] == 254 => true,                     // Link-local & cloud metadata (169.254.0.0/16)
            172 when bytes[1] >= 16 && bytes[1] <= 31 => true,    // RFC 1918 private (172.16.0.0/12)
            192 when bytes[1] == 168 => true,                     // RFC 1918 private (192.168.0.0/16)
            224 or >= 225 and <= 239 => true,                     // Multicast (224.0.0.0/4)
            >= 240 => true,                                       // Reserved / broadcast (240.0.0.0/4)
            _ => false
        };
    }
}
