import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TradeListItem } from '../../models/trade.model';
import EmployeeTradesComponent from './employee-trades.component';

const TRADE: TradeListItem = {
  tradeId: 7, tradeType: 'Purchase', status: 'In progress', tradeDate: '2026-11-28 10:00:00', registeredAt: null,
  price: 249_900, calculatedPrice: 249_900, priceOverride: false, hasManagerComments: true, clientName: 'Elena Ruiz',
  employeeId: 2, employeeName: 'Ana Torres', car: { carId: 1, brand: 'Toyota', model: 'Corolla', year: 2020 },
};

describe('EmployeeTradesComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('shows the trades in progress assigned to me by default, and changes the filter', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const fixture = TestBed.createComponent(EmployeeTradesComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/v1/trades?status=In%20progress&assignedToMe=true').flush({ trades: [TRADE] });
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('.trades tbody tr')?.textContent).toContain('Elena Ruiz');
    expect(el.querySelector('.trades__returned')?.textContent).toContain('Returned with comments');
    expect(el.querySelector('.trades a')?.getAttribute('href')).toBe('/employee/trades/7/register');

    const checkbox = el.querySelector<HTMLInputElement>('#assigned-to-me')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    http.expectOne('/api/v1/trades?status=In%20progress&assignedToMe=false').flush({ trades: [] });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('There are no trades with this filter.');
  });
});
