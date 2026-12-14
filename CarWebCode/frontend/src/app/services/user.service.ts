import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  LoginRequest,
  LoginResponse,
  StaffDetailsRequest,
  StaffListResponse,
  StaffMutationResponse,
  StaffMember,
} from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/users`;

  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.baseUrl}/login`, credentials);
  }

  getStaff(search = ''): Observable<StaffListResponse> {
    return this.http.get<StaffListResponse>(this.baseUrl, { params: search ? { search } : {} });
  }

  registerStaff(staff: StaffDetailsRequest): Observable<StaffMutationResponse> {
    return this.http.post<StaffMutationResponse>(this.baseUrl, staff);
  }

  updateStaff(id: number, staff: StaffDetailsRequest): Observable<StaffMutationResponse> {
    return this.http.put<StaffMutationResponse>(`${this.baseUrl}/${id}`, staff);
  }

  deleteStaff(id: number): Observable<StaffMutationResponse> {
    return this.http.delete<StaffMutationResponse>(`${this.baseUrl}/${id}`);
  }

  getOwnProfile(): Observable<{ staff: StaffMember }> {
    return this.http.get<{ staff: StaffMember }>(`${this.baseUrl}/me/profile`);
  }

  updateOwnProfile(staff: Omit<StaffDetailsRequest, 'role'>): Observable<StaffMutationResponse> {
    return this.http.put<StaffMutationResponse>(`${this.baseUrl}/me/profile`, staff);
  }
}
