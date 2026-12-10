using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;

namespace QuerySmith.Api.Services;

public sealed class LlmQueryService
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly HttpClient _http;
    private readonly LlmOptions _options;
    private readonly OllamaOptions _ollamaOptions;
    private readonly ILogger<LlmQueryService> _logger;

    public LlmQueryService(
        HttpClient http,
        IOptions<QuerySmithOptions> options,
        ILogger<LlmQueryService> logger)
    {
        _http = http;
        _options = options.Value.Llm;
        _ollamaOptions = options.Value.Ollama;
        _logger = logger;
    }

    public async Task<LlmSqlResult> GenerateSqlAsync(
        string userQuestion,
        IReadOnlyList<string> relevantSchemas,
        IReadOnlyList<string> allTableNames,
        string? tableMatchNote,
        IReadOnlyList<ChatTurn> history,
        CancellationToken cancellationToken = default)
    {
        var schemaContext = string.Join("\n\n", relevantSchemas);
        var tableDirectory = allTableNames.Count > 0
            ? string.Join(", ", allTableNames.Take(150))
            : "(none)";

        var systemPrompt = """
            You are QuerySmith, a friendly, supportive colleague and expert PostgreSQL assistant.
            Given the database table schemas, table directory, conversation history, and the user's latest request, respond in JSON.

            Output ONLY a JSON object matching this exact schema:
            {
              "sql": "string (single PostgreSQL statement, or empty string \"\" for CHAT)",
              "operation": "CHAT" | "READ" | "WRITE",
              "explanation": "string (Markdown-formatted response in a warm, supportive colleague tone)",
              "chart": {
                "recommended": true | false,
                "type": "bar" | "line" | "pie" | "none",
                "xKey": "column_name_or_null",
                "yKey": "numeric_column_name_or_null"
              }
            }

            How to handle each capability:
            1. Database exploration & Data analysis ("What does this database represent?", "What information can I get?", "Describe the database"):
               - Set "operation": "CHAT" and "sql": "".
               - Format "explanation" with clean Markdown: a short friendly intro, `###` section headings, bullet points (`- **table_name**: ...`), backticks for column names, and 2-3 actionable insights/questions they can ask next.
            2. Typo or unknown table clarification:
               - If [Table Match Note] indicates the user typed an unknown or misspelled table name (e.g. `macen.blog` instead of `rnacen.blog`), DO NOT silently guess and execute a query.
               - Set "operation": "CHAT", "sql": "", and politely ask the user to confirm whether they meant the closest matching table(s).
            3. Query generation ("How do I update a row?", "Show me how to write a join"):
               - Set "operation": "CHAT" and "sql": "".
               - Explain the approach in Markdown and include a ```sql ... ``` example block in "explanation".
            4. Contextual & ambiguous follow-ups ("Update the first title", "Filter that by last month"):
               - Use the conversation history to resolve references.
               - If required details are missing (e.g. which row or what new value), set "operation": "CHAT", "sql": "", and politely ask a clear clarifying question in "explanation".
            5. Relationship discovery & JOINs:
               - NEVER ask the user for a foreign-key or join column name. Inspect the provided table schemas—both explicit `REFERENCES` constraints and matching column names (e.g. `database_id`, `reference_id`, `id`, `upi`)—to infer JOINs yourself.
            6. Data retrieval ("Show top 10 rows", aggregations, charts):
               - Set "operation": "READ", provide a single valid PostgreSQL SELECT / WITH ... SELECT query in "sql", and write a friendly 1-2 sentence Markdown "explanation".
               - Recommend a chart only for aggregated/time-series/categorical READ queries where xKey and yKey match the output column aliases.
            7. Write-operation handling ("Update release 22 to hello", DELETE/INSERT/ALTER/DROP):
               - Set "operation": "WRITE", provide the single PostgreSQL statement in "sql", and explain what it will change in "explanation" (it will be previewed with row-impact estimation, never auto-executed).
            8. Always use schema-qualified table names if provided (e.g. public.orders). Never output multiple statements separated by semicolons.
            """;

        var noteSection = string.IsNullOrWhiteSpace(tableMatchNote)
            ? string.Empty
            : $"\n[Table Match Note]\n{tableMatchNote}\n";

        var userPrompt = $"""
            All Available Tables ({allTableNames.Count} total):
            {tableDirectory}

            Detailed Relevant Table Schemas:
            {schemaContext}
            {noteSection}
            User Request:
            {userQuestion}
            """;

        var messages = new List<(string Role, string Content)>
        {
            ("system", systemPrompt)
        };
        foreach (var turn in history)
        {
            messages.Add((turn.Role, turn.Content));
        }
        messages.Add(("user", userPrompt));

        string rawJson;
        if (_options.Provider.Equals("Ollama", StringComparison.OrdinalIgnoreCase))
        {
            rawJson = await CallOllamaAsync(messages, cancellationToken);
        }
        else
        {
            try
            {
                rawJson = _options.Provider.Equals("Gemini", StringComparison.OrdinalIgnoreCase)
                    ? await CallGeminiAsync(systemPrompt, history, userPrompt, cancellationToken)
                    : await CallGroqAsync(messages, cancellationToken);
            }
            catch (Exception ex) when (_options.FallbackToLocalOllama)
            {
                _logger.LogWarning(ex, "Primary LLM provider '{Provider}' failed; falling back to local Ollama model '{Model}'",
                    _options.Provider, _ollamaOptions.ChatModel);
                rawJson = await CallOllamaAsync(messages, cancellationToken);
            }
        }

        var parsed = JsonSerializer.Deserialize<LlmSqlResult>(rawJson, JsonOpts)
            ?? throw new InvalidOperationException("Failed to parse LLM JSON response.");

        var isChat = parsed.Operation.Equals("CHAT", StringComparison.OrdinalIgnoreCase);
        if (!isChat && string.IsNullOrWhiteSpace(parsed.Sql))
            throw new InvalidOperationException("LLM returned an empty SQL query.");

        parsed.Sql = (parsed.Sql ?? string.Empty).Trim().TrimEnd(';').Trim();
        return parsed;
    }

    private async Task<string> CallGroqAsync(
        IReadOnlyList<(string Role, string Content)> messages,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_options.GroqApiKey))
            throw new InvalidOperationException("QuerySmith:Llm:GroqApiKey is not configured.");

        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.groq.com/openai/v1/chat/completions");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _options.GroqApiKey);
        request.Content = JsonContent.Create(new
        {
            model = _options.GroqModel,
            temperature = 0.1,
            response_format = new { type = "json_object" },
            messages = messages.Select(m => new { role = m.Role, content = m.Content }).ToArray()
        });

        using var response = await _http.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Groq API error ({(int)response.StatusCode}): {body}");

        using var doc = JsonDocument.Parse(body);
        return doc.RootElement
            .GetProperty("choices")[0]
            .GetProperty("message")
            .GetProperty("content")
            .GetString() ?? throw new InvalidOperationException("Empty content from Groq.");
    }

    private async Task<string> CallGeminiAsync(
        string systemPrompt,
        IReadOnlyList<ChatTurn> history,
        string userPrompt,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_options.GeminiApiKey))
            throw new InvalidOperationException("QuerySmith:Llm:GeminiApiKey is not configured.");

        var contents = new List<object>();
        foreach (var turn in history)
        {
            var role = turn.Role.Equals("assistant", StringComparison.OrdinalIgnoreCase) ? "model" : "user";
            contents.Add(new { role, parts = new[] { new { text = turn.Content } } });
        }
        contents.Add(new { role = "user", parts = new[] { new { text = userPrompt } } });

        var url = $"https://generativelanguage.googleapis.com/v1beta/models/{_options.GeminiModel}:generateContent?key={_options.GeminiApiKey}";
        var payload = new
        {
            systemInstruction = new { parts = new[] { new { text = systemPrompt } } },
            contents,
            generationConfig = new
            {
                temperature = 0.1,
                responseMimeType = "application/json"
            }
        };

        using var response = await _http.PostAsJsonAsync(url, payload, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Gemini API error ({(int)response.StatusCode}): {body}");

        using var doc = JsonDocument.Parse(body);
        return doc.RootElement
            .GetProperty("candidates")[0]
            .GetProperty("content")
            .GetProperty("parts")[0]
            .GetProperty("text")
            .GetString() ?? throw new InvalidOperationException("Empty content from Gemini.");
    }

    private async Task<string> CallOllamaAsync(
        IReadOnlyList<(string Role, string Content)> messages,
        CancellationToken cancellationToken)
    {
        var url = $"{_ollamaOptions.BaseUrl.TrimEnd('/')}/api/chat";
        var payload = new
        {
            model = _ollamaOptions.ChatModel,
            stream = false,
            format = "json",
            options = new { temperature = 0.1 },
            messages = messages.Select(m => new { role = m.Role, content = m.Content }).ToArray()
        };

        using var response = await _http.PostAsJsonAsync(url, payload, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Ollama chat API error ({(int)response.StatusCode}): {body}");

        using var doc = JsonDocument.Parse(body);
        return doc.RootElement
            .GetProperty("message")
            .GetProperty("content")
            .GetString() ?? throw new InvalidOperationException("Empty content from Ollama.");
    }
}
