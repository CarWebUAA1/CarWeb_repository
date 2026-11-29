import { TestBed } from '@angular/core/testing';
import { RequirementCheck } from '../../models/trade.model';
import { RequirementsChecklistComponent } from './requirements-checklist.component';

describe('RequirementsChecklistComponent', () => {
  function render(requirements: RequirementCheck[]) {
    const fixture = TestBed.createComponent(RequirementsChecklistComponent);
    fixture.componentRef.setInput('requirements', requirements);
    fixture.detectChanges();
    return { component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('marks each requirement with ✓ or ✗ and lists what is missing', () => {
    const { component, el } = render([
      { requirement: 'inspection', met: false },
      { requirement: 'document:Proof of address', met: false },
      { requirement: 'vin', met: true },
    ]);
    const marks = Array.from(el.querySelectorAll('.checklist__mark')).map((m) => m.textContent?.trim());
    expect(marks).toEqual(['✗', '✗', '✓']);
    expect(el.querySelector('.checklist__missing')?.textContent).toContain('Missing: Inspection, Proof of address.');
    expect(component.isComplete()).toBe(false);
  });

  it('is complete when every requirement is met', () => {
    const { component, el } = render([{ requirement: 'inspection', met: true }]);
    expect(component.isComplete()).toBe(true);
    expect(el.querySelector('.checklist__missing')).toBeNull();
  });
});
