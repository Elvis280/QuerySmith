import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SessionService } from '../../core/services/session.service';
import { ChatMessage, ChatQueryResponse, ConnectResponse, SavedDatabase, SchemaInfo } from '../../core/models/api.models';

interface HistoryEntry {
  id: string;
  question: string;
  answer: string;
  response?: ChatQueryResponse;
  timestamp: string;
}
import { ResultTableComponent } from '../../components/result-table/result-table';
import { ResultChartComponent } from '../../components/result-chart/result-chart';
import { WriteWarningCardComponent } from '../../components/write-warning-card/write-warning-card';
import { PromptBarComponent, PromptBarSendEvent, PromptBarSource } from '../../components/prompt-bar/prompt-bar';
import { ThoughtLineComponent } from '../../components/thought-line/thought-line';
import { MarkdownPipe } from '../../core/pipes/markdown.pipe';

@Component({
  selector: 'app-chat',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule, NgTemplateOutlet, ResultTableComponent, ResultChartComponent, WriteWarningCardComponent, PromptBarComponent, ThoughtLineComponent, MarkdownPipe],
  template: `
    <div class="chat-layout" [class.sidebar-collapsed]="!sidebarOpen()">
      @if (mobileNavOpen()) {
        <div class="mobile-backdrop" (click)="mobileNavOpen.set(false)" aria-hidden="true"></div>
      }
      <aside class="sidebar" [class.mobile-open]="mobileNavOpen()">
        @if (!sidebarOpen()) {
          <div class="rail-stack">
            <button
              type="button"
              class="rail-logo-btn"
              aria-label="Open sidebar"
              title="Open sidebar"
              (click)="sidebarOpen.set(true)"
            >
              <img src="/logo.webp" alt="QuerySmith" class="brand-logo" />
            </button>

            <nav class="rail-nav" aria-label="Workspace sections">
              <button
                type="button"
                class="rail-btn"
                [class.active]="activeTab() === 'chat'"
                aria-label="Chat"
                title="Chat"
                (click)="activeTab.set('chat')"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </button>
              <button
                type="button"
                class="rail-btn"
                [class.active]="activeTab() === 'schemas'"
                aria-label="Schemas"
                title="Schemas"
                (click)="activeTab.set('schemas')"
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
                aria-label="History"
                title="History"
                (click)="activeTab.set('history')"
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
                aria-label="Profile"
                title="Profile"
                (click)="openProfileTab()"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </button>
            </nav>

            <div class="sidebar-collapsed-footer">
              @if (session.sessionId()) {
                <button
                  type="button"
                  class="rail-btn rail-btn--power"
                  (click)="disconnect()"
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
                  (click)="signOut()"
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
              (click)="sidebarOpen.set(false)"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="9" y1="3" x2="9" y2="21" />
                <polyline points="15 9 12 12 15 15" />
              </svg>
            </button>
          </div>

          <nav class="side-nav" aria-label="Workspace sections">
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'chat'" (click)="activeTab.set('chat'); mobileNavOpen.set(false)">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>Chat</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'schemas'" (click)="activeTab.set('schemas'); mobileNavOpen.set(false)">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                <polyline points="2 17 12 22 22 17" />
                <polyline points="2 12 12 17 22 12" />
              </svg>
              <span>Schemas</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'history'" (click)="activeTab.set('history'); mobileNavOpen.set(false)">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <span>History</span>
            </button>
            <button type="button" class="nav-pill" [class.active]="activeTab() === 'profile'" (click)="openProfileTab(); mobileNavOpen.set(false)">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>Profile</span>
            </button>
          </nav>

          <button type="button" class="db-card" title="Switch or manage database" (click)="openProfileTab()">
            <img src="/pg.webp" alt="PostgreSQL" class="db-logo" />
            <div class="db-meta">
              <span class="db-name">{{ session.databaseName() || 'No DB connected' }}</span>
              <span class="db-status">
                <i class="status-dot" [class.status-dot--idle]="!session.sessionId()"></i>
                {{ session.sessionId() ? 'Connected · Read-only' : 'Select a DB in Profile' }}
              </span>
            </div>
          </button>
        </div>

        <div class="sidebar-section-head">
          <span>Tables</span>
          <span class="table-count">{{ session.tables().length }}</span>
        </div>

        <div class="tables-list">
          @for (table of session.tables(); track table.schemaName + '.' + table.tableName) {
            <details class="table-item">
              <summary>
                <span class="table-left">
                  <svg class="table-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 9h18M9 21V9" />
                  </svg>
                  <span class="table-name">{{ table.schemaName }}.{{ table.tableName }}</span>
                </span>
                <span class="row-count">≈{{ table.estimatedRows }}</span>
              </summary>
              <ul class="col-list">
                @for (col of table.columns; track col.name) {
                  <li>
                    <span class="col-name">{{ col.name }}</span>
                    <span class="col-type">{{ col.dataType }}</span>
                  </li>
                }
              </ul>
            </details>
          }
        </div>

        @if (session.savedDatabaseId(); as savedId) {
          <button
            type="button"
            class="delete-db-btn"
            [disabled]="deletingDbId() === savedId"
            (click)="deleteConnectedDb()"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
            </svg>
            <span>{{ deletingDbId() === savedId ? 'Deleting...' : 'Delete DB & Embeddings' }}</span>
          </button>
        }

        @if (session.sessionId()) {
          <button class="disconnect-btn" (click)="disconnect()">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Disconnect</span>
          </button>
        } @else {
          <button class="disconnect-btn" (click)="signOut()">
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

      <section class="chat-main">
        <header class="mobile-topbar">
          <button
            type="button"
            class="mobile-menu-btn"
            aria-label="Open navigation"
            (click)="mobileNavOpen.set(true)"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <div class="mobile-brand">
            <img src="/logo.webp" alt="QuerySmith" class="brand-logo" />
            <span>Query<span>Smith</span></span>
          </div>
          <button type="button" class="mobile-profile-btn" (click)="openProfileTab()" aria-label="Profile">
            @if (auth.user()?.avatarUrl; as avatar) {
              <img [src]="avatar" alt="" />
            } @else {
              {{ (auth.user()?.name || 'U').charAt(0).toUpperCase() }}
            }
          </button>
        </header>
        <div class="chat-abstract-bg" aria-hidden="true">
          <div class="abstract-dots"></div>
          <svg class="abstract-arcs" viewBox="0 0 1200 800" preserveAspectRatio="none">
            <defs>
              <linearGradient id="chatWaveTop" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#A9C7FF" stop-opacity="0.34" />
                <stop offset="100%" stop-color="#A9C7FF" stop-opacity="0" />
              </linearGradient>
              <linearGradient id="chatWaveBottom" x1="100%" y1="100%" x2="0%" y2="0%">
                <stop offset="0%" stop-color="#A9C7FF" stop-opacity="0.3" />
                <stop offset="100%" stop-color="#A9C7FF" stop-opacity="0" />
              </linearGradient>
            </defs>
            <path d="M0,0 L560,0 C440,115 290,85 170,185 C85,255 40,220 0,290 Z" fill="url(#chatWaveTop)" />
            <path d="M0,195 C140,120 265,205 420,115 C515,60 595,85 680,0" fill="none" stroke="rgba(169, 199, 255, 0.55)" stroke-width="1.4" />
            <path d="M1200,800 L640,800 C760,685 910,715 1030,615 C1115,545 1160,580 1200,510 Z" fill="url(#chatWaveBottom)" />
            <path d="M1200,605 C1060,680 935,595 780,685 C685,740 605,715 520,800" fill="none" stroke="rgba(169, 199, 255, 0.5)" stroke-width="1.4" />
          </svg>
        </div>
        @if (activeTab() === 'schemas') {
          <div class="panel-area">
            <div class="panel-header">
              <h2>Indexed schemas in <span>{{ session.databaseName() }}</span></h2>
              <p>{{ session.tables().length }} tables indexed for semantic retrieval.</p>
            </div>
            <div class="schema-cards">
              @for (table of session.tables(); track table.schemaName + '.' + table.tableName) {
                <div class="schema-card">
                  <div class="schema-card-head">
                    <strong>{{ table.schemaName }}.{{ table.tableName }}</strong>
                    <span>≈{{ table.estimatedRows }} rows</span>
                  </div>
                  <ul class="schema-cols">
                    @for (col of table.columns; track col.name) {
                      <li>
                        <span>{{ col.name }}</span>
                        <code>{{ col.dataType }}</code>
                      </li>
                    }
                  </ul>
                </div>
              }
            </div>
          </div>
        } @else if (activeTab() === 'history') {
          <div class="panel-area">
            <div class="panel-header">
              <h2>Database <span>history</span></h2>
              <p>Saved questions and results for {{ session.databaseName() || 'this database' }}. Click an item to view its response.</p>
            </div>
            @if (dbHistory().length === 0) {
              <div class="empty-history">No queries run yet for this database.</div>
            } @else {
              <div class="history-list">
                @for (item of dbHistory(); track item.id) {
                  <div class="history-card" [class.expanded]="selectedHistoryId() === item.id">
                    <button type="button" class="history-item" (click)="toggleHistoryItem(item.id)">
                      <div class="history-item__main">
                        <span class="history-q">{{ item.question }}</span>
                        <span class="history-meta">
                          {{ item.timestamp | date: 'short' }}
                          @if (item.response?.rows !== null && item.response?.rows !== undefined) {
                            &middot; {{ item.response!.rows!.length }} rows
                          }
                        </span>
                      </div>
                      <span class="history-arrow">{{ selectedHistoryId() === item.id ? '▲' : '▼' }}</span>
                    </button>

                    @if (selectedHistoryId() === item.id) {
                      <div class="history-detail">
                        <div class="history-detail__actions">
                          <button type="button" class="p-btn-connect" (click)="usePrompt(item.question)">
                            Re-run in Chat &rarr;
                          </button>
                        </div>

                        @if (item.response; as res) {
                          @if (res.isWrite) {
                            <app-write-warning-card
                              [sql]="formatSql(res.sql)"
                              [estimatedRows]="res.estimatedRowsAffected"
                              [warning]="res.warning ?? ''"
                            />
                          } @else {
                            @if (res.sql) {
                              <ng-container
                                [ngTemplateOutlet]="sqlBoxTpl"
                                [ngTemplateOutletContext]="{ sql: res.sql, id: 'hist-' + item.id }"
                              />
                            }
                            @if (res.rows !== null) {
                              <div class="results-card">
                                <div class="results-card__head">
                                  <div class="results-card__title">
                                    <span>Results ({{ res.rows.length }} {{ res.rows.length === 1 ? 'row' : 'rows' }})</span>
                                  </div>
                                  @if (res.rows.length > 0 && res.columns) {
                                    <button
                                      type="button"
                                      class="icon-action-btn"
                                      title="Download CSV"
                                      aria-label="Download CSV"
                                      (click)="exportCsv(res.columns, res.rows)"
                                    >
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                        <polyline points="7 10 12 15 17 10" />
                                        <line x1="12" y1="15" x2="12" y2="3" />
                                      </svg>
                                    </button>
                                  }
                                </div>
                                <app-result-table
                                  [columns]="res.columns ?? []"
                                  [rows]="res.rows"
                                  [truncated]="res.truncated"
                                />
                              </div>
                            }
                          }
                        }

                        @if (item.answer) {
                          <div class="history-answer markdown-body" [innerHTML]="item.answer | markdown"></div>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </div>
        } @else if (activeTab() === 'profile') {
          <div class="panel-area profile-panel">
            @if (auth.user(); as user) {
              <section class="profile-user-card">
                <div class="profile-user-card__glow" aria-hidden="true"></div>
                <div class="profile-user-card__inner">
                  <div class="profile-avatar" aria-hidden="true">
                    @if (user.avatarUrl) {
                      <img [src]="user.avatarUrl" [alt]="user.name" class="profile-avatar__img" />
                    } @else {
                      {{ user.name.charAt(0).toUpperCase() }}
                    }
                  </div>
                  <div class="profile-meta">
                    <div class="profile-title-row">
                      <h2>{{ user.name }}</h2>
                      @if (user.isTestUser) {
                        <span class="p-badge p-badge--test">Test User</span>
                      } @else {
                        <span class="p-badge p-badge--pro">Saved Workspace</span>
                      }
                    </div>
                    <p class="profile-email">{{ user.email }}</p>
                    <p class="profile-since">Member since {{ user.createdAt | date: 'mediumDate' }}</p>
                  </div>
                  <div class="profile-user-actions">
                    <button type="button" class="p-btn-primary" (click)="openEditProfileModal()">Edit Profile</button>
                    <button type="button" class="p-btn-ghost" (click)="signOut()">Sign Out</button>
                  </div>
                </div>
              </section>
            } @else {
              <section class="profile-empty-card">
                <h3>Sign in to save databases</h3>
                <p>Create an account or sign in as the Test User to persist PostgreSQL URIs and reuse cached schema embeddings.</p>
                <button type="button" class="p-btn-primary" (click)="goToLogin()">Go to Sign In &rarr;</button>
              </section>
            }

            @if (profileError()) {
              <div class="p-banner-error" role="alert">{{ profileError() }}</div>
            }

            @if (auth.isAuthenticated()) {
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
                    @if (auth.isTestUser()) {
                      Open the Sample PostgreSQL Database above or add your own PostgreSQL URI to cache its embeddings.
                    } @else {
                      Add your PostgreSQL URI once and QuerySmith will store it encrypted and reuse its schema embeddings on every reconnect.
                    }
                  </p>
                  <button type="button" class="p-btn-primary" (click)="openAddModal()">+ Connect PostgreSQL Database</button>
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
                            (click)="deleteSavedDb(db)"
                          >
                            {{ deletingDbId() === db.id ? 'Removing...' : 'Remove' }}
                          </button>
                          <button
                            type="button"
                            class="p-btn-connect"
                            [disabled]="connectingDbId() === db.id"
                            (click)="connectSavedDb(db)"
                          >
                            {{ connectingDbId() === db.id ? 'Connecting...' : 'Connect' }} &rarr;
                          </button>
                        </div>
                      </div>
                    </article>
                  }
                </div>
                <div class="saved-footer">
                  <button type="button" class="p-btn-primary" (click)="openAddModal()">+ Add PostgreSQL DB</button>
                </div>
              }
            }
          </div>
        } @else {
          <div class="chat-stage" [class.chat-stage--empty]="showWelcome()">
            @if (showWelcome()) {
              <div class="welcome-center" [class.leaving]="welcomeLeaving()">
                <h1 class="welcome-title">
                  Ask <span>anything</span> about {{ session.databaseName() || 'your database' }}
                </h1>
                <p class="welcome-subtitle">
                  Explore tables, generate SQL, and visualize results in plain English.
                </p>

                <div class="input-bar input-bar--hero">
                  <app-prompt-bar
                    placeholder="Ask anything about your data..."
                    [sources]="tableSources()"
                    [busy]="sending()"
                    [width]="780"
                    background="#ffffff"
                    menuBackground="#ffffff"
                    color="#17213B"
                    sparkColor="#2559ed"
                    (sendPrompt)="onPromptSend($event)"
                    (stopPrompt)="stopQuery()"
                  />
                </div>

                <div class="suggestion-pills">
                  @for (suggestion of suggestedPrompts(); track suggestion; let idx = $index) {
                    <button type="button" class="suggestion-pill" (click)="usePrompt(suggestion)">
                      <span class="sug-icon" aria-hidden="true">
                        @if (idx === 0) {
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="20" x2="18" y2="10" />
                            <line x1="12" y1="20" x2="12" y2="4" />
                            <line x1="6" y1="20" x2="6" y2="14" />
                          </svg>
                        } @else if (idx === 1) {
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <line x1="3" y1="9" x2="21" y2="9" />
                            <line x1="9" y1="21" x2="9" y2="9" />
                          </svg>
                        } @else if (idx === 2) {
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="16 18 22 12 16 6" />
                            <polyline points="8 6 2 12 8 18" />
                          </svg>
                        } @else {
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                          </svg>
                        }
                      </span>
                      <span>{{ suggestion }}</span>
                    </button>
                  }
                </div>
              </div>
            } @else {
              <div #messagesContainer class="messages-area">

            @for (msg of messages(); track msg.id) {
              <div class="message" [class.user]="msg.role === 'user'" [class.error]="msg.role === 'error'">
                @if (msg.role !== 'user') {
                  <span class="msg-avatar msg-avatar--ai" aria-hidden="true">
                    <img src="/logo.webp" alt="" />
                  </span>
                }
                <div class="bubble">
                  @if (msg.role === 'assistant') {
                    @if (getThoughtMeta(msg.id); as thought) {
                      <div class="thought-summary">
                        <app-thought-line
                          [working]="false"
                          [elapsed]="thought.seconds"
                          [steps]="thought.steps"
                          doneLabel="Thought for"
                          color="#78839A"
                          glyphColor="#233B72"
                          [fontSize]="13"
                          [collapseOnSettle]="true"
                        />
                      </div>
                    }
                    @if (!msg.response?.sql && msg.response?.rows === null && msg.text) {
                      <div class="markdown-body" [innerHTML]="msg.text | markdown"></div>
                    }
                  } @else {
                    <p class="msg-text">{{ msg.text }}</p>
                    <span class="msg-time msg-time--user">{{ msg.timestamp | date: 'shortTime' }}</span>
                  }

                  @if (msg.response; as res) {
                    @if (res.isWrite) {
                      <app-write-warning-card
                        [sql]="formatSql(res.sql)"
                        [estimatedRows]="res.estimatedRowsAffected"
                        [warning]="res.warning ?? ''"
                      />
                    } @else {
                      @if (res.sql) {
                        <ng-container
                          [ngTemplateOutlet]="sqlBoxTpl"
                          [ngTemplateOutletContext]="{ sql: res.sql, id: msg.id }"
                        />
                      }

                      @if (res.rows !== null) {
                        <div class="results-card">
                          <div class="results-card__head">
                            <div class="results-card__title">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <rect x="3" y="3" width="18" height="18" rx="2" />
                                <line x1="3" y1="9" x2="21" y2="9" />
                                <line x1="9" y1="21" x2="9" y2="9" />
                              </svg>
                              <span>Results ({{ res.rows.length }} {{ res.rows.length === 1 ? 'row' : 'rows' }})</span>
                            </div>

                            <div class="results-card__actions">
                              @if (res.chart?.recommended && (res.columns?.length ?? 0) >= 2) {
                                <div class="tabs">
                                  <button
                                    type="button"
                                    [class.active]="getViewMode(msg.id) === 'table'"
                                    (click)="setViewMode(msg.id, 'table')">
                                    Table
                                  </button>
                                  <button
                                    type="button"
                                    [class.active]="getViewMode(msg.id) === 'chart'"
                                    (click)="setViewMode(msg.id, 'chart')">
                                    Chart
                                  </button>
                                </div>
                              }
                              @if (res.rows.length > 0 && res.columns) {
                                <button
                                  type="button"
                                  class="icon-action-btn"
                                  title="Download CSV"
                                  aria-label="Download CSV"
                                  (click)="exportCsv(res.columns, res.rows)"
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                    <polyline points="7 10 12 15 17 10" />
                                    <line x1="12" y1="15" x2="12" y2="3" />
                                  </svg>
                                </button>
                              }
                            </div>
                          </div>

                          @if (getViewMode(msg.id) === 'chart' && res.chart?.recommended) {
                            <app-result-chart
                              [columns]="res.columns ?? []"
                              [rows]="res.rows"
                              [chart]="res.chart"
                            />
                          } @else {
                            <app-result-table
                              [columns]="res.columns ?? []"
                              [rows]="res.rows"
                              [truncated]="res.truncated"
                            />
                          }
                        </div>
                      }
                      @if (msg.text && (res.sql || res.rows !== null)) {
                        <details class="explanation-panel" open>
                          <summary class="explanation-panel__head">
                            <span class="explanation-panel__title">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" />
                              </svg>
                              <span>Explanation</span>
                            </span>
                            <svg class="explanation-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                              <polyline points="6 9 12 15 18 9" />
                            </svg>
                          </summary>
                          <div class="explanation-panel__body markdown-body" [innerHTML]="msg.text | markdown"></div>
                        </details>
                      }
                    }
                    <span class="msg-time">{{ msg.timestamp | date: 'shortTime' }}</span>
                  }
                </div>
                @if (msg.role === 'user') {
                  <span class="msg-avatar msg-avatar--user" aria-hidden="true">
                    @if (auth.user()?.avatarUrl; as avatar) {
                      <img [src]="avatar" alt="" class="msg-avatar__img" />
                    } @else {
                      {{ (auth.user()?.name || 'U').charAt(0).toUpperCase() }}
                    }
                  </span>
                }
              </div>
            }

            @if (sending()) {
              <div class="message">
                <span class="msg-avatar msg-avatar--ai" aria-hidden="true">
                  <img src="/logo.webp" alt="" />
                </span>
                <div class="bubble thinking">
                  <app-thought-line
                    [working]="true"
                    [steps]="activeThoughtSteps()"
                    label="Thinking…"
                    doneLabel="Thought for"
                    color="#0f172a"
                    glyphColor="#0284c7"
                    [fontSize]="14"
                    [collapsible]="true"
                    [collapseOnSettle]="true"
                    [showTimer]="true"
                  />
                </div>
              </div>
            }
          </div>

            <div class="input-bar">
              <app-prompt-bar
                placeholder="Ask a follow-up..."
                [sources]="tableSources()"
                [busy]="sending()"
                [width]="900"
                background="#ffffff"
                menuBackground="#ffffff"
                color="#17213B"
                sparkColor="#2559ed"
                (sendPrompt)="onPromptSend($event)"
                (stopPrompt)="stopQuery()"
              />
            </div>
            }
          </div>
        }
      </section>
    </div>

    <ng-template #sqlBoxTpl let-sql="sql" let-id="id">
      <div class="sql-card">
        <div class="sql-card__head">
          <div class="sql-card__label">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <ellipse cx="12" cy="5" rx="9" ry="3" />
              <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
              <path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
            </svg>
            <span>SQL</span>
          </div>
          <button
            type="button"
            class="sql-copy-btn"
            [attr.aria-label]="copiedSqlId() === id ? 'Copied SQL' : 'Copy SQL'"
            (click)="copySql(id, formatSql(sql))"
          >
            @if (copiedSqlId() === id) {
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>Copied</span>
            } @else {
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Copy</span>
            }
          </button>
        </div>
        <pre class="sql-preview"><code [innerHTML]="highlightSql(formatSql(sql))"></code></pre>
      </div>
    </ng-template>

    @if (showEditProfileModal()) {
      <div class="p-modal-backdrop" (click)="closeEditProfileModal()">
        <div class="p-modal" (click)="$event.stopPropagation()">
          <div class="p-modal-head">
            <div>
              <h3>Edit Profile</h3>
              <p>Update your display name and profile photo.</p>
            </div>
            <button type="button" class="p-close-btn" (click)="closeEditProfileModal()" aria-label="Close">&times;</button>
          </div>
          <div class="p-modal-body">
            <div class="edit-avatar-row">
              <div class="edit-avatar-preview" aria-hidden="true">
                @if (editProfileAvatarUrl) {
                  <img [src]="editProfileAvatarUrl" alt="Profile preview" />
                } @else {
                  {{ (editProfileName || auth.user()?.name || 'U').charAt(0).toUpperCase() }}
                }
              </div>
              <div class="edit-avatar-controls">
                <label class="p-btn-outline upload-btn">
                  Upload Photo
                  <input type="file" accept="image/*" hidden (change)="onAvatarFileSelected($event)" />
                </label>
                @if (editProfileAvatarUrl) {
                  <button type="button" class="p-btn-danger" (click)="editProfileAvatarUrl = ''">Remove</button>
                }
              </div>
            </div>

            <label for="chat-edit-avatar">Image URL (optional)</label>
            <input
              id="chat-edit-avatar"
              type="text"
              [(ngModel)]="editProfileAvatarUrl"
              placeholder="https://example.com/avatar.png"
              [disabled]="editProfileLoading()"
            />

            <label for="chat-edit-name">Display Name</label>
            <input
              id="chat-edit-name"
              type="text"
              [(ngModel)]="editProfileName"
              placeholder="Your name"
              [disabled]="editProfileLoading()"
              (keyup.enter)="saveProfile()"
            />
            @if (editProfileError()) {
              <div class="p-banner-error">{{ editProfileError() }}</div>
            }
            <div class="p-modal-foot">
              <button type="button" class="p-btn-outline" (click)="closeEditProfileModal()" [disabled]="editProfileLoading()">Cancel</button>
              <button type="button" class="p-btn-primary" (click)="saveProfile()" [disabled]="editProfileLoading() || !editProfileName.trim()">
                {{ editProfileLoading() ? 'Saving...' : 'Save Changes' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    @if (showAddModal()) {
      <div class="p-modal-backdrop" (click)="closeAddModal()">
        <div class="p-modal" (click)="$event.stopPropagation()">
          <div class="p-modal-head">
            <div>
              <h3>{{ addStep() === 'uri' ? 'Connect PostgreSQL Database' : 'Select Schemas to Index' }}</h3>
              <p>
                {{
                  addStep() === 'uri'
                    ? 'Your URI is encrypted and its schema embeddings will be cached for your account.'
                    : 'Choose which schemas in ' + discoveredDbName() + ' to index into Neon pgvector.'
                }}
              </p>
            </div>
            <button type="button" class="p-close-btn" (click)="closeAddModal()" aria-label="Close">&times;</button>
          </div>

          @if (addStep() === 'uri') {
            <div class="p-modal-body">
              <label for="chat-add-uri">PostgreSQL Connection URI</label>
              <input
                id="chat-add-uri"
                type="password"
                [(ngModel)]="newDbUri"
                placeholder="postgresql://user:password@host:5432/database?sslmode=require"
                [disabled]="addModalLoading()"
                (keyup.enter)="discoverNewDb()"
              />
              @if (addModalError()) {
                <div class="p-banner-error">{{ addModalError() }}</div>
              }
              <div class="p-modal-foot">
                <button type="button" class="p-btn-outline" (click)="closeAddModal()" [disabled]="addModalLoading()">Cancel</button>
                <button type="button" class="p-btn-primary" (click)="discoverNewDb()" [disabled]="addModalLoading() || !newDbUri.trim()">
                  {{ addModalLoading() ? 'Discovering...' : 'Discover Schemas' }}
                </button>
              </div>
            </div>
          } @else {
            <div class="p-modal-body">
              <div class="p-schema-list">
                @for (schema of discoveredSchemas(); track schema.name) {
                  <label class="p-schema-row">
                    <input
                      type="checkbox"
                      [checked]="selectedNewSchemas().has(schema.name)"
                      (change)="toggleNewSchema(schema.name)"
                    />
                    <span class="p-schema-name">{{ schema.name }}</span>
                    <span class="p-schema-count">{{ schema.tableCount }} tables</span>
                  </label>
                }
              </div>
              @if (addModalError()) {
                <div class="p-banner-error">{{ addModalError() }}</div>
              }
              <div class="p-modal-foot">
                <button type="button" class="p-btn-outline" (click)="addStep.set('uri')" [disabled]="addModalLoading()">Back</button>
                <button
                  type="button"
                  class="p-btn-primary"
                  (click)="connectNewDb()"
                  [disabled]="addModalLoading() || selectedNewSchemas().size === 0"
                >
                  {{ addModalLoading() ? 'Indexing & Saving...' : 'Save & Connect' }}
                </button>
              </div>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    .chat-layout {
      display: grid;
      grid-template-columns: 260px 1fr;
      height: 100vh;
      background: #faf9f6;
      color: #09090b;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      transition: grid-template-columns 0.28s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .chat-layout.sidebar-collapsed {
      grid-template-columns: 64px 1fr;
    }

    /* Sidebar — Obsidian (#080B16) to Deep Navy (#111A30) */
    .sidebar {
      background:
        radial-gradient(circle at 18% 92%, rgba(35, 59, 114, 0.42), transparent 52%),
        linear-gradient(180deg, #080B16 0%, #111A30 65%, #080B16 100%);
      border-right: 1px solid #1e293b;
      color: #F8F7F5;
      display: flex;
      flex-direction: column;
      padding: 1.15rem 0.9rem 0.9rem;
      overflow: hidden;
      transition: padding 0.28s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .chat-layout.sidebar-collapsed .sidebar {
      padding: 1rem 0.55rem;
      align-items: center;
    }
    .rail-stack {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1rem;
      width: 100%;
    }
    .rail-logo-btn {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      padding: 0;
      border: 0;
      background: transparent;
      outline: none;
      cursor: pointer;
      transition: transform 0.15s ease, opacity 0.15s ease;
    }
    .rail-logo-btn:hover {
      transform: scale(1.08);
    }
    .rail-nav {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.45rem;
      width: 100%;
    }
    .rail-btn {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid transparent;
      background: transparent;
      color: #a1a1aa;
      text-decoration: none;
      outline: none;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .rail-btn:hover:not(.active) {
      background: #18181b;
      color: #faf9f6;
    }
    .rail-btn:focus-visible {
      outline: 2px solid #60a5fa;
      outline-offset: 2px;
    }
    .rail-btn.active {
      background: #2559ed;
      border-color: #2559ed;
      color: #ffffff;
    }
    .sidebar-top { flex-shrink: 0; }
    .brand-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0 0.25rem;
      margin-bottom: 0.95rem;
    }
    .sidebar-toggle-btn {
      margin-left: auto;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      padding: 0;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.06);
      color: #e4e4e7;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .sidebar-toggle-btn svg {
      display: block;
      flex-shrink: 0;
    }
    .sidebar-toggle-btn:hover {
      background: rgba(255, 255, 255, 0.12);
      border-color: rgba(96, 165, 250, 0.4);
      color: #ffffff;
    }
    .brand-logo { width: 24px; height: 24px; object-fit: contain; flex-shrink: 0; }
    .brand {
      font-family: 'Sora', sans-serif;
      font-size: 1.2rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: #faf9f6;
    }
    .brand span { color: #3b82f6; }

    .db-card {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      padding: 0.55rem 0.7rem;
      background: #141418;
      border: 1px solid #27272a;
      border-radius: 10px;
      margin-bottom: 0.85rem;
    }
    .db-logo {
      width: 28px;
      height: 28px;
      padding: 3px;
      border-radius: 8px;
      background: #ffffff;
      box-sizing: border-box;
      object-fit: contain;
      flex-shrink: 0;
    }
    .db-meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .db-name {
      font-size: 0.84rem;
      font-weight: 600;
      color: #faf9f6;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .db-status {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.72rem;
      color: #a1a1aa;
    }
    .status-dot { width: 6px; height: 6px; border-radius: 50%; background: #3b82f6; }

    .side-nav {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
      margin-bottom: 1rem;
    }
    .nav-pill {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      width: 100%;
      padding: 0.52rem 0.72rem;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: #a1a1aa;
      font-family: inherit;
      font-size: 0.84rem;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .nav-pill:hover { background: #18181b; color: #faf9f6; }
    .nav-pill.active {
      background: linear-gradient(90deg, rgba(35, 59, 114, 0.88), rgba(17, 26, 48, 0.35));
      border-left: 2px solid #A9C7FF;
      color: #ffffff;
      font-weight: 600;
    }

    .sidebar-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 0.35rem;
      margin-bottom: 0.45rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: #71717a;
    }
    .table-count {
      background: #18181b;
      color: #a1a1aa;
      border: 1px solid #27272a;
      font-size: 0.7rem;
      padding: 0.1rem 0.45rem;
      border-radius: 999px;
    }
    .tables-list {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 0.12rem;
    }
    .table-item {
      border-radius: 8px;
      padding: 0.36rem 0.45rem;
      font-size: 0.8rem;
      transition: background 0.14s ease;
    }
    .table-item:hover, .table-item[open] { background: #18181b; }
    .table-item summary {
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.45rem;
      color: #e4e4e7;
      font-weight: 500;
      list-style: none;
    }
    .table-item summary::-webkit-details-marker { display: none; }
    .table-left { display: inline-flex; align-items: center; gap: 0.45rem; min-width: 0; }
    .table-icon { color: #71717a; flex-shrink: 0; }
    .table-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .row-count { color: #71717a; font-size: 0.72rem; font-variant-numeric: tabular-nums; flex-shrink: 0; }
    .col-list {
      list-style: none;
      padding: 0.35rem 0 0.15rem 1.3rem;
      margin: 0.2rem 0 0;
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }
    .col-list li { display: flex; justify-content: space-between; gap: 0.5rem; font-size: 0.73rem; color: #a1a1aa; }
    .col-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .col-type { color: #38bdf8; font-weight: 500; flex-shrink: 0; }

    .disconnect-btn,
    .delete-db-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      border-radius: 9px;
      padding: 0.55rem 0.75rem;
      font-family: inherit;
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
    }
    .disconnect-btn {
      margin-top: 0.75rem;
      background: #141418;
      border: 1px solid #27272a;
      color: #e4e4e7;
    }
    .delete-db-btn {
      margin-bottom: 0.45rem;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: #fca5a5;
    }
    .disconnect-btn:hover,
    .delete-db-btn:hover:not(:disabled) { border-color: #ef4444; background: rgba(239, 68, 68, 0.16); color: #fecaca; }
    .delete-db-btn:disabled { opacity: 0.55; cursor: default; }

    .sidebar-rail {
      height: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 100%;
    }

    .chat-layout.sidebar-collapsed .sidebar {
      position: relative;
    }

    .sidebar-collapsed-footer {
      position: absolute;
      bottom: 16px;
      left: 10px;
      display: flex;
      justify-content: flex-start;
    }
    .rail-btn--power {
      color: #fca5a5;
    }
    .rail-btn--power:hover {
      border-color: #ef4444;
      background: rgba(239, 68, 68, 0.16);
      color: #fecaca;
    }

    .chat-main {
      position: relative;
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
      background:
        radial-gradient(circle at 10% 12%, rgba(169, 199, 255, 0.38), transparent 36%),
        radial-gradient(circle at 90% 90%, rgba(169, 199, 255, 0.34), transparent 38%),
        #F8FAFC;
    }
    .chat-abstract-bg {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      overflow: hidden;
    }
    .abstract-dots {
      position: absolute;
      top: 28px;
      right: 36px;
      width: 180px;
      height: 120px;
      background-image: radial-gradient(rgba(148, 163, 184, 0.35) 1.25px, transparent 1.25px);
      background-size: 16px 16px;
      mask-image: radial-gradient(circle at 70% 30%, #000 20%, transparent 80%);
      -webkit-mask-image: radial-gradient(circle at 70% 30%, #000 20%, transparent 80%);
    }
    .abstract-arcs {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .chat-stage,
    .panel-area {
      position: relative;
      z-index: 1;
    }

    .chat-stage--empty {
      justify-content: center;
      align-items: center;
      padding: 2rem;
    }
    .welcome-center {
      width: 100%;
      max-width: 820px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 0.75rem;
      transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease;
    }
    .welcome-center.leaving {
      opacity: 0;
      transform: translateY(-10px);
      pointer-events: none;
    }
    .welcome-icon-box {
      width: 56px;
      height: 56px;
      border-radius: 16px;
      display: grid;
      place-items: center;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      box-shadow: 0 10px 26px rgba(37, 89, 237, 0.14);
      margin-bottom: 0.25rem;
    }
    .welcome-icon-box img { width: 32px; height: 32px; object-fit: contain; }
    .welcome-title {
      margin: 0;
      font-family: 'Space Grotesk', sans-serif;
      font-size: clamp(1.9rem, 3.2vw, 2.55rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #0f172a;
    }
    .welcome-title span { color: #3b82f6; }
    .welcome-subtitle {
      margin: 0 0 0.9rem;
      color: #64748b;
      font-size: 0.95rem;
    }
    .input-bar--hero {
      padding: 0 !important;
      margin-bottom: 0.75rem !important;
    }
    .suggestion-pills {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.6rem;
      max-width: 780px;
    }
    .suggestion-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.5rem 0.9rem;
      border-radius: 999px;
      border: 1px solid #e2e8f0;
      background: rgba(255, 255, 255, 0.9);
      color: #1e293b;
      font: inherit;
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
      transition: border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
    }
    .suggestion-pill:hover {
      border-color: #93c5fd;
      transform: translateY(-1px);
      box-shadow: 0 6px 16px rgba(37, 89, 237, 0.1);
    }

    .chat-stage {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }

    .chat-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      width: 100%;
      max-width: 960px;
      margin: 0 auto;
      padding: 1.15rem 2rem 0.65rem;
      box-sizing: border-box;
      flex-shrink: 0;
    }
    .chat-topbar__left { display: flex; align-items: center; gap: 14px; min-width: 0; }
    .chat-top-badge {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: grid;
      place-items: center;
      background: #FFF1EB;
      border: 1px solid #FFE0D2;
      color: #233B72;
      flex: none;
    }
    .chat-greeting { font-size: 0.78rem; font-weight: 500; color: #78839A; margin-bottom: 2px; }
    .chat-title {
      margin: 0;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: -0.025em;
      color: #17213B;
    }
    .chat-title span { color: #233B72; }
    .chat-sub { margin: 2px 0 0; font-size: 0.8rem; color: #78839A; }
    .topbar-avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 0;
      background: #2559ed;
      color: #ffffff;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      flex: none;
      box-shadow: 0 4px 12px rgba(37, 89, 237, 0.25);
    }

    .messages-area,
    .panel-area {
      flex: 1;
      width: 100%;
      max-width: 960px;
      margin: 0 auto;
      box-sizing: border-box;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 1.75rem 2rem;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }
    .messages-area--empty {
      justify-content: flex-end;
      padding-bottom: 1rem;
    }

    /* Centered Welcome Box (sits directly above the prompt bar) */
    .welcome-box {
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
      padding: 0.5rem 0;
      transition: transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease;
    }
    .welcome-box.leaving {
      transform: translateX(-56px);
      opacity: 0;
      pointer-events: none;
    }

    .suggestions-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
    }
    .suggestion-card {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      color: #09090b;
      font-family: inherit;
      font-size: 0.86rem;
      font-weight: 500;
      line-height: 1.45;
      padding: 0.9rem 1rem;
      border-radius: 12px;
      cursor: pointer;
      text-align: left;
      box-shadow: 0 1px 2px rgba(9, 9, 11, 0.04);
      transition: border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .suggestion-card:hover {
      border-color: #2559ed;
      box-shadow: 0 8px 20px -10px rgba(37, 89, 237, 0.2);
    }
    .sug-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      background: #eff6ff;
      color: #2559ed;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .sug-text { flex: 1; }

    /* Schemas & History */
    .panel-header h2 {
      font-family: 'Space Grotesk', sans-serif;
      font-size: 1.5rem;
      margin: 0 0 0.2rem;
      color: #0f172a;
    }
    .panel-header h2 span { color: #0284c7; }
    .panel-header p { margin: 0; color: #475569; font-size: 0.9rem; }
    .schema-cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 0.9rem;
    }
    .schema-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 0.9rem 1rem;
    }
    .schema-card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 0.5rem;
      margin-bottom: 0.5rem;
      border-bottom: 1px solid #f1f5f9;
      font-size: 0.86rem;
    }
    .schema-card-head span { color: #64748b; font-size: 0.75rem; }
    .schema-cols { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.26rem; font-size: 0.77rem; color: #334155; }
    .schema-cols li { display: flex; justify-content: space-between; gap: 0.5rem; }
    .schema-cols code { color: #0284c7; font-size: 0.73rem; }
    .history-list { display: flex; flex-direction: column; gap: 0.65rem; max-width: 860px; }
    .history-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      overflow: hidden;
    }
    .history-card.expanded { border-color: #93c5fd; box-shadow: 0 8px 24px rgba(37, 89, 237, 0.08); }
    .history-item {
      width: 100%;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 0.85rem 1rem;
      background: transparent;
      border: 0;
      color: #0f172a;
      font: inherit;
      font-size: 0.88rem;
      cursor: pointer;
      text-align: left;
    }
    .history-item:hover { background: #f8fafc; }
    .history-item__main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .history-q { font-weight: 600; color: #17213B; }
    .history-meta { font-size: 0.75rem; color: #78839A; }
    .history-arrow { color: #233B72; font-size: 0.75rem; flex: none; }
    .history-detail {
      padding: 0 1rem 1rem;
      border-top: 1px solid #f1f5f9;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .history-detail__actions { display: flex; justify-content: flex-end; padding-top: 0.65rem; }
    .history-answer {
      padding: 0.75rem 0.9rem;
      border-radius: 10px;
      background: #FFF1EB;
      border: 1px solid #FFE0D2;
      font-size: 0.86rem;
    }
    .empty-history { color: #64748b; font-size: 0.9rem; }

    /* Messages */
    .message {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      width: 100%;
      max-width: 860px;
      margin: 0 auto;
      box-sizing: border-box;
      animation: msgIn 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
    }
    @keyframes msgIn {
      from { opacity: 0; transform: translateY(6px); }
    }
    .message.user { justify-content: flex-end; }
    .msg-avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      width: 34px;
      height: 34px;
      border-radius: 50%;
    }
    .msg-avatar--ai {
      background: #FFF1EB;
      border: 1px solid #FFE0D2;
      border-radius: 11px;
    }
    .msg-avatar--ai img {
      width: 20px;
      height: 20px;
      object-fit: contain;
    }
    .msg-avatar--user {
      background: #2559ed;
      color: #ffffff;
      overflow: hidden;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 13px;
      font-weight: 700;
      box-shadow: 0 4px 12px rgba(37, 89, 237, 0.28);
    }
    .msg-avatar__img,
    .profile-avatar__img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .bubble {
      box-sizing: border-box;
      max-width: calc(100% - 48px);
      width: 100%;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 4px 16px 16px 16px;
      padding: 1rem 1.2rem;
      box-shadow: 0 4px 16px rgba(9, 9, 11, 0.04);
      color: #09090b;
    }
    .message.user .bubble {
      width: fit-content;
      max-width: min(74%, calc(100% - 48px));
      padding: 0.72rem 1.05rem;
      background: rgba(169, 199, 255, 0.28);
      border-color: rgba(169, 199, 255, 0.65);
      border-radius: 14px 4px 14px 14px;
      color: #17213B;
      box-shadow: 0 3px 10px rgba(23, 33, 59, 0.05);
    }
    .msg-time {
      display: block;
      margin-top: 0.55rem;
      text-align: right;
      font-size: 0.7rem;
      color: #94a3b8;
    }
    .msg-time--user { margin-top: 0.28rem; color: #64748b; }
    .message.error .bubble {
      background: #fef2f2;
      border-color: #fecaca;
      color: #b91c1c;
    }
    .msg-text { margin: 0; line-height: 1.55; white-space: pre-line; font-size: 0.92rem; }
    .thought-summary {
      margin-bottom: 0.6rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid #f1f5f9;
    }
    .thinking { color: #0f172a; }
    .markdown-body { line-height: 1.65; font-size: 0.92rem; color: #1e293b; overflow-wrap: anywhere; }
    :host ::ng-deep .markdown-body :first-child { margin-top: 0; }
    :host ::ng-deep .markdown-body :last-child { margin-bottom: 0; }
    :host ::ng-deep .markdown-body h1,
    :host ::ng-deep .markdown-body h2,
    :host ::ng-deep .markdown-body h3,
    :host ::ng-deep .markdown-body h4 {
      font-family: 'Space Grotesk', sans-serif;
      color: #0f172a;
      margin: 0.85rem 0 0.35rem;
      font-weight: 700;
    }
    :host ::ng-deep .markdown-body h3 { font-size: 0.98rem; }
    :host ::ng-deep .markdown-body p { margin: 0.42rem 0; }
    :host ::ng-deep .markdown-body ul,
    :host ::ng-deep .markdown-body ol { margin: 0.4rem 0; padding-left: 1.3rem; }
    :host ::ng-deep .markdown-body li { margin: 0.22rem 0; }
    :host ::ng-deep .markdown-body strong { color: #0f172a; }
    :host ::ng-deep .markdown-body blockquote {
      margin: 0.6rem 0;
      padding: 0.45rem 0.85rem;
      border-left: 3px solid #0284c7;
      background: #f0f9ff;
      color: #334155;
      border-radius: 0 8px 8px 0;
    }
    :host ::ng-deep .markdown-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.6rem 0;
      font-size: 0.84rem;
      border: 1px solid #e2e8f0;
    }
    :host ::ng-deep .markdown-body th,
    :host ::ng-deep .markdown-body td {
      padding: 0.45rem 0.68rem;
      border-bottom: 1px solid #f1f5f9;
      text-align: left;
    }
    :host ::ng-deep .markdown-body th { background: #f8fafc; color: #0f172a; font-weight: 600; border-bottom: 1px solid #e2e8f0; }
    :host ::ng-deep .markdown-body code {
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      color: #0284c7;
      padding: 0.08rem 0.34rem;
      border-radius: 5px;
      font-size: 0.83rem;
    }
    :host ::ng-deep .markdown-body pre {
      background: #09090b;
      border: 1px solid #27272a;
      border-radius: 10px;
      padding: 0.85rem 1rem;
      overflow-x: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 0.6rem 0;
    }
    :host ::ng-deep .markdown-body pre code { border: none; padding: 0; color: #38bdf8; background: transparent; }

    .sql-card {
      margin-top: 0.75rem;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #233B72;
      background: #080B16;
    }
    .sql-card__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.5rem 0.85rem;
      background: #111A30;
      border-bottom: 1px solid #233B72;
    }
    .sql-card__label {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.75rem;
      font-weight: 600;
      color: #A9C7FF;
    }
    .sql-copy-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.25rem 0.55rem;
      border-radius: 6px;
      border: 1px solid #233B72;
      background: rgba(169, 199, 255, 0.08);
      color: #F8F7F5;
      font: inherit;
      font-size: 0.72rem;
      cursor: pointer;
    }
    .sql-copy-btn:hover { border-color: #A9C7FF; color: #ffffff; }
    .sql-preview {
      background: #080B16;
      padding: 0.85rem 1rem;
      color: #F8F7F5;
      overflow-x: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 0;
      font-size: 0.82rem;
      line-height: 1.55;
    }
    :host ::ng-deep .sql-kw { color: #A9C7FF; font-weight: 600; }
    :host ::ng-deep .sql-str { color: #FFE0D2; }
    :host ::ng-deep .sql-num { color: #93c5fd; }
    :host ::ng-deep .sql-cmt { color: #78839A; font-style: italic; }

    .explanation-panel {
      margin-top: 0.75rem;
      border-radius: 12px;
      border: 1px solid #FFE0D2;
      background: #FFF1EB;
      overflow: hidden;
    }
    .explanation-panel__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.55rem 0.9rem;
      cursor: pointer;
      list-style: none;
      font-size: 0.8rem;
      font-weight: 600;
      color: #17213B;
    }
    .explanation-panel__head::-webkit-details-marker { display: none; }
    .explanation-panel__title { display: inline-flex; align-items: center; gap: 0.45rem; }
    .explanation-panel__title svg { color: #233B72; }
    .explanation-chevron { transition: transform 0.2s ease; color: #78839A; }
    .explanation-panel[open] .explanation-chevron { transform: rotate(180deg); }
    .explanation-panel__body {
      padding: 0 0.95rem 0.85rem;
      font-size: 0.88rem;
      color: #17213B;
    }
    .results-card {
      margin-top: 0.75rem;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      overflow: hidden;
    }
    .results-card__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 0.55rem 0.85rem;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
    }
    .results-card__title {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.8rem;
      font-weight: 600;
      color: #0f172a;
    }
    .results-card__actions { display: flex; align-items: center; gap: 0.5rem; }
    .icon-action-btn {
      display: inline-grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: 7px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      color: #475569;
      cursor: pointer;
    }
    .icon-action-btn:hover { border-color: #2559ed; color: #2559ed; }
    .tabs {
      display: inline-flex;
      gap: 0.2rem;
      padding: 0.15rem;
      background: #e2e8f0;
      border-radius: 8px;
    }
    .tabs button {
      background: transparent;
      border: none;
      color: #475569;
      padding: 0.25rem 0.65rem;
      border-radius: 6px;
      font: inherit;
      font-size: 0.75rem;
      font-weight: 500;
      cursor: pointer;
    }
    .tabs button.active { background: #ffffff; color: #2559ed; font-weight: 600; }

    /* Prompt Bar */
    .input-bar {
      position: relative;
      z-index: 4;
      display: flex;
      justify-content: center;
      width: 100%;
      max-width: 900px;
      margin: 0 auto;
      box-sizing: border-box;
      padding: 0.5rem 2rem 1.35rem;
      flex-shrink: 0;
      transition: margin-bottom 460ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .input-bar.input-bar--centered {
      margin-bottom: 22vh;
    }

    /* Profile Tab Panel */
    .status-dot--idle { background: #71717a; box-shadow: none; }
    .profile-panel { display: flex; flex-direction: column; gap: 1.5rem; max-width: 1040px; margin: 0 auto; width: 100%; box-sizing: border-box; }
    .profile-user-card {
      position: relative;
      overflow: hidden;
      border-radius: 20px;
      background: #050505;
      color: #ffffff;
      padding: 24px 28px;
      box-shadow: 0 18px 44px rgba(9, 9, 11, 0.14);
    }
    .profile-user-card__glow {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: radial-gradient(60% 100% at 90% 0%, rgba(37, 89, 237, 0.32), transparent 65%);
    }
    .profile-user-card__inner {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 18px;
      flex-wrap: wrap;
    }
    .profile-avatar {
      width: 58px;
      height: 58px;
      border-radius: 50%;
      overflow: hidden;
      display: grid;
      place-items: center;
      background: linear-gradient(135deg, #2559ed 0%, #60a5fa 100%);
      font-family: 'Space Grotesk', sans-serif;
      font-size: 24px;
      font-weight: 700;
      color: #ffffff;
      flex: none;
    }
    .edit-avatar-row { display: flex; align-items: center; gap: 14px; }
    .edit-avatar-preview {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      overflow: hidden;
      display: grid;
      place-items: center;
      background: linear-gradient(135deg, #2559ed 0%, #60a5fa 100%);
      color: #ffffff;
      font-family: 'Space Grotesk', sans-serif;
      font-size: 22px;
      font-weight: 700;
      flex: none;
    }
    .edit-avatar-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .edit-avatar-controls { display: flex; align-items: center; gap: 8px; }
    .upload-btn { display: inline-flex; align-items: center; }
    .profile-meta { flex: 1; min-width: 200px; }
    .profile-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .profile-title-row h2,
    .saved-head h3,
    .profile-empty-card h3,
    .saved-card__title h4,
    .p-modal-head h3 {
      font-family: 'Space Grotesk', sans-serif;
    }
    .profile-title-row h2 { margin: 0; font-size: 22px; font-weight: 700; }
    .profile-email { margin: 3px 0 2px; color: #d4d4d8; font-size: 13.5px; }
    .profile-since { margin: 0; color: #71717a; font-size: 12px; }
    .profile-user-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

    .saved-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; }
    .saved-head h3 { margin: 0 0 2px; font-size: 19px; }
    .saved-head p { margin: 0; color: #71717a; font-size: 13.5px; }
    .saved-count {
      padding: 4px 11px;
      border-radius: 999px;
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11.5px;
      color: #52525c;
    }
    .profile-empty-card {
      padding: 36px 24px;
      border-radius: 18px;
      border: 1px dashed #d4d4d8;
      background: #ffffff;
      text-align: center;
    }
    .profile-empty-card h3 { margin: 0 0 6px; font-size: 17px; }
    .profile-empty-card p { margin: 0 auto 16px; max-width: 440px; color: #71717a; font-size: 13.5px; line-height: 1.5; }
    .saved-list { display: flex; flex-direction: column; gap: 12px; width: 100%; }
    .saved-footer { display: flex; justify-content: flex-start; padding-top: 4px; }
    .saved-card {
      width: 100%;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 18px 22px;
      border-radius: 16px;
      border: 1px solid #e4e4e7;
      background: #ffffff;
      box-shadow: 0 6px 20px rgba(9, 9, 11, 0.04);
    }
    .saved-card__top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .saved-card__title { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
    .saved-card__meta { min-width: 0; flex: 1; }
    .saved-pg-sm { width: 28px; height: 28px; object-fit: contain; flex: none; }
    .saved-card__title h4 { margin: 0 0 2px; font-size: 16px; }
    .saved-uri {
      display: block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11.5px;
      color: #71717a;
    }
    .saved-schemas { display: flex; flex-wrap: wrap; gap: 6px; }
    .saved-chip {
      padding: 2px 8px;
      border-radius: 999px;
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px;
      color: #3f3f46;
    }
    .saved-card__foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: auto;
      padding-top: 10px;
      border-top: 1px solid #f4f4f5;
    }
    .saved-last { font-size: 11.5px; color: #71717a; }
    .saved-btns { display: flex; align-items: center; gap: 8px; }

    .p-badge {
      padding: 3px 9px;
      border-radius: 999px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 10.5px;
      font-weight: 600;
    }
    .p-badge--test { background: rgba(96, 165, 250, 0.16); color: #93c5fd; border: 1px solid rgba(96, 165, 250, 0.35); }
    .p-badge--pro { background: rgba(255, 255, 255, 0.1); color: #e4e4e7; border: 1px solid rgba(255, 255, 255, 0.2); }
    .p-badge--cached { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
    .p-badge--neutral { background: #f4f4f5; color: #52525c; border: 1px solid #e4e4e7; }

    .p-btn-primary,
    .p-btn-ghost,
    .p-btn-outline,
    .p-btn-connect,
    .p-btn-danger {
      border-radius: 999px;
      font: inherit;
      cursor: pointer;
    }
    .p-btn-primary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 16px;
      border: 0;
      background: linear-gradient(135deg, #2559ed 0%, #1d4ed8 100%);
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
    }
    .p-btn-primary:disabled { opacity: 0.6; cursor: default; }
    .p-btn-ghost {
      padding: 9px 15px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      background: rgba(255, 255, 255, 0.08);
      color: #f4f4f5;
      font-size: 13px;
      font-weight: 500;
    }
    .p-btn-outline {
      padding: 8px 15px;
      border: 1px solid #d4d4d8;
      background: #ffffff;
      color: #09090b;
      font-size: 13px;
    }
    .p-btn-connect {
      padding: 6px 13px;
      border: 0;
      background: #09090b;
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
    }
    .p-btn-connect:hover:not(:disabled) { background: #2559ed; }
    .p-btn-danger {
      padding: 6px 11px;
      border: 1px solid #fecaca;
      background: #fff5f5;
      color: #b91c1c;
      font-size: 12px;
    }
    .p-banner-error {
      padding: 11px 14px;
      border-radius: 12px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #b91c1c;
      font-size: 13px;
    }
    .p-modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 60;
      display: grid;
      place-items: center;
      padding: 16px;
      background: rgba(8, 11, 22, 0.72);
      backdrop-filter: blur(10px);
    }
    .p-modal {
      width: 100%;
      max-width: 500px;
      background: linear-gradient(180deg, #111A30 0%, #080B16 100%);
      border: 1px solid #233B72;
      color: #F8F7F5;
      border-radius: 20px;
      padding: 22px 24px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
    }
    .p-modal-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
    .p-modal-head h3 { margin: 0 0 4px; font-size: 19px; color: #ffffff; }
    .p-modal-head p { margin: 0; color: #94a3b8; font-size: 13px; }
    .p-close-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 1px solid #233B72;
      background: rgba(169, 199, 255, 0.08);
      color: #F8F7F5;
      font-size: 18px;
      cursor: pointer;
    }
    .p-close-btn:hover { background: rgba(169, 199, 255, 0.18); }
    .p-modal-body { display: flex; flex-direction: column; gap: 12px; }
    .p-modal-body label { font-size: 13px; font-weight: 600; color: #A9C7FF; }
    .p-modal-body input[type="password"],
    .p-modal-body input[type="text"] {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #233B72;
      background: #080B16;
      color: #F8F7F5;
      font: inherit;
      font-size: 13.5px;
      outline: none;
    }
    .p-modal-body input[type="password"]:focus,
    .p-modal-body input[type="text"]:focus {
      border-color: #A9C7FF;
      box-shadow: 0 0 0 3px rgba(169, 199, 255, 0.16);
    }
    .p-schema-list {
      max-height: 220px;
      overflow-y: auto;
      border: 1px solid #233B72;
      background: #080B16;
      border-radius: 12px;
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .p-schema-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
    .p-schema-row:hover { background: rgba(35, 59, 114, 0.45); }
    .p-schema-name { flex: 1; font-size: 13.5px; color: #F8F7F5; }
    .p-schema-count { font-size: 12px; color: #78839A; }
    .p-modal-foot { display: flex; justify-content: flex-end; gap: 10px; margin-top: 6px; }

    .mobile-topbar,
    .mobile-backdrop {
      display: none;
    }

    @media (max-width: 768px) {
      .chat-layout,
      .chat-layout.sidebar-collapsed {
        grid-template-columns: 1fr;
      }
      .mobile-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 45;
        background: rgba(8, 11, 22, 0.55);
        backdrop-filter: blur(4px);
      }
      .sidebar {
        position: fixed;
        inset: 0 auto 0 0;
        width: 260px;
        z-index: 50;
        transform: translateX(-100%);
        transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .sidebar.mobile-open {
        transform: translateX(0);
      }
      .sidebar-toggle-btn { display: none; }
      .mobile-topbar {
        position: relative;
        z-index: 5;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0.7rem 1rem;
        background: rgba(255, 255, 255, 0.85);
        backdrop-filter: blur(10px);
        border-bottom: 1px solid #e2e8f0;
        flex-shrink: 0;
      }
      .mobile-menu-btn {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border-radius: 10px;
        border: 1px solid #e2e8f0;
        background: #ffffff;
        color: #17213B;
        cursor: pointer;
      }
      .mobile-brand {
        display: inline-flex;
        align-items: center;
        gap: 0.45rem;
        font-family: 'Sora', sans-serif;
        font-size: 1.05rem;
        font-weight: 800;
        color: #17213B;
      }
      .mobile-brand span span { color: #2559ed; }
      .mobile-profile-btn {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 0;
        overflow: hidden;
        padding: 0;
        background: #2559ed;
        color: #ffffff;
        font-family: 'Space Grotesk', sans-serif;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
      }
      .mobile-profile-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .chat-main { height: 100dvh; }
      .chat-stage--empty { padding: 1.25rem 1rem; }
      .welcome-title { font-size: 1.55rem; }
      .suggestion-pills { gap: 0.45rem; }
      .suggestion-pill { font-size: 0.75rem; padding: 0.42rem 0.75rem; }
      .messages-area, .panel-area { padding: 1rem; }
      .input-bar { padding: 0.5rem 0.9rem 1rem; }
      .message { gap: 0.5rem; }
      .msg-avatar { width: 28px; height: 28px; }
      .bubble { max-width: calc(100% - 36px); padding: 0.8rem 0.9rem; }
      .message.user .bubble { max-width: 85%; }
      .profile-user-card { padding: 18px; }
      .saved-card { padding: 14px 16px; }
      .p-modal { padding: 18px; }
    }
  `]
})
export class ChatComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  readonly messagesContainer = viewChild<ElementRef<HTMLDivElement>>('messagesContainer');

  readonly sidebarOpen = signal(true);
  readonly mobileNavOpen = signal(false);
  readonly activeTab = signal<'chat' | 'schemas' | 'history' | 'profile'>('chat');
  readonly savedDatabases = signal<SavedDatabase[]>([]);
  readonly loadingSaved = signal(false);
  readonly connectingDbId = signal<string | null>(null);
  readonly deletingDbId = signal<string | null>(null);
  readonly profileError = signal<string | null>(null);

  readonly showEditProfileModal = signal(false);
  readonly editProfileLoading = signal(false);
  readonly editProfileError = signal<string | null>(null);
  editProfileName = '';
  editProfileAvatarUrl = '';

  readonly showAddModal = signal(false);
  readonly addStep = signal<'uri' | 'schemas'>('uri');
  readonly addModalLoading = signal(false);
  readonly addModalError = signal<string | null>(null);
  readonly discoveredDbName = signal('');
  readonly discoveredSchemas = signal<SchemaInfo[]>([]);
  readonly selectedNewSchemas = signal<Set<string>>(new Set());
  newDbUri = '';
  readonly showWelcome = signal(true);
  readonly welcomeLeaving = signal(false);
  readonly messages = signal<ChatMessage[]>([]);
  readonly sending = signal(false);
  readonly activeThoughtSteps = signal<string[]>([]);
  readonly copiedSqlId = signal<string | null>(null);
  private readonly viewModes = signal<Record<string, 'table' | 'chart' | 'sql'>>({});
  private readonly thoughtMeta = signal<Record<string, { seconds: number; steps: string[] }>>({});
  private activeSub?: Subscription;
  private thoughtTimers: Array<ReturnType<typeof setTimeout>> = [];
  private welcomeTimer?: ReturnType<typeof setTimeout>;

  readonly dbHistory = signal<HistoryEntry[]>([]);
  readonly selectedHistoryId = signal<string | null>(null);

  readonly tableSources = computed<PromptBarSource[]>(() =>
    this.session.tables().map((t) => ({
      key: `${t.schemaName}.${t.tableName}`,
      name: t.tableName,
      description: `${t.schemaName} · ~${t.estimatedRows} rows`
    }))
  );

  readonly suggestedPrompts = computed<string[]>(() => {
    const tables = this.session.tables();
    if (tables.length === 0) return [];

    const sorted = [...tables].sort((a, b) => b.estimatedRows - a.estimatedRows);
    const primary = sorted[0];
    const prompts: string[] = [];

    const chartTable = sorted.find((t) =>
      t.columns.some((c) => /char|text/i.test(c.dataType))
    ) ?? primary;

    const textCol = chartTable.columns.find((c) =>
      /char|text/i.test(c.dataType) && !/id$|email|password|token/i.test(c.name)
    ) ?? chartTable.columns.find((c) => /char|text/i.test(c.dataType));

    const numCol = chartTable.columns.find((c) =>
      /int|numeric|decimal|real|double|float|money/i.test(c.dataType) && !c.isPrimaryKey && !/id$/i.test(c.name)
    );

    if (textCol && numCol) {
      prompts.push(`Show total ${numCol.name} by ${textCol.name} from ${chartTable.tableName} as a bar chart`);
    } else if (textCol) {
      prompts.push(`Count ${chartTable.tableName} grouped by ${textCol.name} as a bar chart`);
    }

    prompts.push(`Show the top 10 rows from ${primary.tableName}`);

    const dateTable = sorted.find((t) =>
      t.columns.some((c) => /date|time/i.test(c.dataType))
    );
    const fkTable = sorted.find((t) =>
      t.columns.some((c) => c.foreignKeyTarget !== null)
    );

    if (dateTable) {
      const dateCol = dateTable.columns.find((c) => /date|time/i.test(c.dataType))!;
      prompts.push(`Show ${dateTable.tableName} count grouped by ${dateCol.name}`);
    } else if (fkTable) {
      const fkCol = fkTable.columns.find((c) => c.foreignKeyTarget !== null)!;
      const targetTable = fkCol.foreignKeyTarget!.split('(')[0];
      prompts.push(`Join ${fkTable.tableName} with ${targetTable} and show the top 10 records`);
    }

    const guardCol = primary.columns[0]?.name ?? 'id';
    prompts.push(`Delete rows from ${primary.tableName} where ${guardCol} IS NULL`);

    return prompts;
  });

  constructor() {
    effect(() => {
      this.messages();
      this.sending();
      queueMicrotask(() => {
        const el = this.messagesContainer()?.nativeElement;
        if (el) {
          el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        }
      });
    });
  }

  ngOnInit(): void {
    if (!this.session.sessionId()) {
      if (this.auth.isAuthenticated()) {
        this.activeTab.set('profile');
        this.loadSavedDatabases();
      } else {
        this.router.navigate(['/login']);
      }
      return;
    }

    if (this.auth.isAuthenticated()) {
      this.loadSavedDatabases();
    }
    this.loadDbHistory();
  }

  toggleHistoryItem(id: string): void {
    this.selectedHistoryId.update((curr) => (curr === id ? null : id));
  }

  private historyStorageKey(): string {
    const userKey = this.auth.user()?.id || 'guest';
    const dbKey = this.session.savedDatabaseId() || this.session.databaseName() || 'default';
    return `querysmith_history::${userKey}::${dbKey}`;
  }

  private loadDbHistory(): void {
    this.selectedHistoryId.set(null);
    try {
      const raw = localStorage.getItem(this.historyStorageKey());
      this.dbHistory.set(raw ? (JSON.parse(raw) as HistoryEntry[]) : []);
    } catch {
      this.dbHistory.set([]);
    }
  }

  private saveHistoryEntry(entry: HistoryEntry): void {
    this.dbHistory.update((list) => {
      const next = [entry, ...list].slice(0, 30);
      try {
        localStorage.setItem(this.historyStorageKey(), JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }

  openProfileTab(): void {
    this.activeTab.set('profile');
    if (this.auth.isAuthenticated()) {
      this.loadSavedDatabases();
    }
    this.loadDbHistory();
  }

  loadSavedDatabases(): void {
    this.loadingSaved.set(true);
    this.profileError.set(null);
    this.api.getSavedDatabases().subscribe({
      next: (items) => {
        this.savedDatabases.set(items);
        this.loadingSaved.set(false);
      },
      error: (err) => {
        this.loadingSaved.set(false);
        if (err?.status === 401) {
          this.auth.logout();
          this.router.navigate(['/login']);
          return;
        }
        this.profileError.set(err?.error?.error ?? 'Failed to load saved databases.');
      }
    });
  }

  connectSavedDb(db: SavedDatabase): void {
    if (this.connectingDbId()) return;
    this.connectingDbId.set(db.id);
    this.switchConnectedDb(
      this.api.connectSavedDatabase(db.id, this.session.sessionId() ?? undefined),
      `Failed to connect to ${db.databaseName}.`
    );
  }

  deleteSavedDb(db: SavedDatabase): void {
    if (this.deletingDbId()) return;
    this.deletingDbId.set(db.id);
    this.profileError.set(null);
    this.api.deleteSavedDatabase(db.id).subscribe({
      next: () => {
        this.savedDatabases.update((items) => items.filter((i) => i.id !== db.id));
        this.deletingDbId.set(null);
        if (this.session.savedDatabaseId() === db.id) {
          this.disconnect();
        }
      },
      error: (err) => {
        this.deletingDbId.set(null);
        this.profileError.set(err?.error?.error ?? 'Failed to remove saved database.');
      }
    });
  }

  deleteConnectedDb(): void {
    const savedId = this.session.savedDatabaseId();
    if (!savedId || this.deletingDbId()) return;
    this.deletingDbId.set(savedId);
    this.profileError.set(null);
    this.api.deleteSavedDatabase(savedId).subscribe({
      next: () => {
        this.savedDatabases.update((items) => items.filter((i) => i.id !== savedId));
        this.deletingDbId.set(null);
        this.disconnect();
      },
      error: (err) => {
        this.deletingDbId.set(null);
        this.profileError.set(err?.error?.error ?? 'Failed to delete connected database.');
      }
    });
  }

  openEditProfileModal(): void {
    this.editProfileName = this.auth.user()?.name ?? '';
    this.editProfileAvatarUrl = this.auth.user()?.avatarUrl ?? '';
    this.editProfileError.set(null);
    this.showEditProfileModal.set(true);
  }

  onAvatarFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        this.editProfileAvatarUrl = canvas.toDataURL('image/webp', 0.85);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  closeEditProfileModal(): void {
    if (!this.editProfileLoading()) {
      this.showEditProfileModal.set(false);
    }
  }

  saveProfile(): void {
    const trimmed = this.editProfileName.trim();
    if (!trimmed || this.editProfileLoading()) return;
    this.editProfileLoading.set(true);
    this.editProfileError.set(null);

    this.api.updateProfile(trimmed, this.editProfileAvatarUrl.trim() || null).subscribe({
      next: (res) => {
        this.auth.setAuth(res);
        this.editProfileLoading.set(false);
        this.showEditProfileModal.set(false);
      },
      error: (err) => {
        this.editProfileLoading.set(false);
        this.editProfileError.set(err?.error?.error ?? 'Failed to update profile.');
      }
    });
  }

  openAddModal(): void {
    this.newDbUri = '';
    this.addModalError.set(null);
    this.addStep.set('uri');
    this.showAddModal.set(true);
  }

  closeAddModal(): void {
    if (!this.addModalLoading()) {
      this.showAddModal.set(false);
    }
  }

  discoverNewDb(): void {
    if (!this.newDbUri.trim() || this.addModalLoading()) return;
    this.addModalLoading.set(true);
    this.addModalError.set(null);

    this.api.discoverSchemas(this.newDbUri.trim()).subscribe({
      next: (res) => {
        this.discoveredDbName.set(res.databaseName);
        this.discoveredSchemas.set(res.schemas);
        this.selectedNewSchemas.set(
          new Set(res.schemas.filter((s) => s.selectedByDefault).map((s) => s.name))
        );
        this.addModalLoading.set(false);
        this.addStep.set('schemas');
      },
      error: (err) => {
        this.addModalLoading.set(false);
        this.addModalError.set(err?.error?.error ?? 'Failed to discover schemas.');
      }
    });
  }

  toggleNewSchema(name: string): void {
    this.selectedNewSchemas.update((curr) => {
      const next = new Set(curr);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  connectNewDb(): void {
    if (!this.newDbUri.trim() || this.selectedNewSchemas().size === 0 || this.addModalLoading()) return;
    this.addModalLoading.set(true);
    this.addModalError.set(null);

    this.api.connectDatabase(this.newDbUri.trim(), Array.from(this.selectedNewSchemas())).subscribe({
      next: (res) => {
        this.applyNewSession(res);
        this.addModalLoading.set(false);
        this.showAddModal.set(false);
        this.loadSavedDatabases();
      },
      error: (err) => {
        this.addModalLoading.set(false);
        this.addModalError.set(err?.error?.error ?? 'Failed to connect and save database.');
      }
    });
  }

  goToLogin(): void {
    this.router.navigate(['/login']);
  }

  signOut(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnect(id).subscribe({ error: () => {} });
    }
    this.auth.logout();
    this.session.clearSession();
    this.router.navigate(['/login']);
  }

  private switchConnectedDb(request$: Observable<ConnectResponse>, fallbackError: string): void {
    this.profileError.set(null);
    request$.subscribe({
      next: (res) => {
        this.applyNewSession(res);
        this.connectingDbId.set(null);
        this.loadSavedDatabases();
      },
      error: (err) => {
        this.connectingDbId.set(null);
        this.profileError.set(err?.error?.error ?? fallbackError);
      }
    });
  }

  private applyNewSession(res: ConnectResponse): void {
    this.stopQuery();
    this.session.setSession(res);
    this.messages.set([]);
    this.viewModes.set({});
    this.thoughtMeta.set({});
    this.showWelcome.set(true);
    this.welcomeLeaving.set(false);
    this.activeTab.set('chat');
    this.loadDbHistory();
  }

  ngOnDestroy(): void {
    this.activeSub?.unsubscribe();
    this.clearThoughtTimers();
    if (this.welcomeTimer) clearTimeout(this.welcomeTimer);
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnectBeacon(id);
    }
  }

  usePrompt(text: string): void {
    this.activeTab.set('chat');
    this.send(text);
  }

  onPromptSend(event: PromptBarSendEvent): void {
    this.activeTab.set('chat');
    this.send(event.text);
  }

  stopQuery(): void {
    this.activeSub?.unsubscribe();
    this.activeSub = undefined;
    this.clearThoughtTimers();
    this.sending.set(false);
  }

  async copySql(id: string, sql: string): Promise<void> {
    if (!sql) return;
    await navigator.clipboard.writeText(sql);
    this.copiedSqlId.set(id);
    setTimeout(() => {
      if (this.copiedSqlId() === id) {
        this.copiedSqlId.set(null);
      }
    }, 1800);
  }

  highlightSql(sql: string): SafeHtml {
    const escaped = sql
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const highlighted = escaped.replace(
      /(--[^\n]*)|('(?:[^']|'')*')|\b(SELECT|FROM|WHERE|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|CROSS|ON|GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET|AS|AND|OR|NOT|IN|IS|NULL|TRUE|FALSE|WITH|DISTINCT|CASE|WHEN|THEN|ELSE|END|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|ALTER|DROP|RETURNING|ASC|DESC|COUNT|SUM|AVG|MIN|MAX)\b|\b(\d+(?:\.\d+)?)\b/gi,
      (match, cmt, str, kw, num) => {
        if (cmt) return `<span class="sql-cmt">${cmt}</span>`;
        if (str) return `<span class="sql-str">${str}</span>`;
        if (kw) return `<span class="sql-kw">${kw.toUpperCase()}</span>`;
        if (num) return `<span class="sql-num">${num}</span>`;
        return match;
      }
    );

    return this.sanitizer.bypassSecurityTrustHtml(highlighted);
  }

  greeting(): string {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }

  exportCsv(columns: string[], rows: Record<string, unknown>[]): void {
    const escape = (val: unknown) => {
      const s = val === null || val === undefined ? '' : String(val);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      columns.map(escape).join(','),
      ...rows.map((r) => columns.map((c) => escape(r[c])).join(','))
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.session.databaseName() || 'querysmith'}-results.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  getThoughtMeta(id: string): { seconds: number; steps: string[] } | undefined {
    return this.thoughtMeta()[id];
  }

  getViewMode(id: string): 'table' | 'chart' | 'sql' {
    return this.viewModes()[id] ?? 'table';
  }

  setViewMode(id: string, mode: 'table' | 'chart' | 'sql'): void {
    this.viewModes.update((curr) => ({ ...curr, [id]: mode }));
  }

  send(rawMessage: string): void {
    const sessionId = this.session.sessionId();
    const message = rawMessage.trim();
    if (!sessionId || !message || this.sending()) return;

    if (this.showWelcome() && !this.welcomeLeaving()) {
      this.welcomeLeaving.set(true);
      this.welcomeTimer = setTimeout(() => {
        this.showWelcome.set(false);
        this.welcomeLeaving.set(false);
      }, 360);
    }

    this.messages.update((list) => [
      ...list,
      { id: crypto.randomUUID(), role: 'user', text: message, timestamp: new Date() }
    ]);

    this.sending.set(true);
    const startedAt = performance.now();
    this.startThoughtTrace();

    this.activeSub?.unsubscribe();
    this.activeSub = this.api.sendQuery(sessionId, message).subscribe({
      next: (res) => {
        this.clearThoughtTimers();
        const elapsedSeconds = Math.max(0.1, (performance.now() - startedAt) / 1000);
        const msgId = crypto.randomUUID();
        let explanation = res.explanation ?? '';
        let normalizedRes = res;

        const sqlBlockRegex = /```(?:sql|postgresql|postgres)?\s*\r?\n([\s\S]*?)```/gi;
        if (!res.sql && explanation) {
          const firstMatch = sqlBlockRegex.exec(explanation);
          if (firstMatch) {
            normalizedRes = { ...res, sql: firstMatch[1].trim() };
          }
        }
        if (normalizedRes.sql && explanation) {
          explanation = explanation
            .replace(sqlBlockRegex, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        }

        this.thoughtMeta.update((curr) => ({
          ...curr,
          [msgId]: { seconds: elapsedSeconds, steps: [...this.activeThoughtSteps()] }
        }));
        if (!normalizedRes.isWrite && normalizedRes.chart?.recommended && (normalizedRes.columns?.length ?? 0) >= 2) {
          this.setViewMode(msgId, 'chart');
        }
        this.messages.update((list) => [
          ...list,
          { id: msgId, role: 'assistant', text: explanation, response: normalizedRes, timestamp: new Date() }
        ]);
        this.saveHistoryEntry({
          id: msgId,
          question: rawMessage.trim(),
          answer: explanation,
          response: normalizedRes,
          timestamp: new Date().toISOString()
        });
        this.sending.set(false);
      },
      error: (err) => {
        this.clearThoughtTimers();
        this.messages.update((list) => [
          ...list,
          {
            id: crypto.randomUUID(),
            role: 'error',
            text: err?.error?.error ?? 'Failed to execute query.',
            timestamp: new Date()
          }
        ]);
        this.sending.set(false);
      }
    });
  }

  formatSql(sql: string): string {
    const raw = (sql ?? '').trim();
    if (!raw) return '';
    if (raw.includes('\n')) return raw;

    return raw
      .replace(/\s+(FROM|WHERE|GROUP BY|HAVING|ORDER BY|LIMIT|OFFSET|SET|VALUES|RETURNING)\b/gi, '\n$1')
      .replace(/\s+((?:LEFT|RIGHT|FULL|INNER|CROSS|OUTER)?\s*JOIN)\b/gi, '\n$1')
      .replace(/\s+(ON|AND|OR)\b/gi, '\n  $1')
      .trim();
  }

  private startThoughtTrace(): void {
    this.clearThoughtTimers();
    this.activeThoughtSteps.set(['Embedding question with Gemini']);
    const schedule = [
      { delay: 350, step: 'Searching relevant schemas in pgvector' },
      { delay: 950, step: 'Generating SQL with GPT-OSS 120B' },
      { delay: 1850, step: 'Executing read-only query' }
    ];
    for (const item of schedule) {
      this.thoughtTimers.push(
        setTimeout(() => {
          this.activeThoughtSteps.update((steps) => [...steps, item.step]);
        }, item.delay)
      );
    }
  }

  private clearThoughtTimers(): void {
    for (const t of this.thoughtTimers) {
      clearTimeout(t);
    }
    this.thoughtTimers = [];
  }

  disconnect(): void {
    const id = this.session.sessionId();
    if (id) {
      this.api.disconnect(id).subscribe({ error: () => {} });
    }
    this.session.clearSession();
    if (this.auth.isAuthenticated()) {
      this.messages.set([]);
      this.showWelcome.set(true);
      this.activeTab.set('profile');
    } else {
      this.router.navigate(['/']);
    }
  }
}
