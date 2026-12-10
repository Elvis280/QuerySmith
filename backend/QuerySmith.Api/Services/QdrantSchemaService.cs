using Microsoft.Extensions.Options;
using Qdrant.Client;
using Qdrant.Client.Grpc;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using static Qdrant.Client.Grpc.Conditions;

namespace QuerySmith.Api.Services;

public sealed class QdrantSchemaService
{
    private readonly QdrantClient _client;
    private readonly QdrantOptions _qdrantOptions;
    private readonly int _vectorSize;

    public QdrantSchemaService(IOptions<QuerySmithOptions> options)
    {
        _qdrantOptions = options.Value.Qdrant;
        _vectorSize = options.Value.Ollama.VectorSize;
        _client = new QdrantClient(
            host: _qdrantOptions.Host,
            port: _qdrantOptions.GrpcPort,
            https: _qdrantOptions.Https,
            apiKey: string.IsNullOrWhiteSpace(_qdrantOptions.ApiKey) ? null : _qdrantOptions.ApiKey);
    }

    public async Task EnsureCollectionAsync(CancellationToken cancellationToken = default)
    {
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
        var collections = await _client.ListCollectionsAsync(cancellationToken);
        if (!collections.Contains(_qdrantOptions.CollectionName))
            return;

        var filter = MatchKeyword("sessionId", sessionId);
        await _client.DeleteAsync(_qdrantOptions.CollectionName, filter, cancellationToken: cancellationToken);
    }
}
