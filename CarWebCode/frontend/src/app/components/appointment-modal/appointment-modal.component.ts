
import { PHONE_PATTERN } from '../../models/appointment.model';
import { Component, input, output } from '@angular/core';
import { dateToInput, isBusinessHours } from '../../utils/datetime';
import {
  FormBuilder,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

@Component({
  selector: 'app-appointment-modal',
  imports: [ReactiveFormsModule],
  templateUrl: './appointment-modal.component.html',
})
export class AppointmentModalComponent {

  private readonly fb = new FormBuilder();

  // Earliest and latest date and time allowed for an appointment (the next 30 days).
  readonly minDateTime = dateToInput(new Date());
  readonly maxDateTime = dateToInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));

  // Selected vehicle information.
  readonly car = input.required<{
    id: number;
    brand: string;
    model: string;
    year: number;
  }>();

  // Indicates whether the appointment is being submitted.
  readonly isSubmitting = input(false);

  // Event emitted when the modal is closed.
  readonly closed = output<void>();

  // Event emitted when the appointment form is submitted.
  readonly submitted = output<{
    clientName: string;
    clientPhone: string;
    clientEmail: string;
    appointmentType: 'Viewing' | 'Test drive' | 'Purchase';
    appointmentDatetime: string;
  }>();

  // Appointment form and field validations.
  readonly appointmentForm = this.fb.group({
    clientName: ['', [
      Validators.required,
      Validators.maxLength(100)
    ]],

    clientPhone: ['', [
      Validators.required,
      Validators.pattern(PHONE_PATTERN)
    ]],

    clientEmail: ['', [
      Validators.required,
      Validators.email,
      Validators.maxLength(255)
    ]],

    appointmentType: ['Viewing' as 'Viewing' | 'Test drive' | 'Purchase', [
      Validators.required
    ]],

    appointmentDatetime: ['', [
      Validators.required
    ]]
  });

  closeModal(): void {
    this.closed.emit();
  }
  submitAppointment(): void {
    if (this.appointmentForm.invalid) {
      this.appointmentForm.markAllAsTouched();
      return;
    }
    const selectedDate = this.appointmentForm.controls.appointmentDatetime.value;

  if (selectedDate) {
    const appointmentDate = new Date(selectedDate);
    const now = new Date();
    const maxDate = new Date(this.maxDateTime);

  if (appointmentDate <= now) {
    this.appointmentForm.controls.appointmentDatetime.setErrors({
      pastDate: true
    });
    return;
  }

  if (appointmentDate > maxDate) {
    this.appointmentForm.controls.appointmentDatetime.setErrors({
      maxDate: true
    });
    return;
  }

  if (!isBusinessHours(appointmentDate)) {
    this.appointmentForm.controls.appointmentDatetime.setErrors({
      businessHours: true
    });
    return;
  }
}
    const data = this.appointmentForm.getRawValue();

    this.submitted.emit({
      clientName: data.clientName!,
      clientPhone: data.clientPhone!,
      clientEmail: data.clientEmail!,
      appointmentType: data.appointmentType!,
      appointmentDatetime: data.appointmentDatetime!
    });
  }
}
