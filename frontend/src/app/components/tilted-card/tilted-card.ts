import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  ViewChild,
  signal
} from '@angular/core';

const FLIP_THRESHOLD = 6;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const parseColor = (value: string): number[] | null => {
  const text = String(value || '').trim();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex) {
    const full = hex[1].length === 3 ? hex[1].replace(/./g, digit => digit + digit) : hex[1];
    return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16));
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map(channel => clamp(Math.round(parseFloat(channel)), 0, 255));
  return null;
};

const toLength = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);

const smoother = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const step = (
  state: Record<string, number>,
  key: string,
  target: number,
  omega: number,
  zeta: number,
  dt: number
) => {
  const velocity = `v${key}`;
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let index = 0; index < steps; index++) {
    state[velocity] += (omega * omega * (target - state[key]) - 2 * zeta * omega * state[velocity]) * h;
    state[key] += state[velocity] * h;
  }
  const settled = Math.abs(target - state[key]) < 0.001 && Math.abs(state[velocity]) < 0.01;
  if (settled) {
    state[key] = target;
    state[velocity] = 0;
  }
  return !settled;
};

@Component({
  selector: 'app-tilted-card',
  standalone: true,
  template: `
    <figure
      #figure
      class="tilted-card"
      [style.width]="toLen(containerWidth)"
      [style.height]="containerHeight === 'auto' ? 'auto' : toLen(containerHeight)"
      [style.aspect-ratio]="aspectRatio || null"
      [style.perspective]="toLen(perspective)"
      [attr.data-interactive]="isInteractive() ? '' : null"
      [attr.tabindex]="isInteractive() ? 0 : null"
      [attr.role]="isInteractive() ? 'button' : null"
      [attr.aria-label]="captionText || altText"
    >
      <div
        #shadowEl
        class="tilted-card__shadow"
        aria-hidden="true"
        [style.width]="toLen(imageWidth)"
        [style.height]="toLen(imageHeight)"
        [style.border-radius]="corner()"
      ></div>

      <div
        #bodyEl
        class="tilted-card__body"
        [style.width]="toLen(imageWidth)"
        [style.height]="toLen(imageHeight)"
        [style.--tc-radius]="corner()"
        [style.--tc-glare-rgb]="glareRgb()"
      >
        <div class="tilted-card__face tilted-card__front">
          @if (imageSrc) {
            <img
              class="tilted-card__img"
              [src]="imageSrc"
              [attr.srcset]="imageSrcSet || null"
              [attr.sizes]="imageSizes || null"
              [alt]="altText"
              loading="lazy"
              decoding="async"
              draggable="false"
              [style.--tc-depth]="-24"
              [style.top]="'-' + bleed() + 'px'"
              [style.left]="'-' + bleed() + 'px'"
              [style.width]="'calc(100% + ' + bleed() * 2 + 'px)'"
              [style.height]="'calc(100% + ' + bleed() * 2 + 'px)'"
            />
          }
          <ng-content />
          <span class="tilted-card__glare" aria-hidden="true"></span>
          <span class="tilted-card__rim" aria-hidden="true"></span>
          <span class="tilted-card__edge" aria-hidden="true"></span>
        </div>
      </div>

      @if (showTooltip && captionText) {
        <figcaption #captionEl class="tilted-card__caption">
          {{ captionText }}
        </figcaption>
      }
    </figure>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }
    .tilted-card {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0;
      outline: none;
      touch-action: pan-y pinch-zoom;
      user-select: none;
      -webkit-user-select: none;
      -webkit-tap-highlight-color: transparent;
    }
    .tilted-card[data-interactive] { cursor: pointer; }
    .tilted-card[data-active] { z-index: 2; }
    .tilted-card__shadow {
      position: absolute;
      inset: 0;
      margin: auto;
      max-width: 100%;
      max-height: 100%;
      background: var(--tc-shadow-color, rgba(9, 9, 11, 0.32));
      filter: blur(22px);
      opacity: 0;
      pointer-events: none;
      will-change: transform, opacity;
    }
    .tilted-card__body {
      position: relative;
      max-width: 100%;
      max-height: 100%;
      transform-style: preserve-3d;
    }
    .tilted-card__face {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: var(--tc-radius);
      border: 1px solid #e4e4e7;
      background: #0f172a;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
      isolation: isolate;
    }
    .tilted-card__img {
      position: absolute;
      display: block;
      max-width: none;
      object-fit: contain;
      pointer-events: none;
      transform: translate3d(
        calc(var(--tc-px, 0) * var(--tc-depth, 0) * 1px),
        calc(var(--tc-py, 0) * var(--tc-depth, 0) * 1px),
        0
      );
    }
    .tilted-card__glare {
      position: absolute;
      inset: 0;
      z-index: 5;
      background: radial-gradient(
        farthest-corner circle at var(--tc-gx, 50%) var(--tc-gy, 50%),
        rgba(var(--tc-glare-rgb, 255, 255, 255), calc(var(--tc-glare, 0) * 0.34)) 0%,
        rgba(var(--tc-glare-rgb, 255, 255, 255), calc(var(--tc-glare, 0) * 0.285)) 18%,
        rgba(var(--tc-glare-rgb, 255, 255, 255), calc(var(--tc-glare, 0) * 0.108)) 36%,
        rgba(var(--tc-glare-rgb, 255, 255, 255), 0) 60%
      );
      mix-blend-mode: screen;
      pointer-events: none;
    }
    .tilted-card__rim {
      position: absolute;
      inset: 0;
      z-index: 6;
      border-radius: inherit;
      box-shadow:
        inset 0 0 0 1px var(--tc-rim-color, rgba(255, 255, 255, 0.14)),
        inset 0 1px 0 var(--tc-rim-light, rgba(255, 255, 255, 0.2));
      pointer-events: none;
    }
    .tilted-card__edge {
      position: absolute;
      inset: 0;
      z-index: 7;
      box-sizing: border-box;
      padding: 1px;
      border-radius: inherit;
      background: radial-gradient(
        farthest-side circle at var(--tc-gx, 50%) var(--tc-gy, 50%),
        rgba(var(--tc-glare-rgb, 255, 255, 255), calc(var(--tc-glare, 0) * 0.85)) 0%,
        rgba(var(--tc-glare-rgb, 255, 255, 255), calc(var(--tc-glare, 0) * 0.43)) 36%,
        rgba(var(--tc-glare-rgb, 255, 255, 255), 0) 85%
      );
      -webkit-mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask:
        linear-gradient(#000 0 0) content-box exclude,
        linear-gradient(#000 0 0);
      pointer-events: none;
    }
    .tilted-card__caption {
      position: absolute;
      top: 0;
      left: 0;
      z-index: 3;
      margin: 16px 0 0 14px;
      padding: 5px 9px;
      border-radius: 7px;
      background: #ffffff;
      box-shadow:
        0 0 0 1px rgba(24, 24, 27, 0.08),
        0 8px 18px -8px rgba(0, 0, 0, 0.45);
      color: #18181b;
      font-size: 12px;
      font-weight: 500;
      line-height: 16px;
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;
      transform-origin: 0 0;
      will-change: transform, opacity;
    }
  `]
})
export class TiltedCardComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('figure') figureRef?: ElementRef<HTMLElement>;
  @ViewChild('bodyEl') bodyRef?: ElementRef<HTMLDivElement>;
  @ViewChild('shadowEl') shadowRef?: ElementRef<HTMLDivElement>;
  @ViewChild('captionEl') captionRef?: ElementRef<HTMLElement>;

  @Input() imageSrc = '';
  @Input() imageSrcSet = '';
  @Input() imageSizes = '';
  @Input() altText = 'Tilted card image';
  @Input() captionText = '';
  @Input() containerHeight: number | string = '300px';
  @Input() containerWidth: number | string = '100%';
  @Input() aspectRatio?: string;
  @Input() imageHeight: number | string = '300px';
  @Input() imageWidth: number | string = '300px';
  @Input() scaleOnHover = 1.05;
  @Input() rotateAmplitude = 12;
  @Input() showTooltip = true;
  @Input() radius: number | string = 16;
  @Input() perspective: number | string = 900;
  @Input() smoothness = 0.6;
  @Input() glare = 0.4;
  @Input() glareColor = '#ffffff';
  @Input() shadow = 0.4;
  @Input() parallax = 0.6;
  @Input() axis: 'both' | 'horizontal' | 'vertical' = 'both';
  @Input() reverse = false;
  @Input() trackWindow = false;
  @Input() floating = false;
  @Input() gyroscope = true;
  @Input() intro = true;
  @Input() introDelay = 0;

  readonly isInteractive = signal(false);

  private wakeFn: (() => void) | null = null;
  private cleanupFn: (() => void) | null = null;

  constructor(private readonly zone: NgZone) {}

  toLen(value: number | string): string {
    return toLength(value);
  }

  corner(): string {
    return toLength(this.radius);
  }

  glareRgb(): string {
    return (parseColor(this.glareColor) || [255, 255, 255]).join(', ');
  }

  bleed(): number {
    return Math.ceil(Math.sin((clamp(this.rotateAmplitude, 0, 60) * Math.PI) / 180) * 24 * Math.max(0, this.parallax)) + 1;
  }

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => this.initPhysics());
  }

  ngOnChanges(): void {
    this.wakeFn?.();
  }

  ngOnDestroy(): void {
    this.cleanupFn?.();
    this.cleanupFn = null;
    this.wakeFn = null;
  }

  private getSettings() {
    return {
      amplitude: clamp(this.rotateAmplitude, 0, 60),
      scale: Math.max(0.5, this.scaleOnHover),
      smoothness: clamp(this.smoothness, 0, 1),
      glare: clamp(this.glare, 0, 1),
      shadow: clamp(this.shadow, 0, 1),
      parallax: Math.max(0, this.parallax),
      axis: this.axis,
      reverse: this.reverse,
      trackWindow: this.trackWindow,
      floating: this.floating,
      gyroscope: this.gyroscope,
      intro: this.intro,
      introDelay: Math.max(0, this.introDelay),
      tooltip: this.showTooltip && Boolean(this.captionText)
    };
  }

  private initPhysics(): void {
    const figure = this.figureRef?.nativeElement;
    const body = this.bodyRef?.nativeElement;
    if (!figure || !body) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    const state: Record<string, number> = {
      rx: 0, vrx: 0, ry: 0, vry: 0,
      lift: 0, vlift: 0, ty: 0, vty: 0,
      tip: 0, vtip: 0, shown: 0, vshown: 0,
      tx: 0, tyy: 0
    };
    const pointer = { nx: 0, ny: 0, x: 0, y: 0, inside: false, mouse: false, seen: false, vx: 0, last: 0 };
    const press = { active: false, x: 0, y: 0, moved: false };
    const tilt = { gamma: 0, beta: 0, baseGamma: 0, baseBeta: 0, calibrated: false, live: false, asked: false };
    let opacity = 1;
    let entered = true;
    let introAt = -1;
    let time = Math.random() * 10;
    let raf = 0;
    let last = 0;
    let visible = true;

    if (this.getSettings().intro && !reduced) {
      entered = false;
      opacity = 0;
      state['rx'] = 14;
      state['ty'] = 22;
      body.style.opacity = '0';
    }

    const frame = (now: number) => {
      raf = 0;
      const s = this.getSettings();
      const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
      last = Math.max(last, now);
      time += dt;
      let busy = false;

      const amplitude = s.amplitude * (reduced ? 0.3 : 1);
      const hovering = pointer.inside && pointer.mouse;
      const touching = press.active && !pointer.mouse;
      const following = hovering || touching || (s.trackWindow && pointer.seen && !coarse);
      let inputX = 0;
      let inputY = 0;
      if (following) {
        inputX = pointer.nx;
        inputY = pointer.ny;
      } else if (tilt.live && s.gyroscope) {
        inputX = clamp((tilt.gamma - tilt.baseGamma) / 22, -1, 1);
        inputY = clamp((tilt.beta - tilt.baseBeta) / 22, -1, 1);
        tilt.baseGamma += (tilt.gamma - tilt.baseGamma) * (1 - Math.exp(-dt / 4));
        tilt.baseBeta += (tilt.beta - tilt.baseBeta) * (1 - Math.exp(-dt / 4));
        busy = true;
      } else if (s.floating && !reduced && visible) {
        inputX = 0.32 * Math.sin(time * 0.62) + 0.12 * Math.sin(time * 1.31 + 0.7);
        inputY = 0.26 * Math.sin(time * 0.83 + 1.9) + 0.1 * Math.sin(time * 1.57);
        busy = true;
      }
      if (s.axis === 'horizontal') inputY = 0;
      if (s.axis === 'vertical') inputX = 0;
      const sign = s.reverse ? -1 : 1;

      const omega = 20 * Math.pow(0.2, s.smoothness);
      const zeta = 1 - 0.3 * s.smoothness;
      const lifted = hovering || touching ? 1 : 0;

      if (!entered && introAt >= 0 && now >= introAt) entered = true;
      const settle = entered || !s.intro || reduced;
      busy = step(state, 'rx', settle ? -inputY * amplitude * sign : state['rx'], omega, zeta, dt) || busy;
      busy = step(state, 'ry', settle ? inputX * amplitude * sign : state['ry'], omega, zeta, dt) || busy;
      busy =
        step(
          state,
          'ty',
          settle ? (s.floating && !following && !reduced ? -4 * Math.sin(time * 0.9) : 0) : state['ty'],
          omega * 0.8,
          0.9,
          dt
        ) || busy;
      busy = step(state, 'lift', lifted, omega, Math.max(zeta, 0.85), dt) || busy;
      if (settle && opacity < 1) {
        opacity = Math.min(1, opacity + dt / 0.45);
        busy = true;
      }

      const active = lifted > 0 || state['lift'] > 0.01;
      if (active !== figure.hasAttribute('data-active')) figure.toggleAttribute('data-active', active);
      const scale = 1 + (s.scale - 1) * state['lift'];
      const rx = state['rx'];
      const ry = state['ry'];
      const radiansX = (rx * Math.PI) / 180;
      const radiansY = (ry * Math.PI) / 180;
      body.style.transform = `translate3d(0, ${state['ty'].toFixed(2)}px, 0) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) scale(${scale.toFixed(4)})`;
      body.style.opacity = opacity < 1 ? smoother(opacity).toFixed(3) : '';
      body.style.setProperty('--tc-px', (Math.sin(radiansY) * s.parallax).toFixed(4));
      body.style.setProperty('--tc-py', (-Math.sin(radiansX) * s.parallax).toFixed(4));
      const reach = Math.max(amplitude, 1);
      body.style.setProperty('--tc-gx', `${(50 + (ry / reach) * 46).toFixed(2)}%`);
      body.style.setProperty('--tc-gy', `${(50 - (rx / reach) * 46).toFixed(2)}%`);
      const energy = Math.min(1, Math.hypot(rx, ry) / reach);
      body.style.setProperty(
        '--tc-glare',
        (s.glare * Math.max(state['lift'], energy) * (opacity < 1 ? smoother(opacity) : 1)).toFixed(3)
      );

      const shade = this.shadowRef?.nativeElement;
      if (shade) {
        const strength = s.shadow * (opacity < 1 ? smoother(opacity) : 1);
        const offsetX = -Math.sin(radiansY) * 22;
        const offsetY = 12 + 16 * state['lift'] + Math.sin(radiansX) * 18 - state['ty'] * 0.6;
        const spread = scale * (0.88 + 0.04 * state['lift']);
        shade.style.transform = `translate3d(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px, 0) scale(${spread.toFixed(4)})`;
        shade.style.opacity = (strength * (0.6 + 0.4 * state['lift'])).toFixed(3);
      }

      const caption = this.captionRef?.nativeElement;
      if (caption) {
        const show = s.tooltip && hovering ? 1 : 0;
        busy = step(state, 'shown', show, 16, 1, dt) || busy;
        const follow = 1 - Math.exp(-dt / 0.035);
        state['tx'] += (pointer.x - state['tx']) * follow;
        state['tyy'] += (pointer.y - state['tyy']) * follow;
        if (Math.abs(pointer.x - state['tx']) + Math.abs(pointer.y - state['tyy']) > 0.2) busy = true;
        pointer.vx *= Math.exp(-dt / 0.08);
        busy = step(state, 'tip', reduced ? 0 : clamp(-pointer.vx * 0.012, -14, 14), 18, 0.62, dt) || busy;
        caption.style.transform = `translate3d(${state['tx'].toFixed(1)}px, ${state['tyy'].toFixed(1)}px, 0) rotate(${state['tip'].toFixed(2)}deg)`;
        caption.style.opacity = Math.max(0, state['shown']).toFixed(3);
      }

      if ((busy || (!settle && s.intro)) && visible) raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (raf || !visible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    this.wakeFn = wake;

    const locate = (event: PointerEvent, area: HTMLElement) => {
      const rect = area.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height)
      };
    };

    const track = (event: PointerEvent) => {
      const spot = locate(event, figure);
      const now = performance.now();
      const elapsed = Math.max(8, now - (pointer.last || now - 16)) / 1000;
      const dx = spot.x - pointer.x;
      pointer.vx += (dx / elapsed - pointer.vx) * 0.5;
      pointer.last = now;
      pointer.x = spot.x;
      pointer.y = spot.y;
      pointer.nx = clamp((spot.x - spot.width / 2) / (spot.width / 2), -1, 1);
      pointer.ny = clamp((spot.y - spot.height / 2) / (spot.height / 2), -1, 1);
    };

    const onEnter = (event: PointerEvent) => {
      pointer.inside = true;
      pointer.mouse = event.pointerType === 'mouse' || event.pointerType === 'pen';
      const spot = locate(event, figure);
      pointer.x = spot.x;
      pointer.y = spot.y;
      state['tx'] = spot.x;
      state['tyy'] = spot.y;
      pointer.vx = 0;
      track(event);
      wake();
    };
    const onMove = (event: PointerEvent) => {
      pointer.mouse = event.pointerType === 'mouse' || event.pointerType === 'pen';
      if (!pointer.inside && pointer.mouse) {
        pointer.inside = true;
        const spot = locate(event, figure);
        pointer.x = spot.x;
        pointer.y = spot.y;
        state['tx'] = spot.x;
        state['tyy'] = spot.y;
        pointer.vx = 0;
      }
      track(event);
      if (press.active && Math.hypot(event.clientX - press.x, event.clientY - press.y) > FLIP_THRESHOLD)
        press.moved = true;
      wake();
    };
    const onLeave = () => {
      pointer.inside = false;
      pointer.vx = 0;
      wake();
    };
    const onWindowMove = (event: PointerEvent) => {
      if (pointer.inside && pointer.mouse && event.target instanceof Node && !figure.contains(event.target)) onLeave();
      if (!this.getSettings().trackWindow || pointer.inside) return;
      const rect = figure.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      pointer.seen = true;
      pointer.nx = clamp((event.clientX - cx) / Math.max(1, window.innerWidth / 2), -1, 1);
      pointer.ny = clamp((event.clientY - cy) / Math.max(1, window.innerHeight / 2), -1, 1);
      wake();
    };
    const onWindowLeave = () => {
      pointer.seen = false;
      wake();
    };

    const onDown = (event: PointerEvent) => {
      press.active = true;
      press.moved = false;
      press.x = event.clientX;
      press.y = event.clientY;
      pointer.mouse = event.pointerType === 'mouse' || event.pointerType === 'pen';
      if (!pointer.mouse) {
        pointer.inside = true;
        track(event);
      }
      wake();
    };
    const onUp = (event: PointerEvent) => {
      if (!press.active) return;
      press.active = false;
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') pointer.inside = false;
      wake();
    };
    const onCancel = () => {
      press.active = false;
      press.moved = true;
      pointer.inside = false;
      wake();
    };

    const onOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma == null || event.beta == null) return;
      tilt.gamma = event.gamma;
      tilt.beta = event.beta;
      if (!tilt.calibrated) {
        tilt.baseGamma = event.gamma;
        tilt.baseBeta = event.beta;
        tilt.calibrated = true;
      }
      tilt.live = coarse;
      wake();
    };

    figure.addEventListener('pointerenter', onEnter);
    figure.addEventListener('pointermove', onMove);
    figure.addEventListener('pointerleave', onLeave);
    figure.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onCancel, { passive: true });
    window.addEventListener('pointermove', onWindowMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onWindowLeave);
    window.addEventListener('deviceorientation', onOrientation);

    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible && !entered && introAt < 0) introAt = performance.now() + this.getSettings().introDelay;
      wake();
    });
    observer.observe(figure);

    wake();

    this.cleanupFn = () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      figure.removeEventListener('pointerenter', onEnter);
      figure.removeEventListener('pointermove', onMove);
      figure.removeEventListener('pointerleave', onLeave);
      figure.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('pointermove', onWindowMove);
      document.documentElement.removeEventListener('pointerleave', onWindowLeave);
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }
}
