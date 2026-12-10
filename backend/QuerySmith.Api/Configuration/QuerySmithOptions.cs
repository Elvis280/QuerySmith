namespace QuerySmith.Api.Configuration;

public sealed class QuerySmithOptions
{
    public const string SectionName = "QuerySmith";

    public QdrantOptions Qdrant { get; set; } = new();
    public EmbeddingsOptions Embeddings { get; set; } = new();
    public OllamaOptions Ollama { get; set; } = new();
    public LlmOptions Llm { get; set; } = new();
    public SecurityOptions Security { get; set; } = new();
}

public sealed class QdrantOptions
{
    public bool UseInMemory { get; set; } = false;
    public string Host { get; set; } = "localhost";
    public int GrpcPort { get; set; } = 6334;
    public bool Https { get; set; } = false;
    public string ApiKey { get; set; } = string.Empty;
    public string CollectionName { get; set; } = "querysmith_schemas";
}

public sealed class EmbeddingsOptions
{
    /// <summary>
    /// Supported values: "Ollama", "Gemini", or "HuggingFace"
    /// </summary>
    public string Provider { get; set; } = "Ollama";
    public string GeminiModel { get; set; } = "gemini-embedding-001";
    public string HuggingFaceApiKey { get; set; } = string.Empty;
    public string HuggingFaceModel { get; set; } = "nomic-ai/nomic-embed-text-v1.5";
}

public sealed class OllamaOptions
{
    public string BaseUrl { get; set; } = "http://localhost:11434";
    public string EmbeddingModel { get; set; } = "nomic-embed-text";
    public string ChatModel { get; set; } = "qwen2.5:7b";
    public int VectorSize { get; set; } = 768;
}

public sealed class LlmOptions
{
    /// <summary>
    /// Supported values: "Groq", "Gemini", or "Ollama"
    /// </summary>
    public string Provider { get; set; } = "Groq";
    public bool FallbackToLocalOllama { get; set; } = true;
    public string GroqApiKey { get; set; } = string.Empty;
    public string GroqModel { get; set; } = "llama-3.3-70b-versatile";
    public string GeminiApiKey { get; set; } = string.Empty;
    public string GeminiModel { get; set; } = "gemini-2.5-flash";
}

public sealed class SecurityOptions
{
    public bool AllowPrivateNetworkConnections { get; set; } = true;
    public int MaxReadRows { get; set; } = 500;
    public int CommandTimeoutSeconds { get; set; } = 10;
    public int SessionTimeoutMinutes { get; set; } = 60;
}
