import { TestBed } from '@angular/core/testing';
import { ReasonDialogComponent } from './reason-dialog.component';

describe('ReasonDialogComponent', () => {
  function render() {
    const fixture = TestBed.createComponent(ReasonDialogComponent);
    fixture.componentRef.setInput('heading', 'Reject this trade');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (text: string) => {
      const area = el.querySelector<HTMLTextAreaElement>('#reason-text')!;
      area.value = text;
      area.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, el, type, confirm: () => el.querySelector<HTMLButtonElement>('.reason-dialog__confirm')! };
  }

  it('does not let a reason shorter than 10 characters be sent', () => {
    const { fixture, el, type, confirm } = render();
    const sent: string[] = [];
    fixture.componentInstance.confirmed.subscribe((text) => sent.push(text));

    type('too short');
    expect(confirm().disabled).toBe(true);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    // Spaces do not count.
    type('   short    ');
    expect(confirm().disabled).toBe(true);
    expect(sent).toEqual([]);
  });

  it('sends the trimmed reason once it has 10 to 500 characters', () => {
    const { fixture, el, type, confirm } = render();
    const sent: string[] = [];
    fixture.componentInstance.confirmed.subscribe((text) => sent.push(text));

    type('  The ID does not match.  ');
    expect(confirm().disabled).toBe(false);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(sent).toEqual(['The ID does not match.']);

    type('x'.repeat(501));
    expect(confirm().disabled).toBe(true);
  });

  it('closes without sending', () => {
    const { fixture, el } = render();
    let closed = 0;
    fixture.componentInstance.closed.subscribe(() => closed++);
    el.querySelector<HTMLButtonElement>('button[type="button"]')!.click();
    expect(closed).toBe(1);
  });
});
