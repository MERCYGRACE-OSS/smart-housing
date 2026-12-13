export type UserRole = 'student' | 'landlord' | 'admin';

export type LandlordApprovalStatus = 'pending' | 'approved' | 'rejected';

export type AvailabilityStatus = 'Available' | 'Limited Units' | 'Occupied';

export type RoomType = 'Bedsitter' | 'Single Room' | '1-Bedroom' | 'Shared Hostel';

export type ViewingRequestStatus = 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  phone: string;
  role: UserRole;
  // Student fields
  studentRegNo?: string;
  // Landlord fields
  businessName?: string;
  nationalIdOrPermit?: string;
  registrationFeeAmount?: number;
  registrationPaymentRef?: string;
  approvalStatus?: LandlordApprovalStatus;
  rejectionReason?: string;
  registeredAt: string;
}

export interface PropertyListing {
  id: string;
  landlordId: string;
  landlordName: string;
  landlordPhone: string;
  title: string;
  neighborhood: string;
  landmarkNote: string;
  description: string;
  roomType: RoomType;
  monthlyRentKes: number;
  depositKes: number;
  availability: AvailabilityStatus;
  unitsLeft: number;
  amenities: string[];
  photos: string[];
  lat: number;
  lng: number;
  createdAt: string;
}

export interface AutoScheduleConfig {
  landlordId: string;
  enabled: boolean;
  activeDays: number[]; // 0 = Sun, 1 = Mon ... 6 = Sat
  startHour: string; // "09:00"
  endHour: string; // "17:00"
  slotDurationMinutes: 30 | 45 | 60;
  maxStudentsPerSlot: number;
  autoConfirm: boolean;
  blockedSlotKeys: string[]; // `${dateISO}_${time}` e.g. "2026-12-14_10:00"
}

export interface GeneratedSlot {
  slotKey: string; // `${dateISO}_${time}`
  dateISO: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "Mon, Dec 14"
  time: string; // "09:00"
  isBlocked: boolean;
  bookedCount: number;
  maxCapacity: number;
}

export interface ViewingRequest {
  id: string;
  propertyId: string;
  propertyTitle: string;
  landlordId: string;
  studentId: string;
  studentName: string;
  studentPhone: string;
  studentEmail: string;
  slotKey: string;
  dateISO: string;
  dateLabel: string;
  time: string;
  note: string;
  status: ViewingRequestStatus;
  createdAt: string;
}

export interface CampusLocation {
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  source: 'places_api' | 'fallback';
}
