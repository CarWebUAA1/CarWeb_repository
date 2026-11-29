import { TestBed } from '@angular/core/testing';
import { PriceBreakdown } from '../../models/price-breakdown.model';
import { PriceBreakdownComponent } from './price-breakdown.component';

function breakdown(changes: Partial<PriceBreakdown> = {}): PriceBreakdown {
  return {
    basePrice: 245000,
    adjustments: [{ concept: 'Tire condition (Fair)', amount: -4900 }],
    charges: [{ concept: 'Administrative fee', amount: 3500 }],
    discounts: [{ concept: 'Cash payment discount', amount: 2450 }],
    mileageAdjustment: 0,
    damageAdjustment: -4900,
    totalCharges: 3500,
    totalDiscounts: 2450,
    finalPrice: 241150,
    isEstimate: false,
    currency: 'MXN',
    ...changes,
  };
}

describe('PriceBreakdownComponent', () => {
  async function render(b: PriceBreakdown) {
    TestBed.configureTestingModule({ imports: [PriceBreakdownComponent] });
    const fixture = TestBed.createComponent(PriceBreakdownComponent);
    fixture.componentRef.setInput('breakdown', b);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows every line with its sign and the final price', async () => {
    const el = await render(breakdown());
    const rows = Array.from(el.querySelectorAll('tbody tr')).map((r) =>
      Array.from(r.querySelectorAll('td')).map((td) => td.textContent?.trim()).join(' '),
    );

    expect(rows).toEqual([
      'Base price $245,000.00',
      'Tire condition (Fair) -$4,900.00',
      'Administrative fee +$3,500.00',
      'Cash payment discount -$2,450.00',
    ]);
    expect(el.querySelector('.final-price')?.textContent).toContain('Final price');
    expect(el.querySelector('.final-price')?.textContent).toContain('$241,150.00');
  });

  it('shows the estimate label only for an estimate', async () => {
    expect((await render(breakdown())).querySelector('.estimate-label')).toBeNull();

    TestBed.resetTestingModule();
    const el = await render(breakdown({ isEstimate: true }));
    expect(el.querySelector('.estimate-label')?.textContent).toContain('Estimated – subject to inspection');
    expect(el.querySelector('.final-price')?.textContent).toContain('Estimated price');
  });
});
