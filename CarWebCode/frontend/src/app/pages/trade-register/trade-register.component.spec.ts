import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TradeReview } from '../../models/trade.model';
import { tradeReview } from '../../testing/trade-review.fixture';
import TradeRegisterComponent from './trade-register.component';

describe('TradeRegisterComponent', () => {
  let fixture: ComponentFixture<TradeRegisterComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function render(review: TradeReview) {
    sessionStorage.setItem('carweb.token', 'token-1');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    fixture = TestBed.createComponent(TradeRegisterComponent);
    fixture.componentRef.setInput('id', String(review.tradeId));
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(`/api/v1/trades/${review.tradeId}`).flush(review);
    await fixture.whenStable();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function type(selector: string, value: string) {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  const submit = () => el.querySelector<HTMLButtonElement>('.register__submit')!;

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('keeps Register disabled while a requirement is missing', async () => {
    await render(tradeReview({
      requirements: [{ requirement: 'inspection', met: false }, { requirement: 'document:Proof of address', met: false }],
      missing: ['inspection', 'document:Proof of address'],
    }));
    type('#payment-reference', 'SPEI-889911234');
    expect(el.querySelector('.checklist__missing')?.textContent).toContain('Inspection, Proof of address');
    expect(submit().disabled).toBe(true);
  });

  it('registers with the final price and payment, then shows the contract', async () => {
    await render(tradeReview());
    expect(submit().disabled).toBe(true); // no payment reference yet
    type('#payment-reference', 'SPEI-889911234');
    expect(submit().disabled).toBe(false);
    expect(el.querySelector('.register__override')).toBeNull();

    submit().click();
    fixture.detectChanges();
    const req = http.expectOne('/api/v1/trades/7/register');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-1');
    expect(req.request.body).toEqual({ price: 249_900, paymentMethod: 'Cash', paymentReference: 'SPEI-889911234' });
    req.flush({
      trade: tradeReview({ status: 'Pending approval', contract: { contractNumber: 'CT-2026-0003', generatedAt: '2026-11-29 12:00:00', hasPdf: true, url: '/api/v1/trades/7/contract' } }),
      contractNumber: 'CT-2026-0003',
      contractUrl: '/api/v1/trades/7/contract',
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('Contract CT-2026-0003');
    expect(el.querySelector('.register__view')).not.toBeNull();
    expect(el.querySelector('.register__regenerate')).not.toBeNull();
    expect(el.querySelector('.register__submit')).toBeNull();
  });

  it('warns when the price is different from the calculated one', async () => {
    await render(tradeReview());
    type('#price', '240000');
    expect(el.querySelector('.register__override')?.textContent).toContain('the manager will review it');
  });

  it('shows the missing list of a 409 as a clear message', async () => {
    await render(tradeReview());
    type('#payment-reference', 'SPEI-889911234');
    submit().click();
    http.expectOne('/api/v1/trades/7/register').flush(
      { error: 'The trade cannot be registered yet.', missing: ['inspection', 'document:Proof of address'] },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(el.querySelector('.ws-message--error')?.textContent).toContain('Missing: Inspection, Proof of address.');
  });

  it('marks a document as received and the appointment as attended (minimal flow 5)', async () => {
    await render(tradeReview({ appointment: { ...tradeReview().appointment, status: 'Confirmed' }, documents: [{ documentType: 'Official ID', status: 'Pending' }] }));
    el.querySelector<HTMLButtonElement>('.register__attended')!.click();
    http.expectOne('/api/v1/trades/7/appointment/complete').flush({ trade: tradeReview({ documents: [{ documentType: 'Official ID', status: 'Pending' }] }) });
    fixture.detectChanges();

    const received = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Received')!;
    received.click();
    const req = http.expectOne('/api/v1/trades/7/documents');
    expect(req.request.body).toEqual({ documentType: 'Official ID', status: 'Received' });
    req.flush({ trade: tradeReview() });
  });
});
