// Test drives (sql/schema.sql: test_drives). Datetimes are "YYYY-MM-DD HH:mm:ss"
// in the dealership's local time (MySQL DATETIME).

export interface NewTestDrive {
  appointmentId: number;
  employeeId: number;
  carId: number;
  scheduleStart: string;
  scheduleEnd: string;
}

export interface TestDrive extends NewTestDrive {
  id: number;
}
