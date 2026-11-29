import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { PortalHeaderComponent } from '../../components/portal-header/portal-header.component';
import { PriceBreakdownComponent } from '../../components/price-breakdown/price-breakdown.component';
import { ReasonDialogComponent } from '../../components/reason-dialog/reason-dialog.component';
import { RequirementsChecklistComponent } from '../../components/requirements-checklist/requirements-checklist.component';
import { SiteFooterComponent } from '../../components/site-footer/site-footer.component';
import { PAYMENT_METHODS, PaymentMethod } from '../../models/price-breakdown.model';
import { CONDITIONS, DocumentStatus, INSPECTION_RESULTS, InspectionResult, TradeReview } from '../../models/trade.model';
import { TradeService, openPdf, tradeErrorText } from '../../services/trade.service';
import { pillClass } from '../../utils/http-error';

interface Message {
  text: string;
  type: 'success' | 'error';
}

/**
 * US-17 + US-18 for the staff: the minimal flow 5 steps (attended appointment, documents,
 * inspection), the checklist, the final price and payment, and the contract.
 */
@Component({
  selector: 'app-trade-register',
  imports: [CurrencyPipe, DatePipe, RouterLink, PortalHeaderComponent, SiteFooterComponent, PriceBreakdownComponent, RequirementsChecklistComponent, ReasonDialogComponent],
  templateUrl: './trade-register.component.html',
  host: { class: 'flex min-h-dvh flex-col' },
})
export default class TradeRegisterComponent {
  private readonly tradesApi = inject(TradeService);

  /** Route parameter :id (withComponentInputBinding). */
  readonly id = input.required<string>();
  protected readonly tradeId = computed(() => Number(this.id()));

  protected readonly review = rxResource({
    params: () => this.tradeId(),
    stream: ({ params }) => this.tradesApi.getReview(params),
  });
  protected readonly trade = computed(() => this.review.value() ?? null);
  protected readonly inProgress = computed(() => this.trade()?.status === 'In progress');

  // Register form, prefilled with the calculated price and the customer's payment method.
  protected readonly price = linkedSignal(() => String(this.trade()?.price ?? this.trade()?.calculatedPrice ?? ''));
  protected readonly paymentMethod = linkedSignal<PaymentMethod>(() => this.trade()?.paymentMethod ?? 'Cash');
  protected readonly paymentReference = linkedSignal(() => this.trade()?.paymentReference ?? '');

  protected readonly priceValue = computed(() => Number(this.price()));
  protected readonly priceValid = computed(() => /^\d+(\.\d{1,2})?$/.test(this.price().trim()) && this.priceValue() > 0);
  protected readonly referenceValid = computed(() => {
    const length = this.paymentReference().trim().length;
    return length >= 3 && length <= 100;
  });
  protected readonly priceDiffers = computed(() => {
    const calculated = this.trade()?.calculatedPrice;
    return calculated != null && this.priceValid() && Math.round(this.priceValue() * 100) !== Math.round(calculated * 100);
  });
  protected readonly canRegister = computed(
    () => this.inProgress() && (this.trade()?.missing.length ?? 1) === 0 && this.priceValid() && this.referenceValid() && !this.busy(),
  );

  // Inspection form (minimal flow 5).
  protected readonly conditions = CONDITIONS;
  protected readonly results = INSPECTION_RESULTS;
  protected readonly mechanical = signal<string>('Good');
  protected readonly exterior = signal<string>('Good');
  protected readonly interior = signal<string>('Good');
  protected readonly result = signal<InspectionResult>('Fit for sale');
  protected readonly observations = signal('');

  protected readonly paymentMethods = PAYMENT_METHODS;
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  protected readonly cancelling = signal(false);

  protected readonly pillClass = pillClass;
  protected readonly toDate = (value: string) => value.replace(' ', 'T');

  completeAppointment() {
    this.run(this.tradesApi.completeAppointment(this.tradeId()), 'Appointment marked as attended.');
  }

  setDocument(documentType: string, status: DocumentStatus) {
    this.run(this.tradesApi.setDocumentStatus(this.tradeId(), documentType, status), `${documentType}: ${status.toLowerCase()}.`);
  }

  recordInspection(event: Event) {
    event.preventDefault();
    const observations = this.observations().trim();
    this.run(
      this.tradesApi.recordInspection(this.tradeId(), {
        mechanicalCondition: this.mechanical(),
        exteriorCondition: this.exterior(),
        interiorCondition: this.interior(),
        result: this.result(),
        ...(observations ? { observations } : {}),
      }),
      'Inspection recorded.',
    );
  }

  register(event: Event) {
    event.preventDefault();
    if (!this.canRegister()) return;
    this.busy.set(true);
    this.message.set(null);
    this.tradesApi
      .register(this.tradeId(), { price: this.priceValue(), paymentMethod: this.paymentMethod(), paymentReference: this.paymentReference().trim() })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (res) => {
          this.review.set(res.trade);
          this.message.set({ text: `Trade registered. Contract ${res.contractNumber} is ready and the manager was notified.`, type: 'success' });
        },
        error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'Could not register the trade.'), type: 'error' }),
      });
  }

  viewContract(trade: TradeReview) {
    this.message.set(null);
    this.tradesApi.downloadContract(trade.tradeId).subscribe({
      next: (blob) => openPdf(blob, `${trade.contract?.contractNumber ?? 'contract'}.pdf`),
      error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'Could not open the contract.'), type: 'error' }),
    });
  }

  regenerateContract() {
    this.busy.set(true);
    this.message.set(null);
    this.tradesApi
      .regenerateContract(this.tradeId())
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (res) => {
          this.message.set({ text: `Contract ${res.contractNumber} generated again.`, type: 'success' });
          this.review.reload();
        },
        error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'Could not generate the contract.'), type: 'error' }),
      });
  }

  cancelTrade(reason: string) {
    this.run(this.tradesApi.cancel(this.tradeId(), reason), 'The trade was cancelled.', () => this.cancelling.set(false));
  }

  /** Runs one of the actions that answer { trade } and shows the updated trade. */
  private run(action: Observable<{ trade: TradeReview }>, success: string, done?: () => void) {
    this.busy.set(true);
    this.message.set(null);
    action.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (res) => {
        this.review.set(res.trade);
        this.message.set({ text: success, type: 'success' });
        done?.();
      },
      error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'The action could not be completed.'), type: 'error' }),
    });
  }
}
