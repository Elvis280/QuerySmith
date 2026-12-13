import { Component, Input } from '@angular/core';
@Component({
  selector: 'app-result-table',
  standalone: true,
  imports: [],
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
      border: 1px solid #e4e4e7;
      border-radius: 10px;
      background: #ffffff;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.84rem;
    }
    th, td {
      padding: 0.6rem 0.85rem;
      text-align: left;
      border-bottom: 1px solid #f4f4f5;
      white-space: nowrap;
    }
    th {
      position: sticky;
      top: 0;
      background: #f8fafc;
      color: #09090b;
      font-family: 'Space Grotesk', sans-serif;
      font-weight: 600;
      border-bottom: 1px solid #e4e4e7;
    }
    td {
      color: #3f3f46;
    }
    tr:hover td {
      background: rgba(8, 145, 178, 0.05);
    }
    .empty {
      padding: 1rem;
      color: #52525c;
      font-size: 0.875rem;
    }
    .truncated-note {
      margin-top: 0.4rem;
      font-size: 0.78rem;
      color: #d97706;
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
