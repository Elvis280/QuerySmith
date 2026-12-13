using QuerySmith.Api.Models;

namespace QuerySmith.Api.Services.Interfaces;

public interface ILlmQueryService
{
    Task<LlmSqlResult> GenerateSqlAsync(
        string userQuestion,
        IReadOnlyList<string> relevantSchemas,
        IReadOnlyList<string> allTableNames,
        string? tableMatchNote,
        IReadOnlyList<ChatTurn> history,
        CancellationToken cancellationToken = default);
}
