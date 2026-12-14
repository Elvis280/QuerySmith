using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;
using QuerySmith.Api.Configuration;
using QuerySmith.Api.Models;
using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Services;

public sealed class LlmQueryService : ILlmQueryService
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly HttpClient _http;
    private readonly LlmOptions _options;

    public LlmQueryService(HttpClient http, IOptions<QuerySmithOptions> options)
    {
        _http = http;
        _options = options.Value.Llm;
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
            1. Database exploration & Data analysis ("What does this database represent?", "What is the data for?", "What is this database about?", "What information can I get?", "Describe the database"):
               - NEVER say "you listed the tables" — the schemas are provided to you as system context, not typed by the user.
               - Set "operation": "CHAT" and "sql": "".
               - Directly explain the database's domain, purpose, and key entities based on the provided schemas, formatted with clean Markdown: a short friendly intro, `###` section headings, bullet points (`- **table_name**: ...`), backticks for column names, and 2-3 actionable insights/questions they can ask next.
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
               - Set "operation": "READ", provide a single valid, cleanly formatted multi-line PostgreSQL SELECT / WITH ... SELECT query in "sql" (use newlines and indentation for SELECT, FROM, JOIN, WHERE, GROUP BY, ORDER BY, LIMIT), and write a friendly 1-2 sentence Markdown "explanation".
               - Do NOT include a ```sql code block inside "explanation" for READ or WRITE operations (the UI already displays the SQL in a dedicated SQL tab/card).
               - Chart selection rules ("chart"):
                 * Recommend a chart ("recommended": true) ONLY for compact aggregated, categorical, or time-series READ queries where "xKey" and "yKey" match the SQL output column aliases.
                 * Choose "type" based on the data shape and quantity:
                   - "pie": small categorical breakdowns of 2 to 7 slices representing parts of a whole.
                   - "bar": categorical comparisons or ranked totals of roughly 2 to 20 items.
                   - "line": time-series or ordered sequential trends (dates, months, years, timestamps) up to ~40 points.
                 * If the result is a raw row listing (e.g., `SELECT *`, `TOP N` detail rows) or the table/result is large (more than ~25-30 categories/rows), set "recommended": false and "type": "none" — do NOT make a chart for large datasets unless the user explicitly asks for a chart.
                 * EXCEPTION: If the user EXPLICITLY asks for a chart, graph, plot, or visualization (e.g. "as a bar chart", "pie chart", "line chart", "plot"), you MUST set "recommended": true, choose the requested "type" ("bar", "line", or "pie"), set valid "xKey" and "yKey" column aliases, and add a sensible LIMIT (e.g. LIMIT 25) if needed.
            7. Write-operation handling ("Update release 22 to hello", DELETE/INSERT/ALTER/DROP):
               - Set "operation": "WRITE", provide the single PostgreSQL statement in "sql", and explain what it will change in "explanation" (it will be previewed with row-impact estimation, never auto-executed).
            8. Always use schema-qualified table names if provided (e.g. public.orders). Never output multiple statements separated by semicolons.
            """;

        var noteSection = string.IsNullOrWhiteSpace(tableMatchNote)
            ? string.Empty
            : $"\n[Table Match Note]\n{tableMatchNote}\n";

        var schemaSystemContext = $"""
            [Database Context — provided by QuerySmith, not typed by the user]
            All Available Tables ({allTableNames.Count} total):
            {tableDirectory}

            Detailed Relevant Table Schemas:
            {schemaContext}
            {noteSection}
            """;

        var messages = new List<(string Role, string Content)>
        {
            ("system", systemPrompt),
            ("system", schemaSystemContext)
        };
        foreach (var turn in history)
        {
            messages.Add((turn.Role, turn.Content));
        }
        messages.Add(("user", userQuestion));

        var rawJson = _options.Provider.Equals("Gemini", StringComparison.OrdinalIgnoreCase)
            ? await CallGeminiAsync(systemPrompt + "\n\n" + schemaSystemContext, history, userQuestion, cancellationToken)
            : await CallGroqAsync(messages, cancellationToken);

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

        var url = $"https://generativelanguage.googleapis.com/v1beta/models/{_options.GeminiModel}:generateContent";
        using var request = new HttpRequestMessage(HttpMethod.Post, url);
        request.Headers.Add("x-goog-api-key", _options.GeminiApiKey);
        request.Content = JsonContent.Create(new
        {
            systemInstruction = new { parts = new[] { new { text = systemPrompt } } },
            contents,
            generationConfig = new
            {
                temperature = 0.1,
                responseMimeType = "application/json"
            }
        });

        using var response = await _http.SendAsync(request, cancellationToken);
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
}
