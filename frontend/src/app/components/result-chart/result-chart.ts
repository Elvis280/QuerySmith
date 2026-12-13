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
      height: 320px;
      width: 100%;
      padding: 1rem 1.15rem;
      background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8);
      box-sizing: border-box;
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
      '#2559ed', '#0891b2', '#0ea5e9', '#10b981', '#6366f1', '#f59e0b', '#ec4899'
    ];

    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d');
    let gradientFill: string | CanvasGradient | string[] = palette;

    if (ctx && chartType === 'bar') {
      const grad = ctx.createLinearGradient(0, 0, 0, 280);
      grad.addColorStop(0, 'rgba(37, 89, 237, 0.9)');
      grad.addColorStop(1, 'rgba(8, 145, 178, 0.55)');
      gradientFill = grad;
    } else if (ctx && chartType === 'line') {
      const grad = ctx.createLinearGradient(0, 0, 0, 280);
      grad.addColorStop(0, 'rgba(8, 145, 178, 0.32)');
      grad.addColorStop(1, 'rgba(8, 145, 178, 0.0)');
      gradientFill = grad;
    }

    this.chartInstance = new Chart(canvas, {
      type: chartType,
      data: {
        labels,
        datasets: [{
          label: yKey,
          data: values,
          backgroundColor: gradientFill,
          borderColor: chartType === 'pie' ? '#ffffff' : '#0891b2',
          borderWidth: chartType === 'pie' ? 2 : 2.5,
          borderRadius: chartType === 'bar' ? 8 : 0,
          borderSkipped: false,
          fill: chartType === 'line',
          pointBackgroundColor: '#2559ed',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointRadius: chartType === 'line' ? 4 : 0,
          pointHoverRadius: 6,
          tension: 0.35
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: {
              color: '#0f172a',
              font: { family: 'Inter, sans-serif', size: 12, weight: 600 },
              usePointStyle: true,
              pointStyle: 'circle'
            }
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleColor: '#f8fafc',
            bodyColor: '#e2e8f0',
            padding: 10,
            cornerRadius: 8,
            displayColors: true
          }
        },
        scales: chartType === 'pie' ? undefined : {
          x: {
            ticks: { color: '#475569', font: { family: 'Inter, sans-serif', size: 11 } },
            grid: { display: false }
          },
          y: {
            beginAtZero: true,
            ticks: { color: '#475569', font: { family: 'Inter, sans-serif', size: 11 } },
            grid: { color: '#e2e8f0' },
            border: { display: false }
          }
        }
      }
    });
  }
}
