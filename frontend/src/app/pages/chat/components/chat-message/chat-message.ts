import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SafeHtml } from '@angular/platform-browser';
import { ChatMessage } from '../../../../core/models/api.models';
import { WriteWarningCardComponent } from '../../../../components/write-warning-card/write-warning-card';
import { ThoughtLineComponent } from '../../../../components/thought-line/thought-line';
import { MarkdownPipe } from '../../../../core/pipes/markdown.pipe';
import { QueryResultsComponent } from '../query-results/query-results';

@Component({
  selector: 'app-chat-message',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, WriteWarningCardComponent, ThoughtLineComponent, MarkdownPipe, QueryResultsComponent],
  template: `
    <div class="message" [class.user]="message().role === 'user'" [class.error]="message().role === 'error'">
      @if (message().role !== 'user') {
        <span class="msg-avatar msg-avatar--ai" aria-hidden="true">
          <img src="/logo.webp" alt="" />
        </span>
      }
      <div class="bubble">
        @if (message().role === 'assistant') {
          @if (thoughtMeta(); as thought) {
            <div class="thought-summary">
              <app-thought-line
                [working]="false"
                [elapsed]="thought.seconds"
                [steps]="thought.steps"
                doneLabel="Query Execution Summary"
                color="#78839A"
                glyphColor="#233B72"
                [fontSize]="13"
                [collapseOnSettle]="true"
              />
            </div>
          }
          @if (!message().response?.sql && message().response?.rows === null && message().text) {
            <div class="markdown-body" [innerHTML]="message().text | markdown"></div>
          }
        } @else {
          <p class="msg-text">{{ message().text }}</p>
          <span class="msg-time msg-time--user">{{ message().timestamp | date: 'shortTime' }}</span>
        }

        @if (message().response; as res) {
          @if (res.isWrite) {
            <app-write-warning-card
              [sql]="formattedSql()"
              [estimatedRows]="res.estimatedRowsAffected"
              [warning]="res.warning ?? ''"
            />
          } @else {
            @if (res.sql) {
              <div class="sql-card">
                <div class="sql-card__head">
                  <div class="sql-card__label">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <ellipse cx="12" cy="5" rx="9" ry="3" />
                      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                      <path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
                    </svg>
                    <span>SQL</span>
                  </div>
                  <button
                    type="button"
                    class="sql-copy-btn"
                    [attr.aria-label]="copied() ? 'Copied SQL' : 'Copy SQL'"
                    (click)="copySql.emit()"
                  >
                    @if (copied()) {
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      <span>Copied</span>
                    } @else {
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      <span>Copy</span>
                    }
                  </button>
                </div>
                <pre class="sql-preview"><code [innerHTML]="highlightedSql()"></code></pre>
              </div>
            }

            @if (res.rows !== null) {
              <app-query-results
                [columns]="res.columns ?? []"
                [rows]="res.rows"
                [truncated]="res.truncated"
                [chart]="res.chart"
                [viewMode]="viewMode()"
                (viewModeChange)="viewModeChange.emit($event)"
                (exportCsv)="exportCsv.emit()"
              />
            }
            @if (message().text && (res.sql || res.rows !== null)) {
              <details class="explanation-panel" open>
                <summary class="explanation-panel__head">
                  <span class="explanation-panel__title">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" />
                    </svg>
                    <span>Explanation</span>
                  </span>
                  <svg class="explanation-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </summary>
                <div class="explanation-panel__body markdown-body" [innerHTML]="message().text | markdown"></div>
              </details>
            }
          }
          <span class="msg-time">{{ message().timestamp | date: 'shortTime' }}</span>
        }
      </div>
      @if (message().role === 'user') {
        <span class="msg-avatar msg-avatar--user" aria-hidden="true">
          @if (userAvatarUrl(); as avatar) {
            <img [src]="avatar" alt="" class="msg-avatar__img" />
          } @else {
            {{ (userName() || 'U').charAt(0).toUpperCase() }}
          }
        </span>
      }
    </div>
  `
})
export class ChatMessageComponent {
  readonly message = input.required<ChatMessage>();
  readonly thoughtMeta = input<{ seconds: number; steps: string[] } | undefined>(undefined);
  readonly viewMode = input<'table' | 'chart'>('table');
  readonly copied = input<boolean>(false);
  readonly formattedSql = input<string>('');
  readonly highlightedSql = input<SafeHtml>('');
  readonly userAvatarUrl = input<string | null | undefined>(null);
  readonly userName = input<string | null | undefined>(null);

  readonly copySql = output<void>();
  readonly viewModeChange = output<'table' | 'chart'>();
  readonly exportCsv = output<void>();
}
