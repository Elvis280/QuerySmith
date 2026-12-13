import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ChatQueryResponse, ConnectResponse, DiscoverSchemasResponse } from '../models/api.models';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  discoverSchemas(databaseUri: string): Observable<DiscoverSchemasResponse> {
    return this.http.post<DiscoverSchemasResponse>(`${this.baseUrl}/connections/discover-schemas`, { databaseUri });
  }

  connectDatabase(databaseUri: string, selectedSchemas?: string[]): Observable<ConnectResponse> {
    return this.http.post<ConnectResponse>(`${this.baseUrl}/connections/connect`, {
      databaseUri,
      selectedSchemas: selectedSchemas ?? null
    });
  }

  connectSampleDatabase(sessionId?: string): Observable<ConnectResponse> {
    return this.http.post<ConnectResponse>(`${this.baseUrl}/connections/connect-sample`, {
      sessionId: sessionId ?? null
    });
  }

  disconnect(sessionId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/connections/${sessionId}`);
  }

  disconnectBeacon(sessionId: string): void {
    navigator.sendBeacon(`${this.baseUrl}/connections/${sessionId}/disconnect`);
  }

  sendQuery(sessionId: string, message: string): Observable<ChatQueryResponse> {
    return this.http.post<ChatQueryResponse>(`${this.baseUrl}/chat/query`, { sessionId, message });
  }
}
