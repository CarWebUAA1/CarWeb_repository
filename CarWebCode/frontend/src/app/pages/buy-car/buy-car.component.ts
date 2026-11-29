import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PriceBreakdownComponent } from '../../components/price-breakdown/price-breakdown.component';
import { SiteFooterComponent } from '../../components/site-footer/site-footer.component';
import { SiteHeaderComponent } from '../../components/site-header/site-header.component';
import { PAYMENT_METHODS, PaymentMethod } from '../../models/price-breakdown.model';
import { PurchaseRequestResponse } from '../../models/purchase-request.model';
import { manageLink } from '../../services/appointment.service';
import { CarService } from '../../services/car.service';
import { PricingService } from '../../services/pricing.service';
import { PurchaseRequestService } from '../../services/purchase-request.service';
import { sqlToDate } from '../../utils/datetime';
import { apiErrorText } from '../../utils/http-error';

export const CAR_TAKEN_MESSAGE = 'This car was just reserved by someone else.';

/** 10 to 15 digits; spaces, dashes, parentheses and a leading + are allowed (same rule as the API). */
export function phoneValidator(control: AbstractControl<string | null>): ValidationErrors | null {
  const digits = (control.value ?? '').replace(/[\s\-()]/g, '').replace(/^\+/, '');
  return /^\d{10,15}$/.test(digits) ? null : { phone: true };
}

/**
 * US-09 Request to buy a car: choose how to pay (the API recalculates the breakdown on
 * every change), pick a time within the 72 hours the car stays reserved and leave the
 * contact data. The price shown always comes from the API.
 */
@Component({
  selector: 'app-buy-car',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, PriceBreakdownComponent, SiteHeaderComponent, SiteFooterComponent],
  templateUrl: './buy-car.component.html',
  host: { class: 'flex min-h-dvh flex-col' },
})
export class BuyCarComponent {
  private readonly fb = inject(FormBuilder);
  private readonly cars = inject(CarService);
  private readonly pricing = inject(PricingService);
  private readonly purchaseRequests = inject(PurchaseRequestService);

  /** Route parameter (withComponentInputBinding). */
  readonly id = input.required<string>();
  protected readonly carId = computed(() => Number(this.id()));

  protected readonly paymentMethods = PAYMENT_METHODS;

  protected readonly form = this.fb.nonNullable.group({
    paymentMethod: this.fb.nonNullable.control<PaymentMethod>('Cash'),
    appointmentDatetime: ['', Validators.required],
    clientName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    clientPhone: ['', [Validators.required, phoneValidator]],
    clientEmail: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
  });

  private readonly paymentMethod = toSignal(this.form.controls.paymentMethod.valueChanges, {
    initialValue: this.form.controls.paymentMethod.value,
  });

  protected readonly car = rxResource({
    params: () => this.carId(),
    stream: ({ params }) => this.cars.getCar(params),
  });

  /** Asked again to the API whenever the payment method changes. */
  protected readonly quote = rxResource({
    params: () => ({ carId: this.carId(), paymentMethod: this.paymentMethod() }),
    stream: ({ params }) => this.pricing.quote(params.carId, params.paymentMethod),
  });

  protected readonly slots = rxResource({
    params: () => this.carId(),
    stream: ({ params }) => this.purchaseRequests.slots(params),
  });

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<PurchaseRequestResponse | null>(null);

  protected readonly quoteError = computed(() => {
    const error = this.quote.error();
    return error ? apiErrorText(error, 'We could not calculate the price right now.') : null;
  });
  protected readonly manage = computed(() => {
    const r = this.result();
    return r ? manageLink(r.appointmentId, r.manageToken) : null;
  });

  protected readonly toDate = sqlToDate;

  submit(event: Event) {
    event.preventDefault();
    if (this.form.invalid || this.busy()) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.purchaseRequests
      // No price is sent: the API calculates it.
      .create({ carId: this.carId(), ...this.form.getRawValue() })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (result) => this.result.set(result),
        error: (error: unknown) => {
          const conflict = error instanceof HttpErrorResponse && error.status === 409;
          this.error.set(apiErrorText(error, conflict ? CAR_TAKEN_MESSAGE : 'We could not send your request. Please try again.'));
          if (conflict) this.slots.reload();
        },
      });
  }
}
