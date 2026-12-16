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
- **Read-Only Safety & Security by Design:**
  - URI validation, private-network SSRF protection (disabled by default in production), and DNS-rebinding IP pinning (`UriSafetyValidator`).
  - Per-user session ownership enforcement, IP-based rate limiting on auth/connection/query endpoints, and persistent Data Protection keys in PostgreSQL.
  - Single-statement enforcement and write-keyword detection (`SqlExecutionService`).
  - Read queries run inside `READ ONLY` transactions; write queries (`INSERT`, `UPDATE`, `DELETE`, DDL) are blocked with an estimated row-impact warning card (returning `null` when unavailable) so you can review and run them manually.
- **Accounts & Saved Workspaces:** Register/sign in (or continue as the built-in Test User) to store encrypted PostgreSQL URIs and reuse cached `pgvector` schema embeddings across sessions, plus edit your profile name and avatar.
- **Interactive Chat Workspace:** `@table` and `/command` autocomplete, Query Execution Summary, formatted SQL blocks with one-click copy, CSV export, Chart.js visualizations, and local per-database query history (explicitly cleared on sign out or via Clear History).
- **Persistent Embeddings:** Sample and saved database schema embeddings are cached in `pgvector` to avoid redundant embedding calls, while temporary session embeddings are cleaned up on disconnect or TTL expiration.

## Project Structure

```text
QuerySmith/
├── backend/
│   └── QuerySmith.Api/
│       ├── Configuration/      # Strongly typed options (QuerySmithOptions)
│       ├── Controllers/        # AuthController, ConnectionController, ChatController
│       ├── Models/             # Request/response DTOs
│       ├── Security/           # UriSafetyValidator, PostgresDataProtectionXmlRepository
│       └── Services/           # Schema extraction, pgvector, Gemini embeddings, Groq LLM, SQL execution
├── frontend/
│   ├── public/                 # Static WebP assets (logo.webp, pg.webp, login-bg.webp, image.webp)
│   └── src/app/
│       ├── components/         # Lightfall, TiltedCard, PromptBar, ThoughtLine, ResultTable, ResultChart, WriteWarningCard
│       ├── core/               # ApiService, AuthService, SessionService, models, MarkdownPipe
│       └── pages/              # LandingComponent, LoginComponent, ChatComponent (chat/components/*)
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
| `POST` | `/api/auth/register` | Create a new user account |
| `POST` | `/api/auth/login` | Sign in with email and password |
| `POST` | `/api/auth/test-user` | Sign in as the built-in Test User |
| `GET` | `/api/auth/me` | Fetch the current authenticated user profile |
| `PUT` | `/api/auth/profile` | Update display name and avatar |
| `POST` | `/api/connections/discover-schemas` | Validate URI and list available schemas |
| `POST` | `/api/connections/connect` | Index selected schemas into `pgvector` and create a session |
| `POST` | `/api/connections/connect-sample` | Connect to the configured sample database |
| `GET` | `/api/connections/saved` | List saved database connections for the current user |
| `POST` | `/api/connections/saved/{savedId}/connect` | Reconnect to a saved database using cached embeddings |
| `DELETE` | `/api/connections/saved/{savedId}` | Delete a saved database and its embeddings |
| `DELETE` | `/api/connections/{sessionId}` | Disconnect session and delete temporary session embeddings |
| `POST` | `/api/connections/{sessionId}/disconnect` | Beacon-friendly disconnect endpoint |
| `POST` | `/api/chat/query` | Retrieve relevant schemas, generate SQL, and execute read-only queries |
