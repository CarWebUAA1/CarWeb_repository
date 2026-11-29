import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { PurchaseRequest, PurchaseRequestResponse, SlotsResponse } from '../models/purchase-request.model';

/** Request to buy a car (US-09). Public: customers have no account. */
@Injectable({ providedIn: 'root' })
export class PurchaseRequestService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/purchase-requests`;

  /** Free appointment times within the 72 hours the car would stay reserved. */
  slots(carId: number): Observable<string[]> {
    return this.http
      .get<SlotsResponse>(`${this.baseUrl}/slots`, { params: new HttpParams().set('carId', carId) })
      .pipe(map((response) => response.slots));
  }

  /** Reserves the car for 72 hours. 409 when someone else reserved it first. */
  create(request: PurchaseRequest): Observable<PurchaseRequestResponse> {
    return this.http.post<PurchaseRequestResponse>(this.baseUrl, request);
  }
}
