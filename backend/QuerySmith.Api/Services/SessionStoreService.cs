using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;

namespace QuerySmith.Api.Services;

public sealed record ChatTurn(string Role, string Content);

public sealed record SessionData(
    string ConnectionString,
    string DatabaseName,
    IReadOnlyList<TableSummaryDto> Tables,
    IReadOnlyList<ChatTurn> History
);

public sealed class SessionStoreService
{
    private const int MaxHistoryTurns = 12;

    private sealed class EncryptedSessionPayload
    {
        public string EncryptedConnectionString { get; init; } = string.Empty;
        public string DatabaseName { get; init; } = string.Empty;
        public IReadOnlyList<TableSummaryDto> Tables { get; init; } = [];
        public List<ChatTurn> History { get; } = [];
        public object SyncLock { get; } = new();
    }

    private readonly IMemoryCache _cache;
    private readonly IDataProtector _protector;
    private readonly QdrantSchemaService _qdrantService;
    private readonly ILogger<SessionStoreService> _logger;
    private readonly TimeSpan _slidingTtl;

    public SessionStoreService(
        IMemoryCache cache,
        IDataProtectionProvider dataProtectionProvider,
        QdrantSchemaService qdrantService,
        ILogger<SessionStoreService> logger,
        IOptions<QuerySmithOptions> options)
    {
        _cache = cache;
        _protector = dataProtectionProvider.CreateProtector("QuerySmith.SessionConnectionString.v1");
        _qdrantService = qdrantService;
        _logger = logger;
        _slidingTtl = TimeSpan.FromMinutes(Math.Max(5, options.Value.Security.SessionTimeoutMinutes));
    }

    public string CreateSession(string connectionString, string databaseName, IReadOnlyList<TableSummaryDto> tables)
    {
        var sessionId = Guid.NewGuid().ToString("N");
        var payload = new EncryptedSessionPayload
        {
            EncryptedConnectionString = _protector.Protect(connectionString),
            DatabaseName = databaseName,
            Tables = tables
        };

        var entryOptions = new MemoryCacheEntryOptions
        {
            SlidingExpiration = _slidingTtl
        };

        entryOptions.RegisterPostEvictionCallback((key, value, reason, state) =>
        {
            if (reason == EvictionReason.Removed)
                return;

            _ = Task.Run(async () =>
            {
                try
                {
                    await _qdrantService.DeleteSessionSchemasAsync(sessionId);
                    _logger.LogInformation("Cleared Qdrant schemas for expired session {SessionId} (reason: {Reason})", sessionId, reason);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to clear Qdrant schemas for expired session {SessionId}", sessionId);
                }
            });
        });

        _cache.Set(GetCacheKey(sessionId), payload, entryOptions);
        return sessionId;
    }

    public SessionData? GetSession(string sessionId)
    {
        if (string.IsNullOrWhiteSpace(sessionId))
            return null;

        if (!_cache.TryGetValue(GetCacheKey(sessionId), out EncryptedSessionPayload? payload) || payload is null)
            return null;

        var decrypted = _protector.Unprotect(payload.EncryptedConnectionString);
        List<ChatTurn> snapshot;
        lock (payload.SyncLock)
        {
            snapshot = [.. payload.History];
        }

        return new SessionData(decrypted, payload.DatabaseName, payload.Tables, snapshot);
    }

    public void AppendHistory(string sessionId, string userMessage, string assistantSummary)
    {
        if (string.IsNullOrWhiteSpace(sessionId))
            return;

        if (!_cache.TryGetValue(GetCacheKey(sessionId), out EncryptedSessionPayload? payload) || payload is null)
            return;

        lock (payload.SyncLock)
        {
            payload.History.Add(new ChatTurn("user", userMessage));
            payload.History.Add(new ChatTurn("assistant", assistantSummary));
            if (payload.History.Count > MaxHistoryTurns)
            {
                payload.History.RemoveRange(0, payload.History.Count - MaxHistoryTurns);
            }
        }
    }

    public void RemoveSession(string sessionId)
    {
        if (!string.IsNullOrWhiteSpace(sessionId))
        {
            _cache.Remove(GetCacheKey(sessionId));
        }
    }

    private static string GetCacheKey(string sessionId) => $"qs_session_{sessionId}";
}
