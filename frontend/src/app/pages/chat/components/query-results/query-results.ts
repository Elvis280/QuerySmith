import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output } from '@angular/core';
import { ChartRecommendation } from '../../../../core/models/api.models';
import { ResultChartComponent } from '../../../../components/result-chart/result-chart';
import { ResultTableComponent } from '../../../../components/result-table/result-table';

@Component({
  selector: 'app-query-results',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ResultTableComponent, ResultChartComponent],
  template: `
    <div class="results-card">
      <div class="results-card__head">
        <div class="results-card__title">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="3" y1="9" x2="21" y2="9" />
            <line x1="9" y1="21" x2="9" y2="9" />
          </svg>
          <span>Results ({{ rows().length }} {{ rows().length === 1 ? 'row' : 'rows' }})</span>
        </div>

        <div class="results-card__actions">
          @if (allowChartToggle() && chart()?.recommended && columns().length >= 2) {
            <div class="tabs">
              <button
                type="button"
                [class.active]="viewMode() === 'table'"
                (click)="viewModeChange.emit('table')"
              >
                Table
              </button>
              <button
                type="button"
                [class.active]="viewMode() === 'chart'"
                (click)="viewModeChange.emit('chart')"
              >
                Chart
              </button>
            </div>
          }
          @if (rows().length > 0 && columns().length > 0) {
            <button
              type="button"
              class="icon-action-btn"
              title="Download CSV"
              aria-label="Download CSV"
              (click)="exportCsv.emit()"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
          }
        </div>
      </div>

      @if (allowChartToggle() && viewMode() === 'chart' && chart()?.recommended) {
        <app-result-chart
          [columns]="columns()"
          [rows]="rows()"
          [chart]="chart()"
        />
      } @else {
        <app-result-table
          [columns]="columns()"
          [rows]="rows()"
          [truncated]="truncated()"
        />
      }
    </div>
  `
})
export class QueryResultsComponent {
  readonly columns = input<string[]>([]);
  readonly rows = input<Record<string, unknown>[]>([]);
  readonly truncated = input<boolean>(false);
  readonly chart = input<ChartRecommendation | null>(null);
  readonly viewMode = input<'table' | 'chart' | 'sql'>('table');
  readonly allowChartToggle = input<boolean>(true);

  readonly viewModeChange = output<'table' | 'chart'>();
  readonly exportCsv = output<void>();
}
