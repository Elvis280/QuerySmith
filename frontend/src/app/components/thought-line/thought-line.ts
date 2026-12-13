import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  signal
} from '@angular/core';

const GLYPH_DONE = 0.55;

function fmt(ds: number): string {
  return ds < 600
    ? `${(ds / 10).toFixed(1)}s`
    : `${Math.floor(ds / 600)}m ${((ds % 600) / 10).toFixed(1)}s`;
}

function spoken(ds: number): string {
  return ds < 600
    ? `${(ds / 10).toFixed(1)} seconds`
    : `${Math.floor(ds / 600)} minutes ${((ds % 600) / 10).toFixed(1)} seconds`;
}

@Component({
  selector: 'app-thought-line',
  standalone: true,
  template: `
    <div
      class="thought-line"
      [attr.data-working]="isWorking() ? '' : null"
      [attr.data-open]="open() && steps.length > 0 ? '' : null"
      [style.--tl-font.px]="fontSize"
      [style.--tl-color]="color"
      [style.--tl-glyph]="glyphColor || color"
      [style.--tl-settle.ms]="settleDuration"
      [style.--tl-blur.px]="settleBlur"
      [style.--tl-shimmer.s]="shimmerDuration"
      [style.--tl-breath.s]="effectivePeriod()"
      [style.--tl-trough]="trough()"
    >
      @if (collapsible) {
        <button
          type="button"
          class="thought-line__head"
          [attr.data-toggle]="canToggle() ? '' : null"
          [attr.aria-expanded]="canToggle() ? open() : null"
          [tabIndex]="canToggle() ? 0 : -1"
          (click)="toggleOpen()"
        >
          @if (glyph !== 'none') {
            <span class="thought-line__glyph" aria-hidden="true">
              @if (glyph === 'sparkle') {
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" />
                </svg>
              } @else {
                <span class="thought-line__dot"></span>
              }
            </span>
          }

          <span #stackEl class="thought-line__label" aria-hidden="true">
            <span #workEl class="thought-line__text" [attr.data-active]="isWorking() ? '' : null">
              <span class="thought-line__breath" [attr.data-shimmer]="useShimmer() ? '' : null">{{ label }}</span>
            </span>
            <span #doneEl class="thought-line__text thought-line__text--done" [attr.data-active]="isWorking() ? null : ''">
              {{ resolvedDoneLabel() }}
            </span>
          </span>

          @if (showTimer) {
            <span #timerEl class="thought-line__timer" [attr.data-done]="isWorking() ? null : ''" aria-hidden="true">
              {{ timerText() }}
            </span>
          }

          <span class="thought-line__chevron" [attr.data-on]="steps.length > 0 ? '' : null" aria-hidden="true">
            <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>

          <span class="thought-line__sr" role="status">{{ announceText() }}</span>
        </button>
      } @else {
        <div class="thought-line__head">
          @if (glyph !== 'none') {
            <span class="thought-line__glyph" aria-hidden="true">
              @if (glyph === 'sparkle') {
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" />
                </svg>
              } @else {
                <span class="thought-line__dot"></span>
              }
            </span>
          }

          <span #stackEl class="thought-line__label" aria-hidden="true">
            <span #workEl class="thought-line__text" [attr.data-active]="isWorking() ? '' : null">
              <span class="thought-line__breath" [attr.data-shimmer]="useShimmer() ? '' : null">{{ label }}</span>
            </span>
            <span #doneEl class="thought-line__text thought-line__text--done" [attr.data-active]="isWorking() ? null : ''">
              {{ resolvedDoneLabel() }}
            </span>
          </span>

          @if (showTimer) {
            <span #timerEl class="thought-line__timer" [attr.data-done]="isWorking() ? null : ''" aria-hidden="true">
              {{ timerText() }}
            </span>
          }

          <span class="thought-line__sr" role="status">{{ announceText() }}</span>
        </div>
      }

      @if (steps.length > 0) {
        <div class="thought-line__trace" [attr.data-open]="open() ? '' : null" [attr.aria-hidden]="!open()">
          <div class="thought-line__fold">
            <div class="thought-line__steps">
              @for (text of steps; track i + '-' + text; let i = $index) {
                <div class="thought-line__step" [attr.data-done]="!isWorking() || i < steps.length - 1 ? '' : null">
                  <span class="thought-line__mark" aria-hidden="true">
                    @if (!isWorking() || i < steps.length - 1) {
                      <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    } @else {
                      <i class="thought-line__pulse"></i>
                    }
                  </span>
                  <span class="thought-line__step-text">{{ text }}</span>
                </div>
              }
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      max-width: 100%;
    }

    .thought-line {
      --tl-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
      --tl-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
      --tl-font: 15px;
      --tl-color: currentColor;
      --tl-glyph: currentColor;
      --tl-settle: 350ms;
      --tl-blur: 2px;
      --tl-shimmer: 1.8s;
      --tl-breath: 1.6s;
      --tl-trough: 0.55;
      --tl-done: 0.78;
      --tl-timer: 0.6;

      display: flex;
      flex-direction: column;
      align-items: flex-start;
      width: 100%;
      max-width: 100%;
      color: var(--tl-color);
      font-family: inherit;
      font-size: var(--tl-font);
      font-weight: 500;
      line-height: 1.25;
    }

    .thought-line__head {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.35em;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      white-space: nowrap;
      outline: none;
      cursor: default;
    }

    .thought-line__head[data-toggle] {
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }

    .thought-line__glyph {
      display: inline-flex;
      flex: none;
      width: 1.1em;
      height: 1.1em;
      margin-right: 0.15em;
      color: var(--tl-glyph);
      opacity: 0.55;
      transition: opacity var(--tl-settle) var(--tl-ease-out);
    }

    .thought-line[data-working] .thought-line__glyph {
      opacity: 1;
      animation: thought-line-breathe var(--tl-breath) var(--tl-ease-in-out) infinite;
    }

    @keyframes thought-line-breathe {
      0%, 100% {
        opacity: var(--tl-trough);
      }
      50% {
        opacity: 1;
      }
    }

    .thought-line__glyph svg {
      display: block;
      width: 100%;
      height: 100%;
    }

    .thought-line__dot {
      width: 0.5em;
      height: 0.5em;
      margin: auto;
      border-radius: 50%;
      background: currentColor;
    }

    .thought-line__label {
      display: inline-grid;
    }

    .thought-line__text {
      grid-area: 1 / 1;
      width: max-content;
      opacity: 0;
      filter: blur(var(--tl-blur));
      transition:
        opacity var(--tl-settle) var(--tl-ease-out),
        filter var(--tl-settle) var(--tl-ease-out);
    }

    .thought-line__text[data-active] {
      opacity: 1;
      filter: blur(0);
    }

    .thought-line__text--done[data-active] {
      opacity: var(--tl-done);
    }

    .thought-line__breath {
      display: inline-block;
    }

    .thought-line[data-working] .thought-line__breath[data-shimmer] {
      background: linear-gradient(
        100deg,
        color-mix(in srgb, var(--tl-color) 48%, transparent) 30%,
        var(--tl-color) 50%,
        color-mix(in srgb, var(--tl-color) 48%, transparent) 70%
      );
      background-size: 250% 100%;
      background-position: 125% 0;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      -webkit-text-fill-color: transparent;
      animation: thought-line-shimmer var(--tl-shimmer) linear infinite;
    }

    @keyframes thought-line-shimmer {
      to {
        background-position: -125% 0;
      }
    }

    .thought-line__timer {
      font-variant-numeric: tabular-nums;
      opacity: var(--tl-timer);
      transition:
        opacity var(--tl-settle) ease,
        transform var(--tl-settle) var(--tl-ease-in-out);
    }

    .thought-line__timer[data-done] {
      opacity: var(--tl-done);
    }

    .thought-line__chevron {
      display: inline-flex;
      margin-left: 0.1em;
      opacity: 0;
      transition:
        opacity 200ms ease,
        transform 200ms var(--tl-ease-out);
    }

    .thought-line__chevron[data-on] {
      opacity: 0.55;
    }

    .thought-line[data-open] .thought-line__chevron {
      transform: rotate(180deg);
    }

    .thought-line__sr {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    .thought-line__trace {
      display: grid;
      grid-template-rows: 0fr;
      width: 100%;
      max-width: 100%;
      transition: grid-template-rows var(--tl-settle) var(--tl-ease-out);
    }

    .thought-line__trace[data-open] {
      grid-template-rows: 1fr;
    }

    .thought-line__fold {
      min-height: 0;
      overflow: hidden;
    }

    .thought-line__steps {
      display: flex;
      flex-direction: column;
      gap: 0.45em;
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      padding: 0.6em 0 0.2em 1.55em;
      font-size: 0.875em;
      font-weight: 400;
      white-space: normal;
    }

    .thought-line__step {
      display: flex;
      align-items: flex-start;
      gap: 0.5em;
      opacity: 1;
      transform: translateY(0);
      transition:
        opacity 200ms var(--tl-ease-out),
        transform 200ms var(--tl-ease-out);
    }

    @starting-style {
      .thought-line__step {
        opacity: 0;
        transform: translateY(-4px);
      }
    }

    .thought-line__mark {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 1em;
      height: 1em;
      margin-top: 0.15em;
      opacity: 0.65;
      color: var(--tl-glyph);
    }

    .thought-line__pulse {
      display: block;
      width: 0.42em;
      height: 0.42em;
      border-radius: 50%;
      background: currentColor;
      animation: thought-line-pulse 1.6s var(--tl-ease-in-out) infinite;
    }

    @keyframes thought-line-pulse {
      0%, 100% {
        opacity: 0.5;
      }
      50% {
        opacity: 1;
      }
    }

    .thought-line__step-text {
      overflow-wrap: anywhere;
      transition: opacity var(--tl-settle) ease;
    }

    .thought-line__step[data-done] .thought-line__step-text {
      opacity: 0.65;
    }

    @media (prefers-reduced-motion: reduce) {
      .thought-line__text {
        filter: none !important;
        transition: opacity var(--tl-settle) ease;
      }
      .thought-line__timer {
        transition: opacity var(--tl-settle) ease;
      }
      .thought-line__step {
        transform: none !important;
        transition: opacity 200ms ease;
      }
      .thought-line__pulse {
        animation-duration: 2.4s;
      }
    }
  `]
})
export class ThoughtLineComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() label = 'Thinking…';
  @Input() doneLabel = '';
  @Input() glyph: 'sparkle' | 'dot' | 'none' = 'sparkle';
  @Input() steps: string[] = [];
  @Input() collapsible = true;
  @Input() collapseOnSettle = true;
  @Input() color = 'currentColor';
  @Input() glyphColor = '';
  @Input() fontSize = 15;
  @Input() breathPeriod = 1.6;
  @Input() breathDepth = 0.45;
  @Input() shimmer = true;
  @Input() shimmerDuration = 1.8;
  @Input() settleDuration = 350;
  @Input() settleBlur = 2;
  @Input() working = true;
  @Input() settleAfter = 0;
  @Input() elapsed?: number;
  @Input() showTimer = true;

  @Output() settled = new EventEmitter<number>();

  @ViewChild('stackEl') stackEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('workEl') workEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('doneEl') doneEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('timerEl') timerEl?: ElementRef<HTMLSpanElement>;

  private readonly reducedMotion =
    typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  readonly autoSettled = signal(false);
  readonly open = signal(true);
  readonly deciseconds = signal(0);

  private timerId: ReturnType<typeof setInterval> | null = null;
  private resizeObserver?: ResizeObserver;
  private prevWorkingState = true;

  readonly isWorking = computed(() => this.working && !this.autoSettled());
  readonly canToggle = computed(() => this.steps.length > 0 && this.collapsible);
  readonly useShimmer = computed(() => this.shimmer && !this.reducedMotion);
  readonly effectivePeriod = computed(() => (this.reducedMotion ? this.breathPeriod * 1.5 : this.breathPeriod));
  readonly trough = computed(() => {
    const depth = this.reducedMotion ? Math.min(this.breathDepth, 0.2) : this.breathDepth;
    return 1 - depth;
  });
  readonly resolvedDoneLabel = computed(() => this.doneLabel || (this.showTimer ? 'Thought for' : 'Done thinking'));
  readonly timerText = computed(() => fmt(this.deciseconds()));
  readonly announceText = computed(() => {
    if (this.isWorking()) return this.label;
    return this.showTimer ? `${this.resolvedDoneLabel()} ${spoken(this.deciseconds())}` : this.resolvedDoneLabel();
  });

  ngAfterViewInit(): void {
    this.syncOpenState();
    this.syncClock();
    this.observeLabelWidths();
    this.placeTimer(false);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['working'] && this.working) {
      this.autoSettled.set(false);
    }
    if (changes['working'] || changes['collapseOnSettle']) {
      this.syncOpenState();
    }
    if (changes['working'] || changes['elapsed'] || changes['settleAfter']) {
      this.syncClock();
    }
    if (changes['working'] || changes['label'] || changes['doneLabel'] || changes['fontSize'] || changes['showTimer']) {
      const glide = this.prevWorkingState !== this.isWorking();
      this.prevWorkingState = this.isWorking();
      queueMicrotask(() => this.placeTimer(glide));
    }
  }

  ngOnDestroy(): void {
    this.stopClock();
    this.resizeObserver?.disconnect();
  }

  toggleOpen(): void {
    if (this.canToggle()) {
      this.open.update((v) => !v);
    }
  }

  private syncOpenState(): void {
    if (this.isWorking()) {
      this.open.set(true);
    } else if (this.collapseOnSettle) {
      this.open.set(false);
    }
  }

  private syncClock(): void {
    this.stopClock();

    if (this.elapsed != null) {
      this.deciseconds.set(Math.max(0, Math.round(this.elapsed * 10)));
      return;
    }

    if (!this.isWorking()) {
      return;
    }

    const startedAt = performance.now();
    this.deciseconds.set(0);
    this.timerId = setInterval(() => {
      const ds = Math.floor((performance.now() - startedAt) / 100);
      this.deciseconds.set(ds);
      if (this.settleAfter > 0 && ds >= Math.round(this.settleAfter * 10)) {
        this.autoSettled.set(true);
        this.stopClock();
        this.syncOpenState();
        this.settled.emit(ds / 10);
      }
    }, 100);
  }

  private stopClock(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private observeLabelWidths(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(() => this.placeTimer(false));
    if (this.workEl?.nativeElement) this.resizeObserver.observe(this.workEl.nativeElement);
    if (this.doneEl?.nativeElement) this.resizeObserver.observe(this.doneEl.nativeElement);
  }

  private placeTimer(glide: boolean): void {
    const t = this.timerEl?.nativeElement;
    const stack = this.stackEl?.nativeElement;
    const active = this.isWorking() ? this.workEl?.nativeElement : this.doneEl?.nativeElement;
    if (!t || !stack || !active) return;

    const shift = active.offsetWidth - stack.offsetWidth;
    if (!glide) t.style.transition = 'none';
    t.style.transform = `translateX(${shift}px)`;
    if (!glide) {
      void t.offsetWidth;
      t.style.transition = '';
    }
  }
}
