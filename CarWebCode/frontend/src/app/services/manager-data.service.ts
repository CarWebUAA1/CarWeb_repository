import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { ManagerTableData, ManagerTableKey } from '../models/manager-data.model';

/** Database tables the manager can read from the portal. */
@Injectable({ providedIn: 'root' })
export class ManagerDataService {
  private readonly http = inject(HttpClient);

  getTable(table: ManagerTableKey): Observable<ManagerTableData> {
    return this.http.get<ManagerTableData>(`${environment.apiUrl}/manager/data/${table}`);
  }
}
