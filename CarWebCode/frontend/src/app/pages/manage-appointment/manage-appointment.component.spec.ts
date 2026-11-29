import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ManagedAppointment } from '../../models/appointment.model';
import { CustomerRequest } from '../../models/trade-request.model';
import { ManageAppointmentComponent } from './manage-appointment.component';

const TOKEN = 'abc123';
const APPOINTMENT: ManagedAppointment = {
  appointmentId: 5,
  clientName: 'Ana Lopez',
  appointmentType: 'Sale evaluation',
  appointmentDatetime: '2026-11-27 11:00:00',
  status: 'Pending',
  cancelReason: null,
  carId: null,
  car: null,
  canCancel: true,
  canModify: true,
  saleOffer: null,
};

describe('ManageAppointmentComponent', () => {
  let fixture: ComponentFixture<ManageAppointmentComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function render(token: string, appointment: ManagedAppointment | null = APPOINTMENT) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    fixture = TestBed.createComponent(ManageAppointmentComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.componentRef.setInput('id', '5');
    fixture.componentRef.setInput('token', token);
    fixture.detectChanges();
    if (token) {
      const request = http.expectOne('/api/v1/appointments/5/manage');
      expect(request.request.headers.get('X-Manage-Token')).toBe(TOKEN);
      if (appointment) request.flush(appointment);
      else request.flush({ message: 'appointment has not been found' }, { status: 404, statusText: 'Not Found' });
    }
    await fixture.whenStable();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  afterEach(() => http.verify());

  it('says the link is not valid without a token', async () => {
    await render('');
    expect(el.textContent).toContain('This link is not valid');
  });

  it('says the link is not valid when the token does not match', async () => {
    await render(TOKEN, null);
    expect(el.textContent).toContain('This link is not valid');
  });

  it('shows the appointment and offers to send the car for a sale evaluation', async () => {
    await render(TOKEN);
    expect(el.querySelector('.summary')?.textContent).toContain('Ana Lopez');
    const offer = el.querySelector<HTMLAnchorElement>('a[href^="/sell-my-car"]');
    expect(offer?.getAttribute('href')).toBe(`/sell-my-car?appointment=5&token=${TOKEN}`);
  });

  it('cancels only after the customer confirms', async () => {
    await render(TOKEN);
    const submit = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes('Cancel appointment'))!;
    expect(submit.disabled).toBe(true);

    const check = el.querySelector<HTMLInputElement>('.ws-check input')!;
    check.checked = true;
    check.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    submit.closest('form')!.dispatchEvent(new Event('submit'));

    const request = http.expectOne('/api/v1/appointments/5/cancel');
    expect(request.request.body).toEqual({ token: TOKEN, confirm: true });
    request.flush({ message: 'appointment has been cancelled' });
    TestBed.tick();
    http.expectOne('/api/v1/appointments/5/manage').flush({ ...APPOINTMENT, status: 'Cancelled', canCancel: false, canModify: false });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.ws-message--success')?.textContent).toContain('cancelled');
  });

  it('asks to call when the appointment is less than 2 hours away', async () => {
    await render(TOKEN, { ...APPOINTMENT, canModify: false });
    expect(el.querySelector('#new-datetime')).toBeNull();
    expect(el.textContent).toContain('call the dealership');
  });

  describe('with a purchase request', () => {
    const PURCHASE: ManagedAppointment = { ...APPOINTMENT, appointmentType: 'Purchase', carId: 1, car: 'Toyota Corolla 2020' };
    const REQUEST: CustomerRequest = {
      tradeId: 9,
      tradeType: 'Purchase',
      status: 'In progress',
      paymentMethod: 'Cash',
      reservedUntil: '2026-11-30 10:00:00',
      price: 246050,
      estimatedPrice: null,
      listingPrice: 255000,
      car: { brand: 'Toyota', model: 'Corolla', year: 2020, photos: [] },
      appointment: { appointmentId: 5, appointmentType: 'Purchase', appointmentDatetime: '2026-11-28 10:00:00', status: 'Pending' },
      breakdown: {
        basePrice: 245000, adjustments: [], charges: [{ concept: 'Charges', amount: 3500 }], discounts: [{ concept: 'Discounts', amount: 2450 }],
        mileageAdjustment: 0, damageAdjustment: 0, totalCharges: 3500, totalDiscounts: 2450, finalPrice: 246050, isEstimate: false, currency: 'MXN',
      },
      documents: [
        { documentType: 'Official ID', status: 'Pending' },
        { documentType: 'Proof of address', status: 'Pending' },
      ],
      canCancel: true,
    };

    // Not the shared render(): whenStable() would wait for the request below, still unanswered.
    async function renderPurchase() {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
      fixture = TestBed.createComponent(ManageAppointmentComponent);
      http = TestBed.inject(HttpTestingController);
      fixture.componentRef.setInput('id', '5');
      fixture.componentRef.setInput('token', TOKEN);
      fixture.detectChanges();
      http.expectOne('/api/v1/appointments/5/manage').flush(PURCHASE);
      // Lets the appointment resource settle so the request resource starts.
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      const request = http.expectOne('/api/v1/appointments/5/request');
      expect(request.request.headers.get('X-Manage-Token')).toBe(TOKEN);
      request.flush(REQUEST);
      await fixture.whenStable();
      fixture.detectChanges();
      el = fixture.nativeElement;
    }

    /** Answers every reload the page sends after an action (the appointment and its request). */
    async function answerReloads(appointment: ManagedAppointment, request: CustomerRequest) {
      for (let round = 0; round < 3; round++) {
        fixture.detectChanges();
        http.match('/api/v1/appointments/5/manage').forEach((r) => r.flush(appointment));
        http.match('/api/v1/appointments/5/request').forEach((r) => r.flush(request));
        await new Promise((resolve) => setTimeout(resolve));
      }
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('shows the request, its price breakdown and the documents to bring', async () => {
      await renderPurchase();

      const section = el.querySelector('.request')!;
      expect(section.textContent).toContain('Your purchase request #9');
      expect(section.textContent).toContain('$246,050.00');
      expect(section.querySelectorAll('.documents li')).toHaveLength(2);
      expect(el.textContent).toContain('Cancelling the appointment also cancels your request');
    });

    it('asks for confirmation before cancelling the request', async () => {
      await renderPurchase();
      const button = (text: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('.request button')).find((b) => b.textContent?.includes(text))!;

      button('Cancel request').click();
      fixture.detectChanges();
      http.expectNone('/api/v1/appointments/5/request/cancel');
      expect(el.querySelector('.cancel-confirmation')?.textContent).toContain('The car goes back to the catalog');

      button('Yes, cancel my request').click();
      const cancel = http.expectOne('/api/v1/appointments/5/request/cancel');
      expect(cancel.request.body).toEqual({ token: TOKEN, confirm: true });
      cancel.flush({ tradeId: 9, status: 'Cancelled', carReleased: true });
      await answerReloads(
        { ...PURCHASE, status: 'Cancelled', canCancel: false, canModify: false },
        { ...REQUEST, status: 'Cancelled', canCancel: false },
      );

      expect(el.textContent).toContain('Your request and its appointment were cancelled.');
      expect(el.querySelector('.request')?.textContent).not.toContain('Cancel request');
    });
  });

  it('does not ask for a request when the appointment has none', async () => {
    await render(TOKEN, { ...APPOINTMENT, appointmentType: 'Viewing', carId: 1 });
    http.expectNone('/api/v1/appointments/5/request');
    expect(el.querySelector('.request')).toBeNull();
  });
});
