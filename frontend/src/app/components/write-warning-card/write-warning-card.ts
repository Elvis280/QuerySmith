import { Component, Input, signal } from '@angular/core';

@Component({
  selector: 'app-write-warning-card',
  standalone: true,
  template: `
    <div class="write-card">
      <div class="write-header">
        <span class="badge">WRITE OPERATION BLOCKED</span>
        @if (estimatedRows !== null) {
          <span class="impact">Estimated rows affected: <strong>{{ estimatedRows }}</strong></span>
        }
      </div>
      <p class="warning-text">{{ warning }}</p>
      <div class="sql-box">
        <pre><code>{{ sql }}</code></pre>
        <div class="sql-actions">
          <button
            type="button"
            class="copy-btn"
            [attr.aria-label]="copied() ? 'Copied SQL' : 'Copy SQL'"
            (click)="copySql()"
          >
            @if (copied()) {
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
    </div>
  `,
  styles: [`
    .write-card {
      border: 1px solid #fcd34d;
      background: #fffbeb;
      border-radius: 10px;
      padding: 0.9rem 1rem;
      margin-top: 0.5rem;
    }
    .write-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
    }
    .badge {
      background: #f59e0b;
      color: #ffffff;
      font-size: 0.72rem;
      font-weight: 700;
      padding: 0.2rem 0.55rem;
      border-radius: 5px;
      letter-spacing: 0.03em;
    }
    .impact {
      color: #b45309;
      font-size: 0.85rem;
    }
    .warning-text {
      color: #92400e;
      font-size: 0.875rem;
      margin: 0 0 0.75rem 0;
      line-height: 1.45;
    }
    .sql-box {
      display: flex;
      flex-direction: column;
    }
    pre {
      margin: 0;
      background: #09090b;
      border: 1px solid #27272a;
      border-radius: 10px;
      padding: 0.85rem 1rem;
      overflow-x: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      color: #38bdf8;
      font-size: 0.84rem;
    }
    .sql-actions {
      display: flex;
      justify-content: flex-start;
      margin-top: 0.45rem;
    }
    .copy-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      height: 30px;
      padding: 0 0.7rem;
      background: #ffffff;
      color: #475569;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      font-family: 'Inter', sans-serif;
      font-size: 0.76rem;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
    }
    .copy-btn:hover {
      background: #e0f2fe;
      border-color: #7dd3fc;
      color: #0284c7;
    }
  `]
})
export class WriteWarningCardComponent {
  @Input({ required: true }) sql = '';
  @Input() estimatedRows: number | null = null;
  @Input() warning = '';

  readonly copied = signal(false);

  async copySql(): Promise<void> {
    await navigator.clipboard.writeText(this.sql);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1800);
  }
}
