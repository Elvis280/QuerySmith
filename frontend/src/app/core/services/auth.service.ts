import { Injectable, computed, signal } from '@angular/core';
import { AuthResponse, UserProfile } from '../models/api.models';

const TOKEN_KEY = 'querysmith_auth_token';
const USER_KEY = 'querysmith_auth_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly token = signal<string | null>(this.readStorage(TOKEN_KEY));
  readonly user = signal<UserProfile | null>(this.readUserStorage());
  readonly isAuthenticated = computed(() => Boolean(this.token() && this.user()));
  readonly isTestUser = computed(() => Boolean(this.user()?.isTestUser));

  setAuth(res: AuthResponse): void {
    this.token.set(res.token);
    this.user.set(res.user);
    try {
      localStorage.setItem(TOKEN_KEY, res.token);
      localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  logout(): void {
    this.token.set(null);
    this.user.set(null);
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  private readStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private readUserStorage(): UserProfile | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  }
}
