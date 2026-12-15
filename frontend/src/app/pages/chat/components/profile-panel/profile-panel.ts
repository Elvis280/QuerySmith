import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { UserProfile, SavedDatabase } from '../../../../core/models/api.models';

@Component({
  selector: 'app-profile-panel',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <div class="panel-area profile-panel">
      @if (user(); as u) {
        <section class="profile-user-card">
          <div class="profile-user-card__glow" aria-hidden="true"></div>
          <div class="profile-user-card__inner">
            <div class="profile-avatar" aria-hidden="true">
              @if (u.avatarUrl) {
                <img [src]="u.avatarUrl" [alt]="u.name" class="profile-avatar__img" />
              } @else {
                {{ u.name.charAt(0).toUpperCase() }}
              }
            </div>
            <div class="profile-meta">
              <div class="profile-title-row">
                <h2>{{ u.name }}</h2>
                @if (u.isTestUser) {
                  <span class="p-badge p-badge--test">Test User</span>
                } @else {
                  <span class="p-badge p-badge--pro">Saved Workspace</span>
                }
              </div>
              <p class="profile-email">{{ u.email }}</p>
              <p class="profile-since">Member since {{ u.createdAt | date: 'mediumDate' }}</p>
            </div>
            <div class="profile-user-actions">
              <button type="button" class="p-btn-primary" (click)="editProfile.emit()">Edit Profile</button>
              <button type="button" class="p-btn-ghost" (click)="signOut.emit()">Sign Out</button>
            </div>
          </div>
        </section>
      } @else {
        <section class="profile-empty-card">
          <h3>Sign in to save databases</h3>
          <p>Create an account or sign in as the Test User to persist PostgreSQL URIs and reuse cached schema embeddings.</p>
          <button type="button" class="p-btn-primary" (click)="goToLogin.emit()">Go to Sign In &rarr;</button>
        </section>
      }

      @if (profileError()) {
        <div class="p-banner-error" role="alert">{{ profileError() }}</div>
      }

      @if (isAuthenticated()) {
        <div class="saved-head">
          <div>
            <h3>Saved Databases</h3>
            <p>Your PostgreSQL connections and cached schema embeddings stored in Neon.</p>
          </div>
          <span class="saved-count">{{ savedDatabases().length }} saved</span>
        </div>

        @if (loadingSaved()) {
          <div class="profile-empty-card">Loading your saved databases...</div>
        } @else if (savedDatabases().length === 0) {
          <div class="profile-empty-card">
            <h3>No saved databases yet</h3>
            <p>
              @if (isTestUser()) {
                Open the Sample PostgreSQL Database above or add your own PostgreSQL URI to cache its embeddings.
              } @else {
                Add your PostgreSQL URI once and QuerySmith will store it encrypted and reuse its schema embeddings on every reconnect.
              }
            </p>
            <button type="button" class="p-btn-primary" (click)="openAddModal.emit()">+ Connect PostgreSQL Database</button>
          </div>
        } @else {
          <div class="saved-list">
            @for (db of savedDatabases(); track db.id) {
              <article class="saved-card">
                <div class="saved-card__top">
                  <div class="saved-card__title">
                    <img src="/pg.webp" alt="" class="saved-pg-sm" />
                    <div class="saved-card__meta">
                      <h4>{{ db.databaseName }}</h4>
                      <code class="saved-uri">{{ db.maskedUri }}</code>
                    </div>
                  </div>
                  @if (db.hasCachedEmbeddings) {
                    <span class="p-badge p-badge--cached">Embeddings Cached</span>
                  } @else {
                    <span class="p-badge p-badge--neutral">Not Indexed</span>
                  }
                </div>

                <div class="saved-schemas">
                  @for (schema of db.selectedSchemas; track schema) {
                    <span class="saved-chip">{{ schema }}</span>
                  }
                </div>

                <div class="saved-card__foot">
                  <span class="saved-last">Last used {{ db.lastConnectedAt | date: 'short' }}</span>
                  <div class="saved-btns">
                    <button
                      type="button"
                      class="p-btn-danger"
                      [disabled]="deletingDbId() === db.id || connectingDbId() === db.id"
                      (click)="deleteSavedDb.emit(db)"
                    >
                      {{ deletingDbId() === db.id ? 'Removing...' : 'Remove' }}
                    </button>
                    <button
                      type="button"
                      class="p-btn-connect"
                      [disabled]="connectingDbId() === db.id"
                      (click)="connectSavedDb.emit(db)"
                    >
                      {{ connectingDbId() === db.id ? 'Connecting...' : 'Connect' }} &rarr;
                    </button>
                  </div>
                </div>
              </article>
            }
          </div>
          <div class="saved-footer">
            <button type="button" class="p-btn-primary" (click)="openAddModal.emit()">+ Add PostgreSQL DB</button>
          </div>
        }
      }
    </div>
  `
})
export class ProfilePanelComponent {
  readonly user = input<UserProfile | null>(null);
  readonly isAuthenticated = input<boolean>(false);
  readonly isTestUser = input<boolean>(false);
  readonly savedDatabases = input<SavedDatabase[]>([]);
  readonly loadingSaved = input<boolean>(false);
  readonly profileError = input<string | null>(null);
  readonly connectingDbId = input<string | null>(null);
  readonly deletingDbId = input<string | null>(null);

  readonly editProfile = output<void>();
  readonly signOut = output<void>();
  readonly goToLogin = output<void>();
  readonly openAddModal = output<void>();
  readonly connectSavedDb = output<SavedDatabase>();
  readonly deleteSavedDb = output<SavedDatabase>();
}
