import { Component, computed, input } from '@angular/core';
import { RequirementCheck, requirementLabel } from '../../models/trade.model';

/**
 * D2 checklist of a trade: what is done (✓) and what is still missing (✗).
 * `isComplete()` tells the page whether the trade can be registered.
 */
@Component({
  selector: 'app-requirements-checklist',
  templateUrl: './requirements-checklist.component.html',
})
export class RequirementsChecklistComponent {
  readonly requirements = input.required<RequirementCheck[]>();

  readonly missing = computed(() => this.requirements().filter((r) => !r.met));
  readonly isComplete = computed(() => this.missing().length === 0);
  readonly missingText = computed(() => this.missing().map((r) => requirementLabel(r.requirement)).join(', '));

  protected readonly label = requirementLabel;
}
