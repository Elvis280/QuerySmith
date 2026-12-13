using QuerySmith.Api.Models;

namespace QuerySmith.Api.Services.Interfaces;

public sealed record RetrievedSchemaChunk(string TableName, string SchemaContent);

public interface IVectorSchemaService
{
    Task EnsureSchemaAsync(CancellationToken cancellationToken = default);

    Task UpsertTableSchemasAsync(
        string sessionId,
        string databaseId,
        IReadOnlyList<TableSummaryDto> tables,
        IReadOnlyList<float[]> vectors,
        DateTimeOffset expiresAt,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RetrievedSchemaChunk>> SearchRelevantSchemasAsync(
        string sessionId,
        string databaseId,
        float[] queryVector,
        int limit = 10,
        CancellationToken cancellationToken = default);

    Task<bool> HasEmbeddingsAsync(
        string sessionId,
        string databaseId,
        CancellationToken cancellationToken = default);

    Task DeleteDatabaseAsync(string sessionId, string databaseId, CancellationToken cancellationToken = default);

    Task DeleteSessionAsync(string sessionId, CancellationToken cancellationToken = default);

    Task<int> DeleteExpiredAsync(CancellationToken cancellationToken = default);
}
