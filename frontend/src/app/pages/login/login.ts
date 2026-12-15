import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth-viewport">
      <!-- Subtle abstract background waves & rings -->
      <svg class="auth-abstract-bg" viewBox="0 0 1440 900" fill="none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path
          d="M-80 220C220 120 420 340 760 240C1060 150 1240 40 1520 140"
          stroke="rgba(186, 230, 253, 0.16)"
          stroke-width="1.5"
        />
        <path
          d="M-80 700C260 600 520 820 880 710C1140 630 1320 520 1520 620"
          stroke="rgba(255, 255, 255, 0.1)"
          stroke-width="1.5"
        />
        <circle cx="180" cy="720" r="210" stroke="rgba(186, 230, 253, 0.12)" stroke-width="1" />
        <circle cx="1260" cy="180" r="240" stroke="rgba(255, 255, 255, 0.12)" stroke-width="1" />
      </svg>

      <div
        class="auth-card-shell"
        [class.is-signup]="mode() === 'signup'"
      >
        <!-- Diagonal Accent Panel -->
        <div class="auth-diagonal-panel" aria-hidden="true"></div>

        <!-- Logo Reveal Overlay for Chat Page -->
        @if (isEnteringChat()) {
          <div class="auth-logo-reveal" aria-hidden="true">
            <div class="auth-logo-reveal__inner">
              <img src="/logo.webp" alt="QuerySmith" class="auth-logo-reveal__img" />
              <span class="auth-logo-reveal__text">QuerySmith</span>
            </div>
          </div>
        }

        <!-- Form Panel (Left on Login, Right on Sign Up) -->
        <main class="auth-form-panel">
          <div class="auth-form-panel__inner">
            <div class="auth-top-bar">
              <a routerLink="/" class="auth-brand">
                <img src="/logo.webp" alt="QuerySmith" class="auth-brand__logo" />
                <span>QuerySmith</span>
              </a>
              <a routerLink="/" class="back-link">&larr; Home</a>
            </div>

            <div class="auth-form-head">
              <h2>{{ mode() === 'login' ? 'Welcome Back!' : 'Create Your Account' }}</h2>
              <p>
                {{
                  mode() === 'login'
                    ? 'Sign in to access your saved databases and schemas.'
                    : 'Set up your workspace to save URIs and embeddings.'
                }}
              </p>
            </div>

            <form class="auth-form" (ngSubmit)="submit()" novalidate>
              @if (mode() === 'signup') {
                <div class="field">
                  <label for="auth-name">Full Name</label>
                  <div class="input-line">
                    <input
                      id="auth-name"
                      name="name"
                      type="text"
                      [(ngModel)]="name"
                      autocomplete="name"
                      placeholder="Devansh Sharma"
                      [disabled]="loading()"
                    />
                  </div>
                </div>
              }

              <div class="field">
                <label for="auth-email">Email Address</label>
                <div class="input-line">
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    [(ngModel)]="email"
                    autocomplete="email"
                    placeholder="you@example.com"
                    [disabled]="loading()"
                  />
                </div>
              </div>

              <div class="field">
                <div class="field-row">
                  <label for="auth-password">Password</label>
                  @if (mode() === 'signup') {
                    <span class="field-hint">Min. 8 chars</span>
                  }
                </div>
                <div class="input-line">
                  <input
                    id="auth-password"
                    name="password"
                    [type]="showPassword() ? 'text' : 'password'"
                    [(ngModel)]="password"
                    [autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'"
                    placeholder="••••••••"
                    [disabled]="loading()"
                  />
                  <button
                    type="button"
                    class="toggle-vis"
                    (click)="showPassword.set(!showPassword())"
                    [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'"
                  >
                    @if (showPassword()) {
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    } @else {
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    }
                  </button>
                </div>
              </div>

              @if (mode() === 'signup') {
                <div class="field">
                  <label for="auth-confirm-password">Confirm Password</label>
                  <div class="input-line">
                    <input
                      id="auth-confirm-password"
                      name="confirmPassword"
                      [type]="showPassword() ? 'text' : 'password'"
                      [(ngModel)]="confirmPassword"
                      autocomplete="new-password"
                      placeholder="••••••••"
                      [disabled]="loading()"
                    />
                  </div>
                </div>
              }

              @if (error()) {
                <div class="banner banner--error" role="alert">{{ error() }}</div>
              }

              <button type="submit" class="btn-submit" [disabled]="loading()">
                @if (loading()) {
                  <span>{{ mode() === 'login' ? 'Signing in...' : 'Creating account...' }}</span>
                } @else {
                  <span>{{ mode() === 'login' ? 'Login' : 'Create Account' }}</span>
                }
              </button>
            </form>

            <div class="auth-switch">
              @if (mode() === 'login') {
                <span>Don't have an account?</span>
                <button type="button" class="switch-link" (click)="setMode('signup')">Sign Up</button>
              } @else {
                <span>Already have an account?</span>
                <button type="button" class="switch-link" (click)="setMode('login')">Login</button>
              }
            </div>

            <div class="auth-divider"><span>or</span></div>

            <button type="button" class="btn-guest" [disabled]="loading()" (click)="loginAsTestUser()">
              Continue as Test User (Sample DB)
            </button>
          </div>
        </main>

        <!-- Welcome Panel (Right on Login, Left on Sign Up) -->
        <aside class="auth-welcome-panel" aria-hidden="true"></aside>
      </div>
    </div>
  `,
  styles: [`
    :host {
      --bg-obsidian: #080808;
      --bg-charcoal: #111111;
      --accent-blue: #38bdf8;
      --accent-blue-mid: #1d4ed8;
      --accent-blue-dark: #0b1936;
      --text-warm: #f5f2ef;
      --text-muted: #929292;
      display: block;
      min-height: 100vh;
      min-height: 100dvh;
      background: var(--bg-obsidian);
      color: var(--text-warm);
      font-family: 'Satoshi', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }

    .auth-viewport {
      position: relative;
      min-height: 100vh;
      min-height: 100dvh;
      width: 100%;
      background: url('/login-bg.webp') center / cover no-repeat;
      overflow-x: hidden;
    }

    .auth-abstract-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 2;
    }

    .auth-card-shell {
      position: relative;
      width: 100%;
      min-height: 100vh;
      min-height: 100dvh;
      display: grid;
      grid-template-columns: 1fr 1fr;
      background: transparent;
      overflow: hidden;
      z-index: 1;
    }

    /* Coordinated Diagonal Obsidian Cover (covers form side; reveals image on welcome side) */
    .auth-diagonal-panel {
      position: absolute;
      left: 50%;
      top: 100%;
      width: 260vmax;
      height: 260vmax;
      background:
        radial-gradient(circle at 30% 35%, rgba(29, 78, 216, 0.14), transparent 45%),
        var(--bg-obsidian);
      clip-path: polygon(0 0, 50% 0, 50% 100%, 0 100%);
      transform: translate(-50%, -50%) rotate(-12deg);
      transform-origin: center center;
      transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1);
      will-change: transform;
      z-index: 1;
      pointer-events: none;
    }
    .auth-card-shell.is-signup .auth-diagonal-panel {
      transform: translate(-50%, -50%) rotate(168deg);
    }
    .auth-diagonal-ascii-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    /* Expanding Logo Reveal Overlay for Chat Page */
    .auth-logo-reveal {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: #080808;
      display: grid;
      place-items: center;
      animation: logoRevealExpand 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .auth-logo-reveal__inner {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      animation: logoRevealPop 0.68s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    .auth-logo-reveal__img {
      width: 72px;
      height: 72px;
      object-fit: contain;
    }
    .auth-logo-reveal__text {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: #f8fafc;
    }
    @keyframes logoRevealExpand {
      from {
        clip-path: circle(0% at 50% 50%);
      }
      to {
        clip-path: circle(150% at 50% 50%);
      }
    }
    @keyframes logoRevealPop {
      from {
        opacity: 0;
        transform: scale(0.6);
      }
      to {
        opacity: 1;
        transform: scale(1.06);
      }
    }

    .auth-card-shell.is-expanding .auth-form-panel__inner,
    .auth-card-shell.is-expanding .auth-welcome-panel__inner {
      opacity: 0;
      transition: opacity 0.18s ease;
    }

    /* Form Panel (Left on Login, Right on Sign Up) */
    .auth-form-panel {
      grid-column: 1;
      grid-row: 1;
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: clamp(32px, 5vw, 64px);
    }
    .auth-card-shell.is-signup .auth-form-panel {
      grid-column: 2;
    }

    .auth-form-panel__inner {
      width: 100%;
      max-width: 350px;
      opacity: 1;
      transition: opacity 0.28s ease 0.12s;
    }

    .auth-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 24px;
    }
    .auth-brand {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      text-decoration: none;
      color: #f5f2ef;
      font-weight: 700;
      font-size: 16px;
      letter-spacing: -0.02em;
    }
    .auth-brand__logo {
      width: 24px;
      height: 24px;
      object-fit: contain;
    }
    .back-link {
      font-size: 12.5px;
      font-weight: 500;
      color: #929292;
      text-decoration: none;
      transition: color 0.18s ease;
    }
    .back-link:hover {
      color: var(--accent-blue);
    }

    .auth-form-head h2 {
      margin: 0 0 6px;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.025em;
      color: #f5f2ef;
    }
    .auth-form-head p {
      margin: 0 0 22px;
      font-size: 13.5px;
      line-height: 1.5;
      color: #929292;
    }

    .auth-form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .field-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .field label {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #f5f2ef;
    }
    .field-hint {
      font-size: 11.5px;
      color: #929292;
    }

    .input-line {
      position: relative;
      display: flex;
      align-items: center;
      border-bottom: 1.5px solid rgba(146, 146, 146, 0.35);
      transition: border-color 0.22s ease;
    }
    .input-line:focus-within {
      border-bottom-color: var(--accent-blue);
    }
    .input-line input {
      width: 100%;
      background: transparent;
      border: none;
      padding: 9px 32px 9px 0;
      font-family: inherit;
      font-size: 14px;
      color: #f5f2ef;
      outline: none;
    }
    .input-line input::placeholder {
      color: #929292;
      opacity: 0.65;
    }
    .input-line input:disabled {
      opacity: 0.6;
    }

    .toggle-vis {
      position: absolute;
      right: 0;
      background: transparent;
      border: none;
      color: #929292;
      cursor: pointer;
      display: grid;
      place-items: center;
      padding: 6px;
      transition: color 0.15s ease;
    }
    .toggle-vis:hover {
      color: var(--accent-blue);
    }

    .banner {
      padding: 10px 12px;
      border-radius: 10px;
      font-size: 13px;
      line-height: 1.4;
    }
    .banner--error {
      background: #111111;
      border: 1px solid #ebc1ad;
      color: #f5d6c5;
    }

    .btn-submit {
      margin-top: 6px;
      width: 100%;
      padding: 12px 20px;
      border-radius: 999px;
      border: none;
      background: linear-gradient(135deg, var(--accent-blue-mid) 0%, var(--accent-blue) 100%);
      color: #ffffff;
      font-family: inherit;
      font-size: 14.5px;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.18s ease, opacity 0.18s ease;
    }
    .btn-submit:hover:not(:disabled) {
      opacity: 0.92;
      transform: translateY(-1px);
    }
    .btn-submit:active:not(:disabled) {
      transform: translateY(0);
    }
    .btn-submit:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .auth-switch {
      margin-top: 18px;
      text-align: center;
      font-size: 13px;
      color: #929292;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
    .switch-link {
      background: none;
      border: none;
      padding: 0;
      color: var(--accent-blue);
      font-family: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s ease;
    }
    .switch-link:hover {
      opacity: 0.85;
      text-decoration: underline;
    }

    .auth-divider {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 16px 0 12px;
      color: #929292;
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .auth-divider::before,
    .auth-divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: rgba(146, 146, 146, 0.25);
    }

    .btn-guest {
      width: 100%;
      padding: 10px 16px;
      border-radius: 999px;
      border: 1px solid rgba(146, 146, 146, 0.35);
      background: #111111;
      color: #f5f2ef;
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 0.18s ease, color 0.18s ease;
    }
    .btn-guest:hover:not(:disabled) {
      border-color: var(--accent-blue);
      color: var(--accent-blue);
    }
    .btn-guest:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    /* Welcome Panel (Right on Login, Left on Sign Up) */
    .auth-welcome-panel {
      grid-column: 2;
      grid-row: 1;
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: clamp(32px, 5vw, 64px);
      text-align: center;
      color: #ffffff;
    }
    .auth-card-shell.is-signup .auth-welcome-panel {
      grid-column: 1;
    }

    @media (max-width: 768px) {
      .auth-card-shell {
        grid-template-columns: 1fr;
        min-height: 100dvh;
      }
      .auth-diagonal-panel {
        display: none;
      }
      .auth-welcome-panel,
      .auth-card-shell.is-signup .auth-welcome-panel {
        grid-column: 1;
        grid-row: 1;
        padding: 32px 24px;
        background: transparent;
      }
      .auth-form-panel,
      .auth-card-shell.is-signup .auth-form-panel {
        grid-column: 1;
        grid-row: 2;
        padding: 28px 22px;
        background: var(--bg-obsidian);
      }
    }
  `]
})
export class LoginComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly mode = signal<'login' | 'signup'>('login');
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly isEnteringChat = signal(false);

  name = '';
  email = '';
  password = '';
  confirmPassword = '';

  ngOnInit(): void {
    if (this.auth.isAuthenticated()) {
      this.router.navigate(['/chat']);
    }
  }

  setMode(next: 'login' | 'signup'): void {
    if (this.mode() === next) return;
    this.mode.set(next);
    this.error.set(null);
  }

  submit(): void {
    this.error.set(null);

    const trimmedEmail = this.email.trim();
    if (this.mode() === 'signup' && !this.name.trim()) {
      this.error.set('Please enter your name.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      this.error.set('Please enter a valid email address.');
      return;
    }
    if (this.password.length < 8) {
      this.error.set('Password must be at least 8 characters.');
      return;
    }
    if (this.mode() === 'signup' && this.password !== this.confirmPassword) {
      this.error.set('Passwords do not match.');
      return;
    }

    this.loading.set(true);
    const request$ =
      this.mode() === 'login'
        ? this.api.login(trimmedEmail, this.password)
        : this.api.register(this.name.trim(), trimmedEmail, this.password);

    request$.subscribe({
      next: (res) => {
        this.auth.setAuth(res);
        this.loading.set(false);
        this.navigateWithReveal();
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.error ?? 'Authentication failed. Please try again.');
      }
    });
  }

  loginAsTestUser(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set(null);

    this.api.loginTestUser().subscribe({
      next: (res) => {
        this.auth.setAuth(res);
        this.loading.set(false);
        this.navigateWithReveal();
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.error ?? 'Failed to sign in as Test User.');
      }
    });
  }

  private navigateWithReveal(): void {
    this.isEnteringChat.set(true);
    setTimeout(() => {
      this.router.navigate(['/chat']);
    }, 720);
  }
}
