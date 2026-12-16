import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AuthResponse,
  ChatQueryResponse,
  ConnectResponse,
  DiscoverSchemasResponse,
  SavedDatabase,
  UserProfile
} from '../models/api.models';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = environment.apiUrl;

  private authOptions(): { headers?: HttpHeaders } {
    const token = this.auth.token();
    return token ? { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) } : {};
  }

  register(name: string, email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/register`, { name, email, password });
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/login`, { email, password });
  }

  loginTestUser(): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/test-user`, {});
  }

  getMe(): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${this.baseUrl}/auth/me`, this.authOptions());
  }

  updateProfile(name: string, avatarUrl?: string | null): Observable<AuthResponse> {
    return this.http.put<AuthResponse>(
      `${this.baseUrl}/auth/profile`,
      { name, avatarUrl: avatarUrl ?? null },
      this.authOptions()
    );
  }

  discoverSchemas(databaseUri: string): Observable<DiscoverSchemasResponse> {
    return this.http.post<DiscoverSchemasResponse>(`${this.baseUrl}/connections/discover-schemas`, { databaseUri });
  }

  connectDatabase(databaseUri: string, selectedSchemas?: string[]): Observable<ConnectResponse> {
    return this.http.post<ConnectResponse>(
      `${this.baseUrl}/connections/connect`,
      {
        databaseUri,
        selectedSchemas: selectedSchemas ?? null
      },
      this.authOptions()
    );
  }

  connectSampleDatabase(sessionId?: string): Observable<ConnectResponse> {
    return this.http.post<ConnectResponse>(
      `${this.baseUrl}/connections/connect-sample`,
      { sessionId: sessionId ?? null },
      this.authOptions()
    );
  }

  getSavedDatabases(): Observable<SavedDatabase[]> {
    return this.http.get<SavedDatabase[]>(`${this.baseUrl}/connections/saved`, this.authOptions());
  }

  connectSavedDatabase(savedId: string, sessionId?: string): Observable<ConnectResponse> {
    return this.http.post<ConnectResponse>(
      `${this.baseUrl}/connections/saved/${savedId}/connect`,
      { sessionId: sessionId ?? null },
      this.authOptions()
    );
  }

  deleteSavedDatabase(savedId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/connections/saved/${savedId}`, this.authOptions());
  }

  disconnect(sessionId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/connections/${sessionId}`, this.authOptions());
  }

  disconnectBeacon(sessionId: string): void {
    const token = this.auth.token();
    void fetch(`${this.baseUrl}/connections/${sessionId}/disconnect`, {
      method: 'POST',
      keepalive: true,
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    }).catch(() => {});
  }

  sendQuery(sessionId: string, message: string): Observable<ChatQueryResponse> {
    return this.http.post<ChatQueryResponse>(`${this.baseUrl}/chat/query`, { sessionId, message }, this.authOptions());
  }
}
