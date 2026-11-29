import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TradeReview } from '../../models/trade.model';
import { tradeReview } from '../../testing/trade-review.fixture';
import ManagerApprovalDetailComponent from './manager-approval-detail.component';

const PENDING: Partial<TradeReview> = {
  status: 'Pending approval',
  paymentMethod: 'Bank transfer',
  paymentReference: 'SPEI-889911234',
  contract: { contractNumber: 'CT-2026-0003', generatedAt: '2026-11-29 12:00:00', hasPdf: true, url: '/api/v1/trades/7/contract' },
};

describe('ManagerApprovalDetailComponent', () => {
  let fixture: ComponentFixture<ManagerApprovalDetailComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function render(review: TradeReview) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    fixture = TestBed.createComponent(ManagerApprovalDetailComponent);
    fixture.componentRef.setInput('id', String(review.tradeId));
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(`/api/v1/trades/${review.tradeId}`).flush(review);
    await fixture.whenStable();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const approveButton = () => el.querySelector<HTMLButtonElement>('.approval__approve')!;

  afterEach(() => http.verify());

  it('does not ask for a sale price on a purchase, and shows the receipt after approving', async () => {
    await render(tradeReview(PENDING));
    expect(el.querySelector('#sale-price')).toBeNull();
    approveButton().click();
    const req = http.expectOne('/api/v1/trades/7/approve');
    expect(req.request.body).toEqual({});
    req.flush({ trade: tradeReview({ status: 'Completed' }), receiptNumber: 'RC-2026-0003', amount: 249_900, issueDate: '2026-11-29 13:00:00' });
    fixture.detectChanges();
    expect(el.querySelector('.approval__receipt')?.textContent).toContain('RC-2026-0003');
    expect(el.querySelector('.approval__approve')).toBeNull();
  });

  it("asks for the sale price only when the customer's car goes on sale", async () => {
    await render(tradeReview({ ...PENDING, tradeType: 'Sale' }));
    expect(el.querySelector('#sale-price')).not.toBeNull();
    expect(approveButton().disabled).toBe(true);

    const input = el.querySelector<HTMLInputElement>('#sale-price')!;
    input.value = '239900';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(approveButton().disabled).toBe(false);
    approveButton().click();
    const req = http.expectOne('/api/v1/trades/7/approve');
    expect(req.request.body).toEqual({ salePrice: 239_900 });
    req.flush({ trade: tradeReview({ status: 'Completed', tradeType: 'Sale' }), receiptNumber: 'RC-2026-0003', amount: 200_000, issueDate: '2026-11-29 13:00:00' });
  });

  it('does not ask for it when the car only serves for spare parts', async () => {
    await render(tradeReview({ ...PENDING, tradeType: 'Sale', latestInspection: { ...tradeReview().latestInspection!, result: 'Spare parts only' } }));
    expect(el.querySelector('#sale-price')).toBeNull();
    expect(approveButton().disabled).toBe(false);
  });

  it('highlights a negotiated price', async () => {
    await render(tradeReview({ ...PENDING, price: 240_000, priceOverride: true }));
    expect(el.querySelector('.approval__override')?.textContent).toContain('Negotiated price');
  });

  it('rejects with a reason from the dialog', async () => {
    await render(tradeReview(PENDING));
    el.querySelector<HTMLButtonElement>('.approval__reject')!.click();
    fixture.detectChanges();
    const area = el.querySelector<HTMLTextAreaElement>('#reason-text')!;
    area.value = 'The ID does not match the contract.';
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector('.reason-dialog')!.dispatchEvent(new Event('submit'));
    const req = http.expectOne('/api/v1/trades/7/reject');
    expect(req.request.body).toEqual({ reason: 'The ID does not match the contract.' });
    req.flush({ trade: tradeReview({ status: 'Rejected', rejectionReason: 'The ID does not match the contract.' }) });
    fixture.detectChanges();
    expect(el.querySelector('.reason-dialog')).toBeNull();
    expect(el.textContent).toContain('The trade was rejected.');
  });

  it('explains a concurrent change (409)', async () => {
    await render(tradeReview(PENDING));
    approveButton().click();
    http.expectOne('/api/v1/trades/7/approve').flush(
      { error: 'Another user already changed this trade; reload the page.' },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(el.querySelector('.ws-message--error')?.textContent).toContain('Another user already changed this trade');
  });
});
