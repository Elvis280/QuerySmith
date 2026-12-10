using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Qdrant.Client;
using Qdrant.Client.Grpc;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using static Qdrant.Client.Grpc.Conditions;

namespace QuerySmith.Api.Services;

public sealed class QdrantSchemaService
{
    private sealed record InMemoryVectorEntry(string SchemaText, float[] Vector);

    private readonly QdrantClient? _client;
    private readonly QdrantOptions _qdrantOptions;
    private readonly IMemoryCache _cache;
    private readonly int _vectorSize;
    private readonly TimeSpan _slidingTtl;

    public QdrantSchemaService(IOptions<QuerySmithOptions> options, IMemoryCache cache)
    {
        _qdrantOptions = options.Value.Qdrant;
        _cache = cache;
        _vectorSize = options.Value.Ollama.VectorSize;
        _slidingTtl = TimeSpan.FromMinutes(Math.Max(5, options.Value.Security.SessionTimeoutMinutes));

        if (!_qdrantOptions.UseInMemory)
        {
            _client = new QdrantClient(
                host: _qdrantOptions.Host,
                port: _qdrantOptions.GrpcPort,
                https: _qdrantOptions.Https,
                apiKey: string.IsNullOrWhiteSpace(_qdrantOptions.ApiKey) ? null : _qdrantOptions.ApiKey);
        }
    }

    public async Task EnsureCollectionAsync(CancellationToken cancellationToken = default)
    {
        if (_client is null) return;

        var collections = await _client.ListCollectionsAsync(cancellationToken);
        if (!collections.Contains(_qdrantOptions.CollectionName))
        {
            await _client.CreateCollectionAsync(
                _qdrantOptions.CollectionName,
                new VectorParams
                {
                    Size = (ulong)_vectorSize,
                    Distance = Distance.Cosine
                },
                cancellationToken: cancellationToken);
        }
    }

    public async Task UpsertTableSchemasAsync(
        string sessionId,
        IReadOnlyList<TableSummaryDto> tables,
        IReadOnlyList<float[]> vectors,
        CancellationToken cancellationToken = default)
    {
        if (tables.Count == 0)
            return;

        if (_client is null)
        {
            var entries = new List<InMemoryVectorEntry>(tables.Count);
            for (var i = 0; i < tables.Count; i++)
            {
                entries.Add(new InMemoryVectorEntry(tables[i].SchemaText, vectors[i]));
            }
            _cache.Set(GetMemoryKey(sessionId), entries, new MemoryCacheEntryOptions
            {
                SlidingExpiration = _slidingTtl
            });
            return;
        }

        await EnsureCollectionAsync(cancellationToken);

        var points = new List<PointStruct>(tables.Count);
        for (var i = 0; i < tables.Count; i++)
        {
            var table = tables[i];
            var point = new PointStruct
            {
                Id = Guid.NewGuid(),
                Vectors = vectors[i],
                Payload =
                {
                    ["sessionId"] = sessionId,
                    ["schemaName"] = table.SchemaName,
                    ["tableName"] = table.TableName,
                    ["schemaText"] = table.SchemaText
                }
            };
            points.Add(point);
        }

        await _client.UpsertAsync(_qdrantOptions.CollectionName, points, cancellationToken: cancellationToken);
    }

    public async Task<IReadOnlyList<string>> SearchRelevantSchemasAsync(
        string sessionId,
        float[] queryVector,
        ulong limit = 6,
        CancellationToken cancellationToken = default)
    {
        if (_client is null)
        {
            if (!_cache.TryGetValue(GetMemoryKey(sessionId), out List<InMemoryVectorEntry>? entries) || entries is null)
                return [];

            return entries
                .Select(e => (e.SchemaText, Score: CosineSimilarity(queryVector, e.Vector)))
                .OrderByDescending(x => x.Score)
                .Take((int)limit)
                .Select(x => x.SchemaText)
                .ToList();
        }

        await EnsureCollectionAsync(cancellationToken);

        var filter = MatchKeyword("sessionId", sessionId);
        var results = await _client.SearchAsync(
            collectionName: _qdrantOptions.CollectionName,
            vector: queryVector,
            filter: filter,
            limit: limit,
            cancellationToken: cancellationToken);

        return results
            .Select(r => r.Payload.TryGetValue("schemaText", out var val) ? val.StringValue : string.Empty)
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .ToList();
    }

    public async Task DeleteSessionSchemasAsync(string sessionId, CancellationToken cancellationToken = default)
    {
        if (_client is null)
        {
            _cache.Remove(GetMemoryKey(sessionId));
            return;
        }

        var collections = await _client.ListCollectionsAsync(cancellationToken);
        if (!collections.Contains(_qdrantOptions.CollectionName))
            return;

        var filter = MatchKeyword("sessionId", sessionId);
        await _client.DeleteAsync(_qdrantOptions.CollectionName, filter, cancellationToken: cancellationToken);
    }

    private static string GetMemoryKey(string sessionId) => $"qs_vec_{sessionId}";

    private static double CosineSimilarity(float[] a, float[] b)
    {
        var len = Math.Min(a.Length, b.Length);
        double dot = 0, normA = 0, normB = 0;
        for (var i = 0; i < len; i++)
        {
            dot += a[i] * b[i];
            normA += a[i] * a[i];
            normB += b[i] * b[i];
        }
        var denom = Math.Sqrt(normA) * Math.Sqrt(normB);
        return denom == 0 ? 0 : dot / denom;
    }
}
