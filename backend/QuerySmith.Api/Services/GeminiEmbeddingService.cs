using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Services;

public sealed class GeminiEmbeddingService : IEmbeddingService
{
    private const string BaseEndpoint = "https://generativelanguage.googleapis.com/v1beta/models";
    private const int MaxBatchSize = 100;

    private readonly HttpClient _http;
    private readonly GeminiEmbeddingOptions _options;
    private readonly ILogger<GeminiEmbeddingService> _logger;

    public int VectorDimensions => _options.VectorDimensions;

    public GeminiEmbeddingService(
        HttpClient http,
        IOptions<QuerySmithOptions> options,
        ILogger<GeminiEmbeddingService> logger)
    {
        _http = http;
        _options = options.Value.GeminiEmbedding;
        _logger = logger;
        _http.Timeout = TimeSpan.FromSeconds(Math.Clamp(_options.TimeoutSeconds, 5, 120));
    }

    public async Task<float[]> EmbedSingleAsync(string text, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(text))
            throw new ArgumentException("Input text for embedding cannot be empty.", nameof(text));

        EnsureApiKeyConfigured();

        var url = $"{BaseEndpoint}/{_options.Model}:embedContent";
        var body = new
        {
            model = $"models/{_options.Model}",
            content = new { parts = new[] { new { text } } },
            outputDimensionality = _options.VectorDimensions
        };

        var payload = await SendWithRetryAsync<GeminiSingleEmbedResponse>(url, body, cancellationToken);
        var values = payload.Embedding?.Values
            ?? throw new InvalidOperationException("Gemini embedContent returned an empty embedding.");

        ValidateDimensions(values);
        return values;
    }

    public async Task<IReadOnlyList<float[]>> EmbedBatchAsync(
        IReadOnlyList<string> inputs,
        CancellationToken cancellationToken = default)
    {
        if (inputs.Count == 0)
            return [];

        EnsureApiKeyConfigured();

        var url = $"{BaseEndpoint}/{_options.Model}:batchEmbedContents";
        var results = new List<float[]>(inputs.Count);

        foreach (var chunk in inputs.Chunk(MaxBatchSize))
        {
            var body = new
            {
                requests = chunk.Select(text => new
                {
                    model = $"models/{_options.Model}",
                    content = new { parts = new[] { new { text } } },
                    outputDimensionality = _options.VectorDimensions
                }).ToArray()
            };

            var payload = await SendWithRetryAsync<GeminiBatchEmbedResponse>(url, body, cancellationToken);
            if (payload.Embeddings is null || payload.Embeddings.Count != chunk.Length)
            {
                throw new InvalidOperationException(
                    $"Gemini batchEmbedContents returned {payload.Embeddings?.Count ?? 0} embeddings for {chunk.Length} inputs.");
            }

            foreach (var item in payload.Embeddings)
            {
                ValidateDimensions(item.Values);
                results.Add(item.Values);
            }
        }

        return results;
    }

    private async Task<T> SendWithRetryAsync<T>(
        string url,
        object body,
        CancellationToken cancellationToken)
    {
        var maxRetries = Math.Clamp(_options.MaxRetries, 0, 5);

        for (var attempt = 0; ; attempt++)
        {
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Post, url);
                // Pass API key in header rather than URL query string so it never appears in HTTP client logs
                request.Headers.Add("x-goog-api-key", _options.ApiKey);
                request.Content = JsonContent.Create(body);

                using var response = await _http.SendAsync(request, cancellationToken);
                if (response.IsSuccessStatusCode)
                {
                    return await response.Content.ReadFromJsonAsync<T>(cancellationToken: cancellationToken)
                        ?? throw new InvalidOperationException("Gemini embedding API returned an empty JSON body.");
                }

                var status = (int)response.StatusCode;
                var errorBody = await response.Content.ReadAsStringAsync(cancellationToken);

                if ((response.StatusCode == HttpStatusCode.TooManyRequests || status >= 500) && attempt < maxRetries)
                {
                    var delay = GetRetryDelay(response, attempt);
                    _logger.LogWarning(
                        "Gemini embedding API returned HTTP {StatusCode} (attempt {Attempt}/{MaxRetries}). Retrying in {DelayMs}ms.",
                        status, attempt + 1, maxRetries, (int)delay.TotalMilliseconds);
                    await Task.Delay(delay, cancellationToken);
                    continue;
                }

                _logger.LogError(
                    "Gemini embedding API failed with HTTP {StatusCode}: {ErrorSummary}",
                    status, Truncate(errorBody, 400));
                throw new InvalidOperationException($"Gemini embedding request failed ({status}): {Truncate(errorBody, 400)}");
            }
            catch (HttpRequestException ex) when (attempt < maxRetries)
            {
                var delay = TimeSpan.FromMilliseconds(500 * Math.Pow(2, attempt));
                _logger.LogWarning(ex,
                    "Transient network error calling Gemini embedding API (attempt {Attempt}/{MaxRetries}). Retrying in {DelayMs}ms.",
                    attempt + 1, maxRetries, (int)delay.TotalMilliseconds);
                await Task.Delay(delay, cancellationToken);
            }
            catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested && attempt < maxRetries)
            {
                var delay = TimeSpan.FromMilliseconds(500 * Math.Pow(2, attempt));
                _logger.LogWarning(
                    "Gemini embedding API timed out after {TimeoutSeconds}s (attempt {Attempt}/{MaxRetries}). Retrying in {DelayMs}ms.",
                    _options.TimeoutSeconds, attempt + 1, maxRetries, (int)delay.TotalMilliseconds);
                await Task.Delay(delay, cancellationToken);
            }
        }
    }

    private void EnsureApiKeyConfigured()
    {
        if (string.IsNullOrWhiteSpace(_options.ApiKey))
            throw new InvalidOperationException("QuerySmith:GeminiEmbedding:ApiKey is not configured.");
    }

    private void ValidateDimensions(float[] values)
    {
        if (values.Length != _options.VectorDimensions)
        {
            throw new InvalidOperationException(
                $"Embedding dimension mismatch: expected {_options.VectorDimensions}, but Gemini returned {values.Length}.");
        }
    }

    private static TimeSpan GetRetryDelay(HttpResponseMessage response, int attempt)
    {
        if (response.Headers.RetryAfter?.Delta is { } delta && delta > TimeSpan.Zero && delta <= TimeSpan.FromSeconds(30))
        {
            return delta;
        }
        return TimeSpan.FromMilliseconds(600 * Math.Pow(2, attempt));
    }

    private static string Truncate(string text, int maxLen) =>
        text.Length <= maxLen ? text : text[..maxLen] + "...";

    private sealed record GeminiSingleEmbedResponse(
        [property: JsonPropertyName("embedding")] GeminiEmbeddingValues? Embedding
    );

    private sealed record GeminiBatchEmbedResponse(
        [property: JsonPropertyName("embeddings")] List<GeminiEmbeddingValues>? Embeddings
    );

    private sealed record GeminiEmbeddingValues(
        [property: JsonPropertyName("values")] float[] Values
    );
}
