import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PortalHeaderComponent } from '../../components/portal-header/portal-header.component';
import { PriceBreakdownComponent } from '../../components/price-breakdown/price-breakdown.component';
import { ReasonDialogComponent } from '../../components/reason-dialog/reason-dialog.component';
import { RequirementsChecklistComponent } from '../../components/requirements-checklist/requirements-checklist.component';
import { SiteFooterComponent } from '../../components/site-footer/site-footer.component';
import { TradeReview } from '../../models/trade.model';
import { TradeService, openPdf, tradeErrorText } from '../../services/trade.service';
import { pillClass } from '../../utils/http-error';

interface Message {
  text: string;
  type: 'success' | 'error';
}

/** US-19: the full review of one trade, and approve / reject / return. */
@Component({
  selector: 'app-manager-approval-detail',
  imports: [CurrencyPipe, DatePipe, RouterLink, PortalHeaderComponent, SiteFooterComponent, PriceBreakdownComponent, RequirementsChecklistComponent, ReasonDialogComponent],
  templateUrl: './manager-approval-detail.component.html',
  host: { class: 'flex min-h-dvh flex-col' },
})
export default class ManagerApprovalDetailComponent {
  private readonly tradesApi = inject(TradeService);

  /** Route parameter :id (withComponentInputBinding). */
  readonly id = input.required<string>();
  protected readonly tradeId = computed(() => Number(this.id()));

  protected readonly review = rxResource({
    params: () => this.tradeId(),
    stream: ({ params }) => this.tradesApi.getReview(params),
  });
  protected readonly trade = computed(() => this.review.value() ?? null);
  protected readonly pending = computed(() => this.trade()?.status === 'Pending approval');

  /** D7: a customer's car that goes on sale needs the public sale price. */
  protected readonly needsSalePrice = computed(() => {
    const t = this.trade();
    return t?.tradeType === 'Sale' && t.latestInspection?.result !== 'Spare parts only';
  });
  protected readonly salePrice = signal('');
  protected readonly salePriceValid = computed(
    () => !this.needsSalePrice() || (/^\d+(\.\d{1,2})?$/.test(this.salePrice().trim()) && Number(this.salePrice()) > 0),
  );

  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  protected readonly dialog = signal<'reject' | 'return' | null>(null);
  protected readonly receipt = signal<{ receiptNumber: string; amount: number; issueDate: string } | null>(null);

  protected readonly pillClass = pillClass;
  protected readonly toDate = (value: string) => value.replace(' ', 'T');

  approve() {
    if (!this.salePriceValid() || this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    this.tradesApi
      .approve(this.tradeId(), this.needsSalePrice() ? Number(this.salePrice()) : null)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (res) => {
          this.review.set(res.trade);
          this.receipt.set({ receiptNumber: res.receiptNumber, amount: res.amount, issueDate: res.issueDate });
          this.message.set({ text: `Trade approved. Receipt ${res.receiptNumber}.`, type: 'success' });
        },
        error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'Could not approve the trade.'), type: 'error' }),
      });
  }

  decide(text: string) {
    const kind = this.dialog();
    if (!kind) return;
    this.busy.set(true);
    this.message.set(null);
    const action = kind === 'reject' ? this.tradesApi.reject(this.tradeId(), text) : this.tradesApi.returnToEmployee(this.tradeId(), text);
    action.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (res) => {
        this.review.set(res.trade);
        this.dialog.set(null);
        this.message.set({ text: kind === 'reject' ? 'The trade was rejected.' : 'The trade was returned to the employee.', type: 'success' });
      },
      error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'The action could not be completed.'), type: 'error' }),
    });
  }

  viewContract(trade: TradeReview) {
    this.tradesApi.downloadContract(trade.tradeId).subscribe({
      next: (blob) => openPdf(blob, `${trade.contract?.contractNumber ?? 'contract'}.pdf`),
      error: (error: unknown) => this.message.set({ text: tradeErrorText(error, 'Could not open the contract.'), type: 'error' }),
    });
  }
}
