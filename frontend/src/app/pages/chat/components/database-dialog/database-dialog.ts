import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SchemaInfo } from '../../../../core/models/api.models';

@Component({
  selector: 'app-database-dialog',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    @if (showEditProfile()) {
      <div class="p-modal-backdrop" (click)="closeEditProfile.emit()">
        <div class="p-modal" (click)="$event.stopPropagation()">
          <div class="p-modal-head">
            <div>
              <h3>Edit Profile</h3>
              <p>Update your display name and profile photo.</p>
            </div>
            <button type="button" class="p-close-btn" (click)="closeEditProfile.emit()" aria-label="Close">&times;</button>
          </div>
          <div class="p-modal-body">
            <div class="edit-avatar-row">
              <div class="edit-avatar-preview" aria-hidden="true">
                @if (editProfileAvatarUrl()) {
                  <img [src]="editProfileAvatarUrl()" alt="Profile preview" />
                } @else {
                  {{ (editProfileName() || fallbackUserName() || 'U').charAt(0).toUpperCase() }}
                }
              </div>
              <div class="edit-avatar-controls">
                <label class="p-btn-outline upload-btn">
                  Upload Photo
                  <input type="file" accept="image/*" hidden (change)="onAvatarFileSelected($event)" />
                </label>
                @if (editProfileAvatarUrl()) {
                  <button type="button" class="p-btn-danger" (click)="editProfileAvatarUrlChange.emit('')">Remove</button>
                }
              </div>
            </div>

            <label for="chat-edit-avatar">Image URL (optional)</label>
            <input
              id="chat-edit-avatar"
              type="text"
              [ngModel]="editProfileAvatarUrl()"
              (ngModelChange)="editProfileAvatarUrlChange.emit($event)"
              placeholder="https://example.com/avatar.png"
              [disabled]="editProfileLoading()"
            />

            <label for="chat-edit-name">Display Name</label>
            <input
              id="chat-edit-name"
              type="text"
              [ngModel]="editProfileName()"
              (ngModelChange)="editProfileNameChange.emit($event)"
              placeholder="Your name"
              [disabled]="editProfileLoading()"
              (keyup.enter)="saveProfile.emit()"
            />
            @if (editProfileError() || avatarError()) {
              <div class="p-banner-error">{{ avatarError() || editProfileError() }}</div>
            }
            <div class="p-modal-foot">
              <button type="button" class="p-btn-outline" (click)="closeEditProfile.emit()" [disabled]="editProfileLoading()">Cancel</button>
              <button type="button" class="p-btn-primary" (click)="saveProfile.emit()" [disabled]="editProfileLoading() || !editProfileName().trim()">
                {{ editProfileLoading() ? 'Saving...' : 'Save Changes' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }

    @if (showAddModal()) {
      <div class="p-modal-backdrop" (click)="closeAddModal.emit()">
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
            <button type="button" class="p-close-btn" (click)="closeAddModal.emit()" aria-label="Close">&times;</button>
          </div>

          @if (addStep() === 'uri') {
            <div class="p-modal-body">
              <label for="chat-add-uri">PostgreSQL Connection URI</label>
              <input
                id="chat-add-uri"
                type="password"
                [ngModel]="newDbUri()"
                (ngModelChange)="newDbUriChange.emit($event)"
                placeholder="postgresql://user:password@host:5432/database?sslmode=require"
                [disabled]="addModalLoading()"
                (keyup.enter)="discoverNewDb.emit()"
              />
              @if (addModalError()) {
                <div class="p-banner-error">{{ addModalError() }}</div>
              }
              <div class="p-modal-foot">
                <button type="button" class="p-btn-outline" (click)="closeAddModal.emit()" [disabled]="addModalLoading()">Cancel</button>
                <button type="button" class="p-btn-primary" (click)="discoverNewDb.emit()" [disabled]="addModalLoading() || !newDbUri().trim()">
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
                      (change)="toggleNewSchema.emit(schema.name)"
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
                <button type="button" class="p-btn-outline" (click)="addStepChange.emit('uri')" [disabled]="addModalLoading()">Back</button>
                <button
                  type="button"
                  class="p-btn-primary"
                  (click)="connectNewDb.emit()"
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
  `
})
export class DatabaseDialogComponent {
  readonly showEditProfile = input<boolean>(false);
  readonly editProfileName = input<string>('');
  readonly editProfileAvatarUrl = input<string>('');
  readonly editProfileLoading = input<boolean>(false);
  readonly editProfileError = input<string | null>(null);
  readonly fallbackUserName = input<string>('');

  readonly showAddModal = input<boolean>(false);
  readonly addStep = input<'uri' | 'schemas'>('uri');
  readonly newDbUri = input<string>('');
  readonly discoveredDbName = input<string>('');
  readonly discoveredSchemas = input<SchemaInfo[]>([]);
  readonly selectedNewSchemas = input<Set<string>>(new Set());
  readonly addModalLoading = input<boolean>(false);
  readonly addModalError = input<string | null>(null);

  readonly closeEditProfile = output<void>();
  readonly saveProfile = output<void>();
  readonly editProfileNameChange = output<string>();
  readonly editProfileAvatarUrlChange = output<string>();

  readonly closeAddModal = output<void>();
  readonly newDbUriChange = output<string>();
  readonly addStepChange = output<'uri' | 'schemas'>();
  readonly discoverNewDb = output<void>();
  readonly toggleNewSchema = output<string>();
  readonly connectNewDb = output<void>();

  readonly avatarError = signal<string | null>(null);

  onAvatarFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    this.avatarError.set(null);
    if (!file.type.startsWith('image/')) {
      this.avatarError.set('Please select a valid image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.avatarError.set('Image must be 5 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      this.avatarError.set('Failed to read the selected image file.');
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        this.avatarError.set('Could not decode the selected image.');
      };
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          this.avatarError.set('Failed to process image.');
          return;
        }

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        this.editProfileAvatarUrlChange.emit(canvas.toDataURL('image/webp', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }
}
