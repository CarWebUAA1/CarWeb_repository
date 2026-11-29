import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CancelRequestResponse, CustomerRequest } from '../models/trade-request.model';

/**
 * The customer's purchase or sale request, reached with the token of their appointment link.
 * The token travels in a header or the body, never stored by the app.
 */
@Injectable({ providedIn: 'root' })
export class TradeRequestService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/appointments`;

  get(appointmentId: number, token: string): Observable<CustomerRequest> {
    return this.http.get<CustomerRequest>(`${this.baseUrl}/${appointmentId}/request`, {
      headers: new HttpHeaders({ 'X-Manage-Token': token }),
    });
  }

  /** Cancels the request and its appointment; a reserved car goes back to the catalog. */
  cancel(appointmentId: number, token: string): Observable<CancelRequestResponse> {
    return this.http.patch<CancelRequestResponse>(`${this.baseUrl}/${appointmentId}/request/cancel`, {
      token,
      confirm: true,
    });
  }
}
