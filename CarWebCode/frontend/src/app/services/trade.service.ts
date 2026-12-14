import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  DocumentStatus,
  NewInspection,
  RegisterTradeRequest,
  TradeListItem,
  TradeReview,
  requirementLabel,
} from '../models/trade.model';
import { PurchaseRequest, PurchaseRequestResponse, SlotsResponse } from '../models/purchase-request.model';
import { CarOffer, CreateSaleOfferRequest, CreateSaleOfferResponse, EstimateResponse, UpdateListingPriceResponse } from '../models/sale-offer.model';
import { apiErrorText } from '../utils/http-error';

/**
 * Trades: the customers' purchase requests and sale offers (flow 4) and closing a trade (flow 6)
 * for the staff. Staff calls need a session; the backend checks the role and the status again.
 */
@Injectable({ providedIn: 'root' })
export class TradeService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/trades`;

  list(filter: { status?: string; assignedToMe?: boolean } = {}): Observable<{ trades: TradeListItem[] }> {
    let params = new HttpParams();
    if (filter.status) params = params.set('status', filter.status);
    if (filter.assignedToMe !== undefined) params = params.set('assignedToMe', String(filter.assignedToMe));
    return this.http.get<{ trades: TradeListItem[] }>(this.baseUrl, { params });
  }

  getReview(tradeId: number): Observable<TradeReview> {
    return this.http.get<TradeReview>(`${this.baseUrl}/${tradeId}`);
  }

  register(tradeId: number, body: RegisterTradeRequest): Observable<{ trade: TradeReview; contractNumber: string; contractUrl: string }> {
    return this.http.post<{ trade: TradeReview; contractNumber: string; contractUrl: string }>(`${this.baseUrl}/${tradeId}/register`, body);
  }

  cancel(tradeId: number, reason: string): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/cancel`, { reason });
  }

  approve(tradeId: number, salePrice: number | null): Observable<{ trade: TradeReview; receiptNumber: string; amount: number; issueDate: string }> {
    const body = salePrice === null ? {} : { salePrice };
    return this.http.post<{ trade: TradeReview; receiptNumber: string; amount: number; issueDate: string }>(`${this.baseUrl}/${tradeId}/approve`, body);
  }

  reject(tradeId: number, reason: string): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/reject`, { reason });
  }

  returnToEmployee(tradeId: number, comments: string): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/return`, { comments });
  }

  /** The contract PDF as a Blob (the page opens it with URL.createObjectURL). */
  downloadContract(tradeId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${tradeId}/contract`, { responseType: 'blob' });
  }

  regenerateContract(tradeId: number): Observable<{ contractNumber: string; generatedAt: string }> {
    return this.http.post<{ contractNumber: string; generatedAt: string }>(`${this.baseUrl}/${tradeId}/contract`, {});
  }

  // Minimal flow 5: what a trade needs before it can be registered.

  recordInspection(tradeId: number, inspection: NewInspection): Observable<{ trade: TradeReview }> {
    return this.http.post<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/inspection`, inspection);
  }

  setDocumentStatus(tradeId: number, documentType: string, status: DocumentStatus): Observable<{ trade: TradeReview }> {
    return this.http.patch<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/documents`, { documentType, status });
  }

  completeAppointment(tradeId: number): Observable<{ trade: TradeReview }> {
    return this.http.patch<{ trade: TradeReview }>(`${this.baseUrl}/${tradeId}/appointment/complete`, {});
  }

  // ---- Customers (no account): purchase requests (US-09) and sale offers (US-10) ----

  /** Free appointment times within the 72 hours the car would stay reserved. */
  purchaseSlots(carId: number): Observable<string[]> {
    return this.http
      .get<SlotsResponse>(`${environment.apiUrl}/purchase-requests/slots`, { params: new HttpParams().set('carId', carId) })
      .pipe(map((response) => response.slots));
  }

  /** Reserves the car for 72 hours. 409 when someone else reserved it first. */
  createPurchaseRequest(request: PurchaseRequest): Observable<PurchaseRequestResponse> {
    return this.http.post<PurchaseRequestResponse>(`${environment.apiUrl}/purchase-requests`, request);
  }

  /** Only shows the estimate; nothing is saved. 422 when the car cannot be estimated online. */
  estimateSale(car: CarOffer): Observable<EstimateResponse> {
    return this.http.post<EstimateResponse>(`${environment.apiUrl}/sale-offers/estimate`, car);
  }

  createSaleOffer(offer: CreateSaleOfferRequest): Observable<CreateSaleOfferResponse> {
    return this.http.post<CreateSaleOfferResponse>(`${environment.apiUrl}/sale-offers`, offer);
  }

  /** At most 10% above the estimate, once every 24 hours. */
  updateListingPrice(tradeId: number, token: string, listingPrice: number): Observable<UpdateListingPriceResponse> {
    return this.http.patch<UpdateListingPriceResponse>(`${environment.apiUrl}/sale-offers/${tradeId}/listing-price`, { token, listingPrice });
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
    if (error.status === 409 && /another user/i.test(String(error.error?.message ?? ''))) {
      return 'Another user already changed this trade; reload the page.';
    }
    if (error.status === 503) return 'The contract could not be generated, try again.';
    if (error.status === 403) return 'You do not have permission to do this.';
  }
  return apiErrorText(error, fallback);
}
