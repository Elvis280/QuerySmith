using QuerySmith.Api.Services.Interfaces;

namespace QuerySmith.Api.Services;

public sealed class PgVectorCleanupHostedService : BackgroundService
{
    private readonly IVectorSchemaService _vectorService;
    private readonly ILogger<PgVectorCleanupHostedService> _logger;

    public PgVectorCleanupHostedService(
        IVectorSchemaService vectorService,
        ILogger<PgVectorCleanupHostedService> logger)
    {
        _vectorService = vectorService;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Sweep expired embeddings on startup (handles API restarts) and periodically thereafter
        await SweepOnceAsync(stoppingToken);

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        while (!stoppingToken.IsCancellationRequested && await timer.WaitForNextTickAsync(stoppingToken))
        {
            await SweepOnceAsync(stoppingToken);
        }
    }

    private async Task SweepOnceAsync(CancellationToken cancellationToken)
    {
        try
        {
            var deleted = await _vectorService.DeleteExpiredAsync(cancellationToken);
            if (deleted > 0)
            {
                _logger.LogInformation("Swept {Count} expired pgvector schema embedding(s).", deleted);
            }
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Expired pgvector embedding cleanup sweep failed.");
        }
    }
}
