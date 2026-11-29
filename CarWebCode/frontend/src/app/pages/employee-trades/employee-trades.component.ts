import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PortalHeaderComponent } from '../../components/portal-header/portal-header.component';
import { SiteFooterComponent } from '../../components/site-footer/site-footer.component';
import { TRADE_STATUSES } from '../../models/trade.model';
import { TradeService } from '../../services/trade.service';
import { pillClass } from '../../utils/http-error';

/** US-17: the trades of the staff, "In progress" and "Assigned to me" by default. */
@Component({
  selector: 'app-employee-trades',
  imports: [CurrencyPipe, DatePipe, RouterLink, PortalHeaderComponent, SiteFooterComponent],
  templateUrl: './employee-trades.component.html',
  host: { class: 'flex min-h-dvh flex-col' },
})
export default class EmployeeTradesComponent {
  private readonly tradesApi = inject(TradeService);

  protected readonly statuses = TRADE_STATUSES;
  protected readonly status = signal<string>('In progress');
  protected readonly assignedToMe = signal(true);

  protected readonly trades = rxResource({
    params: () => ({ status: this.status(), assignedToMe: this.assignedToMe() }),
    stream: ({ params }) => this.tradesApi.list(params),
  });

  protected readonly pillClass = pillClass;
  protected readonly toDate = (value: string) => value.replace(' ', 'T');
}
