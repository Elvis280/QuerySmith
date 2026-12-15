import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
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

export interface PromptBarSendEvent {
  text: string;
}

const LINE = 22;

const DEFAULT_COMMANDS: PromptBarCommand[] = [
  { key: 'chart', name: '/chart', description: 'Visualize results as a chart', insertText: 'Show as a bar chart: ' },
  { key: 'top10', name: '/top10', description: 'Preview top 10 records', insertText: 'Show the top 10 rows from ' },
  { key: 'count', name: '/count', description: 'Aggregate count by column', insertText: 'Count records grouped by ' },
  { key: 'explain', name: '/explain', description: 'Summarize schema relationships', insertText: 'Explain the relationships of ' }
];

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
      [style.--pb-bg]="background"
      [style.--pb-ink]="color"
      [style.--pb-menu]="menuBackground"
      [style.--pb-w.px]="width"
      [style.--pb-radius.px]="radius"
      [style.--pb-press]="pressScale"
    >
      @if (openKind(); as kind) {
        <div
          class="prompt-bar__menu"
          role="listbox"
          [attr.aria-label]="kind === 'at' ? 'Tables' : 'Commands'"
          [attr.data-kind]="kind"
        >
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
            </button>
          }
          @if (menuList().length === 0) {
            <div class="prompt-bar__empty">No matches for “{{ menuQuery() }}”</div>
          }
        </div>
      }

      <div
        class="prompt-bar__field"
        role="presentation"
        (click)="focusInput()"
      >
        <div class="prompt-bar__row-input">
          <textarea
            #inputEl
            class="prompt-bar__input"
            rows="1"
            [value]="draft()"
            [placeholder]="placeholder"
            aria-label="Prompt"
            (input)="onInput($event)"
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
            @if (busy) {
              <svg class="prompt-bar__glyph" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            } @else {
              <svg
                class="prompt-bar__glyph"
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M12 19V5" />
                <path d="M5 12l7-7 7 7" />
              </svg>
            }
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
      position: relative;
      width: min(100%, var(--pb-w, 760px));
      color: var(--pb-ink, #f8fafc);
      font-family: inherit;
    }

    .prompt-bar__field {
      position: relative;
      background: var(--pb-bg, #0f172a);
      border-radius: var(--pb-radius, 16px);
      border: 1px solid rgba(148, 163, 184, 0.24);
      padding: 10px 12px 10px 16px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
      transition: border-color 160ms ease, box-shadow 160ms ease;
      cursor: text;
    }

    .prompt-bar__field:focus-within {
      border-color: rgba(37, 89, 237, 0.5);
      box-shadow: 0 12px 34px rgba(37, 89, 237, 0.12);
    }

    .prompt-bar__row-input {
      display: flex;
      align-items: flex-end;
      gap: 10px;
    }

    .prompt-bar__input {
      flex: 1;
      min-height: 22px;
      max-height: 110px;
      border: 0;
      outline: none;
      resize: none;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 15px;
      line-height: 22px;
      padding: 6px 0;
    }

    .prompt-bar__input::placeholder {
      color: #78839a;
    }

    .prompt-bar__send {
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 12px;
      border: 0;
      display: grid;
      place-items: center;
      background: #e2e8f0;
      color: #64748b;
      cursor: default;
      transition: background-color 150ms ease, color 150ms ease, transform 120ms ease;
    }

    .prompt-bar__send[data-armed] {
      background: #2559ed;
      color: #ffffff;
      cursor: pointer;
    }

    .prompt-bar__send[data-armed]:hover {
      background: #1d4ed8;
    }

    .prompt-bar__send[data-pressed] {
      transform: scale(var(--pb-press, 0.96));
    }

    .prompt-bar__glyph {
      width: 18px;
      height: 18px;
    }

    .prompt-bar__menu {
      position: absolute;
      left: 0;
      right: 0;
      bottom: calc(100% + 8px);
      z-index: 30;
      max-height: 240px;
      overflow-y: auto;
      padding: 6px;
      border-radius: 14px;
      background: var(--pb-menu, #1e293b);
      border: 1px solid rgba(148, 163, 184, 0.24);
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.16);
    }

    .prompt-bar__glow {
      position: absolute;
      left: 6px;
      right: 6px;
      border-radius: 10px;
      background: rgba(37, 89, 237, 0.1);
      pointer-events: none;
      opacity: 0;
      transition: top 120ms ease, height 120ms ease, opacity 120ms ease;
    }

    .prompt-bar__row {
      position: relative;
      z-index: 1;
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: 13.5px;
      text-align: left;
      cursor: pointer;
    }

    .prompt-bar__row-icon {
      display: grid;
      place-items: center;
      color: #2559ed;
    }

    .prompt-bar__row-name {
      font-weight: 600;
    }

    .prompt-bar__row-desc {
      margin-left: auto;
      font-size: 12px;
      color: #64748b;
    }

    .prompt-bar__empty {
      padding: 10px 12px;
      font-size: 13px;
      color: #64748b;
      text-align: center;
    }

    @media (prefers-reduced-motion: reduce) {
      .prompt-bar__glow,
      .prompt-bar__send {
        transition: none;
      }
      .prompt-bar__send[data-pressed] {
        transform: none;
      }
    }
  `]
})
export class PromptBarComponent implements AfterViewInit {
  @Input() placeholder = 'Ask anything about your data...';
  @Input() sources: PromptBarSource[] = [];
  @Input() commands: PromptBarCommand[] = DEFAULT_COMMANDS;
  @Input() busy = false;
  @Input() background = '#0f172a';
  @Input() color = '#f8fafc';
  @Input() menuBackground = '#1e293b';
  @Input() width = 760;
  @Input() radius = 16;
  @Input() maxRows = 5;
  @Input() pressScale = 0.96;

  @Output() sendPrompt = new EventEmitter<PromptBarSendEvent>();
  @Output() stopPrompt = new EventEmitter<void>();

  @ViewChild('rootEl') rootEl?: ElementRef<HTMLDivElement>;
  @ViewChild('inputEl') inputEl?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('glowEl') glowEl?: ElementRef<HTMLSpanElement>;

  readonly draft = signal('');
  readonly dismissed = signal(false);
  readonly activeIndex = signal(0);
  readonly pressed = signal(false);

  private lastOpenKind: string | null = null;

  readonly token = computed(() => (this.dismissed() ? null : parseToken(this.draft())));
  readonly openKind = computed<'at' | 'slash' | null>(() => this.token()?.kind ?? null);
  readonly menuQuery = computed(() => this.token()?.query ?? '');

  readonly menuList = computed<Array<{ key: string; name: string; description?: string; insertText?: string }>>(() => {
    const kind = this.openKind();
    const q = this.menuQuery();
    if (kind === 'at') {
      return this.sources.filter((s) => s.name.toLowerCase().includes(q));
    }
    if (kind === 'slash') {
      return this.commands.filter((c) => c.name.replace(/^\//, '').toLowerCase().startsWith(q));
    }
    return [];
  });

  readonly cursor = computed(() => {
    const len = this.menuList().length;
    return Math.min(this.activeIndex(), Math.max(0, len - 1));
  });

  readonly armed = computed(() => this.busy || this.draft().trim().length > 0);

  ngAfterViewInit(): void {
    this.syncTextareaHeight();
  }

  focusInput(): void {
    this.inputEl?.nativeElement.focus({ preventScroll: true });
  }

  setActiveIndex(index: number): void {
    this.activeIndex.set(index);
    queueMicrotask(() => this.syncMenuGlow());
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLTextAreaElement).value;
    this.draft.set(value);
    this.dismissed.set(false);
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
        this.lastOpenKind = null;
      }
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      this.submit();
    }
  }

  pickRow(row: { key: string; name: string; insertText?: string }): void {
    const kind = this.openKind();
    const current = this.draft();
    const t = this.token();
    const head = t ? current.slice(0, t.start) : current;
    if (kind === 'at') {
      this.draft.set(`${head}${row.name} `);
    } else {
      this.draft.set(`${head}${row.insertText ?? `${row.name} `}`);
    }
    this.dismissed.set(false);
    this.lastOpenKind = null;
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
    this.sendPrompt.emit({ text });
    this.draft.set('');
    this.dismissed.set(false);
    this.lastOpenKind = null;
    this.focusInput();
    queueMicrotask(() => this.syncTextareaHeight());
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
    if (!glow || !kind) return;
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
}
