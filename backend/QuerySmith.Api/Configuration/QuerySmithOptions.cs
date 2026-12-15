namespace QuerySmith.Api.Configuration;

public sealed class QuerySmithOptions
{
    public const string SectionName = "QuerySmith";

    public GeminiEmbeddingOptions GeminiEmbedding { get; set; } = new();
    public VectorStoreOptions VectorStore { get; set; } = new();
    public LlmOptions Llm { get; set; } = new();
    public SecurityOptions Security { get; set; } = new();
    public SampleDatabaseOptions SampleDatabase { get; set; } = new();
}

public sealed class GeminiEmbeddingOptions
{
    public string ApiKey { get; set; } = string.Empty;
    public string Model { get; set; } = "gemini-embedding-001";
    public int VectorDimensions { get; set; } = 768;
    public int TimeoutSeconds { get; set; } = 30;
    public int MaxRetries { get; set; } = 3;
}

public sealed class VectorStoreOptions
{
    public string ConnectionString { get; set; } = string.Empty;
    public string TableName { get; set; } = "schema_embeddings";
    public int VectorDimensions { get; set; } = 768;
    public int DefaultTopK { get; set; } = 10;
}

public sealed class LlmOptions
{
    /// <summary>
    /// Supported values: "Groq" or "Gemini"
    /// </summary>
    public string Provider { get; set; } = "Groq";
    public string GroqApiKey { get; set; } = string.Empty;
    public string GroqModel { get; set; } = "openai/gpt-oss-120b";
    public string GeminiApiKey { get; set; } = string.Empty;
    public string GeminiModel { get; set; } = "gemini-2.5-flash";
}

public sealed class SecurityOptions
{
    public bool AllowPrivateNetworkConnections { get; set; } = false;
    public int MaxReadRows { get; set; } = 100;
    public int CommandTimeoutSeconds { get; set; } = 25;
    public int SessionTimeoutMinutes { get; set; } = 60;
}

public sealed class SampleDatabaseOptions
{
    public string ConnectionString { get; set; } = string.Empty;
    public string SchemaName { get; set; } = "public";
}
