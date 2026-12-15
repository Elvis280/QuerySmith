import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, ViewChild, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LightfallComponent } from '../../components/lightfall/lightfall';
import { TiltedCardComponent } from '../../components/tilted-card/tilted-card';

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink, LightfallComponent, TiltedCardComponent],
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
}
