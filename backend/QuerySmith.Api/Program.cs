using QuerySmith.Api.Configuration;
using QuerySmith.Api.Services;
using QuerySmith.Api.Services.Interfaces;
using Serilog;

LoadDotEnv();

var builder = WebApplication.CreateBuilder(args);

var logsDir = Path.Combine(builder.Environment.ContentRootPath, "logs");
var canWriteLogs = false;
try
{
    Directory.CreateDirectory(logsDir);
    canWriteLogs = true;
}
catch
{
    // Shared IIS hosts may restrict write access outside App_Data; fall back to console logging.
}

var logPath = Path.Combine(logsDir, "querysmith-.log");
builder.Host.UseSerilog((context, services, configuration) =>
{
    configuration
        .ReadFrom.Configuration(context.Configuration)
        .MinimumLevel.Information()
        .MinimumLevel.Override("Microsoft.AspNetCore", Serilog.Events.LogEventLevel.Warning)
        .MinimumLevel.Override("Microsoft.Hosting.Lifetime", Serilog.Events.LogEventLevel.Information)
        .MinimumLevel.Override("System.Net.Http.HttpClient", Serilog.Events.LogEventLevel.Warning)
        .Enrich.FromLogContext()
        .WriteTo.Console();

    if (canWriteLogs)
    {
        configuration.WriteTo.File(
            logPath,
            rollingInterval: RollingInterval.Day,
            retainedFileCountLimit: 14,
            shared: true);
    }
});

builder.Services.Configure<QuerySmithOptions>(
    builder.Configuration.GetSection(QuerySmithOptions.SectionName));

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddMemoryCache();
builder.Services.AddDataProtection();

var allowedOrigins = builder.Configuration
    .GetSection("QuerySmith:Cors:AllowedOrigins")
    .Get<string[]>() ?? ["http://localhost:4200"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddHttpClient<IEmbeddingService, GeminiEmbeddingService>();
builder.Services.AddHttpClient<ILlmQueryService, LlmQueryService>();

builder.Services.AddSingleton<SessionStoreService>();
builder.Services.AddSingleton<UserStoreService>();
builder.Services.AddSingleton<IVectorSchemaService, PgVectorSchemaService>();
builder.Services.AddHostedService<PgVectorCleanupHostedService>();
builder.Services.AddScoped<PostgresSchemaService>();
builder.Services.AddScoped<SqlExecutionService>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseSerilogRequestLogging();
app.UseCors("FrontendPolicy");
app.UseAuthorization();
app.MapControllers();

app.Run();

static void LoadDotEnv()
{
    string? envFile = null;
    foreach (var startDir in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory })
    {
        var dir = new DirectoryInfo(startDir);
        while (dir is not null)
        {
            try
            {
                var candidate = Path.Combine(dir.FullName, ".env");
                if (File.Exists(candidate))
                {
                    envFile = candidate;
                    break;
                }
                dir = dir.Parent;
            }
            catch
            {
                break;
            }
        }
        if (envFile is not null) break;
    }

    if (envFile is null) return;

    foreach (var rawLine in File.ReadAllLines(envFile))
    {
        var line = rawLine.Trim();
        if (string.IsNullOrEmpty(line) || line.StartsWith('#')) continue;

        var idx = line.IndexOf('=');
        if (idx <= 0) continue;

        var key = line[..idx].Trim();
        var value = line[(idx + 1)..].Trim().Trim('"');
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
        {
            Environment.SetEnvironmentVariable(key, value);
        }
    }
}
