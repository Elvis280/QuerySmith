using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;

namespace QuerySmith.Api.Services;

public sealed class OllamaEmbeddingService
{
    private readonly HttpClient _http;
    private readonly OllamaOptions _ollamaOptions;
    private readonly EmbeddingsOptions _embeddingsOptions;
    private readonly LlmOptions _llmOptions;

    public OllamaEmbeddingService(HttpClient http, IOptions<QuerySmithOptions> options)
    {
        _http = http;
        _ollamaOptions = options.Value.Ollama;
        _embeddingsOptions = options.Value.Embeddings;
        _llmOptions = options.Value.Llm;
    }

    public async Task<float[]> EmbedSingleAsync(string text, CancellationToken cancellationToken = default)
    {
        var results = await EmbedBatchAsync([text], cancellationToken);
        return results[0];
    }

    public async Task<IReadOnlyList<float[]>> EmbedBatchAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken = default)
    {
        if (inputs.Count == 0)
            return [];

        if (_embeddingsOptions.Provider.Equals("Gemini", StringComparison.OrdinalIgnoreCase))
        {
            return await EmbedWithGeminiAsync(inputs, cancellationToken);
        }

        if (_embeddingsOptions.Provider.Equals("HuggingFace", StringComparison.OrdinalIgnoreCase))
        {
            return await EmbedWithHuggingFaceAsync(inputs, cancellationToken);
        }

        return await EmbedWithOllamaAsync(inputs, cancellationToken);
    }

    private async Task<IReadOnlyList<float[]>> EmbedWithOllamaAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken)
    {
        var url = $"{_ollamaOptions.BaseUrl.TrimEnd('/')}/api/embed";
        var requestBody = new OllamaEmbedRequest(_ollamaOptions.EmbeddingModel, inputs);

        using var response = await _http.PostAsJsonAsync(url, requestBody, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            var err = await response.Content.ReadAsStringAsync(cancellationToken);
            throw new InvalidOperationException(
                $"Ollama embedding request failed ({(int)response.StatusCode}): {err}");
        }

        var payload = await response.Content.ReadFromJsonAsync<OllamaEmbedResponse>(cancellationToken: cancellationToken)
            ?? throw new InvalidOperationException("Empty response from Ollama /api/embed.");

        return payload.Embeddings;
    }

    private async Task<IReadOnlyList<float[]>> EmbedWithGeminiAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_llmOptions.GeminiApiKey))
            throw new InvalidOperationException("QuerySmith:Llm:GeminiApiKey is required when Embeddings:Provider is Gemini.");

        var model = _embeddingsOptions.GeminiModel;
        var url = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:batchEmbedContents?key={_llmOptions.GeminiApiKey}";

        var results = new List<float[]>(inputs.Count);
        foreach (var chunk in inputs.Chunk(100))
        {
            var body = new
            {
                requests = chunk.Select(text => new
                {
                    model = $"models/{model}",
                    content = new { parts = new[] { new { text } } }
                }).ToArray()
            };

            using var response = await _http.PostAsJsonAsync(url, body, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var err = await response.Content.ReadAsStringAsync(cancellationToken);
                throw new InvalidOperationException($"Gemini embedding request failed ({(int)response.StatusCode}): {err}");
            }

            var payload = await response.Content.ReadFromJsonAsync<GeminiBatchEmbedResponse>(cancellationToken: cancellationToken)
                ?? throw new InvalidOperationException("Empty response from Gemini batchEmbedContents.");

            results.AddRange(payload.Embeddings.Select(e => e.Values));
        }

        return results;
    }

    private async Task<IReadOnlyList<float[]>> EmbedWithHuggingFaceAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_embeddingsOptions.HuggingFaceApiKey))
            throw new InvalidOperationException("QuerySmith:Embeddings:HuggingFaceApiKey is required when Embeddings:Provider is HuggingFace.");

        var url = $"https://router.huggingface.co/hf-inference/models/{_embeddingsOptions.HuggingFaceModel}/pipeline/feature-extraction";
        var results = new List<float[]>(inputs.Count);

        foreach (var chunk in inputs.Chunk(32))
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _embeddingsOptions.HuggingFaceApiKey);
            request.Content = JsonContent.Create(new { inputs = chunk });

            using var response = await _http.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var err = await response.Content.ReadAsStringAsync(cancellationToken);
                throw new InvalidOperationException($"HuggingFace embedding request failed ({(int)response.StatusCode}): {err}");
            }

            var vectors = await response.Content.ReadFromJsonAsync<List<float[]>>(cancellationToken: cancellationToken)
                ?? throw new InvalidOperationException("Empty response from HuggingFace Inference API.");

            results.AddRange(vectors);
        }

        return results;
    }

    private sealed record OllamaEmbedRequest(
        [property: JsonPropertyName("model")] string Model,
        [property: JsonPropertyName("input")] IReadOnlyList<string> Input
    );

    private sealed record OllamaEmbedResponse(
        [property: JsonPropertyName("embeddings")] List<float[]> Embeddings
    );

    private sealed record GeminiBatchEmbedResponse(
        [property: JsonPropertyName("embeddings")] List<GeminiEmbeddingValues> Embeddings
    );

    private sealed record GeminiEmbeddingValues(
        [property: JsonPropertyName("values")] float[] Values
    );
}
