import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  DocumentStatus,
  NewInspection,
  RegisterTradeRequest,
  TradeListItem,
  TradeReview,
  requirementLabel,
} from '../models/trade.model';
import { apiErrorText } from '../utils/http-error';
import { AuthService } from './auth.service';

/**
 * Closing a trade (flow 6) for the staff. Every call needs a session; the backend checks the
 * role and the status again, so hiding a button here is never the only protection.
 */
@Injectable({ providedIn: 'root' })
export class TradeService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/trades`;

  list(filter: { status?: string; assignedToMe?: boolean } = {}): Observable<{ trades: TradeListItem[] }> {
    let params = new HttpParams();
    if (filter.status) params = params.set('status', filter.status);
    if (filter.assignedToMe !== undefined) params = params.set('assignedToMe', String(filter.assignedToMe));
    return this.http.get<{ trades: TradeListItem[] }>(this.baseUrl, { headers: this.headers(), params });
  }

  getReview(tradeId: number): Observable<TradeReview> {
    return this.http.get<TradeReview>(`${this.baseUrl}/${tradeId}`, { headers: this.headers() });
  }

  register(tradeId: number, body: RegisterTradeRequest): Observable<{ trade: TradeReview; contractNumber: string; contractUrl: string }> {
    return this.http.post<{ trade: TradeReview; contractNumber: string; contractUrl: string }>(`${this.baseUrl}/${tradeId}/register`, body, { headers: this.headers() });
  }

  cancel(tradeId: number, reason: string): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/cancel`, { reason }, { headers: this.headers() });
  }

  approve(tradeId: number, salePrice: number | null): Observable<{ trade: TradeReview; receiptNumber: string; amount: number; issueDate: string }> {
    const body = salePrice === null ? {} : { salePrice };
    return this.http.post<{ trade: TradeReview; receiptNumber: string; amount: number; issueDate: string }>(`${this.baseUrl}/${tradeId}/approve`, body, { headers: this.headers() });
  }

  reject(tradeId: number, reason: string): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/reject`, { reason }, { headers: this.headers() });
  }

  returnToEmployee(tradeId: number, comments: string): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/return`, { comments }, { headers: this.headers() });
  }

  /** The contract PDF as a Blob (the page opens it with URL.createObjectURL). */
  downloadContract(tradeId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${tradeId}/contract`, { headers: this.headers(), responseType: 'blob' });
  }

  regenerateContract(tradeId: number): Observable<{ contractNumber: string; generatedAt: string }> {
    return this.http.post<{ contractNumber: string; generatedAt: string }>(`${this.baseUrl}/${tradeId}/contract`, {}, { headers: this.headers() });
  }

  // Minimal flow 5: what a trade needs before it can be registered.

  recordInspection(tradeId: number, inspection: NewInspection): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/inspection`, inspection, { headers: this.headers() });
  }

  setDocumentStatus(tradeId: number, documentType: string, status: DocumentStatus): Observable<{ trade: TradeReview }> {
    return this.http.patch<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/documents`, { documentType, status }, { headers: this.headers() });
  }

  completeAppointment(tradeId: number): Observable<{ trade: TradeReview }> {
    return this.http.patch<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/appointment/complete`, {}, { headers: this.headers() });
  }

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this.auth.token() ?? ''}` });
  }
}

/** Opens a PDF Blob in a new tab (or downloads it if the browser blocks the tab). Never uses innerHTML. */
export function openPdf(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  // 'noopener' would make window.open return null, so it is not used: the PDF is our own blob.
  const opened = window.open(url, '_blank');
  if (!opened) {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Clear messages for the errors of flow 6. */
export function tradeErrorText(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse) {
    const missing = (error.error as { missing?: unknown } | null)?.missing;
    if (error.status === 409 && Array.isArray(missing) && missing.length > 0) {
      return `Missing: ${missing.map((m) => requirementLabel(String(m))).join(', ')}.`;
    }
    if (error.status === 409 && /another user/i.test(String(error.error?.error ?? ''))) {
      return 'Another user already changed this trade; reload the page.';
    }
    if (error.status === 503) return 'The contract could not be generated, try again.';
    if (error.status === 403) return 'You do not have permission to do this.';
  }
  return apiErrorText(error, fallback);
}
