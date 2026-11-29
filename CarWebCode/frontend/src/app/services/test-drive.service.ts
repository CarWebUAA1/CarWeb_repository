import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  PendingTestDriveAppointment,
  ScheduleTestDriveRequest,
  TestDrive,
  UpcomingTestDrive,
} from '../models/test-drive.model';
import { AuthService } from './auth.service';

/** Test drives for staff. Every call needs an employee or manager session. */
@Injectable({ providedIn: 'root' })
export class TestDriveService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly baseUrl = `${environment.apiUrl}/test-drives`;

  listUpcoming(): Observable<UpcomingTestDrive[]> {
    return this.http.get<UpcomingTestDrive[]>(this.baseUrl, { headers: this.headers() });
  }

  listPendingAppointments(): Observable<PendingTestDriveAppointment[]> {
    return this.http.get<PendingTestDriveAppointment[]>(`${this.baseUrl}/pending-appointments`, {
      headers: this.headers(),
    });
  }

  /**
   * Fails with 409 when the car already has a test drive in that time range.
   * The backend takes the accompanying employee from the session, not from `employeeId`.
   */
  schedule(request: ScheduleTestDriveRequest): Observable<TestDrive> {
    return this.http.post<TestDrive>(this.baseUrl, request, { headers: this.headers() });
  }

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${this.auth.token() ?? ''}` });
  }
}
