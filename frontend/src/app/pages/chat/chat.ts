import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { SessionService } from '../../core/services/session.service';
import { ChatMessage } from '../../core/models/api.models';
import { ResultTableComponent } from '../../components/result-table/result-table';
import { ResultChartComponent } from '../../components/result-chart/result-chart';
import { WriteWarningCardComponent } from '../../components/write-warning-card/write-warning-card';
import { MarkdownPipe } from '../../core/pipes/markdown.pipe';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [FormsModule, ResultTableComponent, ResultChartComponent, WriteWarningCardComponent, MarkdownPipe],
  template: `
    <div class="chat-layout">
      <aside class="sidebar">
        <div class="sidebar-header">
          <div class="brand">Query<span>Smith</span></div>
          <div class="db-badge" title="Connected Database">
            {{ session.databaseName() }}
          </div>
        </div>

        <div class="sidebar-section-title">
          Indexed Tables ({{ session.tables().length }})
        </div>

        <div class="tables-list">
          @for (table of session.tables(); track table.schemaName + '.' + table.tableName) {
            <details class="table-item">
              <summary>
                <span class="table-name">{{ table.schemaName }}.{{ table.tableName }}</span>
                <span class="row-count">~{{ table.estimatedRows }}</span>
              </summary>
              <ul class="col-list">
                @for (col of table.columns; track col.name) {
                  <li>
                    <span class="col-name">{{ col.name }}</span>
                    <span class="col-type">{{ col.dataType }}</span>
                  </li>
                }
              </ul>
            </details>
          }
        </div>

        <button class="disconnect-btn" (click)="disconnect()">Disconnect</button>
      </aside>

      <section class="chat-main">
        <div class="messages-area">
          @if (messages().length === 0) {
            <div class="welcome-box">
              <h2>Ask anything about <span>{{ session.databaseName() }}</span></h2>
              <p>Try one of these prompts:</p>
              <div class="suggestions">
                @for (suggestion of suggestedPrompts(); track suggestion) {
                  <button (click)="usePrompt(suggestion)">{{ suggestion }}</button>
                }
              </div>
            </div>
          }

          @for (msg of messages(); track msg.id) {
            <div class="message" [class.user]="msg.role === 'user'" [class.error]="msg.role === 'error'">
              <div class="bubble">
                @if (msg.role === 'assistant') {
                  <div class="markdown-body" [innerHTML]="msg.text | markdown"></div>
                } @else {
                  <p class="msg-text">{{ msg.text }}</p>
                }

                @if (msg.response; as res) {
                  @if (res.isWrite) {
                    <app-write-warning-card
                      [sql]="res.sql"
                      [estimatedRows]="res.estimatedRowsAffected"
                      [warning]="res.warning ?? ''"
                    />
                  } @else if (res.sql || (res.rows && res.rows.length > 0)) {
                    <div class="result-toolbar">
                      <div class="tabs">
                        <button
                          [class.active]="getViewMode(msg.id) === 'table'"
                          (click)="setViewMode(msg.id, 'table')">
                          Table ({{ res.rows?.length ?? 0 }})
                        </button>
                        @if (res.chart?.recommended && (res.columns?.length ?? 0) >= 2) {
                          <button
                            [class.active]="getViewMode(msg.id) === 'chart'"
                            (click)="setViewMode(msg.id, 'chart')">
                            Chart
                          </button>
                        }
                        <button
                          [class.active]="getViewMode(msg.id) === 'sql'"
                          (click)="setViewMode(msg.id, 'sql')">
                          SQL
                        </button>
                      </div>
                    </div>

                    @if (getViewMode(msg.id) === 'table') {
                      <app-result-table
                        [columns]="res.columns ?? []"
                        [rows]="res.rows ?? []"
                        [truncated]="res.truncated"
                      />
                    } @else if (getViewMode(msg.id) === 'chart') {
                      <app-result-chart
                        [columns]="res.columns ?? []"
                        [rows]="res.rows ?? []"
                        [chart]="res.chart"
                      />
                    } @else {
                      <pre class="sql-preview"><code>{{ res.sql }}</code></pre>
                    }
                  }
                }
              </div>
            </div>
          }

          @if (sending()) {
            <div class="message">
              <div class="bubble thinking">Generating SQL and querying database...</div>
            </div>
          }
        </div>

        <form class="input-bar" (ngSubmit)="send()">
          <input
            type="text"
            [(ngModel)]="promptText"
            name="promptText"
            placeholder="Ask a question about your data..."
            [disabled]="sending()"
          />
          <button type="submit" [disabled]="sending() || !promptText.trim()">Send</button>
        </form>
      </section>
    </div>
  `,
  styles: [`
    .chat-layout {
      display: grid;
      grid-template-columns: 280px 1fr;
      height: 100vh;
      background: #020617;
      color: #f8fafc;
    }
    .sidebar {
      background: #0f172a;
      border-right: 1px solid #1e293b;
      display: flex;
      flex-direction: column;
      padding: 1rem;
      overflow: hidden;
    }
    .sidebar-header { margin-bottom: 1rem; }
    .brand { font-size: 1.25rem; font-weight: 800; }
    .brand span { color: #38bdf8; }
    .db-badge {
      margin-top: 0.4rem;
      font-size: 0.78rem;
      color: #34d399;
      background: rgba(52, 211, 153, 0.1);
      border: 1px solid rgba(52, 211, 153, 0.3);
      padding: 0.2rem 0.5rem;
      border-radius: 6px;
      display: inline-block;
    }
    .sidebar-section-title {
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      margin-bottom: 0.5rem;
    }
    .tables-list {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }
    .table-item {
      background: #020617;
      border: 1px solid #1e293b;
      border-radius: 8px;
      padding: 0.45rem 0.6rem;
      font-size: 0.83rem;
    }
    .table-item summary {
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      color: #e2e8f0;
    }
    .row-count { color: #64748b; font-size: 0.75rem; }
    .col-list {
      list-style: none;
      padding: 0.4rem 0 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }
    .col-list li {
      display: flex;
      justify-content: space-between;
      font-size: 0.76rem;
      color: #94a3b8;
    }
    .col-type { color: #38bdf8; }
    .disconnect-btn {
      margin-top: 0.75rem;
      background: transparent;
      border: 1px solid #334155;
      color: #cbd5e1;
      padding: 0.55rem;
      border-radius: 8px;
      cursor: pointer;
    }
    .disconnect-btn:hover { border-color: #ef4444; color: #fca5a5; }
    .chat-main {
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
    }
    .messages-area {
      flex: 1;
      overflow-y: auto;
      padding: 1.5rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .welcome-box {
      margin: auto;
      max-width: 580px;
      text-align: center;
    }
    .welcome-box h2 span { color: #38bdf8; }
    .welcome-box p { color: #94a3b8; }
    .suggestions {
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      margin-top: 1rem;
    }
    .suggestions button {
      background: #0f172a;
      border: 1px solid #1e293b;
      color: #cbd5e1;
      padding: 0.7rem 1rem;
      border-radius: 8px;
      cursor: pointer;
      text-align: left;
    }
    .suggestions button:hover { border-color: #38bdf8; color: #f8fafc; }
    .message { display: flex; }
    .message.user { justify-content: flex-end; }
    .bubble {
      max-width: 820px;
      width: fit-content;
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 0.9rem 1.1rem;
    }
    .message.user .bubble {
      background: #1e3a8a;
      border-color: #2563eb;
    }
    .message.error .bubble {
      background: rgba(239, 68, 68, 0.12);
      border-color: #ef4444;
      color: #fca5a5;
    }
    .msg-text { margin: 0; line-height: 1.55; white-space: pre-line; }
    .markdown-body { line-height: 1.6; font-size: 0.94rem; color: #e2e8f0; }
    .markdown-body :first-child { margin-top: 0; }
    .markdown-body :last-child { margin-bottom: 0; }
    .markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4 {
      color: #7dd3fc;
      margin: 0.85rem 0 0.4rem;
      font-weight: 700;
    }
    .markdown-body h3 { font-size: 1rem; }
    .markdown-body p { margin: 0.45rem 0; }
    .markdown-body ul, .markdown-body ol {
      margin: 0.4rem 0;
      padding-left: 1.35rem;
    }
    .markdown-body li { margin: 0.25rem 0; }
    .markdown-body strong { color: #f8fafc; }
    .markdown-body code {
      background: #020617;
      border: 1px solid #1e293b;
      color: #38bdf8;
      padding: 0.1rem 0.35rem;
      border-radius: 4px;
      font-size: 0.84rem;
    }
    .markdown-body pre {
      background: #020617;
      border: 1px solid #1e293b;
      border-radius: 8px;
      padding: 0.75rem;
      overflow-x: auto;
      margin: 0.6rem 0;
    }
    .markdown-body pre code {
      border: none;
      padding: 0;
      background: transparent;
    }
    .result-toolbar { margin: 0.75rem 0 0.5rem; }
    .tabs { display: flex; gap: 0.4rem; }
    .tabs button {
      background: #020617;
      border: 1px solid #334155;
      color: #94a3b8;
      padding: 0.35rem 0.75rem;
      border-radius: 6px;
      font-size: 0.8rem;
      cursor: pointer;
    }
    .tabs button.active {
      background: #38bdf8;
      color: #020617;
      border-color: #38bdf8;
      font-weight: 700;
    }
    .sql-preview {
      background: #020617;
      border: 1px solid #1e293b;
      border-radius: 8px;
      padding: 0.75rem;
      color: #38bdf8;
      overflow-x: auto;
      margin: 0;
      font-size: 0.85rem;
    }
    .thinking { color: #94a3b8; font-style: italic; }
    .input-bar {
      display: flex;
      gap: 0.75rem;
      padding: 1rem 1.5rem;
      border-top: 1px solid #1e293b;
      background: #0f172a;
    }
    .input-bar input {
      flex: 1;
      background: #020617;
      border: 1px solid #334155;
      color: #f8fafc;
      padding: 0.75rem 1rem;
      border-radius: 8px;
      font-size: 0.95rem;
    }
    .input-bar input:focus { outline: none; border-color: #38bdf8; }
    .input-bar button {
      background: #38bdf8;
      color: #020617;
      font-weight: 700;
      border: none;
      padding: 0 1.4rem;
      border-radius: 8px;
      cursor: pointer;
    }
    .input-bar button:disabled { opacity: 0.5; cursor: not-allowed; }
  `]
})
export class ChatComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly session = inject(SessionService);
  private readonly router = inject(Router);

  readonly messages = signal<ChatMessage[]>([]);
  readonly sending = signal(false);
  private readonly viewModes = signal<Record<string, 'table' | 'chart' | 'sql'>>({});
  promptText = '';

  readonly suggestedPrompts = computed<string[]>(() => {
    const tables = this.session.tables();
    if (tables.length === 0) return [];

    const sorted = [...tables].sort((a, b) => b.estimatedRows - a.estimatedRows);
    const primary = sorted[0];
    const prompts: string[] = [];

    // 1. Chart-friendly aggregation prompt using an actual text + numeric column if present
    const chartTable = sorted.find((t) =>
      t.columns.some((c) => /char|text/i.test(c.dataType))
    ) ?? primary;

    const textCol = chartTable.columns.find((c) =>
      /char|text/i.test(c.dataType) && !/id$|email|password|token/i.test(c.name)
    ) ?? chartTable.columns.find((c) => /char|text/i.test(c.dataType));

    const numCol = chartTable.columns.find((c) =>
      /int|numeric|decimal|real|double|float|money/i.test(c.dataType) && !c.isPrimaryKey && !/id$/i.test(c.name)
    );

    if (textCol && numCol) {
      prompts.push(`Show total ${numCol.name} by ${textCol.name} from ${chartTable.tableName} as a bar chart`);
    } else if (textCol) {
      prompts.push(`Count ${chartTable.tableName} grouped by ${textCol.name} as a bar chart`);
    }

    // 2. Top records / preview prompt from the primary table
    prompts.push(`Show the top 10 rows from ${primary.tableName}`);

    // 3. Date trend or FK join prompt if available
    const dateTable = sorted.find((t) =>
      t.columns.some((c) => /date|time/i.test(c.dataType))
    );
    const fkTable = sorted.find((t) =>
      t.columns.some((c) => c.foreignKeyTarget !== null)
    );

    if (dateTable) {
      const dateCol = dateTable.columns.find((c) => /date|time/i.test(c.dataType))!;
      prompts.push(`Show ${dateTable.tableName} count grouped by ${dateCol.name}`);
    } else if (fkTable) {
      const fkCol = fkTable.columns.find((c) => c.foreignKeyTarget !== null)!;
      const targetTable = fkCol.foreignKeyTarget!.split('(')[0];
      prompts.push(`Join ${fkTable.tableName} with ${targetTable} and show the top 10 records`);
    }

    // 4. Safe write-guard test tailored to an actual table in this DB
    const guardCol = primary.columns[0]?.name ?? 'id';
    prompts.push(`Delete rows from ${primary.tableName} where ${guardCol} IS NULL`);

    return prompts;
  });

  ngOnInit(): void {
    if (!this.session.sessionId()) {
      this.router.navigate(['/']);
    }
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnectBeacon(id);
    }
  }

  usePrompt(text: string): void {
    this.promptText = text;
    this.send();
  }

  getViewMode(id: string): 'table' | 'chart' | 'sql' {
    return this.viewModes()[id] ?? 'table';
  }

  setViewMode(id: string, mode: 'table' | 'chart' | 'sql'): void {
    this.viewModes.update((curr) => ({ ...curr, [id]: mode }));
  }

  send(): void {
    const sessionId = this.session.sessionId();
    const message = this.promptText.trim();
    if (!sessionId || !message || this.sending()) return;

    this.promptText = '';
    this.messages.update((list) => [
      ...list,
      { id: crypto.randomUUID(), role: 'user', text: message, timestamp: new Date() }
    ]);

    this.sending.set(true);
    this.api.sendQuery(sessionId, message).subscribe({
      next: (res) => {
        const msgId = crypto.randomUUID();
        if (!res.isWrite && res.chart?.recommended && (res.columns?.length ?? 0) >= 2) {
          this.setViewMode(msgId, 'chart');
        }
        this.messages.update((list) => [
          ...list,
          { id: msgId, role: 'assistant', text: res.explanation, response: res, timestamp: new Date() }
        ]);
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

  disconnect(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnect(id).subscribe({ error: () => {} });
    }
    this.session.clearSession();
    this.router.navigate(['/']);
  }
}
