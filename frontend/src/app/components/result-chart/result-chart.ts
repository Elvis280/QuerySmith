import {
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  ViewChild,
  AfterViewInit
} from '@angular/core';
import Chart from 'chart.js/auto';
import { ChartRecommendation } from '../../core/models/api.models';

@Component({
  selector: 'app-result-chart',
  standalone: true,
  template: `
    <div class="chart-wrapper">
      <canvas #chartCanvas></canvas>
    </div>
  `,
  styles: [`
    .chart-wrapper {
      position: relative;
      height: 300px;
      width: 100%;
      padding: 0.75rem;
      background: #0f172a;
      border-radius: 8px;
      border: 1px solid #1e293b;
    }
  `]
})
export class ResultChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('chartCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  @Input({ required: true }) rows: Record<string, unknown>[] = [];
  @Input({ required: true }) columns: string[] = [];
  @Input() chart: ChartRecommendation | null = null;

  private chartInstance: Chart | null = null;
  private viewReady = false;

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.renderChart();
  }

  ngOnChanges(): void {
    if (this.viewReady) {
      this.renderChart();
    }
  }

  ngOnDestroy(): void {
    this.chartInstance?.destroy();
  }

  private renderChart(): void {
    if (!this.canvasRef || this.rows.length === 0 || this.columns.length < 2) {
      return;
    }

    this.chartInstance?.destroy();

    const xKey = this.chart?.xKey && this.columns.includes(this.chart.xKey)
      ? this.chart.xKey
      : this.columns[0];

    const yKey = this.chart?.yKey && this.columns.includes(this.chart.yKey)
      ? this.chart.yKey
      : this.columns[1];

    const chartType = this.chart?.type === 'line' || this.chart?.type === 'pie'
      ? this.chart.type
      : 'bar';

    const labels = this.rows.map((r) => String(r[xKey] ?? ''));
    const values = this.rows.map((r) => Number(r[yKey] ?? 0));

    const palette = [
      '#38bdf8', '#818cf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb7185'
    ];

    this.chartInstance = new Chart(this.canvasRef.nativeElement, {
      type: chartType,
      data: {
        labels,
        datasets: [{
          label: yKey,
          data: values,
          backgroundColor: chartType === 'pie' ? palette : 'rgba(56, 189, 248, 0.75)',
          borderColor: chartType === 'pie' ? '#0f172a' : '#38bdf8',
          borderWidth: 2,
          tension: 0.3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#cbd5e1' } }
        },
        scales: chartType === 'pie' ? undefined : {
          x: { ticks: { color: '#94a3b8' }, grid: { color: '#1e293b' } },
          y: { ticks: { color: '#94a3b8' }, grid: { color: '#1e293b' } }
        }
      }
    });
  }
}
