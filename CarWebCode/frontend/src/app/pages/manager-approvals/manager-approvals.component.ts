import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PortalHeaderComponent } from '../../components/portal-header/portal-header.component';
import { SiteFooterComponent } from '../../components/site-footer/site-footer.component';
import { TradeService } from '../../services/trade.service';

/** US-19: the trades waiting for the manager, with the negotiated price flagged. */
@Component({
  selector: 'app-manager-approvals',
  imports: [CurrencyPipe, DatePipe, RouterLink, PortalHeaderComponent, SiteFooterComponent],
  templateUrl: './manager-approvals.component.html',
  host: { class: 'flex min-h-dvh flex-col' },
})
export default class ManagerApprovalsComponent {
  private readonly tradesApi = inject(TradeService);

  protected readonly trades = rxResource({ stream: () => this.tradesApi.list({ status: 'Pending approval' }) });
  protected readonly toDate = (value: string) => value.replace(' ', 'T');
}
