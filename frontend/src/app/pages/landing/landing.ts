import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { SessionService } from '../../core/services/session.service';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="landing-shell">
      <header class="topbar">
        <div class="brand">Query<span>Smith</span></div>
        <button class="btn-outline" (click)="openModal()">Try QuerySmith</button>
      </header>

      <main class="hero">
        <div class="pill">PostgreSQL • Qdrant RAG • .NET 8 • Groq / Gemini</div>
        <h1>Talk to your PostgreSQL database in plain English.</h1>
        <p class="subtitle">
          Paste your Postgres connection URI. QuerySmith indexes your table schemas into Qdrant,
          runs read queries safely in read-only transactions with instant tables &amp; charts,
          and guards write operations with row-impact estimates.
        </p>
        <div class="actions">
          <button class="btn-primary" (click)="openModal()">Try QuerySmith Free</button>
        </div>

        <div class="features">
          <div class="feature-card">
            <h3>Schema-Aware RAG</h3>
            <p>Only relevant tables &amp; foreign keys are retrieved from Qdrant per question.</p>
          </div>
          <div class="feature-card">
            <h3>Read-Only Execution</h3>
            <p>SELECT queries run inside <code>SET TRANSACTION READ ONLY</code> with row &amp; timeout caps.</p>
          </div>
          <div class="feature-card">
            <h3>Write Guardrails</h3>
            <p>INSERT, UPDATE &amp; DELETE queries are never auto-run—see estimated affected rows first.</p>
          </div>
        </div>
      </main>

      @if (showModal()) {
        <div class="modal-backdrop" (click)="closeModal()">
          <div class="modal" (click)="$event.stopPropagation()">
            <div class="modal-header">
              <h2>Connect PostgreSQL Database</h2>
              <button class="close-btn" (click)="closeModal()">&times;</button>
            </div>
            <p class="modal-desc">
              Enter your PostgreSQL connection URI. Your schema will be extracted and indexed in Qdrant for this session.
            </p>

            <label for="dbUri">PostgreSQL URI</label>
            <input
              id="dbUri"
              type="text"
              [(ngModel)]="databaseUri"
              placeholder="postgres://user:password@localhost:5432/mydb"
              [disabled]="loading()"
              (keyup.enter)="connect()"
            />

            <button type="button" class="sample-link" (click)="fillSampleUri()" [disabled]="loading()">
              Use local Docker sample DB URI
            </button>

            @if (error()) {
              <div class="error-banner">{{ error() }}</div>
            }

            <div class="modal-footer">
              <button class="btn-outline" (click)="closeModal()" [disabled]="loading()">Cancel</button>
              <button class="btn-primary" (click)="connect()" [disabled]="loading() || !databaseUri.trim()">
                {{ loading() ? 'Indexing Schema...' : 'Connect & Open Chat' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .landing-shell {
      min-height: 100vh;
      background: radial-gradient(circle at top right, #1e293b 0%, #020617 60%);
      color: #f8fafc;
      padding: 1.5rem 2rem;
    }
    .topbar {
      max-width: 1100px;
      margin: 0 auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .brand {
      font-size: 1.4rem;
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .brand span { color: #38bdf8; }
    .hero {
      max-width: 900px;
      margin: 4.5rem auto 2rem;
      text-align: center;
    }
    .pill {
      display: inline-block;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.35);
      color: #7dd3fc;
      padding: 0.35rem 0.85rem;
      border-radius: 999px;
      font-size: 0.8rem;
      margin-bottom: 1.25rem;
    }
    h1 {
      font-size: clamp(2.1rem, 4.5vw, 3.4rem);
      line-height: 1.15;
      margin: 0 0 1.25rem;
      font-weight: 800;
    }
    .subtitle {
      color: #94a3b8;
      font-size: 1.1rem;
      max-width: 680px;
      margin: 0 auto 2rem;
      line-height: 1.6;
    }
    .btn-primary {
      background: #38bdf8;
      color: #020617;
      font-weight: 700;
      border: none;
      padding: 0.8rem 1.6rem;
      border-radius: 8px;
      font-size: 1rem;
      cursor: pointer;
    }
    .btn-primary:hover:not(:disabled) { background: #7dd3fc; }
    .btn-primary:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-outline {
      background: transparent;
      color: #e2e8f0;
      border: 1px solid #334155;
      padding: 0.6rem 1.2rem;
      border-radius: 8px;
      cursor: pointer;
    }
    .btn-outline:hover { border-color: #38bdf8; }
    .features {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 1.25rem;
      margin-top: 4rem;
      text-align: left;
    }
    .feature-card {
      background: rgba(15, 23, 42, 0.8);
      border: 1px solid #1e293b;
      border-radius: 12px;
      padding: 1.25rem;
    }
    .feature-card h3 { margin: 0 0 0.5rem; color: #38bdf8; font-size: 1.05rem; }
    .feature-card p { margin: 0; color: #94a3b8; font-size: 0.9rem; line-height: 1.5; }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.78);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
      z-index: 50;
    }
    .modal {
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 14px;
      max-width: 520px;
      width: 100%;
      padding: 1.5rem;
    }
    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.5rem;
    }
    .modal-header h2 { margin: 0; font-size: 1.25rem; }
    .close-btn {
      background: none;
      border: none;
      color: #94a3b8;
      font-size: 1.5rem;
      cursor: pointer;
    }
    .modal-desc { color: #94a3b8; font-size: 0.9rem; margin-bottom: 1rem; }
    label { display: block; font-size: 0.85rem; color: #cbd5e1; margin-bottom: 0.4rem; }
    input {
      width: 100%;
      box-sizing: border-box;
      background: #020617;
      border: 1px solid #334155;
      color: #f8fafc;
      padding: 0.7rem 0.85rem;
      border-radius: 8px;
      font-size: 0.95rem;
    }
    input:focus { outline: none; border-color: #38bdf8; }
    .sample-link {
      background: none;
      border: none;
      color: #38bdf8;
      font-size: 0.8rem;
      padding: 0.4rem 0;
      cursor: pointer;
      text-decoration: underline;
    }
    .error-banner {
      margin-top: 0.75rem;
      background: rgba(239, 68, 68, 0.14);
      border: 1px solid #ef4444;
      color: #fca5a5;
      padding: 0.65rem 0.85rem;
      border-radius: 8px;
      font-size: 0.85rem;
    }
    .modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 0.75rem;
      margin-top: 1.25rem;
    }
  `]
})
export class LandingComponent {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  readonly showModal = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  databaseUri = '';

  openModal(): void {
    this.error.set(null);
    this.showModal.set(true);
  }

  closeModal(): void {
    if (!this.loading()) {
      this.showModal.set(false);
    }
  }

  fillSampleUri(): void {
    this.databaseUri = 'postgres://querysmith:querysmith_dev_password@localhost:5433/ecommerce_sample';
  }

  connect(): void {
    if (!this.databaseUri.trim() || this.loading()) return;

    this.loading.set(true);
    this.error.set(null);

    this.api.connectDatabase(this.databaseUri.trim()).subscribe({
      next: (res) => {
        this.session.setSession(res);
        this.loading.set(false);
        this.showModal.set(false);
        this.router.navigate(['/chat']);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.error ?? 'Failed to connect to database. Check your URI and backend services.');
      }
    });
  }
}
