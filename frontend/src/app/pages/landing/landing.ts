import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { SessionService } from '../../core/services/session.service';
import { SchemaInfo, ConnectResponse } from '../../core/models/api.models';
import { Observable } from 'rxjs';
import { LightfallComponent } from '../../components/lightfall/lightfall';
import { TiltedCardComponent } from '../../components/tilted-card/tilted-card';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [FormsModule, RouterLink, LightfallComponent, TiltedCardComponent],
  template: `
    <div class="lighter-shell">
      <main class="page-curtain">
        <!-- Hero Section with Lightfall WebGL2 Background -->
        <section #heroBand class="hero hero-band">
        <app-lightfall
          [colors]="['#ffffff', '#60a5fa', '#2559ed']"
          backgroundColor="#94a3b8"
          [speed]="0.3"
          [streakCount]="3"
          [streakWidth]="0.85"
          [twinkle]="0.3"
          [backgroundGlow]="0.15"
          [headGlow]="0.6"
          [bloom]="0.35"
          [fade]="0.35"
          [lightMode]="false"
          [mouseInteraction]="true"
          [holdToWarp]="true"
          [intro]="true"
        />

        <div class="container hero-content hero-reveal">
          <h1 class="hero-wordmark">QUERYSMITH</h1>
          <a class="scroll-btn" href="#product" aria-label="Scroll to product introduction">
            <svg class="scroll-arrow" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 5v14M5 12l7 7 7-7"/>
            </svg>
          </a>
        </div>
      </section>

      <!-- Second Section: Product Introduction -->
      <section id="product" class="product-section" aria-labelledby="product-heading">
        <svg class="product-curve" viewBox="0 0 1440 320" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M0,192 C320,96 620,280 980,176 C1200,112 1340,144 1440,180"
            fill="none"
            stroke="rgba(8, 145, 178, 0.12)"
            stroke-width="1.5"
          />
          <path
            d="M0,232 C360,140 680,300 1040,206 C1240,154 1360,180 1440,210"
            fill="none"
            stroke="rgba(9, 9, 11, 0.05)"
            stroke-width="1"
          />
        </svg>

        <div class="product-grid">
          <div class="product-copy step-reveal">
            <h2 id="product-heading">
              Turn Natural Language into <span class="accent-cyan">Database Insights.</span>
            </h2>
            <p>
              Ask questions about your data in plain English, automatically generate and execute SQL,
              and get clear, relevant results with visualizations.
            </p>
            <ul class="product-highlights">
              <li>Schema-aware RAG powered by <strong>pgvector</strong> &amp; Gemini embeddings</li>
              <li>Safe <code>READ ONLY</code> execution with instant tables &amp; Chart.js visuals</li>
              <li>Write-operation previews with estimated row impact before execution</li>
            </ul>
            <div class="product-cta">
              <a routerLink="/login" class="btn-glass">
                Try QuerySmith <span class="arrow">&rarr;</span>
              </a>
            </div>
          </div>

          <div class="product-visual">
            <app-tilted-card
              imageSrc="/image.webp?v=3"
              imageSrcSet="/image-640.webp?v=3 640w, /image-1024.webp?v=3 1024w, /image.webp?v=3 1671w"
              imageSizes="(max-width: 900px) calc(100vw - 40px), 62vw"
              altText="QuerySmith chat interface showing natural-language SQL generation, table results, and visualizations"
              captionText="QuerySmith Workspace"
              containerWidth="100%"
              containerHeight="auto"
              aspectRatio="1671 / 952"
              imageWidth="100%"
              imageHeight="100%"
              [rotateAmplitude]="8"
              [scaleOnHover]="1.03"
              [glare]="0.35"
              [shadow]="0.4"
              [parallax]="0.45"
              [radius]="16"
              [intro]="true"
            />
          </div>
        </div>
      </section>
      </main>

      <footer class="reveal-footer" aria-label="Site footer">
        <div class="reveal-footer__glow" aria-hidden="true"></div>
        <div class="reveal-footer__wordmark" aria-hidden="true">QUERYSMITH</div>

        <div class="reveal-footer__inner">
          <div class="reveal-footer__top">
            <div class="reveal-footer__brand-col">
              <div class="reveal-footer__brand">
                <img src="/logo.webp" alt="" class="reveal-footer__logo" />
                <span>Query<span class="accent">Smith</span></span>
              </div>
              <p class="reveal-footer__tagline">
                Natural-language PostgreSQL intelligence. Schema-aware SQL generation with read-safe execution.
              </p>
              <div class="reveal-footer__actions">
                <a href="mailto:devansh28sharma@gmail.com" class="reveal-footer__cta">
                  Contact Me <span aria-hidden="true">&rarr;</span>
                </a>
                <a
                  href="https://github.com/Elvis280/QuerySmith"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="reveal-footer__ghost"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 .3a12 12 0 0 0-3.79 23.4c.6.11.82-.26.82-.58v-2.04c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.08 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.8 5.63-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .3z"/>
                  </svg>
                  GitHub
                </a>
              </div>
            </div>

            <div class="reveal-footer__cols">
              <div class="reveal-footer__col">
                <h3>Product</h3>
                <a href="#product">Overview</a>
                <a routerLink="/login">Sign in</a>
                <button type="button" (click)="openModal()">Connect URI</button>
                <button type="button" (click)="connectSample()" [disabled]="loading()">Sample Database</button>
              </div>
              <div class="reveal-footer__col">
                <h3>Stack</h3>
                <span>Angular</span>
                <span>ASP.NET Core 8</span>
                <span>PostgreSQL + pgvector</span>
                <span>Groq GPT-OSS 120B</span>
              </div>
            </div>
          </div>

          <div class="reveal-footer__bottom">
            <p>&copy; 2026 QuerySmith &middot; Built for PostgreSQL</p>
          </div>
        </div>
      </footer>

      @if (showModal()) {
        <div class="modal-backdrop" (click)="closeModal()">
          <div class="modal modal-expand" (click)="$event.stopPropagation()">
            <svg class="modal-waves" viewBox="0 0 560 160" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="modalWaveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#2559ed" stop-opacity="0.16" />
                  <stop offset="100%" stop-color="#0891b2" stop-opacity="0.12" />
                </linearGradient>
              </defs>
              <path d="M0,92 C110,136 220,42 350,86 C450,120 510,64 560,78 L560,0 L0,0 Z" fill="url(#modalWaveGrad)" />
              <path d="M0,114 C130,68 250,148 390,94 C470,64 520,104 560,96" fill="none" stroke="rgba(37, 89, 237, 0.18)" stroke-width="1.5" />
              <path d="M0,132 C160,92 280,156 420,112 C490,90 530,118 560,112" fill="none" stroke="rgba(8, 145, 178, 0.14)" stroke-width="1.2" />
            </svg>

            <div class="modal-inner">
              <div class="modal-top">
              <div class="modal-steps">
                <span class="modal-step" [class.active]="step() === 'uri'" [class.done]="step() === 'schemas'">
                  <span class="step-dot">1</span> Connection
                </span>
                <span class="step-sep"></span>
                <span class="modal-step" [class.active]="step() === 'schemas'">
                  <span class="step-dot">2</span> Schemas
                </span>
              </div>
              <button class="close-btn" (click)="closeModal()" aria-label="Close modal">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12"/>
                </svg>
              </button>
            </div>

            <div class="modal-header">
              <div class="modal-icon" aria-hidden="true">
                <img src="/pg.webp" alt="PostgreSQL" class="pg-logo" />
              </div>
              <div>
                <h2>{{ step() === 'uri' ? 'Connect PostgreSQL Database' : 'Select Schemas to Index' }}</h2>
                <p class="modal-subtitle">
                  {{ step() === 'uri'
                    ? 'Credentials stay encrypted in session memory and are cleared on exit.'
                    : 'Choose which schemas from ' + discoveredDbName() + ' to index into pgvector.' }}
                </p>
              </div>
            </div>

            @if (step() === 'uri') {
              <div class="step-reveal">
                <div class="field-head">
                  <label for="dbUri">Connection URI</label>
                  <button type="button" class="chip-btn" (click)="connectSample()" [disabled]="loading()">
                    Use sample DB
                  </button>
                </div>

                <div class="uri-input-wrap">
                  <input
                    id="dbUri"
                    [type]="showUri() ? 'text' : 'password'"
                    [(ngModel)]="databaseUri"
                    placeholder="postgresql://user:password@host:5432/database?sslmode=require"
                    [disabled]="loading()"
                    (keyup.enter)="discover()"
                  />
                  <button
                    type="button"
                    class="toggle-vis-btn"
                    (click)="showUri.set(!showUri())"
                    [attr.aria-label]="showUri() ? 'Hide URI' : 'Show URI'"
                  >
                    {{ showUri() ? 'Hide' : 'Show' }}
                  </button>
                </div>

                <div class="uri-hints">
                  <span>Supports Neon, Supabase, RDS, and local Postgres (<code>?sslmode=require</code>)</span>
                </div>

                @if (error()) {
                  <div class="error-banner">{{ error() }}</div>
                }

                <div class="modal-footer">
                  <button class="btn-outline-sm" (click)="closeModal()" [disabled]="loading()">Cancel</button>
                  <button class="btn-pop" (click)="discover()" [disabled]="loading() || !databaseUri.trim()">
                    {{ loading() ? 'Discovering Schemas...' : 'Discover Schemas' }}
                  </button>
                </div>
              </div>
            } @else {
              <div class="step-reveal">
                <div class="schema-actions">
                  <div class="schema-toggles">
                    <button type="button" class="chip-btn" (click)="selectDefaultSchemas()" [disabled]="loading()">
                      User Schemas Only
                    </button>
                    <button type="button" class="chip-btn" (click)="selectAllSchemas()" [disabled]="loading()">
                      Select All
                    </button>
                  </div>
                  <span class="selected-count">{{ selectedSchemas().size }} / {{ discoveredSchemas().length }} selected</span>
                </div>

                <div class="schema-list">
                  @for (schema of discoveredSchemas(); track schema.name) {
                    <label class="schema-row" [class.restricted]="schema.isSystemOrPlatform">
                      <input
                        type="checkbox"
                        [checked]="selectedSchemas().has(schema.name)"
                        [disabled]="loading()"
                        (change)="toggleSchema(schema.name)"
                      />
                      <span class="schema-name">{{ schema.name }}</span>
                      <span class="table-count">{{ schema.tableCount }} table(s)</span>
                      @if (schema.isSystemOrPlatform) {
                        <span class="sys-badge" [title]="schema.categoryReason ?? ''">
                          {{ schema.categoryReason === 'PostgreSQL system schema' ? 'System' : 'Platform' }}
                        </span>
                      }
                    </label>
                  }
                </div>

                @if (error()) {
                  <div class="error-banner">{{ error() }}</div>
                }

                <div class="modal-footer">
                  <button class="btn-outline-sm" (click)="backToUri()" [disabled]="loading()">Back</button>
                  <button class="btn-pop" (click)="connect()" [disabled]="loading() || selectedSchemas().size === 0">
                    {{ loading() ? 'Indexing Schemas...' : 'Index & Open Chat' }}
                  </button>
                </div>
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
      position: relative;
      min-height: 100vh;
      font-family: 'Satoshi', Arial, sans-serif;
    }
    .lighter-shell {
      position: relative;
      z-index: 1;
      background: #050505;
      color: #09090b;
      min-height: 100vh;
    }
    .page-curtain {
      position: relative;
      z-index: 2;
      background: #faf9f6;
      color: #09090b;
      border-bottom-left-radius: 36px;
      border-bottom-right-radius: 36px;
      overflow: clip;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55);
    }
    .hero-band {
      position: relative;
      overflow: hidden;
      background: #09090b;
      transform: scale(var(--hero-scale, 1));
      border-radius: var(--hero-radius, 0px);
      opacity: var(--hero-opacity, 1);
      transform-origin: center top;
      will-change: transform, border-radius, opacity;
    }
    .hero-content {
      position: relative;
      z-index: 1;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 24px 10vh;
      box-sizing: border-box;
    }
    .scroll-btn {
      position: absolute;
      bottom: 28px;
      left: 50%;
      transform: translateX(-50%);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 8px;
      color: rgba(255, 255, 255, 0.55);
      text-decoration: none;
      transition: color 0.2s ease, transform 0.2s ease;
    }
    .scroll-btn:hover {
      color: #ffffff;
      transform: translate(-50%, 3px);
    }
    .scroll-arrow {
      display: inline-block;
      animation: bounceDown 1.6s ease-in-out infinite;
    }
    @keyframes bounceDown {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(4px); }
    }
    .container { max-width: 1232px; margin: 0 auto; padding: 0 24px; }

    /* Second Section: Product Introduction */
    .product-section {
      position: relative;
      min-height: 100vh;
      width: 100%;
      display: flex;
      align-items: center;
      overflow-x: clip;
      background:
        radial-gradient(circle at 82% 30%, rgba(8, 145, 178, 0.08), transparent 52%),
        radial-gradient(circle at 16% 78%, rgba(37, 89, 237, 0.07), transparent 48%),
        #faf9f6;
      border-bottom: 1px solid #e7e5e4;
    }
    .product-curve {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .product-grid {
      position: relative;
      z-index: 1;
      width: 100%;
      margin: 0;
      padding: clamp(48px, 5vw, 80px) clamp(24px, 5vw, 80px);
      display: grid;
      grid-template-columns: 1.55fr 3.45fr;
      align-items: center;
      gap: clamp(32px, 4vw, 64px);
      box-sizing: border-box;
    }
    .product-copy h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: clamp(32px, 3.6vw, 48px);
      line-height: 1.1;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #09090b;
      margin: 0 0 16px;
    }
    .accent-cyan {
      color: #0891b2;
    }
    .product-copy p {
      font-family: 'Inter', sans-serif;
      font-size: 16px;
      line-height: 1.6;
      color: #52525c;
      margin: 0 0 18px;
      max-width: 460px;
    }
    .product-highlights {
      list-style: none;
      padding: 0;
      margin: 0 0 22px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-family: 'Inter', sans-serif;
      font-size: 15px;
      color: #3f3f46;
    }
    .product-highlights li {
      position: relative;
      padding-left: 20px;
      line-height: 1.5;
    }
    .product-highlights li::before {
      content: '';
      position: absolute;
      left: 0;
      top: 8px;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #0891b2;
    }
    .product-highlights code {
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      padding: 1px 6px;
      border-radius: 5px;
      font-size: 13px;
      color: #09090b;
    }
    .product-cta {
      display: flex;
      align-items: center;
    }
    .btn-glass {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 13px 28px;
      border-radius: 999px;
      border: 1px solid #93c5fd;
      background: linear-gradient(135deg, rgba(239, 246, 255, 0.95), rgba(219, 234, 254, 0.88));
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      box-shadow: 0 8px 24px -8px rgba(30, 64, 175, 0.22);
      color: #0f172a;
      text-decoration: none;
      font-family: 'Inter', sans-serif;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      transition: transform 0.2s ease, background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .btn-glass:hover {
      transform: translateY(-2px);
      background: linear-gradient(135deg, #eff6ff, #bfdbfe);
      border-color: #1e40af;
      box-shadow: 0 12px 28px -8px rgba(30, 64, 175, 0.32);
    }
    .btn-glass .arrow {
      transition: transform 0.2s ease;
    }
    .btn-glass:hover .arrow {
      transform: translateX(3px);
    }
    .product-visual {
      width: 100%;
      justify-self: stretch;
      min-width: 0;
    }

    @media (max-width: 900px) {
      .product-grid {
        grid-template-columns: 1fr;
        gap: 36px;
        padding: 72px 20px;
      }
      .product-visual {
        max-width: none;
        justify-self: stretch;
      }
      .product-copy p {
        max-width: none;
      }
    }

    .hero {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 0;
    }
    .hero-wordmark {
      align-self: center;
      font-family: 'Sora', sans-serif;
      font-size: clamp(48px, 9vw, 112px);
      line-height: 100%;
      font-weight: 800;
      font-style: italic;
      text-transform: uppercase;
      letter-spacing: -0.04em;
      color: #ffffff;
      background: linear-gradient(135deg, #ffffff 20%, #93c5fd 60%, #3b82f6 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      padding: 0 0.22em 0 0.08em;
      user-select: none;
      -webkit-user-select: none;
      caret-color: transparent;
      outline: none;
      cursor: default;
      margin: 0;
    }

    .btn-outline-sm {
      padding: 10px 18px;
      border-radius: 999px;
      border: 1px solid #d4d4d8;
      background: #ffffff;
      color: #09090b;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
    }

    .reveal-footer {
      position: sticky;
      bottom: 0;
      z-index: 1;
      width: 100%;
      min-height: 50vh;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      background: #050505;
      color: #f5f5f7;
      padding: clamp(44px, 5vh, 72px) clamp(24px, 5vw, 80px) 14px;
      overflow: hidden;
    }
    .reveal-footer__glow {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background:
        radial-gradient(65% 75% at 50% 100%, rgba(37, 89, 237, 0.24), transparent 68%),
        radial-gradient(45% 50% at 15% 15%, rgba(96, 165, 250, 0.09), transparent 65%);
    }
    .reveal-footer__wordmark {
      position: absolute;
      left: 50%;
      bottom: clamp(4px, 1vh, 12px);
      transform: translateX(-50%);
      font-family: 'Space Grotesk', sans-serif;
      font-weight: 700;
      font-size: clamp(4.25rem, 15vw, 13.5rem);
      line-height: 1;
      padding-bottom: 0.08em;
      letter-spacing: -0.05em;
      white-space: nowrap;
      user-select: none;
      pointer-events: none;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.1) 0%, rgba(96, 165, 250, 0.045) 70%, transparent 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .reveal-footer__inner {
      position: relative;
      z-index: 1;
      width: 100%;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 48px;
    }
    .reveal-footer__top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 48px;
      flex-wrap: wrap;
    }
    .reveal-footer__brand-col {
      max-width: 380px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .reveal-footer__brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #ffffff;
    }
    .reveal-footer__brand .accent {
      color: #60a5fa;
    }
    .reveal-footer__logo {
      width: 28px;
      height: 28px;
      object-fit: contain;
    }
    .reveal-footer__tagline {
      margin: 0;
      color: #a1a1aa;
      font-size: 14px;
      line-height: 1.6;
    }
    .reveal-footer__actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 4px;
    }
    .reveal-footer__cta {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      border-radius: 999px;
      border: 1px solid rgba(96, 165, 250, 0.35);
      background: linear-gradient(135deg, #2559ed 0%, #1d4ed8 100%);
      color: #ffffff;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      transition: transform 0.2s ease, box-shadow 0.2s ease;
    }
    .reveal-footer__cta:hover {
      transform: translateY(-1px);
      box-shadow: 0 8px 24px rgba(37, 89, 237, 0.35);
    }
    .reveal-footer__ghost {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.04);
      color: #e4e4e7;
      font: inherit;
      font-size: 13px;
      font-weight: 500;
      text-decoration: none;
      cursor: pointer;
      transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
    }
    .reveal-footer__ghost:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.09);
      border-color: rgba(255, 255, 255, 0.28);
      color: #ffffff;
    }
    .reveal-footer__ghost:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .reveal-footer__cols {
      display: flex;
      gap: 56px;
      flex-wrap: wrap;
    }
    .reveal-footer__col {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 130px;
    }
    .reveal-footer__col h3 {
      margin: 0 0 4px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #71717a;
    }
    .reveal-footer__col a,
    .reveal-footer__col button,
    .reveal-footer__col span {
      background: none;
      border: 0;
      padding: 0;
      text-align: left;
      font: inherit;
      font-size: 14px;
      color: #d4d4d8;
      text-decoration: none;
      transition: color 0.18s ease;
    }
    .reveal-footer__col a,
    .reveal-footer__col button {
      cursor: pointer;
    }
    .reveal-footer__col a:hover,
    .reveal-footer__col button:hover:not(:disabled) {
      color: #60a5fa;
    }
    .reveal-footer__col span {
      color: #a1a1aa;
    }
    .reveal-footer__bottom {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      padding-top: 14px;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }
    .reveal-footer__bottom p {
      margin: 0;
      color: #71717a;
      font-size: 13px;
    }

    /* Expanding Reveal Animations */
    .hero-reveal { animation: heroFadeIn 0.8s ease-out 1.5s both; }

    @keyframes heroFadeIn {
      0% { opacity: 0; }
      100% { opacity: 1; }
    }
    @keyframes modalExpandIn {
      0% { opacity: 0; transform: scale(0.84); clip-path: inset(18% 12% 18% 12% round 28px); }
      100% { opacity: 1; transform: scale(1); clip-path: inset(0% 0% 0% 0% round 24px); }
    }
    @keyframes stepExpand {
      0% { opacity: 0; transform: scale(0.97) translateY(6px); }
      100% { opacity: 1; transform: scale(1) translateY(0); }
    }

    /* Modal */
    .modal-backdrop {
      position: fixed; inset: 0;
      background: radial-gradient(circle at 50% 42%, rgba(37, 89, 237, 0.18), rgba(9, 9, 11, 0.62));
      backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 50;
    }
    .modal {
      position: relative;
      overflow: hidden;
      background: #ffffff;
      color: #09090b; border: 1px solid rgba(37, 89, 237, 0.18); border-radius: 24px;
      max-width: 560px; width: 100%; padding: 26px 28px;
      box-shadow: 0 32px 80px -12px rgba(9, 9, 11, 0.35), 0 0 0 1px rgba(255, 255, 255, 0.8) inset;
    }
    .modal-waves {
      position: absolute;
      top: 0; left: 0; width: 100%; height: 155px;
      pointer-events: none;
      z-index: 0;
    }
    .modal-inner {
      position: relative;
      z-index: 1;
    }
    .btn-pop {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 11px 22px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: linear-gradient(135deg, #2559ed 0%, #0891b2 100%);
      color: #ffffff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 10px 24px -6px rgba(37, 89, 237, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.35);
      transition: transform 0.2s ease, box-shadow 0.2s ease, filter 0.2s ease;
    }
    .btn-pop:hover:not(:disabled) {
      transform: translateY(-2px) scale(1.015);
      filter: brightness(1.06);
      box-shadow: 0 14px 30px -6px rgba(37, 89, 237, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.5);
    }
    .btn-pop:active:not(:disabled) { transform: scale(0.98); }
    .btn-pop:disabled { opacity: 0.55; cursor: not-allowed; }
    .modal-expand { animation: modalExpandIn 0.32s cubic-bezier(0.16, 1, 0.3, 1) both; }
    .step-reveal { animation: stepExpand 0.25s cubic-bezier(0.16, 1, 0.3, 1) both; }
    .modal-top {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px;
    }
    .modal-steps { display: flex; align-items: center; gap: 10px; }
    .modal-step {
      display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #a1a1aa;
    }
    .modal-step.active { color: #09090b; }
    .modal-step.done { color: #0891b2; }
    .step-dot {
      width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
      font-size: 11px; background: #f4f4f5; color: #71717a; border: 1px solid #e4e4e7;
    }
    .modal-step.active .step-dot { background: #09090b; color: #ffffff; border-color: #09090b; }
    .modal-step.done .step-dot { background: #ecfeff; color: #0891b2; border-color: #a5f3fc; }
    .step-sep { width: 20px; height: 1px; background: #e4e4e7; }
    .close-btn {
      width: 34px; height: 34px; padding: 0; border-radius: 50%; border: 1px solid #cbd5e1;
      background: #ffffff; color: #0f172a;
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      box-shadow: 0 2px 8px rgba(9, 9, 11, 0.08);
      transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.18s ease;
    }
    .close-btn svg { display: block; flex-shrink: 0; }
    .close-btn:hover {
      background: #eff6ff; border-color: #93c5fd; color: #2559ed;
      transform: scale(1.06);
    }
    .modal-header { display: flex; align-items: flex-start; gap: 14px; margin-bottom: 20px; }
    .modal-icon {
      width: 58px; height: 58px; border-radius: 14px; flex-shrink: 0;
      background: #ffffff; border: 1px solid #dbeafe; padding: 6px; box-sizing: border-box;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 12px rgba(37, 89, 237, 0.1);
    }
    .pg-logo {
      width: 100%; height: 100%; object-fit: contain; display: block;
    }
    .modal-header h2 {
      font-family: 'Space Grotesk', sans-serif; margin: 0 0 4px; font-size: 20px; font-weight: 700; letter-spacing: -0.02em;
    }
    .modal-subtitle { margin: 0; color: #52525c; font-size: 13.5px; line-height: 1.45; }
    .field-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    label { display: block; font-size: 13px; color: #27272a; font-weight: 600; margin: 0; }
    .chip-btn {
      background: #f4f4f5; border: 1px solid #e4e4e7; color: #3f3f46;
      font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; cursor: pointer;
    }
    .chip-btn:hover:not(:disabled) { background: #eff6ff; border-color: #bfdbfe; color: #2559ed; }
    .uri-input-wrap {
      display: flex; align-items: center; gap: 8px; background: #fafafa;
      border: 1px solid #d4d4d8; border-radius: 12px; padding: 4px 6px 4px 14px;
      transition: border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .uri-input-wrap:focus-within {
      border-color: #2559ed; box-shadow: 0 0 0 3px rgba(37, 89, 237, 0.12); background: #ffffff;
    }
    .uri-input-wrap input {
      flex: 1; min-width: 0; border: none; background: transparent; color: #09090b;
      padding: 8px 0; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13.5px;
    }
    .uri-input-wrap input:focus { outline: none; }
    .toggle-vis-btn {
      background: #ffffff; border: 1px solid #e4e4e7; color: #52525c;
      font-size: 12px; font-weight: 600; padding: 6px 10px; border-radius: 8px; cursor: pointer;
    }
    .toggle-vis-btn:hover { color: #09090b; border-color: #d4d4d8; }
    .uri-hints { margin-top: 8px; font-size: 12px; color: #71717a; }
    .uri-hints code { background: #f4f4f5; padding: 1px 5px; border-radius: 4px; color: #3f3f46; }
    .schema-actions { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 8px; flex-wrap: wrap; }
    .schema-toggles { display: flex; gap: 6px; }
    .selected-count { font-size: 12.5px; font-weight: 600; color: #52525c; }
    .schema-list {
      max-height: 240px; overflow-y: auto; border: 1px solid #e4e4e7; border-radius: 14px;
      background: #fafafa; padding: 6px; display: flex; flex-direction: column; gap: 4px;
    }
    .schema-row {
      display: flex; align-items: center; gap: 10px; padding: 9px 12px;
      border-radius: 10px; cursor: pointer; margin: 0; font-weight: 500;
    }
    .schema-row input[type="checkbox"] { accent-color: #2559ed; width: 15px; height: 15px; cursor: pointer; }
    .schema-row:hover { background: #eff6ff; }
    .schema-row.restricted { opacity: 0.72; }
    .schema-name { flex: 1; color: #09090b; font-size: 14px; }
    .table-count { color: #71717b; font-size: 12px; }
    .sys-badge {
      font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #e4e4e7; color: #52525c;
    }
    .error-banner {
      margin-top: 12px; background: #fef2f2; border: 1px solid #fecaca;
      color: #b91c1c; padding: 10px 14px; border-radius: 12px; font-size: 13px;
    }
    .modal-footer { display: flex; justify-content: flex-end; gap: 10px; margin-top: 22px; }

    @media (max-width: 640px) {
      .page-curtain { border-bottom-left-radius: 24px; border-bottom-right-radius: 24px; }
      .reveal-footer { padding: 48px 0 28px; }
      .reveal-footer__inner { gap: 32px; }
      .reveal-footer__cols { gap: 32px; }
    }
  `]
})
export class LandingComponent implements AfterViewInit, OnDestroy {
  @ViewChild('heroBand') heroBandRef?: ElementRef<HTMLElement>;

  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);

  private scrollRaf = 0;
  private readonly onScroll = () => {
    if (this.scrollRaf) return;
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0;
      const hero = this.heroBandRef?.nativeElement;
      if (!hero) return;
      const vh = Math.max(1, window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / (vh * 0.85)));
      hero.style.setProperty('--hero-scale', (1 - progress * 0.08).toFixed(4));
      hero.style.setProperty('--hero-radius', `${(progress * 48).toFixed(1)}px`);
      hero.style.setProperty('--hero-opacity', (1 - progress * 0.25).toFixed(3));
    });
  };

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.onScroll, { passive: true });
      this.onScroll();
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.scrollRaf);
    window.removeEventListener('scroll', this.onScroll);
  }

  readonly showModal = signal(false);
  readonly showUri = signal(true);
  readonly step = signal<'uri' | 'schemas'>('uri');
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly discoveredDbName = signal('');
  readonly discoveredSchemas = signal<SchemaInfo[]>([]);
  readonly selectedSchemas = signal<Set<string>>(new Set());

  databaseUri = '';

  openModal(): void {
    this.error.set(null);
    this.step.set('uri');
    this.showModal.set(true);
  }

  closeModal(): void {
    if (!this.loading()) {
      this.showModal.set(false);
    }
  }

  backToUri(): void {
    if (!this.loading()) {
      this.error.set(null);
      this.step.set('uri');
    }
  }

  connectSample(): void {
    if (this.loading()) return;
    this.subscribeConnect(this.api.connectSampleDatabase(), 'Failed to connect to sample database.');
  }

  discover(): void {
    if (!this.databaseUri.trim() || this.loading()) return;

    this.loading.set(true);
    this.error.set(null);

    this.api.discoverSchemas(this.databaseUri.trim()).subscribe({
      next: (res) => {
        this.discoveredDbName.set(res.databaseName);
        this.discoveredSchemas.set(res.schemas);
        this.selectDefaultSchemas();
        this.loading.set(false);
        this.step.set('schemas');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.error ?? 'Failed to discover schemas. Check your URI and backend services.');
      }
    });
  }

  selectDefaultSchemas(): void {
    const defaults = new Set(
      this.discoveredSchemas()
        .filter((s) => s.selectedByDefault)
        .map((s) => s.name)
    );
    this.selectedSchemas.set(defaults);
  }

  selectAllSchemas(): void {
    this.selectedSchemas.set(new Set(this.discoveredSchemas().map((s) => s.name)));
  }

  toggleSchema(name: string): void {
    this.selectedSchemas.update((curr) => {
      const next = new Set(curr);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }

  connect(): void {
    if (!this.databaseUri.trim() || this.selectedSchemas().size === 0 || this.loading()) return;
    this.subscribeConnect(
      this.api.connectDatabase(this.databaseUri.trim(), Array.from(this.selectedSchemas())),
      'Failed to connect to database. Check your URI and backend services.'
    );
  }

  private subscribeConnect(request$: Observable<ConnectResponse>, fallbackError: string): void {
    this.loading.set(true);
    this.error.set(null);

    request$.subscribe({
      next: (res) => {
        this.session.setSession(res);
        this.loading.set(false);
        this.showModal.set(false);
        this.router.navigate(['/chat']);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.error ?? fallbackError);
      }
    });
  }
}
