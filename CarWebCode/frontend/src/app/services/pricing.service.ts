import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PaymentMethod, PriceBreakdown } from '../models/price-breakdown.model';

/** Price breakdowns (US-11). The estimate of a car offered by a customer is in SaleOfferService. */
@Injectable({ providedIn: 'root' })
export class PricingService {
  private readonly http = inject(HttpClient);

  /** Price of a catalog car for a payment method. Nothing is saved. */
  quote(carId: number, paymentMethod: PaymentMethod): Observable<PriceBreakdown> {
    return this.http.get<PriceBreakdown>(`${environment.apiUrl}/cars/${carId}/quote`, {
      params: new HttpParams().set('paymentMethod', paymentMethod),
    });
  }
}
