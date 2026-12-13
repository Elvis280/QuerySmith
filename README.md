# QuerySmith

Natural-language PostgreSQL intelligence. Connect any PostgreSQL database (or try the built-in sample database), ask questions in plain English, and get schema-aware SQL, interactive tables, and Chart.js visualizations—with strict read-only safety enforcement.

## Tech Stack

- **Frontend:** Angular (standalone components, Signals), Chart.js, Marked
- **Backend:** ASP.NET Core 8 Web API, Npgsql, Serilog, Swashbuckle (Swagger)
- **Vector Store:** PostgreSQL with `pgvector`
- **AI Models:**
  - **SQL Generation:** Groq (`openai/gpt-oss-120b`)
  - **Schema Embeddings:** Google Gemini (`gemini-embedding-001`, 768 dimensions)

## Features

- **Schema Discovery & Selection:** Connect via PostgreSQL URI, inspect available schemas, and index only the schemas you choose.
- **Semantic + Lexical Schema Retrieval:** Combines `pgvector` cosine-similarity search with lexical table matching and 1-hop foreign-key expansion for accurate multi-table `JOIN`s.
- **Read-Only Safety by Design:**
  - URI validation and optional private-network SSRF protection (`UriSafetyValidator`).
  - Single-statement enforcement and write-keyword detection (`SqlExecutionService`).
  - Read queries run inside `READ ONLY` transactions; write queries (`INSERT`, `UPDATE`, `DELETE`, DDL) are blocked with an estimated row-impact warning card so you can review and run them manually.
- **Interactive Chat Workspace:** `@table` and `/command` autocomplete, thinking trace, formatted SQL blocks with one-click copy, sortable/clean result tables, and automatic Chart.js visualizations.
- **Persistent Sample DB Embeddings:** Sample database schema embeddings are cached permanently in `pgvector` to avoid redundant embedding calls, while user session embeddings are cleaned up on disconnect or TTL expiration.

## Project Structure

```text
QuerySmith/
├── backend/
│   └── QuerySmith.Api/
│       ├── Configuration/      # Strongly typed options (QuerySmithOptions)
│       ├── Controllers/        # ConnectionController, ChatController
│       ├── Models/             # Request/response DTOs
│       ├── Security/           # UriSafetyValidator
│       └── Services/           # Schema extraction, pgvector, Gemini embeddings, Groq LLM, SQL execution
├── frontend/
│   ├── public/                 # Static assets (logo.svg, pg.png, preview image)
│   └── src/app/
│       ├── components/         # Lightfall, TiltedCard, PromptBar, ThoughtLine, ResultTable, ResultChart, WriteWarningCard
│       ├── core/               # ApiService, SessionService, models, MarkdownPipe
│       └── pages/              # LandingComponent, ChatComponent
└── .env.example                # Environment variable template
```

## Getting Started

### Prerequisites

- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)
- [Node.js](https://nodejs.org/) (v20+) & npm
- A PostgreSQL instance with the `pgvector` extension enabled (for schema embeddings)
- API keys for **Groq** and **Google Gemini**

### 1. Configure Environment Variables

Copy `.env.example` to `.env` in the repository root and fill in your credentials:

```bash
cp .env.example .env
```

Key variables:
- `QuerySmith__Llm__GroqApiKey` — Groq API key (`openai/gpt-oss-120b`)
- `QuerySmith__GeminiEmbedding__ApiKey` — Gemini API key (`gemini-embedding-001`)
- `QuerySmith__VectorStore__ConnectionString` — PostgreSQL + `pgvector` connection string
- `QuerySmith__SampleDatabase__ConnectionString` — Optional sample PostgreSQL URI (`public` schema)

### 2. Run the Backend

```bash
dotnet run --project backend/QuerySmith.Api
```

- API runs on `http://localhost:5195` (or `https://localhost:7283`).
- Swagger UI is available at `http://localhost:5195/swagger` in Development.

### 3. Run the Frontend

```bash
cd frontend
npm install
npm start
```

- App runs on `http://localhost:4200`.

### Production Build

```bash
cd frontend
npm run build -- --configuration production
```

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/connections/discover-schemas` | Validate URI and list available schemas |
| `POST` | `/api/connections/connect` | Index selected schemas into `pgvector` and create a session |
| `POST` | `/api/connections/connect-sample` | Connect to the configured sample database |
| `DELETE` | `/api/connections/{sessionId}` | Disconnect session and delete session embeddings |
| `POST` | `/api/connections/{sessionId}/disconnect` | Beacon-friendly disconnect endpoint |
| `POST` | `/api/chat/query` | Retrieve relevant schemas, generate SQL, and execute read-only queries |
