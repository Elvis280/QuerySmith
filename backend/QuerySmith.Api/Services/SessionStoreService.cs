using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Services;

public sealed record ChatTurn(string Role, string Content);

public sealed record SessionData(
    string ConnectionString,
    string DatabaseName,
    string DatabaseId,
    string VectorSessionId,
    IReadOnlyList<TableSummaryDto> Tables,
    IReadOnlyList<ChatTurn> History
);

public sealed class SessionStoreService
{
    private const int MaxHistoryTurns = 12;

    private sealed class EncryptedSessionPayload
    {
        public string EncryptedConnectionString { get; set; } = string.Empty;
        public string DatabaseName { get; set; } = string.Empty;
        public string DatabaseId { get; set; } = string.Empty;
        public string VectorSessionId { get; set; } = string.Empty;
        public IReadOnlyList<TableSummaryDto> Tables { get; set; } = [];
        public List<ChatTurn> History { get; } = [];
        public object SyncLock { get; } = new();
    }

    private readonly IMemoryCache _cache;
    private readonly IDataProtector _protector;
    private readonly IVectorSchemaService _vectorService;
    private readonly ILogger<SessionStoreService> _logger;

    public TimeSpan SlidingTtl { get; }

    public SessionStoreService(
        IMemoryCache cache,
        IDataProtectionProvider dataProtectionProvider,
        IVectorSchemaService vectorService,
        ILogger<SessionStoreService> logger,
        IOptions<QuerySmithOptions> options)
    {
        _cache = cache;
        _protector = dataProtectionProvider.CreateProtector("QuerySmith.SessionConnectionString.v1");
        _vectorService = vectorService;
        _logger = logger;
        SlidingTtl = TimeSpan.FromMinutes(Math.Max(5, options.Value.Security.SessionTimeoutMinutes));
    }

    public string CreateSession(
        string connectionString,
        string databaseName,
        string databaseId,
        IReadOnlyList<TableSummaryDto> tables,
        string? vectorSessionId = null)
    {
        var sessionId = Guid.NewGuid().ToString("N");
        var payload = new EncryptedSessionPayload
        {
            EncryptedConnectionString = _protector.Protect(connectionString),
            DatabaseName = databaseName,
            DatabaseId = databaseId,
            VectorSessionId = string.IsNullOrWhiteSpace(vectorSessionId) ? sessionId : vectorSessionId,
            Tables = tables
        };

        var entryOptions = new MemoryCacheEntryOptions
        {
            SlidingExpiration = SlidingTtl
        };

        entryOptions.RegisterPostEvictionCallback((key, value, reason, state) =>
        {
            if (reason == EvictionReason.Removed)
                return;

            _ = Task.Run(async () =>
            {
                try
                {
                    await _vectorService.DeleteSessionAsync(sessionId);
                    _logger.LogInformation("Cleared pgvector schemas for expired session {SessionId} (reason: {Reason})",
                        sessionId, reason);
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to clear pgvector schemas for expired session {SessionId}", sessionId);
                }
            });
        });

        _cache.Set(GetCacheKey(sessionId), payload, entryOptions);
        return sessionId;
    }

    public string? SwitchDatabase(
        string sessionId,
        string newConnectionString,
        string newDatabaseName,
        string newDatabaseId,
        IReadOnlyList<TableSummaryDto> newTables,
        string? newVectorSessionId = null)
    {
        if (string.IsNullOrWhiteSpace(sessionId))
            return null;

        if (!_cache.TryGetValue(GetCacheKey(sessionId), out EncryptedSessionPayload? payload) || payload is null)
            return null;

        string previousDatabaseId;
        lock (payload.SyncLock)
        {
            previousDatabaseId = payload.DatabaseId;
            payload.EncryptedConnectionString = _protector.Protect(newConnectionString);
            payload.DatabaseName = newDatabaseName;
            payload.DatabaseId = newDatabaseId;
            payload.VectorSessionId = string.IsNullOrWhiteSpace(newVectorSessionId) ? sessionId : newVectorSessionId;
            payload.Tables = newTables;
            payload.History.Clear();
        }

        return previousDatabaseId;
    }

    public SessionData? GetSession(string sessionId)
    {
        if (string.IsNullOrWhiteSpace(sessionId))
            return null;

        if (!_cache.TryGetValue(GetCacheKey(sessionId), out EncryptedSessionPayload? payload) || payload is null)
            return null;

        lock (payload.SyncLock)
        {
            var decrypted = _protector.Unprotect(payload.EncryptedConnectionString);
            List<ChatTurn> snapshot = [.. payload.History];
            return new SessionData(
                decrypted,
                payload.DatabaseName,
                payload.DatabaseId,
                payload.VectorSessionId,
                payload.Tables,
                snapshot);
        }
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
