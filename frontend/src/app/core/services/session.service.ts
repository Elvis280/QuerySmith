import { Injectable, signal } from '@angular/core';
import { ConnectResponse, TableSummary } from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class SessionService {
  readonly sessionId = signal<string | null>(null);
  readonly databaseName = signal<string | null>(null);
  readonly tables = signal<TableSummary[]>([]);
  readonly savedDatabaseId = signal<string | null>(null);

  setSession(res: ConnectResponse): void {
    this.sessionId.set(res.sessionId);
    this.databaseName.set(res.databaseName);
    this.tables.set(res.tables);
    this.savedDatabaseId.set(res.savedDatabaseId ?? null);
  }

  clearSession(): void {
    this.sessionId.set(null);
    this.databaseName.set(null);
    this.tables.set([]);
    this.savedDatabaseId.set(null);
  }
}
