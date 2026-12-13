import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { SessionService } from '../../core/services/session.service';
import { ChatMessage } from '../../core/models/api.models';
import { ResultTableComponent } from '../../components/result-table/result-table';
import { ResultChartComponent } from '../../components/result-chart/result-chart';
import { WriteWarningCardComponent } from '../../components/write-warning-card/write-warning-card';
import { PromptBarComponent, PromptBarSendEvent, PromptBarSource } from '../../components/prompt-bar/prompt-bar';
import { ThoughtLineComponent } from '../../components/thought-line/thought-line';
import { MarkdownPipe } from '../../core/pipes/markdown.pipe';

@Component({
  selector: 'app-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, ResultTableComponent, ResultChartComponent, WriteWarningCardComponent, PromptBarComponent, ThoughtLineComponent, MarkdownPipe],
  template: `
    <div class="chat-layout">
      <aside class="sidebar">
        <div class="sidebar-top">
          <div class="brand-row">
            <img src="/logo.svg" alt="QuerySmith" class="brand-logo" />
            <span class="brand">Query<span>Smith</span></span>
          </div>

          <div class="db-card" title="Connected Database">
            <img src="/pg.webp" alt="PostgreSQL" class="db-logo" />
            <div class="db-meta">
              <span class="db-name">{{ session.databaseName() }}</span>
              <span class="db-status"><i class="status-dot"></i> Connected · Read-only</span>
            </div>
          </div>

          <nav class="side-nav" aria-label="Workspace sections">
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'chat'" (click)="activeTab.set('chat')">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>Chat</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'schemas'" (click)="activeTab.set('schemas')">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                <polyline points="2 17 12 22 22 17" />
                <polyline points="2 12 12 17 22 12" />
              </svg>
              <span>Schemas</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'history'" (click)="activeTab.set('history')">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span>History</span>
            </button>
          </nav>
        </div>

        <div class="sidebar-section-head">
          <span>Tables</span>
          <span class="table-count">{{ session.tables().length }}</span>
        </div>

        <div class="tables-list">
          @for (table of session.tables(); track table.schemaName + '.' + table.tableName) {
            <details class="table-item">
              <summary>
                <span class="table-left">
                  <svg class="table-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 9h18M9 21V9" />
                  </svg>
                  <span class="table-name">{{ table.schemaName }}.{{ table.tableName }}</span>
                </span>
                <span class="row-count">≈{{ table.estimatedRows }}</span>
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

        <button class="disconnect-btn" (click)="disconnect()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>Disconnect</span>
        </button>
      </aside>

      <section class="chat-main">
        @if (activeTab() === 'schemas') {
          <div class="panel-area">
            <div class="panel-header">
              <h2>Indexed schemas in <span>{{ session.databaseName() }}</span></h2>
              <p>{{ session.tables().length }} tables indexed for semantic retrieval.</p>
            </div>
            <div class="schema-cards">
              @for (table of session.tables(); track table.schemaName + '.' + table.tableName) {
                <div class="schema-card">
                  <div class="schema-card-head">
                    <strong>{{ table.schemaName }}.{{ table.tableName }}</strong>
                    <span>≈{{ table.estimatedRows }} rows</span>
                  </div>
                  <ul class="schema-cols">
                    @for (col of table.columns; track col.name) {
                      <li>
                        <span>{{ col.name }}</span>
                        <code>{{ col.dataType }}</code>
                      </li>
                    }
                  </ul>
                </div>
              }
            </div>
          </div>
        } @else if (activeTab() === 'history') {
          <div class="panel-area">
            <div class="panel-header">
              <h2>Session <span>history</span></h2>
              <p>Click any previous prompt to run it again.</p>
            </div>
            @if (userHistory().length === 0) {
              <div class="empty-history">No queries run yet in this session.</div>
            } @else {
              <div class="history-list">
                @for (item of userHistory(); track item.id) {
                  <button type="button" class="history-item" (click)="usePrompt(item.text)">
                    <span>{{ item.text }}</span>
                    <span class="history-arrow">&rarr;</span>
                  </button>
                }
              </div>
            }
          </div>
        } @else {
          <div class="chat-stage">
            <div #messagesContainer class="messages-area" [class.messages-area--empty]="showWelcome()">
              @if (showWelcome()) {
                <div class="welcome-box" [class.leaving]="welcomeLeaving()">
                  <div class="welcome-head">
                    <div class="welcome-badge" aria-hidden="true">
                      <img src="/pg.webp" alt="" />
                    </div>
                    <div>
                      <h2>Ask anything about <span>{{ session.databaseName() }}</span></h2>
                      <p class="welcome-sub">Explore tables, generate read-only SQL, and visualize results in plain English.</p>
                    </div>
                  </div>

                  <div class="suggestions-grid">
                    @for (suggestion of suggestedPrompts(); track suggestion; let idx = $index) {
                      <button type="button" class="suggestion-card" (click)="usePrompt(suggestion)">
                        <span class="sug-icon" aria-hidden="true">
                          @if (idx === 0) {
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                              <line x1="18" y1="20" x2="18" y2="10" />
                              <line x1="12" y1="20" x2="12" y2="4" />
                              <line x1="6" y1="20" x2="6" y2="14" />
                            </svg>
                          } @else if (idx === 1) {
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                              <line x1="8" y1="6" x2="21" y2="6" />
                              <line x1="8" y1="12" x2="21" y2="12" />
                              <line x1="8" y1="18" x2="21" y2="18" />
                              <line x1="3" y1="6" x2="3.01" y2="6" />
                              <line x1="3" y1="12" x2="3.01" y2="12" />
                              <line x1="3" y1="18" x2="3.01" y2="18" />
                            </svg>
                          } @else if (idx === 2) {
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                              <line x1="16" y1="2" x2="16" y2="6" />
                              <line x1="8" y1="2" x2="8" y2="6" />
                              <line x1="3" y1="10" x2="21" y2="10" />
                            </svg>
                          } @else {
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                            </svg>
                          }
                        </span>
                        <span class="sug-text">{{ suggestion }}</span>
                      </button>
                    }
                  </div>
                </div>
              }

            @for (msg of messages(); track msg.id) {
              <div class="message" [class.user]="msg.role === 'user'" [class.error]="msg.role === 'error'">
                @if (msg.role !== 'user') {
                  <span class="msg-avatar msg-avatar--ai" aria-hidden="true">
                    <img src="/logo.svg" alt="" />
                  </span>
                }
                <div class="bubble">
                  @if (msg.role === 'assistant') {
                    @if (getThoughtMeta(msg.id); as thought) {
                      <div class="thought-summary">
                        <app-thought-line
                          [working]="false"
                          [elapsed]="thought.seconds"
                          [steps]="thought.steps"
                          doneLabel="Thought for"
                          color="#475569"
                          glyphColor="#0284c7"
                          [fontSize]="13"
                          [collapseOnSettle]="true"
                        />
                      </div>
                    }
                    @if (msg.text) {
                      <div class="markdown-body" [innerHTML]="msg.text | markdown"></div>
                    }
                  } @else {
                    <p class="msg-text">{{ msg.text }}</p>
                  }

                  @if (msg.response; as res) {
                    @if (res.isWrite) {
                      <app-write-warning-card
                        [sql]="formatSql(res.sql)"
                        [estimatedRows]="res.estimatedRowsAffected"
                        [warning]="res.warning ?? ''"
                      />
                    } @else if (res.rows !== null) {
                      <div class="result-toolbar">
                        <div class="tabs">
                          <button
                            [class.active]="getViewMode(msg.id) === 'table'"
                            (click)="setViewMode(msg.id, 'table')">
                            Table ({{ res.rows.length }})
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
                          [rows]="res.rows"
                          [truncated]="res.truncated"
                        />
                      } @else if (getViewMode(msg.id) === 'chart') {
                        <app-result-chart
                          [columns]="res.columns ?? []"
                          [rows]="res.rows"
                          [chart]="res.chart"
                        />
                      } @else {
                        <ng-container
                          [ngTemplateOutlet]="sqlBoxTpl"
                          [ngTemplateOutletContext]="{ sql: res.sql, id: msg.id, standalone: false }"
                        />
                      }
                    } @else if (res.sql) {
                      <ng-container
                        [ngTemplateOutlet]="sqlBoxTpl"
                        [ngTemplateOutletContext]="{ sql: res.sql, id: msg.id, standalone: true }"
                      />
                    }
                  }
                </div>
                @if (msg.role === 'user') {
                  <span class="msg-avatar msg-avatar--user" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </span>
                }
              </div>
            }

            @if (sending()) {
              <div class="message">
                <span class="msg-avatar msg-avatar--ai" aria-hidden="true">
                  <img src="/logo.svg" alt="" />
                </span>
                <div class="bubble thinking">
                  <app-thought-line
                    [working]="true"
                    [steps]="activeThoughtSteps()"
                    label="Thinking…"
                    doneLabel="Thought for"
                    color="#0f172a"
                    glyphColor="#0284c7"
                    [fontSize]="14"
                    [collapsible]="true"
                    [collapseOnSettle]="true"
                    [showTimer]="true"
                  />
                </div>
              </div>
            }
          </div>

            <div class="input-bar" [class.input-bar--centered]="messages().length === 0">
              <app-prompt-bar
                placeholder="Ask a question about your data... (@ for tables, / for commands)"
                [sources]="tableSources()"
                [busy]="sending()"
                [width]="900"
                background="#ffffff"
                menuBackground="#ffffff"
                color="#09090b"
                sparkColor="#2559ed"
                (sendPrompt)="onPromptSend($event)"
                (stopPrompt)="stopQuery()"
              />
            </div>
          </div>
        }
      </section>
    </div>

    <ng-template #sqlBoxTpl let-sql="sql" let-id="id" let-standalone="standalone">
      <div class="sql-box" [class.sql-box--standalone]="standalone">
        <pre class="sql-preview"><code>{{ formatSql(sql) }}</code></pre>
        <div class="sql-actions">
          <button
            type="button"
            class="copy-sql-btn"
            [attr.aria-label]="copiedSqlId() === id ? 'Copied SQL' : 'Copy SQL'"
            (click)="copySql(id, formatSql(sql))"
          >
            @if (copiedSqlId() === id) {
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>Copied!</span>
            } @else {
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Copy</span>
            }
          </button>
        </div>
      </div>
    </ng-template>
  `,
  styles: [`
    .chat-layout {
      display: grid;
      grid-template-columns: 260px 1fr;
      height: 100vh;
      background: #faf9f6;
      color: #09090b;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    }

    /* Sidebar — Obsidian (#09090b) with subtle blue gradient */
    .sidebar {
      background:
        radial-gradient(circle at 20% 0%, rgba(37, 89, 237, 0.18), transparent 48%),
        linear-gradient(180deg, #09090b 0%, #0b1120 62%, #09090b 100%);
      border-right: 1px solid #18181b;
      color: #faf9f6;
      display: flex;
      flex-direction: column;
      padding: 1.15rem 0.9rem 0.9rem;
      overflow: hidden;
    }
    .sidebar-top { flex-shrink: 0; }
    .brand-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0 0.25rem;
      margin-bottom: 0.95rem;
    }
    .brand-logo { width: 24px; height: 24px; object-fit: contain; flex-shrink: 0; }
    .brand {
      font-family: 'Sora', sans-serif;
      font-size: 1.2rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: #faf9f6;
    }
    .brand span { color: #3b82f6; }

    .db-card {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.55rem 0.7rem;
      background: #141418;
      border: 1px solid #27272a;
      border-radius: 10px;
      margin-bottom: 0.85rem;
    }
    .db-logo {
      width: 28px;
      height: 28px;
      padding: 3px;
      border-radius: 8px;
      background: #ffffff;
      box-sizing: border-box;
      object-fit: contain;
      flex-shrink: 0;
    }
    .db-meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .db-name {
      font-size: 0.84rem;
      font-weight: 600;
      color: #faf9f6;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .db-status {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.72rem;
      color: #a1a1aa;
    }
    .status-dot { width: 6px; height: 6px; border-radius: 50%; background: #3b82f6; }

    .side-nav {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
      margin-bottom: 1rem;
    }
    .nav-pill {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      width: 100%;
      padding: 0.52rem 0.72rem;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: #a1a1aa;
      font-family: inherit;
      font-size: 0.84rem;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .nav-pill:hover { background: #18181b; color: #faf9f6; }
    .nav-pill.active {
      background: #2559ed;
      color: #ffffff;
      font-weight: 600;
    }

    .sidebar-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 0.35rem;
      margin-bottom: 0.45rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: #71717a;
    }
    .table-count {
      background: #18181b;
      color: #a1a1aa;
      border: 1px solid #27272a;
      font-size: 0.7rem;
      padding: 0.1rem 0.45rem;
      border-radius: 999px;
    }
    .tables-list {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0.12rem;
    }
    .table-item {
      border-radius: 8px;
      padding: 0.36rem 0.45rem;
      font-size: 0.8rem;
      transition: background 0.14s ease;
    }
    .table-item:hover, .table-item[open] { background: #18181b; }
    .table-item summary {
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.45rem;
      color: #e4e4e7;
      font-weight: 500;
      list-style: none;
    }
    .table-item summary::-webkit-details-marker { display: none; }
    .table-left { display: inline-flex; align-items: center; gap: 0.45rem; min-width: 0; }
    .table-icon { color: #71717a; flex-shrink: 0; }
    .table-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row-count { color: #71717a; font-size: 0.72rem; font-variant-numeric: tabular-nums; flex-shrink: 0; }
    .col-list {
      list-style: none;
      padding: 0.35rem 0 0.15rem 1.3rem;
      margin: 0.2rem 0 0;
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }
    .col-list li { display: flex; justify-content: space-between; gap: 0.5rem; font-size: 0.73rem; color: #a1a1aa; }
    .col-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .col-type { color: #38bdf8; font-weight: 500; flex-shrink: 0; }

    .disconnect-btn {
      margin-top: 0.75rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      background: #141418;
      border: 1px solid #27272a;
      color: #e4e4e7;
      font-family: inherit;
      font-size: 0.82rem;
      font-weight: 500;
      padding: 0.55rem;
      border-radius: 9px;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
    }
    .disconnect-btn:hover { border-color: #ef4444; background: rgba(239, 68, 68, 0.12); color: #fca5a5; }

    /* Main Workbench — Pearl + Soft Blue Gradient */
    .chat-main {
      position: relative;
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
      background:
        radial-gradient(circle at 88% 10%, rgba(37, 89, 237, 0.1), transparent 44%),
        radial-gradient(circle at 12% 88%, rgba(59, 130, 246, 0.09), transparent 44%),
        linear-gradient(160deg, #faf9f6 0%, #f3f6fc 55%, #eaf1ff 100%);
    }

    .chat-stage {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }

    .messages-area,
    .panel-area {
      flex: 1;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 1.75rem 2rem;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    .messages-area--empty {
      justify-content: flex-end;
      padding-bottom: 1rem;
    }

    /* Centered Welcome Box (sits directly above the prompt bar) */
    .welcome-box {
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
      padding: 0.5rem 0;
      transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease;
    }
    .welcome-box.leaving {
      transform: translateX(-56px);
      opacity: 0;
      pointer-events: none;
    }
    .welcome-head {
      display: flex;
      align-items: center;
      gap: 1.1rem;
      margin-bottom: 1.35rem;
    }
    .welcome-badge {
      width: 56px;
      height: 56px;
      flex-shrink: 0;
      border-radius: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      box-shadow: 0 8px 20px -8px rgba(37, 89, 237, 0.18);
    }
    .welcome-badge img { width: 34px; height: 34px; object-fit: contain; }
    .welcome-box h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: clamp(1.65rem, 2.8vw, 2.25rem);
      line-height: 1.18;
      font-weight: 700;
      letter-spacing: -0.025em;
      color: #09090b;
      margin: 0 0 0.3rem;
    }
    .welcome-box h2 span { color: #2559ed; }
    .welcome-sub { color: #52525c; font-size: 0.94rem; margin: 0; }

    .suggestions-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
    }
    .suggestion-card {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      color: #09090b;
      font-family: inherit;
      font-size: 0.86rem;
      font-weight: 500;
      line-height: 1.45;
      padding: 0.9rem 1rem;
      border-radius: 12px;
      cursor: pointer;
      text-align: left;
      box-shadow: 0 1px 2px rgba(9, 9, 11, 0.04);
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .suggestion-card:hover {
      border-color: #2559ed;
      box-shadow: 0 8px 20px -10px rgba(37, 89, 237, 0.2);
    }
    .sug-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: #eff6ff;
      color: #2559ed;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .sug-text { flex: 1; }

    /* Schemas & History */
    .panel-header h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 1.5rem;
      margin: 0 0 0.2rem;
      color: #0f172a;
    }
    .panel-header h2 span { color: #0284c7; }
    .panel-header p { margin: 0; color: #475569; font-size: 0.9rem; }
    .schema-cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 0.9rem;
    }
    .schema-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 0.9rem 1rem;
    }
    .schema-card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 0.5rem;
      margin-bottom: 0.5rem;
      border-bottom: 1px solid #f1f5f9;
      font-size: 0.86rem;
    }
    .schema-card-head span { color: #64748b; font-size: 0.75rem; }
    .schema-cols { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.26rem; font-size: 0.77rem; color: #334155; }
    .schema-cols li { display: flex; justify-content: space-between; gap: 0.5rem; }
    .schema-cols code { color: #0284c7; font-size: 0.73rem; }
    .history-list { display: flex; flex-direction: column; gap: 0.55rem; max-width: 780px; }
    .history-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.8rem 1rem;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      color: #0f172a;
      font: inherit;
      font-size: 0.88rem;
      cursor: pointer;
      text-align: left;
    }
    .history-item:hover { border-color: #38bdf8; }
    .history-arrow { color: #0284c7; }
    .empty-history { color: #64748b; font-size: 0.9rem; }

    /* Messages */
    .message {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      width: 100%;
      max-width: 860px;
      margin: 0 auto;
      box-sizing: border-box;
      animation: msgIn 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
    }
    @keyframes msgIn {
      from { opacity: 0; transform: translateY(6px); }
    }
    .message.user { justify-content: flex-end; }
    .msg-avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 34px;
      height: 34px;
      border-radius: 50%;
    }
    .msg-avatar--ai {
      background: #09090b;
      border: 1px solid #27272a;
      box-shadow: 0 4px 12px rgba(9, 9, 11, 0.2);
    }
    .msg-avatar--ai img {
      width: 20px;
      height: 20px;
      object-fit: contain;
    }
    .msg-avatar--user {
      background: #ffffff;
      color: #2559ed;
      border: 1px solid #e4e4e7;
    }
    .bubble {
      box-sizing: border-box;
      max-width: calc(100% - 48px);
      width: fit-content;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 4px 14px 14px 14px;
      padding: 0.95rem 1.15rem;
      box-shadow: 0 2px 8px rgba(9, 9, 11, 0.04);
      color: #09090b;
    }
    .message.user .bubble {
      max-width: min(74%, calc(100% - 48px));
      padding: 0.72rem 1.05rem;
      background: #2559ed;
      border-color: transparent;
      border-radius: 14px 4px 14px 14px;
      color: #ffffff;
      box-shadow: 0 6px 18px -6px rgba(37, 89, 237, 0.4);
    }
    .message.error .bubble {
      background: #fef2f2;
      border-color: #fecaca;
      color: #b91c1c;
    }
    .msg-text { margin: 0; line-height: 1.55; white-space: pre-line; font-size: 0.92rem; }
    .thought-summary {
      margin-bottom: 0.6rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid #f1f5f9;
    }
    .thinking { color: #0f172a; }
    .markdown-body { line-height: 1.65; font-size: 0.92rem; color: #1e293b; overflow-wrap: anywhere; }
    :host ::ng-deep .markdown-body :first-child { margin-top: 0; }
    :host ::ng-deep .markdown-body :last-child { margin-bottom: 0; }
    :host ::ng-deep .markdown-body h1,
    :host ::ng-deep .markdown-body h2,
    :host ::ng-deep .markdown-body h3,
    :host ::ng-deep .markdown-body h4 {
      font-family: 'Space Grotesk', sans-serif;
      color: #0f172a;
      margin: 0.85rem 0 0.35rem;
      font-weight: 700;
    }
    :host ::ng-deep .markdown-body h3 { font-size: 0.98rem; }
    :host ::ng-deep .markdown-body p { margin: 0.42rem 0; }
    :host ::ng-deep .markdown-body ul,
    :host ::ng-deep .markdown-body ol { margin: 0.4rem 0; padding-left: 1.3rem; }
    :host ::ng-deep .markdown-body li { margin: 0.22rem 0; }
    :host ::ng-deep .markdown-body strong { color: #0f172a; }
    :host ::ng-deep .markdown-body blockquote {
      margin: 0.6rem 0;
      padding: 0.45rem 0.85rem;
      border-left: 3px solid #0284c7;
      background: #f0f9ff;
      color: #334155;
      border-radius: 0 8px 8px 0;
    }
    :host ::ng-deep .markdown-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.6rem 0;
      font-size: 0.84rem;
      border: 1px solid #e2e8f0;
    }
    :host ::ng-deep .markdown-body th,
    :host ::ng-deep .markdown-body td {
      padding: 0.45rem 0.68rem;
      border-bottom: 1px solid #f1f5f9;
      text-align: left;
    }
    :host ::ng-deep .markdown-body th { background: #f8fafc; color: #0f172a; font-weight: 600; border-bottom: 1px solid #e2e8f0; }
    :host ::ng-deep .markdown-body code {
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      color: #0284c7;
      padding: 0.08rem 0.34rem;
      border-radius: 5px;
      font-size: 0.83rem;
    }
    :host ::ng-deep .markdown-body pre {
      background: #09090b;
      border: 1px solid #27272a;
      border-radius: 10px;
      padding: 0.85rem 1rem;
      overflow-x: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 0.6rem 0;
    }
    :host ::ng-deep .markdown-body pre code { border: none; padding: 0; color: #38bdf8; background: transparent; }

    .result-toolbar { margin: 0.8rem 0 0.55rem; }
    .tabs {
      display: inline-flex;
      gap: 0.2rem;
      padding: 0.2rem;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 9px;
    }
    .tabs button {
      background: transparent;
      border: none;
      color: #475569;
      padding: 0.35rem 0.8rem;
      border-radius: 7px;
      font-family: inherit;
      font-size: 0.79rem;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .tabs button:hover { color: #0f172a; }
    .tabs button.active {
      background: #ffffff;
      color: #0284c7;
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
    }
    .sql-box { display: flex; flex-direction: column; }
    .sql-box--standalone { margin-top: 0.7rem; }
    .sql-preview {
      background: #09090b;
      border: 1px solid #27272a;
      border-radius: 10px;
      padding: 0.85rem 1rem;
      color: #38bdf8;
      overflow-x: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 0;
      font-size: 0.83rem;
    }
    .sql-actions { display: flex; justify-content: flex-start; margin-top: 0.45rem; }
    .copy-sql-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      height: 30px;
      padding: 0 0.7rem;
      background: #f8fafc;
      color: #475569;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      font-family: inherit;
      font-size: 0.76rem;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    .copy-sql-btn:hover { background: #e0f2fe; border-color: #7dd3fc; color: #0284c7; }

    /* Prompt Bar */
    .input-bar {
      position: relative;
      z-index: 4;
      display: flex;
      justify-content: center;
      width: 100%;
      max-width: 900px;
      margin: 0 auto;
      box-sizing: border-box;
      padding: 0.5rem 2rem 1.35rem;
      flex-shrink: 0;
      transition: margin-bottom 460ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .input-bar.input-bar--centered {
      margin-bottom: 18vh;
    }

    @media (max-width: 768px) {
      .chat-layout { grid-template-columns: 1fr; }
      .sidebar { display: none; }
      .suggestions-grid { grid-template-columns: 1fr; }
      .messages-area, .panel-area { padding: 1.25rem 1rem; }
      .input-bar { padding: 0.5rem 1rem 1rem; }
    }
  `]
})
export class ChatComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  readonly session = inject(SessionService);
  private readonly router = inject(Router);

  readonly messagesContainer = viewChild<ElementRef<HTMLDivElement>>('messagesContainer');

  readonly activeTab = signal<'chat' | 'schemas' | 'history'>('chat');
  readonly showWelcome = signal(true);
  readonly welcomeLeaving = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly sending = signal(false);
  readonly activeThoughtSteps = signal<string[]>([]);
  readonly copiedSqlId = signal<string | null>(null);
  private readonly viewModes = signal<Record<string, 'table' | 'chart' | 'sql'>>({});
  private readonly thoughtMeta = signal<Record<string, { seconds: number; steps: string[] }>>({});
  private activeSub?: Subscription;
  private thoughtTimers: Array<ReturnType<typeof setTimeout>> = [];
  private welcomeTimer?: ReturnType<typeof setTimeout>;

  readonly userHistory = computed(() =>
    this.messages().filter((m) => m.role === 'user').reverse()
  );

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

    prompts.push(`Show the top 10 rows from ${primary.tableName}`);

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
      this.router.navigate(['/']);
    }
  }

  ngOnDestroy(): void {
    this.activeSub?.unsubscribe();
    this.clearThoughtTimers();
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
    this.clearThoughtTimers();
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

  getThoughtMeta(id: string): { seconds: number; steps: string[] } | undefined {
    return this.thoughtMeta()[id];
  }

  getViewMode(id: string): 'table' | 'chart' | 'sql' {
    return this.viewModes()[id] ?? 'table';
  }

  setViewMode(id: string, mode: 'table' | 'chart' | 'sql'): void {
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
    this.startThoughtTrace();

    this.activeSub?.unsubscribe();
    this.activeSub = this.api.sendQuery(sessionId, message).subscribe({
      next: (res) => {
        this.clearThoughtTimers();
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

        this.thoughtMeta.update((curr) => ({
          ...curr,
          [msgId]: { seconds: elapsedSeconds, steps: [...this.activeThoughtSteps()] }
        }));
        if (!normalizedRes.isWrite && normalizedRes.chart?.recommended && (normalizedRes.columns?.length ?? 0) >= 2) {
          this.setViewMode(msgId, 'chart');
        }
        this.messages.update((list) => [
          ...list,
          { id: msgId, role: 'assistant', text: explanation, response: normalizedRes, timestamp: new Date() }
        ]);
        this.sending.set(false);
      },
      error: (err) => {
        this.clearThoughtTimers();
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
    if (!raw) return '';
    if (raw.includes('\n')) return raw;

    return raw
      .replace(/\s+(FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|OFFSET|SET|VALUES|RETURNING)\b/gi, '\n$1')
      .replace(/\s+((?:LEFT|RIGHT|FULL|INNER|CROSS|OUTER)?\s*JOIN)\b/gi, '\n$1')
      .replace(/\s+(ON|AND|OR)\b/gi, '\n  $1')
      .trim();
  }

  private startThoughtTrace(): void {
    this.clearThoughtTimers();
    this.activeThoughtSteps.set(['Embedding question with Gemini']);
    const schedule = [
      { delay: 350, step: 'Searching relevant schemas in pgvector' },
      { delay: 950, step: 'Generating SQL with GPT-OSS 120B' },
      { delay: 1850, step: 'Executing read-only query' }
    ];
    for (const item of schedule) {
      this.thoughtTimers.push(
        setTimeout(() => {
          this.activeThoughtSteps.update((steps) => [...steps, item.step]);
        }, item.delay)
      );
    }
  }

  private clearThoughtTimers(): void {
    for (const t of this.thoughtTimers) {
      clearTimeout(t);
    }
    this.thoughtTimers = [];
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
