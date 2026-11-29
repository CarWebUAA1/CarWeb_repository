import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { PriceBreakdown } from '../../models/price-breakdown.model';
import { BuyCarComponent, CAR_TAKEN_MESSAGE, phoneValidator } from './buy-car.component';

const CAR = {
  id: 1, brand: 'Toyota', model: 'Corolla', year: 2020, version: 'LE', series: 'E210', mileage: 45200,
  fuelType: 'Gasoline', transmission: 'Automatic', color: 'White', tireCondition: 'Good', price: 255000,
  status: 'Available', isAvailable: true, photos: [],
};
const SLOTS = ['2026-11-30 09:00:00', '2026-11-30 09:30:00'];

function quote(changes: Partial<PriceBreakdown> = {}): PriceBreakdown {
  return {
    basePrice: 245000, adjustments: [], charges: [{ concept: 'Administrative fee', amount: 3500 }],
    discounts: [{ concept: 'Cash payment discount', amount: 2450 }], mileageAdjustment: 0, damageAdjustment: 0,
    totalCharges: 3500, totalDiscounts: 2450, finalPrice: 246050, isEstimate: false, currency: 'MXN', ...changes,
  };
}

describe('phoneValidator', () => {
  it('accepts 10 to 15 digits with separators and rejects the rest', () => {
    expect(phoneValidator(new FormControl('449 300-4004'))).toBeNull();
    expect(phoneValidator(new FormControl('+52 (449) 300 4004'))).toBeNull();
    expect(phoneValidator(new FormControl('4493004'))).toEqual({ phone: true });
    expect(phoneValidator(new FormControl('4493004004a'))).toEqual({ phone: true });
  });
});

describe('BuyCarComponent', () => {
  let fixture: ComponentFixture<BuyCarComponent>;
  let http: HttpTestingController;
  let el: HTMLElement;

  async function render() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    fixture = TestBed.createComponent(BuyCarComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    http.expectOne('/api/v1/cars/1').flush(CAR);
    http.expectOne('/api/v1/cars/1/quote?paymentMethod=Cash').flush(quote());
    http.expectOne('/api/v1/purchase-requests/slots?carId=1').flush({ carId: 1, slots: SLOTS });
    await fixture.whenStable();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function type(selector: string, value: string) {
    const input = el.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input'));
  }

  function fillAndSubmit() {
    type('#slot', SLOTS[0]!);
    type('#client-name', 'Elena Ruiz');
    type('#client-phone', '4493004004');
    type('#client-email', 'elena@example.com');
    el.querySelector<HTMLFormElement>('main form')!.dispatchEvent(new Event('submit'));
  }

  afterEach(() => http.verify());

  it('shows the price breakdown from the API and asks for it again when the payment method changes', async () => {
    await render();
    expect(el.textContent).toContain('Toyota Corolla 2020');
    expect(el.querySelector('app-price-breakdown')?.textContent).toContain('$246,050.00');

    const financing = Array.from(el.querySelectorAll('label'))
      .find((label) => label.textContent?.trim() === 'Financing')!
      .querySelector<HTMLInputElement>('input[type="radio"]')!;
    financing.click();
    fixture.detectChanges();
    http.expectOne('/api/v1/cars/1/quote?paymentMethod=Financing').flush(quote({ finalPrice: 253400 }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('app-price-breakdown')?.textContent).toContain('$253,400.00');
  });

  it('sends the request without any price and shows the confirmation', async () => {
    await render();
    fillAndSubmit();

    const request = http.expectOne('/api/v1/purchase-requests');
    expect(request.request.body).toEqual({
      carId: 1, paymentMethod: 'Cash', appointmentDatetime: SLOTS[0], clientName: 'Elena Ruiz',
      clientPhone: '4493004004', clientEmail: 'elena@example.com',
    });
    request.flush({
      tradeId: 9, appointmentId: 21, status: 'In progress', reservedUntil: '2026-12-01 10:00:00',
      appointmentDatetime: SLOTS[0], paymentMethod: 'Cash', car: { carId: 1, brand: 'Toyota', model: 'Corolla', year: 2020 },
      breakdown: quote(), documents: ['Official ID', 'Proof of address'], manageToken: 'tok',
    });
    fixture.detectChanges();

    const confirmation = el.querySelector('.confirmation')!;
    expect(confirmation.textContent).toContain('Your request #9 was sent');
    expect(Array.from(confirmation.querySelectorAll('.documents li')).map((li) => li.textContent?.trim())).toEqual([
      'Official ID',
      'Proof of address',
    ]);
    expect(confirmation.querySelector('a[href^="/appointments/21/manage"]')).not.toBeNull();
  });

  it('says the car was just reserved by someone else on a 409, and reloads the free times', async () => {
    await render();
    fillAndSubmit();

    http.expectOne('/api/v1/purchase-requests').flush({ error: 'This car was just reserved by someone else.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    http.expectOne('/api/v1/purchase-requests/slots?carId=1').flush({ carId: 1, slots: [] });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(CAR_TAKEN_MESSAGE);
  });

  it('does not send an incomplete form', async () => {
    await render();
    el.querySelector<HTMLFormElement>('main form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    http.expectNone('/api/v1/purchase-requests');
    expect(el.textContent).toContain('Choose a time.');
  });
});
