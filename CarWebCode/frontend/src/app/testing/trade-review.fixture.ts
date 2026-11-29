import { TradeReview } from '../models/trade.model';

/** A trade as GET /trades/:id returns it, for the specs of flow 6. */
export function tradeReview(changes: Partial<TradeReview> = {}): TradeReview {
  return {
    tradeId: 7,
    tradeType: 'Purchase',
    status: 'In progress',
    isActive: true,
    paymentMethod: 'Cash',
    paymentReference: null,
    price: 249_900,
    calculatedPrice: 249_900,
    priceOverride: false,
    managerComments: null,
    rejectionReason: null,
    cancelReason: null,
    tradeDate: '2026-11-28 10:00:00',
    registeredAt: null,
    decidedAt: null,
    employeeId: 2,
    employeeName: 'Ana Torres',
    car: {
      carId: 1, vin: '3TMCZ5AN1LM000001', plates: 'AGS-101-A', brand: 'Toyota', model: 'Corolla', year: 2020,
      mileage: 45_200, color: 'White', status: 'Reserved', inventoryStatus: 'In stock', photos: [],
    },
    appointment: {
      appointmentId: 6, appointmentType: 'Purchase', appointmentDatetime: '2026-11-29 11:00:00', status: 'Completed',
      clientName: 'Elena Ruiz', clientPhone: '4493004004', clientEmail: 'elena.ruiz@example.com',
    },
    priceBreakdown: null,
    documents: [
      { documentType: 'Official ID', status: 'Received' },
      { documentType: 'Proof of address', status: 'Received' },
    ],
    requirements: [
      { requirement: 'inspection', met: true },
      { requirement: 'document:Official ID', met: true },
      { requirement: 'document:Proof of address', met: true },
      { requirement: 'price_breakdown', met: true },
      { requirement: 'vin', met: true },
    ],
    missing: [],
    latestInspection: {
      inspectionId: 3, inspectionDate: '2026-11-29 11:30:00', mechanicalCondition: 'Good', exteriorCondition: 'Good',
      interiorCondition: 'Fair', faults: null, damage: null, observations: null, result: 'Fit for sale',
    },
    contract: null,
    receipt: null,
    ...changes,
  };
}
