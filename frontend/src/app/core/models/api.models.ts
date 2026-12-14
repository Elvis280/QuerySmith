export interface SchemaInfo {
  name: string;
  tableCount: number;
  isSystemOrPlatform: boolean;
  selectedByDefault: boolean;
  categoryReason: string | null;
}

export interface DiscoverSchemasResponse {
  databaseName: string;
  schemas: SchemaInfo[];
}

export interface ColumnSummary {
  name: string;
  dataType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  foreignKeyTarget: string | null;
}

export interface TableSummary {
  schemaName: string;
  tableName: string;
  estimatedRows: number;
  columns: ColumnSummary[];
  schemaText: string;
}

export interface ConnectResponse {
  sessionId: string;
  databaseName: string;
  indexedTablesCount: number;
  tables: TableSummary[];
  savedDatabaseId?: string | null;
}

export interface ChartRecommendation {
  recommended: boolean;
  type: 'bar' | 'line' | 'pie' | 'none';
  xKey: string | null;
  yKey: string | null;
}

export interface ChatQueryResponse {
  isWrite: boolean;
  sql: string;
  explanation: string;
  columns: string[] | null;
  rows: Record<string, unknown>[] | null;
  truncated: boolean;
  chart: ChartRecommendation | null;
  estimatedRowsAffected: number | null;
  warning: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  response?: ChatQueryResponse;
  timestamp: Date;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  isTestUser: boolean;
  createdAt: string;
  avatarUrl?: string | null;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface SavedDatabase {
  id: string;
  databaseId: string;
  databaseName: string;
  maskedUri: string;
  selectedSchemas: string[];
  isSample: boolean;
  hasCachedEmbeddings: boolean;
  lastConnectedAt: string;
}
