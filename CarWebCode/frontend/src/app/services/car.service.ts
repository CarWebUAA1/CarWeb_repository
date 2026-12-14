import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { CarDetail, CarSummary, Paginated } from '../models/car.model';
import { InventoryCar, InventoryCarRequest, InventoryMutationResponse } from '../models/inventory.model';
import { PaymentMethod, PriceBreakdown } from '../models/price-breakdown.model';

/** Cars: the public catalog (US-03, US-04, US-05), price quotes (US-11) and the managers' inventory. */
@Injectable({ providedIn: 'root' })
export class CarService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/cars`;

  /** Available cars; `search` filters by brand or model (US-04). */
  getCars(page: number, search?: string): Observable<Paginated<CarSummary>> {
    const params: Record<string, string | number> = { page };
    if (search) params['search'] = search;
    return this.http.get<Paginated<CarSummary>>(this.baseUrl, { params });
  }

  /** Emits `null` when the car does not exist (404). */
  getCar(id: number): Observable<CarDetail | null> {
    return this.http.get<CarDetail>(`${this.baseUrl}/${id}`).pipe(
      catchError((err: unknown) =>
        err instanceof HttpErrorResponse && err.status === 404 ? of(null) : throwError(() => err),
      ),
    );
  }

  /** Price of a catalog car for a payment method. Nothing is saved. */
  quote(carId: number, paymentMethod: PaymentMethod): Observable<PriceBreakdown> {
    return this.http.get<PriceBreakdown>(`${this.baseUrl}/${carId}/quote`, {
      params: new HttpParams().set('paymentMethod', paymentMethod),
    });
  }

  // ---- Inventory (RegisterAndUpdateInventory): manager session ----

  listInventory(includeOutOfStock = false): Observable<InventoryCar[]> {
    return this.http.get<InventoryCar[]>(`${this.baseUrl}/getAllCars`, {
      params: includeOutOfStock ? { includeOutOfStock: 'true' } : {},
    });
  }

  createCar(car: InventoryCarRequest): Observable<InventoryMutationResponse> {
    return this.http.post<InventoryMutationResponse>(`${this.baseUrl}/createCar`, car);
  }

  updateCar(id: number, car: InventoryCarRequest): Observable<InventoryMutationResponse> {
    return this.http.put<InventoryMutationResponse>(`${this.baseUrl}/updateCar/${id}`, car);
  }

  updatePrice(id: number, salePrice: number, confirmLowerSalePrice = false): Observable<InventoryMutationResponse> {
    return this.http.patch<InventoryMutationResponse>(`${this.baseUrl}/updatePrice/${id}`, { salePrice, confirmLowerSalePrice });
  }

  /** Soft delete: the car is marked "Out of stock". */
  removeCar(id: number): Observable<InventoryMutationResponse> {
    return this.http.delete<InventoryMutationResponse>(`${this.baseUrl}/deleteCar/${id}`);
  }
}
