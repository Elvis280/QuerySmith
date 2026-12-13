namespace QuerySmith.Api.Services.Interfaces;

public interface IEmbeddingService
{
    int VectorDimensions { get; }
    Task<float[]> EmbedSingleAsync(string text, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<float[]>> EmbedBatchAsync(IReadOnlyList<string> inputs, CancellationToken cancellationToken = default);
}
