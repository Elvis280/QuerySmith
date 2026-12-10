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
        <button type="button" class="copy-btn" (click)="copySql()">
          {{ copied() ? 'Copied!' : 'Copy SQL' }}
        </button>
      </div>
    </div>
  `,
  styles: [`
    .write-card {
      border: 1px solid #f59e0b;
      background: rgba(245, 158, 11, 0.08);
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
      color: #0f172a;
      font-size: 0.72rem;
      font-weight: 700;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      letter-spacing: 0.03em;
    }
    .impact {
      color: #fcd34d;
      font-size: 0.85rem;
    }
    .warning-text {
      color: #fde68a;
      font-size: 0.875rem;
      margin: 0 0 0.75rem 0;
      line-height: 1.4;
    }
    .sql-box {
      position: relative;
      background: #020617;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 0.75rem;
    }
    pre {
      margin: 0;
      overflow-x: auto;
      color: #38bdf8;
      font-size: 0.85rem;
      padding-right: 5rem;
    }
    .copy-btn {
      position: absolute;
      top: 0.5rem;
      right: 0.5rem;
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #475569;
      border-radius: 6px;
      padding: 0.3rem 0.65rem;
      font-size: 0.75rem;
      cursor: pointer;
    }
    .copy-btn:hover {
      background: #334155;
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
