import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Only staff with the role can open the page; anyone else goes to the login. */
const roleGuard = (allowed: (auth: AuthService) => boolean): CanActivateFn => () =>
  allowed(inject(AuthService)) ? true : inject(Router).createUrlTree(['/login']);

export const employeeGuard = roleGuard((auth) => auth.isEmployee());
export const managerGuard = roleGuard((auth) => auth.isManager());
