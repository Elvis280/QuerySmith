import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SessionService } from '../../core/services/session.service';
import {
  ChatMessage,
  ChatQueryResponse,
  ConnectResponse,
  SavedDatabase,
  SchemaInfo
} from '../../core/models/api.models';
import { WriteWarningCardComponent } from '../../components/write-warning-card/write-warning-card';
import { PromptBarComponent, PromptBarSendEvent, PromptBarSource } from '../../components/prompt-bar/prompt-bar';
import { ThoughtLineComponent } from '../../components/thought-line/thought-line';
import { MarkdownPipe } from '../../core/pipes/markdown.pipe';
import { ChatSidebarComponent } from './components/chat-sidebar/chat-sidebar';
import { ChatMessageComponent } from './components/chat-message/chat-message';
import { ProfilePanelComponent } from './components/profile-panel/profile-panel';
import { DatabaseDialogComponent } from './components/database-dialog/database-dialog';
import { QueryResultsComponent } from './components/query-results/query-results';

interface HistoryEntry {
  id: string;
  question: string;
  answer: string;
  response?: ChatQueryResponse;
  timestamp: string;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    WriteWarningCardComponent,
    PromptBarComponent,
    ThoughtLineComponent,
    MarkdownPipe,
    ChatSidebarComponent,
    ChatMessageComponent,
    ProfilePanelComponent,
    DatabaseDialogComponent,
    QueryResultsComponent
  ],
  templateUrl: './chat.html',
  styleUrl: './chat.scss'
})
export class ChatComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  readonly messagesContainer = viewChild<ElementRef<HTMLDivElement>>('messagesContainer');

  readonly sidebarOpen = signal(true);
  readonly mobileNavOpen = signal(false);
  readonly activeTab = signal<'chat' | 'schemas' | 'history' | 'profile'>('chat');
  readonly savedDatabases = signal<SavedDatabase[]>([]);
  readonly loadingSaved = signal(false);
  readonly connectingDbId = signal<string | null>(null);
  readonly deletingDbId = signal<string | null>(null);
  readonly profileError = signal<string | null>(null);

  readonly showEditProfileModal = signal(false);
  readonly editProfileLoading = signal(false);
  readonly editProfileError = signal<string | null>(null);
  editProfileName = '';
  editProfileAvatarUrl = '';

  readonly showAddModal = signal(false);
  readonly addStep = signal<'uri' | 'schemas'>('uri');
  readonly addModalLoading = signal(false);
  readonly addModalError = signal<string | null>(null);
  readonly discoveredDbName = signal('');
  readonly discoveredSchemas = signal<SchemaInfo[]>([]);
  readonly selectedNewSchemas = signal<Set<string>>(new Set());
  newDbUri = '';

  readonly messages = signal<ChatMessage[]>([]);
  readonly sending = signal(false);
  readonly viewModes = signal<Record<string, 'table' | 'chart'>>({});
  readonly thoughtMeta = signal<Record<string, { seconds: number; steps: string[] }>>({});
  readonly copiedSqlId = signal<string | null>(null);
  readonly showWelcome = signal(true);
  readonly welcomeLeaving = signal(false);
  private activeSub?: Subscription;
  private welcomeTimer?: ReturnType<typeof setTimeout>;
  readonly dbHistory = signal<HistoryEntry[]>([]);
  readonly selectedHistoryId = signal<string | null>(null);

  readonly tableSources = computed<PromptBarSource[]>(() =>
    this.session.tables().map((t) => ({
      key: `${t.schemaName}.${t.tableName}`,
      name: t.tableName,
      description: `${t.schemaName} · ~${t.estimatedRows} rows`
    }))
  );

  readonly suggestedPrompts = computed<string[]>(() => {
    const tables = this.session.tables();
    if (tables.length === 0) return [];

    const sorted = [...tables].sort((a, b) => b.estimatedRows - a.estimatedRows);
    const primary = sorted[0];
    const prompts: string[] = [];

    const chartTable =
      sorted.find((t) => t.columns.some((c) => /char|text/i.test(c.dataType))) ?? primary;

    const textCol =
      chartTable.columns.find((c) => /char|text/i.test(c.dataType) && !/id$|email|password|token/i.test(c.name)) ??
      chartTable.columns.find((c) => /char|text/i.test(c.dataType));

    const numCol = chartTable.columns.find(
      (c) => /int|numeric|decimal|real|double|float|money/i.test(c.dataType) && !c.isPrimaryKey && !/id$/i.test(c.name)
    );

    if (textCol && numCol) {
      prompts.push(`Show total ${numCol.name} by ${textCol.name} from ${chartTable.tableName} as a bar chart`);
    } else if (textCol) {
      prompts.push(`Count ${chartTable.tableName} grouped by ${textCol.name} as a bar chart`);
    }

    prompts.push(`Show the top 10 rows from ${primary.tableName}`);

    const dateTable = sorted.find((t) => t.columns.some((c) => /date|time/i.test(c.dataType)));
    const fkTable = sorted.find((t) => t.columns.some((c) => c.foreignKeyTarget !== null));

    if (dateTable) {
      const dateCol = dateTable.columns.find((c) => /date|time/i.test(c.dataType))!;
      prompts.push(`Show ${dateTable.tableName} count grouped by ${dateCol.name}`);
    } else if (fkTable) {
      const fkCol = fkTable.columns.find((c) => c.foreignKeyTarget !== null)!;
      const targetTable = fkCol.foreignKeyTarget!.split('(')[0];
      prompts.push(`Join ${fkTable.tableName} with ${targetTable} and show the top 10 records`);
    }

    const guardCol = primary.columns[0]?.name ?? 'id';
    prompts.push(`Delete rows from ${primary.tableName} where ${guardCol} IS NULL`);

    return prompts;
  });

  constructor() {
    effect(() => {
      this.messages();
      this.sending();
      queueMicrotask(() => {
        const el = this.messagesContainer()?.nativeElement;
        if (el) {
          el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        }
      });
    });
  }

  ngOnInit(): void {
    if (!this.session.sessionId()) {
      if (this.auth.isAuthenticated()) {
        this.activeTab.set('profile');
        this.loadSavedDatabases();
      } else {
        this.router.navigate(['/login']);
      }
      return;
    }

    if (this.auth.isAuthenticated()) {
      this.loadSavedDatabases();
    }
    this.loadDbHistory();
  }

  toggleHistoryItem(id: string): void {
    this.selectedHistoryId.update((curr) => (curr === id ? null : id));
  }

  clearDbHistory(): void {
    this.dbHistory.set([]);
    this.selectedHistoryId.set(null);
    try {
      localStorage.removeItem(this.historyStorageKey());
    } catch {
      // Ignore storage errors
    }
  }

  private clearAllUserHistory(): void {
    const prefix = `querysmith_history::${this.auth.user()?.id || 'guest'}::`;
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith(prefix)) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors
    }
    this.dbHistory.set([]);
    this.selectedHistoryId.set(null);
  }

  private historyStorageKey(): string {
    const userKey = this.auth.user()?.id || 'guest';
    const dbKey = this.session.savedDatabaseId() || this.session.databaseName() || 'default';
    return `querysmith_history::${userKey}::${dbKey}`;
  }

  private loadDbHistory(): void {
    this.selectedHistoryId.set(null);
    try {
      const raw = localStorage.getItem(this.historyStorageKey());
      this.dbHistory.set(raw ? (JSON.parse(raw) as HistoryEntry[]) : []);
    } catch {
      this.dbHistory.set([]);
    }
  }

  private saveHistoryEntry(entry: HistoryEntry): void {
    this.dbHistory.update((list) => {
      const next = [entry, ...list].slice(0, 30);
      try {
        localStorage.setItem(this.historyStorageKey(), JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }

  openProfileTab(): void {
    this.activeTab.set('profile');
    if (this.auth.isAuthenticated()) {
      this.loadSavedDatabases();
    }
    this.loadDbHistory();
  }

  loadSavedDatabases(): void {
    this.loadingSaved.set(true);
    this.profileError.set(null);
    this.api.getSavedDatabases().subscribe({
      next: (items) => {
        this.savedDatabases.set(items);
        this.loadingSaved.set(false);
      },
      error: (err) => {
        this.loadingSaved.set(false);
        if (err?.status === 401) {
          this.auth.logout();
          this.router.navigate(['/login']);
          return;
        }
        this.profileError.set(err?.error?.error ?? 'Failed to load saved databases.');
      }
    });
  }

  connectSavedDb(db: SavedDatabase): void {
    if (this.connectingDbId()) return;
    this.connectingDbId.set(db.id);
    this.switchConnectedDb(
      this.api.connectSavedDatabase(db.id, this.session.sessionId() ?? undefined),
      `Failed to connect to ${db.databaseName}.`
    );
  }

  deleteSavedDb(db: SavedDatabase): void {
    if (this.deletingDbId()) return;
    this.deletingDbId.set(db.id);
    this.profileError.set(null);
    this.api.deleteSavedDatabase(db.id).subscribe({
      next: () => {
        this.savedDatabases.update((items) => items.filter((i) => i.id !== db.id));
        this.deletingDbId.set(null);
        if (this.session.savedDatabaseId() === db.id) {
          this.disconnect();
        }
      },
      error: (err) => {
        this.deletingDbId.set(null);
        this.profileError.set(err?.error?.error ?? 'Failed to remove saved database.');
      }
    });
  }

  deleteConnectedDb(): void {
    const savedId = this.session.savedDatabaseId();
    if (!savedId || this.deletingDbId()) return;
    this.deletingDbId.set(savedId);
    this.profileError.set(null);
    this.api.deleteSavedDatabase(savedId).subscribe({
      next: () => {
        this.savedDatabases.update((items) => items.filter((i) => i.id !== savedId));
        this.deletingDbId.set(null);
        this.disconnect();
      },
      error: (err) => {
        this.deletingDbId.set(null);
        this.profileError.set(err?.error?.error ?? 'Failed to delete connected database.');
      }
    });
  }

  openEditProfileModal(): void {
    this.editProfileName = this.auth.user()?.name ?? '';
    this.editProfileAvatarUrl = this.auth.user()?.avatarUrl ?? '';
    this.editProfileError.set(null);
    this.showEditProfileModal.set(true);
  }

  closeEditProfileModal(): void {
    if (!this.editProfileLoading()) {
      this.showEditProfileModal.set(false);
    }
  }

  saveProfile(): void {
    const trimmed = this.editProfileName.trim();
    if (!trimmed || this.editProfileLoading()) return;
    this.editProfileLoading.set(true);
    this.editProfileError.set(null);

    this.api.updateProfile(trimmed, this.editProfileAvatarUrl.trim() || null).subscribe({
      next: (res) => {
        this.auth.setAuth(res);
        this.editProfileLoading.set(false);
        this.showEditProfileModal.set(false);
      },
      error: (err) => {
        this.editProfileLoading.set(false);
        this.editProfileError.set(err?.error?.error ?? 'Failed to update profile.');
      }
    });
  }

  openAddModal(): void {
    this.newDbUri = '';
    this.addModalError.set(null);
    this.addStep.set('uri');
    this.showAddModal.set(true);
  }

  closeAddModal(): void {
    if (!this.addModalLoading()) {
      this.showAddModal.set(false);
    }
  }

  discoverNewDb(): void {
    if (!this.newDbUri.trim() || this.addModalLoading()) return;
    this.addModalLoading.set(true);
    this.addModalError.set(null);

    this.api.discoverSchemas(this.newDbUri.trim()).subscribe({
      next: (res) => {
        this.discoveredDbName.set(res.databaseName);
        this.discoveredSchemas.set(res.schemas);
        this.selectedNewSchemas.set(
          new Set(res.schemas.filter((s) => s.selectedByDefault).map((s) => s.name))
        );
        this.addModalLoading.set(false);
        this.addStep.set('schemas');
      },
      error: (err) => {
        this.addModalLoading.set(false);
        this.addModalError.set(err?.error?.error ?? 'Failed to discover schemas.');
      }
    });
  }

  toggleNewSchema(name: string): void {
    this.selectedNewSchemas.update((curr) => {
      const next = new Set(curr);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  connectNewDb(): void {
    if (!this.newDbUri.trim() || this.selectedNewSchemas().size === 0 || this.addModalLoading()) return;
    this.addModalLoading.set(true);
    this.addModalError.set(null);

    this.api.connectDatabase(this.newDbUri.trim(), Array.from(this.selectedNewSchemas())).subscribe({
      next: (res) => {
        this.applyNewSession(res);
        this.addModalLoading.set(false);
        this.showAddModal.set(false);
        this.loadSavedDatabases();
      },
      error: (err) => {
        this.addModalLoading.set(false);
        this.addModalError.set(err?.error?.error ?? 'Failed to connect and save database.');
      }
    });
  }

  goToLogin(): void {
    this.router.navigate(['/login']);
  }

  signOut(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnect(id).subscribe({ error: () => {} });
    }
    this.clearAllUserHistory();
    this.auth.logout();
    this.session.clearSession();
    this.router.navigate(['/login']);
  }

  private switchConnectedDb(request$: Observable<ConnectResponse>, fallbackError: string): void {
    this.profileError.set(null);
    request$.subscribe({
      next: (res) => {
        this.applyNewSession(res);
        this.connectingDbId.set(null);
        this.loadSavedDatabases();
      },
      error: (err) => {
        this.connectingDbId.set(null);
        this.profileError.set(err?.error?.error ?? fallbackError);
      }
    });
  }

  private applyNewSession(res: ConnectResponse): void {
    this.stopQuery();
    this.session.setSession(res);
    this.messages.set([]);
    this.viewModes.set({});
    this.thoughtMeta.set({});
    this.showWelcome.set(true);
    this.welcomeLeaving.set(false);
    this.activeTab.set('chat');
    this.loadDbHistory();
  }

  ngOnDestroy(): void {
    this.activeSub?.unsubscribe();
    if (this.welcomeTimer) clearTimeout(this.welcomeTimer);
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnectBeacon(id);
    }
  }

  usePrompt(text: string): void {
    this.activeTab.set('chat');
    this.send(text);
  }

  onPromptSend(event: PromptBarSendEvent): void {
    this.activeTab.set('chat');
    this.send(event.text);
  }

  stopQuery(): void {
    this.activeSub?.unsubscribe();
    this.activeSub = undefined;
    this.sending.set(false);
  }

  async copySql(id: string, sql: string): Promise<void> {
    if (!sql) return;
    await navigator.clipboard.writeText(sql);
    this.copiedSqlId.set(id);
    setTimeout(() => {
      if (this.copiedSqlId() === id) {
        this.copiedSqlId.set(null);
      }
    }, 1800);
  }

  highlightSql(sql: string): SafeHtml {
    const escaped = sql
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const highlighted = escaped.replace(
      /(--[^\n]*)|('(?:[^']|'')*')|\b(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET|AS|AND|OR|NOT|IN|IS|NULL|TRUE|FALSE|WITH|DISTINCT|CASE|WHEN|THEN|ELSE|END|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|ALTER|DROP|RETURNING|ASC|DESC|COUNT|SUM|AVG|MIN|MAX)\b|\b(\d+(?:\.\d+)?)\b/gi,
      (match, cmt, str, kw, num) => {
        if (cmt) return `<span class="sql-cmt">${cmt}</span>`;
        if (str) return `<span class="sql-str">${str}</span>`;
        if (kw) return `<span class="sql-kw">${kw.toUpperCase()}</span>`;
        if (num) return `<span class="sql-num">${num}</span>`;
        return match;
      }
    );

    return this.sanitizer.bypassSecurityTrustHtml(highlighted);
  }

  exportCsv(columns: string[], rows: Record<string, unknown>[]): void {
    const escape = (val: unknown) => {
      const s = val === null || val === undefined ? '' : String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      columns.map(escape).join(','),
      ...rows.map((r) => columns.map((c) => escape(r[c])).join(','))
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.session.databaseName() || 'querysmith'}-results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  getThoughtMeta(id: string): { seconds: number; steps: string[] } | undefined {
    return this.thoughtMeta()[id];
  }

  getViewMode(id: string): 'table' | 'chart' {
    return this.viewModes()[id] ?? 'table';
  }

  setViewMode(id: string, mode: 'table' | 'chart'): void {
    this.viewModes.update((curr) => ({ ...curr, [id]: mode }));
  }

  send(rawMessage: string): void {
    const sessionId = this.session.sessionId();
    const message = rawMessage.trim();
    if (!sessionId || !message || this.sending()) return;

    if (this.showWelcome() && !this.welcomeLeaving()) {
      this.welcomeLeaving.set(true);
      this.welcomeTimer = setTimeout(() => {
        this.showWelcome.set(false);
        this.welcomeLeaving.set(false);
      }, 360);
    }

    this.messages.update((list) => [
      ...list,
      { id: crypto.randomUUID(), role: 'user', text: message, timestamp: new Date() }
    ]);

    this.sending.set(true);
    const startedAt = performance.now();

    this.activeSub?.unsubscribe();
    this.activeSub = this.api.sendQuery(sessionId, message).subscribe({
      next: (res) => {
        const elapsedSeconds = Math.max(0.1, (performance.now() - startedAt) / 1000);
        const msgId = crypto.randomUUID();
        let explanation = res.explanation ?? '';
        let normalizedRes = res;

        const sqlBlockRegex = /```(?:sql|postgresql|postgres)?\s*\r?\n([\s\S]*?)```/gi;
        if (!res.sql && explanation) {
          const firstMatch = sqlBlockRegex.exec(explanation);
          if (firstMatch) {
            normalizedRes = { ...res, sql: firstMatch[1].trim() };
          }
        }
        if (normalizedRes.sql && explanation) {
          explanation = explanation
            .replace(sqlBlockRegex, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        }

        const completedSteps = ['Retrieved relevant schemas'];
        if (normalizedRes.sql) completedSteps.push('Generated SQL');
        if (normalizedRes.isWrite) {
          completedSteps.push('Blocked write query for safety review');
        } else if (normalizedRes.rows !== null) {
          completedSteps.push(`Executed read-only query (${normalizedRes.rows.length} rows)`);
        }

        this.thoughtMeta.update((curr) => ({
          ...curr,
          [msgId]: { seconds: elapsedSeconds, steps: completedSteps }
        }));
        if (!normalizedRes.isWrite && normalizedRes.chart?.recommended && (normalizedRes.columns?.length ?? 0) >= 2) {
          this.setViewMode(msgId, 'chart');
        }
        this.messages.update((list) => [
          ...list,
          { id: msgId, role: 'assistant', text: explanation, response: normalizedRes, timestamp: new Date() }
        ]);
        this.saveHistoryEntry({
          id: msgId,
          question: rawMessage.trim(),
          answer: explanation,
          response: normalizedRes,
          timestamp: new Date().toISOString()
        });
        this.sending.set(false);
      },
      error: (err) => {
        this.messages.update((list) => [
          ...list,
          {
            id: crypto.randomUUID(),
            role: 'error',
            text: err?.error?.error ?? 'Failed to execute query.',
            timestamp: new Date()
          }
        ]);
        this.sending.set(false);
      }
    });
  }

  formatSql(sql: string): string {
    const raw = (sql ?? '').trim();
    if (!raw || raw.includes('\n')) return raw;

    return raw
      .split(/('(?:[^']|'')*')/g)
      .map((part, idx) =>
        idx % 2 === 1
          ? part
          : part
              .replace(/\s+(FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|OFFSET|SET|VALUES|RETURNING)\b/gi, '\n$1')
              .replace(/\s+((?:LEFT|RIGHT|FULL|INNER|CROSS|OUTER)?\s*JOIN)\b/gi, '\n$1')
              .replace(/\s+(ON|AND|OR)\b/gi, '\n  $1')
      )
      .join('')
      .trim();
  }

  disconnect(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnect(id).subscribe({ error: () => {} });
    }
    this.session.clearSession();
    if (this.auth.isAuthenticated()) {
      this.messages.set([]);
      this.showWelcome.set(true);
      this.activeTab.set('profile');
    } else {
      this.router.navigate(['/']);
    }
  }
}
