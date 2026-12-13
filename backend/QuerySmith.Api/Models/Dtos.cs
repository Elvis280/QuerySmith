namespace QuerySmith.Api.Models;

public sealed record DiscoverSchemasRequest(string DatabaseUri);

public sealed record SchemaInfoDto(
    string Name,
    int TableCount,
    bool IsSystemOrPlatform,
    bool SelectedByDefault,
    string? CategoryReason
);

public sealed record DiscoverSchemasResponse(
    string DatabaseName,
    IReadOnlyList<SchemaInfoDto> Schemas
);

public sealed record ConnectRequest(
    string DatabaseUri,
    string? SessionId = null,
    IReadOnlyList<string>? SelectedSchemas = null
);

public sealed record ConnectSampleRequest(
    string? SessionId = null
);

public sealed record ConnectResponse(
    string SessionId,
    string DatabaseName,
    int IndexedTablesCount,
    IReadOnlyList<TableSummaryDto> Tables
);

public sealed record TableSummaryDto(
    string SchemaName,
    string TableName,
    long EstimatedRows,
    IReadOnlyList<ColumnSummaryDto> Columns,
    string SchemaText
);

public sealed record ColumnSummaryDto(
    string Name,
    string DataType,
    bool IsNullable,
    bool IsPrimaryKey,
    string? ForeignKeyTarget
);

public sealed record ChatQueryRequest(string SessionId, string Message);

public sealed record ChartRecommendationDto(
    bool Recommended,
    string Type,
    string? XKey,
    string? YKey
);

public sealed record ChatQueryResponse(
    bool IsWrite,
    string Sql,
    string Explanation,
    IReadOnlyList<string>? Columns,
    IReadOnlyList<Dictionary<string, object?>>? Rows,
    bool Truncated,
    ChartRecommendationDto? Chart,
    long? EstimatedRowsAffected,
    string? Warning
);

public sealed class LlmSqlResult
{
    public string Sql { get; set; } = string.Empty;
    public string Operation { get; set; } = "READ";
    public string Explanation { get; set; } = string.Empty;
    public ChartRecommendationDto? Chart { get; set; }
}
