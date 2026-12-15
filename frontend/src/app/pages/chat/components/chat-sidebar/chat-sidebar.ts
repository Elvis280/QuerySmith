import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output } from '@angular/core';
import { UserProfile } from '../../../../core/models/api.models';

@Component({
  selector: 'app-chat-sidebar',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mobileNavOpen()) {
      <div class="mobile-backdrop" (click)="mobileNavOpenChange.emit(false)" aria-hidden="true"></div>
    }
    <aside class="sidebar" [class.mobile-open]="mobileNavOpen()">
      @if (!sidebarOpen()) {
        <div class="rail-stack">
          <button
            type="button"
            class="rail-logo-btn"
            aria-label="Expand sidebar"
            title="Expand sidebar"
            (click)="sidebarOpenChange.emit(true)"
          >
            <img src="/logo.webp" alt="QuerySmith" class="brand-logo" />
          </button>

          <nav class="rail-nav" aria-label="Workspace navigation">
            <button
              type="button"
              class="rail-btn"
              [class.active]="activeTab() === 'chat'"
              title="Chat"
              aria-label="Chat"
              (click)="selectTab('chat')"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </button>
            <button
              type="button"
              class="rail-btn"
              [class.active]="activeTab() === 'schemas'"
              [disabled]="!sessionId()"
              title="Schemas"
              aria-label="Schemas"
              (click)="selectTab('schemas')"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                <polyline points="2 17 12 22 22 17" />
                <polyline points="2 12 12 17 22 12" />
              </svg>
            </button>
            <button
              type="button"
              class="rail-btn"
              [class.active]="activeTab() === 'history'"
              [disabled]="!sessionId()"
              title="History"
              aria-label="History"
              (click)="selectTab('history')"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </button>
            <button
              type="button"
              class="rail-btn"
              [class.active]="activeTab() === 'profile'"
              title="Profile"
              aria-label="Profile"
              (click)="openProfileClick()"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </button>
          </nav>

          <div class="sidebar-collapsed-footer">
            @if (sessionId()) {
              <button
                type="button"
                class="rail-btn rail-btn--power"
                (click)="disconnect.emit()"
                title="Disconnect DB"
                aria-label="Disconnect DB"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                  <line x1="12" y1="2" x2="12" y2="12" />
                </svg>
              </button>
            } @else {
              <button
                type="button"
                class="rail-btn rail-btn--power"
                (click)="signOut.emit()"
                title="Log out"
                aria-label="Log out"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
                  <line x1="12" y1="2" x2="12" y2="12" />
                </svg>
              </button>
            }
          </div>
        </div>
      } @else {
        <div class="sidebar-top">
          <div class="brand-row">
            <img src="/logo.webp" alt="QuerySmith" class="brand-logo" />
            <span class="brand">Query<span>Smith</span></span>
            <button
              type="button"
              class="sidebar-toggle-btn"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              (click)="sidebarOpenChange.emit(false)"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <line x1="9" y1="3" x2="9" y2="21" />
              </svg>
            </button>
          </div>

          <nav class="side-nav">
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'chat'" (click)="selectTab('chat')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>Chat</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'schemas'" [disabled]="!sessionId()" (click)="selectTab('schemas')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                <polyline points="2 17 12 22 22 17" />
                <polyline points="2 12 12 17 22 12" />
              </svg>
              <span>Schemas ({{ tablesCount() }})</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'history'" [disabled]="!sessionId()" (click)="selectTab('history')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span>History</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'profile'" (click)="openProfileClick()">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>Profile</span>
            </button>
          </nav>

          @if (sessionId()) {
            <div class="db-card" (click)="openProfileClick()" role="button" tabindex="0">
              <img src="/pg.webp" alt="" class="db-logo" />
              <div class="db-meta">
                <span class="db-name">{{ databaseName() || 'PostgreSQL' }}</span>
                <span class="db-status">
                  <span class="status-dot"></span>
                  Connected
                </span>
              </div>
            </div>
          } @else {
            <div class="db-card" (click)="openProfileClick()" role="button" tabindex="0">
              <img src="/pg.webp" alt="" class="db-logo" />
              <div class="db-meta">
                <span class="db-name">No database</span>
                <span class="db-status">Select in Profile</span>
              </div>
            </div>
          }
        </div>

        @if (sessionId() && savedDatabaseId() && isAuthenticated()) {
          <button
            class="delete-db-btn"
            [disabled]="deletingDbId() === savedDatabaseId()"
            (click)="deleteConnectedDb.emit()"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
            </svg>
            <span>{{ deletingDbId() === savedDatabaseId() ? 'Deleting...' : 'Delete DB & Embeddings' }}</span>
          </button>
        }

        @if (sessionId()) {
          <button class="disconnect-btn" (click)="disconnect.emit()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Disconnect</span>
          </button>
        } @else {
          <button class="disconnect-btn" (click)="signOut.emit()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Log out</span>
          </button>
        }
      }
    </aside>
  `
})
export class ChatSidebarComponent {
  readonly activeTab = input.required<'chat' | 'schemas' | 'history' | 'profile'>();
  readonly sidebarOpen = input.required<boolean>();
  readonly mobileNavOpen = input.required<boolean>();
  readonly sessionId = input<string | null>(null);
  readonly savedDatabaseId = input<string | null>(null);
  readonly databaseName = input<string | null>(null);
  readonly tablesCount = input<number>(0);
  readonly deletingDbId = input<string | null>(null);
  readonly isAuthenticated = input<boolean>(false);
  readonly user = input<UserProfile | null>(null);

  readonly activeTabChange = output<'chat' | 'schemas' | 'history' | 'profile'>();
  readonly sidebarOpenChange = output<boolean>();
  readonly mobileNavOpenChange = output<boolean>();
  readonly openProfile = output<void>();
  readonly disconnect = output<void>();
  readonly signOut = output<void>();
  readonly deleteConnectedDb = output<void>();

  selectTab(tab: 'chat' | 'schemas' | 'history' | 'profile'): void {
    this.activeTabChange.emit(tab);
    this.mobileNavOpenChange.emit(false);
  }

  openProfileClick(): void {
    this.openProfile.emit();
    this.mobileNavOpenChange.emit(false);
  }
}
