import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-result-table',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="table-container">
      @if (rows.length === 0) {
        <div class="empty">Query executed successfully — 0 rows returned.</div>
      } @else {
        <table>
          <thead>
            <tr>
              @for (col of columns; track col) {
                <th>{{ col }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of rows; track $index) {
              <tr>
                @for (col of columns; track col) {
                  <td>{{ formatCell(row[col]) }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
    @if (truncated) {
      <div class="truncated-note">Showing first {{ rows.length }} rows (result truncated for safety).</div>
    }
  `,
  styles: [`
    .table-container {
      overflow-x: auto;
      max-height: 360px;
      border: 1px solid #1e293b;
      border-radius: 8px;
      background: #0f172a;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
    }
    th, td {
      padding: 0.55rem 0.75rem;
      text-align: left;
      border-bottom: 1px solid #1e293b;
      white-space: nowrap;
    }
    th {
      position: sticky;
      top: 0;
      background: #1e293b;
      color: #93c5fd;
      font-weight: 600;
    }
    td {
      color: #e2e8f0;
    }
    tr:hover td {
      background: rgba(56, 189, 248, 0.06);
    }
    .empty {
      padding: 1rem;
      color: #94a3b8;
      font-size: 0.875rem;
    }
    .truncated-note {
      margin-top: 0.4rem;
      font-size: 0.78rem;
      color: #fbbf24;
    }
  `]
})
export class ResultTableComponent {
  @Input({ required: true }) columns: string[] = [];
  @Input({ required: true }) rows: Record<string, unknown>[] = [];
  @Input() truncated = false;

  formatCell(value: unknown): string {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }
}
