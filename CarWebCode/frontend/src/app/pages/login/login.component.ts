import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { apiErrorText } from '../../utils/http-error';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './login.component.html',
  host: { class: 'box-border flex min-h-dvh items-center justify-center bg-page p-5' },
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  email = '';
  password = '';
  protected readonly message = signal('');
  protected readonly isSuccess = signal(false);
  protected readonly isLoading = signal(false);

  login(event: Event): void {
    event.preventDefault();
    if (this.isLoading()) return;

    this.message.set('');
    this.isSuccess.set(false);
    this.isLoading.set(true);

    this.auth
      .login({ email: this.email.trim(), password: this.password })
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (response) => {
          this.isSuccess.set(true);
          this.message.set(response.message || 'Login successful.');
          this.password = '';
          this.router.navigate([this.auth.isManager() ? '/manager' : this.auth.isEmployee() ? '/employee' : '/']);
        },
        error: (error: unknown) => this.message.set(apiErrorText(error, 'Could not log in.')),
      });
  }
}

