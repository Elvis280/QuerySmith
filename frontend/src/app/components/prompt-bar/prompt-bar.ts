import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  EventEmitter,
  SimpleChanges,
  ViewChild,
  computed,
  signal
} from '@angular/core';

export interface PromptBarSource {
  key: string;
  name: string;
  description?: string;
}

export interface PromptBarCommand {
  key: string;
  name: string;
  description?: string;
  insertText?: string;
}

export interface PromptBarModel {
  key: string;
  name: string;
  tag?: string;
}

export interface PromptBarSendEvent {
  text: string;
  model?: PromptBarModel;
  effort: string;
}

const ARROW_UP = [12, 4.5, 18.5, 11, 14.25, 11, 14.25, 19.5, 9.75, 19.5, 9.75, 11, 5.5, 11];
const SQUARE = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
const LINE = 22;
const EDGE = 11;

const DEFAULT_COMMANDS: PromptBarCommand[] = [
  { key: 'chart', name: '/chart', description: 'Visualize results as a chart', insertText: 'Show as a bar chart: ' },
  { key: 'top10', name: '/top10', description: 'Preview top 10 records', insertText: 'Show the top 10 rows from ' },
  { key: 'count', name: '/count', description: 'Aggregate count by column', insertText: 'Count records grouped by ' },
  { key: 'explain', name: '/explain', description: 'Summarize schema relationships', insertText: 'Explain the relationships of ' }
];

const DEFAULT_MODELS: PromptBarModel[] = [
  { key: 'gpt-oss-120b', name: 'GPT-OSS 120B', tag: 'Groq' }
];

const DEFAULT_EFFORTS = ['Low', 'Medium', 'High', 'Extra', 'Max'];

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function pathAt(a: number[], b: number[], t: number): string {
  let d = '';
  for (let i = 0; i < a.length; i += 2) {
    d += `${i ? 'L' : 'M'}${mix(a[i], b[i], t).toFixed(2)} ${mix(a[i + 1], b[i + 1], t).toFixed(2)}`;
  }
  return `${d}Z`;
}

// Cubic-bezier (0.77, 0, 0.175, 1) approximation for smooth morphing
function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function parseToken(draft: string): { kind: 'at' | 'slash'; query: string; start: number } | null {
  const m = /(^|\s)([@/])([\w.-]*)$/.exec(draft);
  if (!m) return null;
  return {
    kind: m[2] === '@' ? 'at' : 'slash',
    query: m[3].toLowerCase(),
    start: m.index + m[1].length
  };
}

@Component({
  selector: 'app-prompt-bar',
  standalone: true,
  template: `
    <div
      #rootEl
      class="prompt-bar"
      [attr.data-busy]="busy ? '' : null"
      [attr.data-max]="maxed() ? '' : null"
      [style.--pb-bg]="background"
      [style.--pb-ink]="color"
      [style.--pb-menu]="menuBackground"
      [style.--pb-w.px]="width"
      [style.--pb-radius.px]="radius"
      [style.--pb-spark]="sparkColor"
      [style.--pb-press]="pressScale"
    >
      @if (openKind(); as kind) {
        <div
          class="prompt-bar__menu"
          [attr.role]="kind === 'effort' ? 'dialog' : 'listbox'"
          [attr.aria-label]="kind === 'at' ? 'Tables' : kind === 'slash' ? 'Commands' : kind === 'model' ? 'Models' : 'Effort'"
          [attr.data-kind]="kind"
        >
          @if (kind === 'effort') {
            <div class="prompt-bar__effort-head">
              <span class="prompt-bar__effort-title">Effort</span>
              <span class="prompt-bar__effort-level">{{ level() }}</span>
              <span class="prompt-bar__effort-help" title="Higher effort retrieves broader context">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <path d="M12 17h.01" />
                </svg>
              </span>
            </div>
            <div class="prompt-bar__effort-ends">
              <span>Faster</span>
              <span>Smarter</span>
            </div>
            <div
              #effortTrack
              class="prompt-bar__effort-track"
              role="slider"
              tabindex="0"
              aria-label="Effort"
              [attr.aria-valuemin]="0"
              [attr.aria-valuemax]="efforts.length - 1"
              [attr.aria-valuenow]="effortIndex()"
              [attr.aria-valuetext]="level()"
              [style.--pb-effort-x]="stepAt(effortIndex())"
              [style.--pb-effort-fill]="fillAt(effortIndex())"
              (pointerdown)="onEffortPointerDown($event)"
              (pointermove)="onEffortPointerMove($event)"
              (keydown)="onEffortKey($event)"
            >
              <span class="prompt-bar__effort-fill"></span>
              @for (label of efforts; track label; let i = $index) {
                <i class="prompt-bar__effort-dot" [style.left]="stepAt(i)"></i>
              }
              <span class="prompt-bar__effort-thumb"></span>
            </div>
          } @else {
            <span #glowEl class="prompt-bar__glow" aria-hidden="true"></span>
            @for (row of menuList(); track row.key; let i = $index) {
              <button
                type="button"
                role="option"
                [attr.aria-selected]="i === cursor()"
                class="prompt-bar__row"
                (mousedown)="$event.preventDefault()"
                (pointerenter)="setActiveIndex(i)"
                (click)="pickRow(row)"
              >
                @if (kind === 'at') {
                  <span class="prompt-bar__row-icon">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <path d="M3 9h18M9 21V9" />
                    </svg>
                  </span>
                }
                <span class="prompt-bar__row-name">{{ row.name }}</span>
                @if (row.description) {
                  <span class="prompt-bar__row-desc">{{ row.description }}</span>
                }
                @if (kind === 'model') {
                  @if (row.tag) {
                    <span class="prompt-bar__row-tag">{{ row.tag }}</span>
                  }
                  <span class="prompt-bar__row-check" [attr.data-on]="row.key === currentModel()?.key ? '' : null">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                }
              </button>
            }
            @if (menuList().length === 0) {
              <div class="prompt-bar__empty">No matches for “{{ menuQuery() }}”</div>
            }
          }
        </div>
      }

      <div
        class="prompt-bar__field"
        role="presentation"
        [attr.data-max]="maxed() ? '' : null"
        (pointerdown)="onFieldPointerDown($event)"
        (click)="focusInput()"
      >
        <canvas #sparkCanvas class="prompt-bar__sparks" aria-hidden="true"></canvas>

        <div class="prompt-bar__row-input">
          <span class="prompt-bar__lead-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2l2.1 6.2L20.5 10.5l-6.4 2.3L12 19l-2.1-6.2L3.5 10.5l6.4-2.3L12 2Z" />
            </svg>
          </span>
          <textarea
            #inputEl
            class="prompt-bar__input"
            rows="1"
            [value]="draft()"
            [placeholder]="placeholder"
            aria-label="Prompt"
            (input)="onInput($event)"
            (focus)="closeMenus()"
            (keydown)="onKeyDown($event)"
          ></textarea>

          <button
            type="button"
            class="prompt-bar__send"
            [disabled]="!armed()"
            [attr.aria-label]="busy ? 'Stop' : 'Send'"
            [attr.data-armed]="armed() ? '' : null"
            [attr.data-pressed]="pressed() ? '' : null"
            (mousedown)="$event.preventDefault()"
            (pointerdown)="onSendPointerDown($event)"
            (pointerup)="pressed.set(false)"
            (pointercancel)="pressed.set(false)"
            (pointerleave)="pressed.set(false)"
            (click)="onSendClick()"
          >
            <svg
              #glyphSvg
              class="prompt-bar__glyph"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="currentColor"
              stroke="currentColor"
              stroke-width="2"
              stroke-linejoin="round"
            >
              <path #glyphPath [attr.d]="initialGlyphPath" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      justify-content: center;
      width: 100%;
    }

    .prompt-bar {
      --pb-bg: #0f172a;
      --pb-ink: #f8fafc;
      --pb-menu: #1e293b;
      --pb-w: 760px;
      --pb-radius: 16px;
      --pb-press: 0.96;
      --pb-spark: #38bdf8;
      --pb-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
      --pb-muted: color-mix(in srgb, var(--pb-ink) 55%, transparent);
      --pb-hover: color-mix(in srgb, var(--pb-ink) 8%, transparent);

      position: relative;
      width: min(var(--pb-w), 100%);
      color: var(--pb-ink);
      font-family: inherit;
      font-size: 14px;
      line-height: 22px;
    }

    .prompt-bar__menu {
      position: absolute;
      right: 0;
      bottom: calc(100% + 8px);
      left: 0;
      z-index: 20;
      max-height: 240px;
      overflow-y: auto;
      padding: 4px;
      border-radius: 12px;
      border: 1px solid color-mix(in srgb, var(--pb-ink) 10%, transparent);
      background: var(--pb-menu);
      box-shadow:
        0 14px 34px -10px rgba(9, 9, 11, 0.16),
        0 1px 2px rgba(9, 9, 11, 0.06);
      transform-origin: bottom center;
      animation: prompt-bar-pop 180ms var(--pb-ease-out) both;
    }

    .prompt-bar__menu[data-kind='model'] {
      right: auto;
      width: 220px;
      transform-origin: bottom left;
    }

    .prompt-bar__menu[data-kind='effort'] {
      right: auto;
      width: 248px;
      padding: 12px 14px 14px;
      overflow: visible;
      transform-origin: bottom left;
    }

    @keyframes prompt-bar-pop {
      from {
        opacity: 0;
        transform: translateY(4px) scale(0.98);
      }
    }

    .prompt-bar__glow {
      position: absolute;
      right: 4px;
      left: 4px;
      border-radius: 8px;
      background: var(--pb-hover);
      opacity: 0;
      pointer-events: none;
      transition:
        top 220ms var(--pb-ease-out),
        height 220ms var(--pb-ease-out),
        opacity 150ms ease;
    }

    .prompt-bar__row {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      height: 36px;
      padding: 0 8px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      outline: none;
      -webkit-tap-highlight-color: transparent;
    }

    .prompt-bar__row-icon {
      display: inline-flex;
      flex: none;
      justify-content: center;
      width: 20px;
      color: color-mix(in srgb, var(--pb-ink) 70%, transparent);
    }

    .prompt-bar__row-name {
      flex: none;
      font-size: 13px;
      font-weight: 500;
    }

    .prompt-bar__row-desc {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      color: var(--pb-muted);
      font-size: 12px;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .prompt-bar__row-tag {
      flex: none;
      margin-left: auto;
      color: var(--pb-muted);
      font-size: 11px;
    }

    .prompt-bar__row-check {
      display: inline-flex;
      flex: none;
      justify-content: center;
      width: 16px;
      opacity: 0;
      color: var(--pb-spark);
    }

    .prompt-bar__row-check[data-on] {
      opacity: 1;
    }

    .prompt-bar__empty {
      display: flex;
      align-items: center;
      height: 36px;
      padding: 0 8px;
      color: var(--pb-muted);
      font-size: 12px;
    }

    .prompt-bar__field {
      position: relative;
      isolation: isolate;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px;
      border-radius: var(--pb-radius);
      border: 1px solid color-mix(in srgb, var(--pb-ink) 12%, transparent);
      background: var(--pb-bg);
      box-shadow: 0 10px 30px -12px rgba(9, 9, 11, 0.14);
      cursor: text;
      transition: border-color 200ms ease, box-shadow 200ms ease;
    }

    .prompt-bar__field:focus-within {
      border-color: color-mix(in srgb, var(--pb-spark) 55%, transparent);
      box-shadow: 0 12px 32px -12px color-mix(in srgb, var(--pb-spark) 22%, rgba(9, 9, 11, 0.12));
    }

    .prompt-bar__field::before {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      border-radius: inherit;
      background: radial-gradient(
        140% 120% at 0% 100%,
        color-mix(in srgb, var(--pb-spark) 22%, transparent),
        transparent 62%
      );
      opacity: 0;
      pointer-events: none;
      transition: opacity 500ms ease;
    }

    .prompt-bar__field[data-max]::before {
      opacity: 1;
    }

    .prompt-bar__sparks {
      position: absolute;
      inset: 0;
      z-index: -1;
      width: 100%;
      height: 100%;
      border-radius: inherit;
      pointer-events: none;
    }

    .prompt-bar__row-input {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
    }

    .prompt-bar__lead-icon {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      color: var(--pb-spark);
      opacity: 0.9;
    }

    .prompt-bar__input {
      display: block;
      flex: 1 1 auto;
      min-width: 0;
      padding: 4px 0;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 14px;
      line-height: 22px;
      resize: none;
      outline: none;
      overflow-wrap: anywhere;
    }

    .prompt-bar__input::placeholder {
      color: color-mix(in srgb, var(--pb-ink) 45%, transparent);
    }

    @media (pointer: coarse) {
      .prompt-bar__input {
        font-size: 16px;
      }
    }

    .prompt-bar__bar {
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .prompt-bar__spacer {
      flex: 1 1 auto;
    }

    .prompt-bar__tool,
    .prompt-bar__pick,
    .prompt-bar__send {
      flex: none;
      border: 0;
      font: inherit;
      cursor: pointer;
      outline: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-tap-highlight-color: transparent;
      touch-action: manipulation;
    }

    .prompt-bar__tool {
      display: inline-grid;
      place-items: center;
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 8px;
      background: transparent;
      color: color-mix(in srgb, var(--pb-ink) 60%, transparent);
      transition:
        background-color 150ms ease,
        color 150ms ease,
        transform 160ms var(--pb-ease-out);
    }

    .prompt-bar__tool:active {
      transform: scale(0.94);
    }

    .prompt-bar__pick {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 28px;
      padding: 0 8px;
      border-radius: 8px;
      background: transparent;
      color: color-mix(in srgb, var(--pb-ink) 70%, transparent);
      font-size: 12px;
      font-weight: 500;
      transition:
        background-color 150ms ease,
        color 150ms ease;
    }

    .prompt-bar__tool[data-on],
    .prompt-bar__pick[data-on] {
      background: var(--pb-hover);
      color: var(--pb-ink);
    }

    @media (hover: hover) and (pointer: fine) {
      .prompt-bar__tool:hover,
      .prompt-bar__pick:hover {
        background: var(--pb-hover);
        color: var(--pb-ink);
      }
    }

    .prompt-bar__pick[data-max] {
      color: var(--pb-spark);
    }

    .prompt-bar__effort-head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      line-height: 18px;
    }

    .prompt-bar__effort-title {
      color: var(--pb-muted);
    }

    .prompt-bar__effort-level {
      font-weight: 500;
    }

    .prompt-bar__effort-help {
      display: inline-flex;
      margin-left: auto;
      color: var(--pb-muted);
    }

    .prompt-bar__effort-ends {
      display: flex;
      justify-content: space-between;
      margin-top: 12px;
      color: var(--pb-muted);
      font-size: 12px;
      line-height: 16px;
    }

    .prompt-bar__effort-track {
      position: relative;
      height: 22px;
      margin-top: 8px;
      border-radius: 11px;
      background: var(--pb-hover);
      cursor: pointer;
      outline: none;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }

    .prompt-bar__effort-fill {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      width: var(--pb-effort-fill);
      border-radius: 11px;
      background: color-mix(in srgb, var(--pb-ink) 18%, transparent);
      transition:
        width 220ms var(--pb-ease-out),
        background-color 300ms ease;
    }

    .prompt-bar__effort-dot {
      position: absolute;
      top: 50%;
      width: 4px;
      height: 4px;
      margin: -2px 0 0 -2px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--pb-ink) 30%, transparent);
    }

    .prompt-bar__effort-thumb {
      position: absolute;
      top: -3px;
      left: var(--pb-effort-x);
      width: 14px;
      height: 28px;
      margin-left: -7px;
      border-radius: 7px;
      background: var(--pb-ink);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
      transition:
        left 220ms var(--pb-ease-out),
        background-color 300ms ease;
    }

    .prompt-bar[data-max] .prompt-bar__effort-fill {
      background: color-mix(in srgb, var(--pb-spark) 35%, transparent);
    }

    .prompt-bar[data-max] .prompt-bar__effort-thumb {
      background: var(--pb-spark);
    }

    .prompt-bar__send {
      position: relative;
      display: inline-grid;
      place-items: center;
      width: 36px;
      height: 36px;
      padding: 0;
      border-radius: 10px;
      background: #e2e8f0;
      color: #64748b;
      transition:
        background 200ms ease,
        color 200ms ease,
        transform 160ms var(--pb-ease-out),
        box-shadow 200ms ease;
    }

    .prompt-bar__send:disabled {
      cursor: default;
    }

    .prompt-bar__send[data-armed] {
      background: #2559ed;
      color: #ffffff;
      box-shadow: 0 6px 16px -4px rgba(37, 89, 237, 0.45);
    }

    .prompt-bar__send[data-pressed] {
      transform: scale(var(--pb-press));
    }

    .prompt-bar__glyph {
      display: block;
      width: 16px;
      height: 16px;
      transform-origin: 50% 50%;
    }

    @media (prefers-reduced-motion: reduce) {
      .prompt-bar__menu {
        animation: none;
      }
      .prompt-bar__glow {
        transition: opacity 150ms ease;
      }
      .prompt-bar__effort-fill,
      .prompt-bar__effort-thumb {
        transition: background-color 300ms ease;
      }
      .prompt-bar__tool:active,
      .prompt-bar__send[data-pressed] {
        transform: none;
      }
    }
  `]
})
export class PromptBarComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() placeholder = 'Ask anything about your data...';
  @Input() sources: PromptBarSource[] = [];
  @Input() commands: PromptBarCommand[] = DEFAULT_COMMANDS;
  @Input() models: PromptBarModel[] = DEFAULT_MODELS;
  @Input() efforts: string[] = DEFAULT_EFFORTS;
  @Input() defaultEffort = '';
  @Input() busy = false;
  @Input() background = '#0f172a';
  @Input() color = '#f8fafc';
  @Input() menuBackground = '#1e293b';
  @Input() sparkColor = '#38bdf8';
  @Input() sparkBoost = 1;
  @Input() width = 760;
  @Input() radius = 16;
  @Input() maxRows = 5;
  @Input() morphDuration = 240;
  @Input() squash = 0.12;
  @Input() tilt = 8;
  @Input() pressScale = 0.96;

  @Output() sendPrompt = new EventEmitter<PromptBarSendEvent>();
  @Output() stopPrompt = new EventEmitter<void>();
  @Output() effortChange = new EventEmitter<string>();

  @ViewChild('rootEl') rootEl?: ElementRef<HTMLDivElement>;
  @ViewChild('inputEl') inputEl?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('glowEl') glowEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('sparkCanvas') sparkCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('glyphSvg') glyphSvg?: ElementRef<SVGSVGElement>;
  @ViewChild('glyphPath') glyphPath?: ElementRef<SVGPathElement>;

  readonly draft = signal('');
  readonly plusOpen = signal(false);
  readonly modelOpen = signal(false);
  readonly effortOpen = signal(false);
  readonly dismissed = signal(false);
  readonly activeIndex = signal(0);
  readonly pressed = signal(false);
  readonly selectedModelKey = signal('');
  readonly effortIndex = signal(2);

  readonly initialGlyphPath = pathAt(ARROW_UP, SQUARE, 0);

  private morphProgress = 0;
  private morphRaf = 0;
  private sparkRaf = 0;
  private sparkResizeObserver?: ResizeObserver;
  private typingEnergy = 0;
  private typingStrokes = 0;
  private lastOpenKind: string | null = null;
  private readonly reducedMotion =
    typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  readonly currentModel = computed(() => {
    const key = this.selectedModelKey();
    return this.models.find((m) => m.key === key) ?? this.models[0];
  });

  readonly token = computed(() => (this.dismissed() ? null : parseToken(this.draft())));

  readonly openKind = computed<'at' | 'slash' | 'model' | 'effort' | null>(() => {
    if (this.plusOpen()) return 'at';
    const t = this.token();
    if (t) return t.kind;
    if (this.modelOpen()) return 'model';
    if (this.effortOpen()) return 'effort';
    return null;
  });

  readonly menuQuery = computed(() => {
    if (this.plusOpen()) return '';
    return this.token()?.query ?? '';
  });

  readonly menuList = computed<Array<{ key: string; name: string; description?: string; tag?: string; insertText?: string }>>(() => {
    const kind = this.openKind();
    const q = this.menuQuery();
    if (kind === 'at') {
      return this.sources.filter((s) => s.name.toLowerCase().includes(q));
    }
    if (kind === 'slash') {
      return this.commands.filter((c) => c.name.replace(/^\//, '').toLowerCase().startsWith(q));
    }
    if (kind === 'model') {
      return this.models;
    }
    return [];
  });

  readonly cursor = computed(() => {
    const len = this.menuList().length;
    return Math.min(this.activeIndex(), Math.max(0, len - 1));
  });

  readonly armed = computed(() => this.busy || this.draft().trim().length > 0);
  readonly level = computed(() => this.efforts[this.effortIndex()] ?? '');
  readonly maxed = computed(() => this.efforts.length > 1 && this.effortIndex() === this.efforts.length - 1);

  ngOnInit(): void {
    const idx = this.efforts.indexOf(this.defaultEffort);
    this.effortIndex.set(idx >= 0 ? idx : Math.max(0, Math.floor((this.efforts.length - 1) / 2)));
  }

  ngAfterViewInit(): void {
    this.syncTextareaHeight();
    if (this.maxed()) {
      this.startSparks();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['busy'] && !changes['busy'].firstChange) {
      this.animateMorph(this.busy ? 1 : 0);
    }
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.morphRaf);
    this.stopSparks();
  }

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.plusOpen() && !this.modelOpen() && !this.effortOpen()) return;
    if (this.rootEl && !this.rootEl.nativeElement.contains(event.target as Node)) {
      this.closeMenus();
    }
  }

  focusInput(): void {
    this.inputEl?.nativeElement.focus({ preventScroll: true });
  }

  closeMenus(): void {
    this.plusOpen.set(false);
    this.modelOpen.set(false);
    this.effortOpen.set(false);
    this.lastOpenKind = null;
  }

  setActiveIndex(index: number): void {
    this.activeIndex.set(index);
    queueMicrotask(() => this.syncMenuGlow());
  }

  onFieldPointerDown(event: PointerEvent): void {
    if (event.target === event.currentTarget || event.target === this.inputEl?.nativeElement) {
      this.closeMenus();
    }
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.draft.set(value);
    this.typingEnergy = Math.min(1.6, this.typingEnergy + 0.22);
    this.typingStrokes = Math.min(4, this.typingStrokes + 1);
    this.dismissed.set(false);
    this.closeMenus();
    this.activeIndex.set(0);
    queueMicrotask(() => {
      this.syncTextareaHeight();
      this.syncMenuGlow();
    });
  }

  onKeyDown(event: KeyboardEvent): void {
    const kind = this.openKind();
    const list = this.menuList();
    if (kind && list.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : list.length - 1;
        this.setActiveIndex((this.cursor() + delta) % list.length);
        return;
      }
      if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
        event.preventDefault();
        this.pickRow(list[this.cursor()]);
        return;
      }
    }
    if (event.key === 'Escape') {
      if (kind) {
        event.preventDefault();
        this.dismissed.set(true);
        this.closeMenus();
      }
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.submit();
    }
  }

  togglePlus(): void {
    this.modelOpen.set(false);
    this.effortOpen.set(false);
    this.activeIndex.set(0);
    this.plusOpen.update((v) => !v);
    this.focusInput();
    queueMicrotask(() => this.syncMenuGlow());
  }

  toggleModel(): void {
    this.plusOpen.set(false);
    this.effortOpen.set(false);
    const idx = Math.max(0, this.models.findIndex((m) => m.key === this.currentModel()?.key));
    this.activeIndex.set(idx);
    this.modelOpen.update((v) => !v);
    this.focusInput();
    queueMicrotask(() => this.syncMenuGlow());
  }

  toggleEffort(): void {
    this.plusOpen.set(false);
    this.modelOpen.set(false);
    this.effortOpen.update((v) => !v);
    this.focusInput();
  }

  pickRow(row: { key: string; name: string; insertText?: string }): void {
    const kind = this.openKind();
    if (kind === 'model') {
      this.selectedModelKey.set(row.key);
      this.modelOpen.set(false);
      this.focusInput();
      return;
    }
    const current = this.draft();
    const t = this.token();
    const head = t ? current.slice(0, t.start) : current;
    if (kind === 'at') {
      this.draft.set(`${head}${row.name} `);
    } else {
      this.draft.set(`${head}${row.insertText ?? `${row.name} `}`);
    }
    this.plusOpen.set(false);
    this.dismissed.set(false);
    this.focusInput();
    queueMicrotask(() => this.syncTextareaHeight());
  }

  onSendPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !this.armed()) return;
    this.pressed.set(true);
  }

  onSendClick(): void {
    if (this.busy) {
      this.stopPrompt.emit();
    } else {
      this.submit();
    }
  }

  submit(): void {
    const text = this.draft().trim();
    if (!text || this.busy) return;
    this.sendPrompt.emit({
      text,
      model: this.currentModel(),
      effort: this.level()
    });
    this.draft.set('');
    this.dismissed.set(false);
    this.closeMenus();
    this.focusInput();
    queueMicrotask(() => this.syncTextareaHeight());
  }

  stepAt(i: number): string {
    return `calc(${EDGE}px + (100% - ${EDGE * 2}px) * ${i / Math.max(1, this.efforts.length - 1)})`;
  }

  fillAt(i: number): string {
    return i === this.efforts.length - 1 ? '100%' : `calc(${this.stepAt(i)} + 7px)`;
  }

  onEffortPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    const el = event.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(event.pointerId);
    } catch {}
    el.focus({ preventScroll: true });
    this.updateEffortFromPointer(event, el);
  }

  onEffortPointerMove(event: PointerEvent): void {
    if (event.buttons & 1) {
      this.updateEffortFromPointer(event, event.currentTarget as HTMLElement);
    }
  }

  onEffortKey(event: KeyboardEvent): void {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : 0;
    if (step) {
      event.preventDefault();
      this.setEffort(this.effortIndex() + step);
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.setEffort(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.setEffort(this.efforts.length - 1);
    } else if (event.key === 'Escape') {
      this.effortOpen.set(false);
      this.focusInput();
    }
  }

  private updateEffortFromPointer(event: PointerEvent, el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    const k = (event.clientX - rect.left - EDGE) / Math.max(1, rect.width - 2 * EDGE);
    this.setEffort(Math.round(k * (this.efforts.length - 1)));
  }

  private setEffort(index: number): void {
    const next = Math.max(0, Math.min(this.efforts.length - 1, index));
    if (next === this.effortIndex()) return;
    this.effortIndex.set(next);
    this.effortChange.emit(this.efforts[next]);
    if (this.maxed()) {
      queueMicrotask(() => this.startSparks());
    } else {
      this.stopSparks();
    }
  }

  private syncTextareaHeight(): void {
    const el = this.inputEl?.nativeElement;
    if (!el) return;
    el.style.height = '0px';
    const max = LINE * this.maxRows;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
  }

  private syncMenuGlow(): void {
    const glow = this.glowEl?.nativeElement;
    const kind = this.openKind();
    if (!glow || !kind || kind === 'effort') return;
    const rows = this.rootEl?.nativeElement.querySelectorAll<HTMLButtonElement>('.prompt-bar__row');
    const row = rows?.[this.cursor()];
    if (!row) {
      glow.style.opacity = '0';
      return;
    }
    const fresh = this.lastOpenKind !== kind;
    this.lastOpenKind = kind;
    if (fresh) glow.style.transition = 'none';
    glow.style.top = `${row.offsetTop}px`;
    glow.style.height = `${row.offsetHeight}px`;
    glow.style.opacity = '1';
    if (fresh) {
      void glow.offsetHeight;
      glow.style.transition = '';
    }
  }

  private animateMorph(target: number): void {
    cancelAnimationFrame(this.morphRaf);
    const start = this.morphProgress;
    if (start === target) return;
    const dir = target > start ? 1 : -1;
    const pathEl = this.glyphPath?.nativeElement;
    const svgEl = this.glyphSvg?.nativeElement;
    if (!pathEl || !svgEl) return;

    if (this.reducedMotion || this.morphDuration <= 0) {
      this.morphProgress = target;
      pathEl.setAttribute('d', pathAt(ARROW_UP, SQUARE, target));
      svgEl.style.transform = '';
      return;
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const raw = Math.min(1, elapsed / this.morphDuration);
      const eased = easeInOutQuart(raw);
      const v = mix(start, target, eased);
      this.morphProgress = v;
      pathEl.setAttribute('d', pathAt(ARROW_UP, SQUARE, v));
      const goo = Math.sin(v * Math.PI);
      const sx = 1 - this.squash * goo;
      svgEl.style.transform = goo ? `rotate(${dir * this.tilt * goo}deg) scale(${sx}, ${1 / sx})` : '';
      if (raw < 1) {
        this.morphRaf = requestAnimationFrame(tick);
      } else {
        this.morphProgress = target;
        svgEl.style.transform = '';
      }
    };
    this.morphRaf = requestAnimationFrame(tick);
  }

  private startSparks(): void {
    if (this.sparkRaf || this.reducedMotion) return;
    const canvas = this.sparkCanvas?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    this.typingStrokes = 0;
    let last = performance.now();
    let w = 0;
    let h = 0;
    let due = 0;
    let speed = 1;
    let pulse = 0;
    let resizePending = false;
    const parts: Array<{ x: number; y: number; r: number; vy: number; sway: number; phase: number; life: number; span: number }> = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawn = (burst: boolean) => {
      parts.push({
        x: Math.random() * w,
        y: burst ? h * (0.2 + Math.random() * 0.8) : h + 3,
        r: 0.9 + Math.random() * 1.1,
        vy: -(7 + Math.random() * 9),
        sway: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
        life: burst ? Math.random() * 1.2 : 0,
        span: 2.4 + Math.random() * 2.4
      });
    };

    const tick = (now: number) => {
      if (resizePending) {
        resizePending = false;
        resize();
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const gain = this.sparkBoost;
      this.typingEnergy *= Math.exp(-dt / 0.8);
      pulse *= Math.exp(-dt / 0.16);
      if (this.typingStrokes > 0) {
        this.typingStrokes = 0;
        if (gain > 0) pulse = 1;
      }
      const energy = this.typingEnergy * gain;
      speed += (1 + energy * 6 - speed) * (1 - Math.exp(-dt / 0.15));
      due += dt;
      while (due > 0.14) {
        due -= 0.14;
        if (parts.length < 30) spawn(false);
      }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = this.sparkColor;
      ctx.shadowColor = this.sparkColor;
      ctx.shadowBlur = 6 + energy * 10 + pulse * 6;
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.life += dt;
        if (p.life > p.span) {
          parts.splice(i, 1);
          continue;
        }
        const k = p.life / p.span;
        const twinkle = 0.7 + 0.3 * Math.sin((now / 160) * (1 + energy) + p.phase);
        p.y += p.vy * dt * speed;
        if (p.y < -4) {
          p.y = h + 3;
          p.x = Math.random() * w;
        }
        const edge = Math.min(1, Math.max(0, p.y / 14), Math.max(0, (h - p.y) / 14));
        ctx.globalAlpha = Math.min(1, Math.sin(k * Math.PI) * (0.9 + energy * 0.25) * twinkle) * edge;
        ctx.beginPath();
        ctx.arc(
          p.x + Math.sin((now / 900) * (1 + energy * 0.8) + p.phase) * p.sway,
          p.y,
          p.r * twinkle * (1 + energy * 0.35),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      this.sparkRaf = requestAnimationFrame(tick);
    };

    resize();
    for (let i = 0; i < 26; i += 1) spawn(true);
    this.sparkResizeObserver = new ResizeObserver(() => {
      resizePending = true;
    });
    this.sparkResizeObserver.observe(canvas);
    this.sparkRaf = requestAnimationFrame(tick);
  }

  private stopSparks(): void {
    cancelAnimationFrame(this.sparkRaf);
    this.sparkRaf = 0;
    this.sparkResizeObserver?.disconnect();
    this.sparkResizeObserver = undefined;
    const canvas = this.sparkCanvas?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
}
