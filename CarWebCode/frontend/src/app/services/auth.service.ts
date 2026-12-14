import { isPlatformBrowser } from '@angular/common';
import { HttpInterceptorFn } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { LoggedUser, LoginRequest, LoginResponse } from '../models/user.model';
import { UserService } from './user.service';

/** The staff session (user + token), kept in sessionStorage under one key. */
const SESSION_KEY = 'carweb.session';

interface Session {
  user: LoggedUser;
  token: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly userService = inject(UserService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly session = signal<Session | null>(this.restore());

  readonly user = computed(() => this.session()?.user ?? null);
  readonly token = computed(() => this.session()?.token ?? null);
  private readonly role = computed(() => this.user()?.role.toLowerCase());
  readonly isManager = computed(() => this.role() === 'manager');
  /** Employees and managers (managers can do every employee task). */
  readonly isEmployee = computed(() => this.role() === 'employee' || this.isManager());

  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.userService.login(credentials).pipe(
      tap(({ user, token }) => {
        if (user && token) this.save({ user, token });
      }),
    );
  }

  logout(): void {
    this.save(null);
  }

  private save(session: Session | null): void {
    this.session.set(session);
    if (!this.isBrowser) return;
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  }

  private restore(): Session | null {
    if (!this.isBrowser) return null;
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
    } catch {
      return null;
    }
  }
}

/** Sends the session token with every API call (the backend ignores it on public routes). */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).token();
  return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
};
