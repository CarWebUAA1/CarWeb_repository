import { CurrencyPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { ESTIMATE_LABEL, PriceBreakdown } from '../../models/price-breakdown.model';

/**
 * US-11: how a price was calculated (base price, each adjustment, charge and discount,
 * and the final price). Only shows what the API returned; it never calculates a price.
 */
@Component({
  selector: 'app-price-breakdown',
  imports: [CurrencyPipe],
  templateUrl: './price-breakdown.component.html',
})
export class PriceBreakdownComponent {
  readonly breakdown = input.required<PriceBreakdown>();
  /** Optional heading above the table. */
  readonly caption = input('Price breakdown');

  protected readonly estimateLabel = ESTIMATE_LABEL;
}
