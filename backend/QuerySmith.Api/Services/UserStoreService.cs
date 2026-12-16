using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;
using Npgsql;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Security;

namespace QuerySmith.Api.Services;

public sealed record AuthenticatedUser(
    Guid Id,
    string Name,
    string Email,
    bool IsTestUser,
    DateTimeOffset CreatedAt,
    string? AvatarUrl = null
);

public sealed record SavedDatabaseRecord(
    Guid Id,
    Guid UserId,
    string DatabaseId,
    string DatabaseName,
    string MaskedUri,
    string DecryptedUri,
    IReadOnlyList<string> SelectedSchemas,
    bool IsSample,
    DateTimeOffset LastConnectedAt
);

public sealed class UserStoreService
{
    public const string TestUserEmail = "test@querysmith.dev";
    public const string TestUserName = "Test User";
    private const string TestUserDefaultPassword = "TestUser123!";
    private static readonly TimeSpan TokenLifetime = TimeSpan.FromDays(7);

    private sealed record AuthTokenPayload(
        Guid UserId,
        string Email,
        string Name,
        bool IsTestUser,
        DateTimeOffset CreatedAt,
        DateTimeOffset ExpiresAt,
        string? AvatarUrl = null
    );

    private readonly NpgsqlDataSource _dataSource;
    private readonly IDataProtector _uriProtector;
    private readonly IDataProtector _tokenProtector;
    private readonly SampleDatabaseOptions _sampleDb;
    private readonly ILogger<UserStoreService> _logger;
    private readonly SemaphoreSlim _initLock = new(1, 1);
    private volatile bool _initialized;

    public UserStoreService(
        IOptions<QuerySmithOptions> options,
        IDataProtectionProvider dataProtectionProvider,
        ILogger<UserStoreService> logger)
    {
        var connStr = options.Value.VectorStore.ConnectionString?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(connStr))
            throw new InvalidOperationException("QuerySmith:VectorStore:ConnectionString is not configured.");

        if (connStr.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
            connStr.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            var csb = UriSafetyValidator.ParseAndValidate(connStr, allowPrivateNetworks: true, commandTimeoutSeconds: 30);
            csb.Pooling = true;
            connStr = csb.ConnectionString;
        }

        _dataSource = new NpgsqlDataSourceBuilder(connStr).Build();
        _uriProtector = dataProtectionProvider.CreateProtector("QuerySmith.UserDatabaseUri.v1");
        _tokenProtector = dataProtectionProvider.CreateProtector("QuerySmith.AuthToken.v1");
        _sampleDb = options.Value.SampleDatabase;
        _logger = logger;
    }

    public static string GetUserVectorSessionId(Guid userId) => $"user-{userId:N}";

    public async Task EnsureInitializedAsync(CancellationToken cancellationToken = default)
    {
        if (_initialized)
            return;

        await _initLock.WaitAsync(cancellationToken);
        try
        {
            if (_initialized)
                return;

            await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
            const string ddl = """
                CREATE TABLE IF NOT EXISTS qs_users (
                    id UUID PRIMARY KEY,
                    email TEXT NOT NULL UNIQUE,
                    name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    is_test_user BOOLEAN NOT NULL DEFAULT FALSE,
                    sample_seeded BOOLEAN NOT NULL DEFAULT FALSE,
                    avatar_url TEXT,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );

                ALTER TABLE qs_users
                    ADD COLUMN IF NOT EXISTS sample_seeded BOOLEAN NOT NULL DEFAULT FALSE;

                ALTER TABLE qs_users
                    ADD COLUMN IF NOT EXISTS avatar_url TEXT;

                CREATE TABLE IF NOT EXISTS qs_user_databases (
                    id UUID PRIMARY KEY,
                    user_id UUID NOT NULL REFERENCES qs_users(id) ON DELETE CASCADE,
                    database_id TEXT NOT NULL,
                    database_name TEXT NOT NULL,
                    masked_uri TEXT NOT NULL,
                    encrypted_uri TEXT NOT NULL,
                    selected_schemas TEXT[] NOT NULL,
                    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    last_connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    UNIQUE (user_id, database_id)
                );

                CREATE INDEX IF NOT EXISTS idx_qs_user_databases_user
                    ON qs_user_databases (user_id, last_connected_at DESC);
                """;

            await using (var cmd = new NpgsqlCommand(ddl, conn))
            {
                await cmd.ExecuteNonQueryAsync(cancellationToken);
            }

            // Ensure built-in Test User exists in Neon
            const string seedTestUserSql = """
                INSERT INTO qs_users (id, email, name, password_hash, is_test_user)
                VALUES (@id, @email, @name, @passwordHash, TRUE)
                ON CONFLICT (email) DO NOTHING;
                """;

            await using (var seedCmd = new NpgsqlCommand(seedTestUserSql, conn))
            {
                seedCmd.Parameters.AddWithValue("id", Guid.NewGuid());
                seedCmd.Parameters.AddWithValue("email", TestUserEmail);
                seedCmd.Parameters.AddWithValue("name", TestUserName);
                seedCmd.Parameters.AddWithValue("passwordHash", HashPassword(TestUserDefaultPassword));
                await seedCmd.ExecuteNonQueryAsync(cancellationToken);
            }

            _initialized = true;
            _logger.LogInformation("Initialized qs_users and qs_user_databases tables in Neon.");
        }
        finally
        {
            _initLock.Release();
        }
    }

    public async Task<AuthenticatedUser> RegisterAsync(
        string name,
        string email,
        string password,
        CancellationToken cancellationToken = default)
    {
        var normalizedEmail = NormalizeEmail(email);
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Name is required.");
        if (string.IsNullOrWhiteSpace(normalizedEmail) || !normalizedEmail.Contains('@'))
            throw new ArgumentException("A valid email address is required.");
        if (string.IsNullOrEmpty(password) || password.Length < 8)
            throw new ArgumentException("Password must be at least 8 characters.");

        await EnsureInitializedAsync(cancellationToken);

        var id = Guid.NewGuid();
        var createdAt = DateTimeOffset.UtcNow;
        var hash = HashPassword(password);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            INSERT INTO qs_users (id, email, name, password_hash, is_test_user, created_at)
            VALUES (@id, @email, @name, @passwordHash, FALSE, @createdAt)
            ON CONFLICT (email) DO NOTHING
            RETURNING id;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("email", normalizedEmail);
        cmd.Parameters.AddWithValue("name", name.Trim());
        cmd.Parameters.AddWithValue("passwordHash", hash);
        cmd.Parameters.AddWithValue("createdAt", createdAt);

        var inserted = await cmd.ExecuteScalarAsync(cancellationToken);
        if (inserted is null)
            throw new InvalidOperationException("An account with this email already exists.");

        await EnsureSampleDatabaseSeededForUserAsync(conn, id, cancellationToken);
        return new AuthenticatedUser(id, name.Trim(), normalizedEmail, false, createdAt);
    }

    public async Task<AuthenticatedUser> LoginAsync(
        string email,
        string password,
        CancellationToken cancellationToken = default)
    {
        var normalizedEmail = NormalizeEmail(email);
        if (string.IsNullOrWhiteSpace(normalizedEmail) || string.IsNullOrEmpty(password))
            throw new ArgumentException("Email and password are required.");

        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            SELECT id, name, email, password_hash, is_test_user, created_at, avatar_url
            FROM qs_users
            WHERE email = @email;
            """;

        AuthenticatedUser user;
        await using (var cmd = new NpgsqlCommand(sql, conn))
        {
            cmd.Parameters.AddWithValue("email", normalizedEmail);

            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                throw new UnauthorizedAccessException("Invalid email or password.");

            var passwordHash = reader.GetString(3);
            if (!VerifyPassword(password, passwordHash))
                throw new UnauthorizedAccessException("Invalid email or password.");

            user = new AuthenticatedUser(
                Id: reader.GetGuid(0),
                Name: reader.GetString(1),
                Email: reader.GetString(2),
                IsTestUser: reader.GetBoolean(4),
                CreatedAt: reader.GetFieldValue<DateTimeOffset>(5),
                AvatarUrl: reader.IsDBNull(6) ? null : reader.GetString(6)
            );
        }

        await EnsureSampleDatabaseSeededForUserAsync(conn, user.Id, cancellationToken);
        return user;
    }

    public async Task<AuthenticatedUser> GetOrCreateTestUserAsync(CancellationToken cancellationToken = default)
    {
        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            SELECT id, name, email, is_test_user, created_at, avatar_url
            FROM qs_users
            WHERE email = @email;
            """;

        AuthenticatedUser user;
        await using (var cmd = new NpgsqlCommand(sql, conn))
        {
            cmd.Parameters.AddWithValue("email", TestUserEmail);

            await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken))
                throw new InvalidOperationException("Test user could not be initialized.");

            user = new AuthenticatedUser(
                Id: reader.GetGuid(0),
                Name: reader.GetString(1),
                Email: reader.GetString(2),
                IsTestUser: reader.GetBoolean(3),
                CreatedAt: reader.GetFieldValue<DateTimeOffset>(4),
                AvatarUrl: reader.IsDBNull(5) ? null : reader.GetString(5)
            );
        }

        await EnsureSampleDatabaseSeededForUserAsync(conn, user.Id, cancellationToken);
        return user;
    }

    public async Task<AuthenticatedUser> UpdateProfileAsync(
        Guid userId,
        string name,
        string? avatarUrl = null,
        CancellationToken cancellationToken = default)
    {
        var trimmedName = (name ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(trimmedName))
            throw new ArgumentException("Name cannot be empty.");

        var normalizedAvatar = string.IsNullOrWhiteSpace(avatarUrl) ? null : avatarUrl.Trim();
        if (normalizedAvatar is not null)
        {
            var isHttp = normalizedAvatar.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                || normalizedAvatar.StartsWith("http://", StringComparison.OrdinalIgnoreCase);
            var isDataImage = normalizedAvatar.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase);
            if (!isHttp && !isDataImage)
                throw new ArgumentException("Profile image must be a valid image upload or http(s) URL.");
            if (normalizedAvatar.Length > 350_000)
                throw new ArgumentException("Profile image is too large. Please choose a smaller image.");
        }

        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            UPDATE qs_users
            SET name = @name,
                avatar_url = @avatarUrl
            WHERE id = @userId
            RETURNING id, name, email, is_test_user, created_at, avatar_url;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("name", trimmedName);
        cmd.Parameters.AddWithValue("avatarUrl", (object?)normalizedAvatar ?? DBNull.Value);

        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            throw new InvalidOperationException("User account not found.");

        return new AuthenticatedUser(
            Id: reader.GetGuid(0),
            Name: reader.GetString(1),
            Email: reader.GetString(2),
            IsTestUser: reader.GetBoolean(3),
            CreatedAt: reader.GetFieldValue<DateTimeOffset>(4),
            AvatarUrl: reader.IsDBNull(5) ? null : reader.GetString(5)
        );
    }

    private async Task EnsureSampleDatabaseSeededForUserAsync(
        NpgsqlConnection conn,
        Guid userId,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_sampleDb.ConnectionString))
            return;

        await using (var checkCmd = new NpgsqlCommand("SELECT sample_seeded FROM qs_users WHERE id = @userId;", conn))
        {
            checkCmd.Parameters.AddWithValue("userId", userId);
            if (await checkCmd.ExecuteScalarAsync(cancellationToken) is true)
                return;
        }

        var sampleSchema = string.IsNullOrWhiteSpace(_sampleDb.SchemaName) ? "public" : _sampleDb.SchemaName;
        var encryptedUri = _uriProtector.Protect(_sampleDb.ConnectionString);

        const string insertSampleSql = """
            INSERT INTO qs_user_databases (
                id, user_id, database_id, database_name, masked_uri, encrypted_uri, selected_schemas, is_sample, last_connected_at
            )
            VALUES (
                @id, @userId, @databaseId, @databaseName, @maskedUri, @encryptedUri, @schemas, TRUE, NOW()
            )
            ON CONFLICT (user_id, database_id) DO NOTHING;

            UPDATE qs_users SET sample_seeded = TRUE WHERE id = @userId;
            """;

        await using var cmd = new NpgsqlCommand(insertSampleSql, conn);
        cmd.Parameters.AddWithValue("id", Guid.NewGuid());
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("databaseId", PgVectorSchemaService.SampleDatabaseId);
        cmd.Parameters.AddWithValue("databaseName", "Sample PostgreSQL");
        cmd.Parameters.AddWithValue("maskedUri", "Sample PostgreSQL Database (public schema)");
        cmd.Parameters.AddWithValue("encryptedUri", encryptedUri);
        cmd.Parameters.AddWithValue("schemas", new[] { sampleSchema });
        await cmd.ExecuteNonQueryAsync(cancellationToken);
    }

    public string CreateToken(AuthenticatedUser user)
    {
        var payload = new AuthTokenPayload(
            UserId: user.Id,
            Email: user.Email,
            Name: user.Name,
            IsTestUser: user.IsTestUser,
            CreatedAt: user.CreatedAt,
            ExpiresAt: DateTimeOffset.UtcNow.Add(TokenLifetime),
            AvatarUrl: user.AvatarUrl);

        var json = JsonSerializer.Serialize(payload);
        return _tokenProtector.Protect(json);
    }

    public AuthenticatedUser? ValidateBearerToken(string? authorizationHeader)
    {
        if (string.IsNullOrWhiteSpace(authorizationHeader))
            return null;

        const string prefix = "Bearer ";
        if (!authorizationHeader.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            return null;

        var token = authorizationHeader[prefix.Length..].Trim();
        if (string.IsNullOrEmpty(token))
            return null;

        try
        {
            var json = _tokenProtector.Unprotect(token);
            var payload = JsonSerializer.Deserialize<AuthTokenPayload>(json);
            if (payload is null || payload.ExpiresAt <= DateTimeOffset.UtcNow)
                return null;

            return new AuthenticatedUser(
                payload.UserId,
                payload.Name,
                payload.Email,
                payload.IsTestUser,
                payload.CreatedAt,
                payload.AvatarUrl);
        }
        catch
        {
            return null;
        }
    }

    public static string ComputeUserDatabaseId(
        NpgsqlConnectionStringBuilder connBuilder,
        IReadOnlyList<string>? selectedSchemas,
        string? originalHost = null)
    {
        var schemasPart = selectedSchemas is { Count: > 0 }
            ? string.Join(",", selectedSchemas.Select(s => s.Trim().ToLowerInvariant()).OrderBy(s => s))
            : "default";

        var hostPart = !string.IsNullOrWhiteSpace(originalHost)
            ? originalHost.Trim().ToLowerInvariant()
            : connBuilder.Host?.ToLowerInvariant();
        var raw = $"{hostPart}:{connBuilder.Port}/{connBuilder.Database?.ToLowerInvariant()}|{connBuilder.Username?.ToLowerInvariant()}|{schemasPart}";
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return "db-" + Convert.ToHexString(bytes)[..24].ToLowerInvariant();
    }

    public static string MaskUri(string rawUri)
    {
        if (Uri.TryCreate(rawUri.Trim(), UriKind.Absolute, out var uri))
        {
            var user = string.Empty;
            if (!string.IsNullOrEmpty(uri.UserInfo))
            {
                var idx = uri.UserInfo.IndexOf(':');
                user = idx >= 0 ? uri.UserInfo[..idx] : uri.UserInfo;
            }
            var port = uri.Port > 0 ? $":{uri.Port}" : string.Empty;
            var userPrefix = string.IsNullOrEmpty(user) ? string.Empty : $"{user}@";
            return $"{uri.Scheme}://{userPrefix}{uri.Host}{port}{uri.AbsolutePath}";
        }
        return "postgresql://***";
    }

    public async Task<bool> ExistsUserDatabaseAsync(
        Guid userId,
        string databaseId,
        CancellationToken cancellationToken = default)
    {
        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            SELECT EXISTS (
                SELECT 1 FROM qs_user_databases
                WHERE user_id = @userId AND database_id = @databaseId
            );
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("databaseId", databaseId);
        var result = await cmd.ExecuteScalarAsync(cancellationToken);
        return result is true;
    }

    public async Task TouchUserDatabaseAsync(
        Guid userId,
        string databaseId,
        CancellationToken cancellationToken = default)
    {
        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            UPDATE qs_user_databases
            SET last_connected_at = NOW()
            WHERE user_id = @userId AND database_id = @databaseId;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("databaseId", databaseId);
        await cmd.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task<Guid> SaveUserDatabaseAsync(
        Guid userId,
        string databaseId,
        string databaseName,
        string rawUri,
        IReadOnlyList<string> selectedSchemas,
        bool isSample,
        CancellationToken cancellationToken = default)
    {
        await EnsureInitializedAsync(cancellationToken);

        var id = Guid.NewGuid();
        var encryptedUri = _uriProtector.Protect(rawUri);
        var maskedUri = isSample ? "Sample PostgreSQL Database (public schema)" : MaskUri(rawUri);
        var schemasArray = selectedSchemas.Count > 0 ? selectedSchemas.ToArray() : ["public"];

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            INSERT INTO qs_user_databases (
                id, user_id, database_id, database_name, masked_uri, encrypted_uri, selected_schemas, is_sample, last_connected_at
            )
            VALUES (
                @id, @userId, @databaseId, @databaseName, @maskedUri, @encryptedUri, @schemas, @isSample, NOW()
            )
            ON CONFLICT (user_id, database_id) DO UPDATE SET
                database_name = EXCLUDED.database_name,
                masked_uri = EXCLUDED.masked_uri,
                encrypted_uri = EXCLUDED.encrypted_uri,
                selected_schemas = EXCLUDED.selected_schemas,
                last_connected_at = NOW()
            RETURNING id;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("id", id);
        cmd.Parameters.AddWithValue("userId", userId);
        cmd.Parameters.AddWithValue("databaseId", databaseId);
        cmd.Parameters.AddWithValue("databaseName", databaseName);
        cmd.Parameters.AddWithValue("maskedUri", maskedUri);
        cmd.Parameters.AddWithValue("encryptedUri", encryptedUri);
        cmd.Parameters.AddWithValue("schemas", schemasArray);
        cmd.Parameters.AddWithValue("isSample", isSample);
        var returnedId = await cmd.ExecuteScalarAsync(cancellationToken);
        return returnedId is Guid g ? g : id;
    }

    public async Task<IReadOnlyList<SavedDatabaseRecord>> GetUserDatabasesAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            SELECT id, user_id, database_id, database_name, masked_uri, encrypted_uri, selected_schemas, is_sample, last_connected_at
            FROM qs_user_databases
            WHERE user_id = @userId
            ORDER BY last_connected_at DESC;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("userId", userId);

        var items = new List<SavedDatabaseRecord>();
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            var decrypted = string.Empty;
            try
            {
                decrypted = _uriProtector.Unprotect(reader.GetString(5));
            }
            catch
            {
                // Ignore if DataProtection key changed; record stays listed
            }

            items.Add(new SavedDatabaseRecord(
                Id: reader.GetGuid(0),
                UserId: reader.GetGuid(1),
                DatabaseId: reader.GetString(2),
                DatabaseName: reader.GetString(3),
                MaskedUri: reader.GetString(4),
                DecryptedUri: decrypted,
                SelectedSchemas: reader.GetFieldValue<string[]>(6),
                IsSample: reader.GetBoolean(7),
                LastConnectedAt: reader.GetFieldValue<DateTimeOffset>(8)
            ));
        }

        return items;
    }

    public async Task<SavedDatabaseRecord?> GetUserDatabaseAsync(
        Guid userId,
        Guid savedId,
        CancellationToken cancellationToken = default)
    {
        var all = await GetUserDatabasesAsync(userId, cancellationToken);
        return all.FirstOrDefault(d => d.Id == savedId);
    }

    public async Task<SavedDatabaseRecord?> DeleteUserDatabaseAsync(
        Guid userId,
        Guid savedId,
        CancellationToken cancellationToken = default)
    {
        await EnsureInitializedAsync(cancellationToken);

        await using var conn = await _dataSource.OpenConnectionAsync(cancellationToken);
        const string sql = """
            DELETE FROM qs_user_databases
            WHERE id = @id AND user_id = @userId
            RETURNING id, user_id, database_id, database_name, masked_uri, selected_schemas, is_sample, last_connected_at;
            """;

        await using var cmd = new NpgsqlCommand(sql, conn);
        cmd.Parameters.AddWithValue("id", savedId);
        cmd.Parameters.AddWithValue("userId", userId);

        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return null;

        return new SavedDatabaseRecord(
            Id: reader.GetGuid(0),
            UserId: reader.GetGuid(1),
            DatabaseId: reader.GetString(2),
            DatabaseName: reader.GetString(3),
            MaskedUri: reader.GetString(4),
            DecryptedUri: string.Empty,
            SelectedSchemas: reader.GetFieldValue<string[]>(5),
            IsSample: reader.GetBoolean(6),
            LastConnectedAt: reader.GetFieldValue<DateTimeOffset>(7)
        );
    }

    private static string NormalizeEmail(string email) => (email ?? string.Empty).Trim().ToLowerInvariant();

    private static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, 100_000, HashAlgorithmName.SHA256, 32);
        return $"{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}";
    }

    private static bool VerifyPassword(string password, string storedHash)
    {
        var parts = storedHash.Split(':');
        if (parts.Length != 2)
            return false;

        try
        {
            var salt = Convert.FromBase64String(parts[0]);
            var expected = Convert.FromBase64String(parts[1]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, 100_000, HashAlgorithmName.SHA256, 32);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch
        {
            return false;
        }
    }
}
