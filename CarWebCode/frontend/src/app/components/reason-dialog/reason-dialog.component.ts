import { Component, computed, input, output, signal } from '@angular/core';

export const REASON_MIN = 10;
export const REASON_MAX = 500;

/**
 * Asks for a reason or comments (10 to 500 characters) before rejecting, returning or
 * cancelling a trade. The text is sent as plain text; Angular escapes it when shown.
 */
@Component({
  selector: 'app-reason-dialog',
  templateUrl: './reason-dialog.component.html',
})
export class ReasonDialogComponent {
  readonly heading = input.required<string>();
  readonly label = input('Reason');
  readonly confirmText = input('Confirm');
  readonly busy = input(false);

  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly text = signal('');
  protected readonly length = computed(() => this.text().trim().length);
  protected readonly valid = computed(() => this.length() >= REASON_MIN && this.length() <= REASON_MAX);
  protected readonly min = REASON_MIN;
  protected readonly max = REASON_MAX;

  submit(event: Event) {
    event.preventDefault();
    if (!this.valid() || this.busy()) return;
    this.confirmed.emit(this.text().trim());
  }
}
