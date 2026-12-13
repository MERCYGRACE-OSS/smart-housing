import {
  INITIAL_LISTINGS,
  INITIAL_SCHEDULES,
  INITIAL_USERS,
  INITIAL_VIEWING_REQUESTS,
  LANDLORD_REGISTRATION_FEE_KES,
} from '../data/seedData';
import {
  AutoScheduleConfig,
  GeneratedSlot,
  PropertyListing,
  User,
  ViewingRequest,
} from '../types';

const STORAGE_KEY = 'taitastay_ttu_state_v1';

export interface AppPersistedState {
  users: User[];
  listings: PropertyListing[];
  schedules: Record<string, AutoScheduleConfig>;
  viewingRequests: ViewingRequest[];
  currentUserId: string | null;
}

export function loadPersistedState(): AppPersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppPersistedState>;
      if (
        Array.isArray(parsed.users) &&
        Array.isArray(parsed.listings) &&
        parsed.schedules &&
        Array.isArray(parsed.viewingRequests)
      ) {
        const normalizedUsers = parsed.users.map((u) =>
          u.role === 'landlord' && u.registrationFeeAmount === 1500
            ? { ...u, registrationFeeAmount: LANDLORD_REGISTRATION_FEE_KES }
            : u
        );
        return {
          users: normalizedUsers,
          listings: parsed.listings,
          schedules: parsed.schedules,
          viewingRequests: parsed.viewingRequests,
          currentUserId: parsed.currentUserId ?? null,
        };
      }
    }
  } catch {
    // Fallback to seed state if localStorage is unavailable or malformed
  }
  return {
    users: INITIAL_USERS,
    listings: INITIAL_LISTINGS,
    schedules: INITIAL_SCHEDULES,
    viewingRequests: INITIAL_VIEWING_REQUESTS,
    currentUserId: null,
  };
}

export function savePersistedState(state: AppPersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function createDefaultScheduleConfig(landlordId: string): AutoScheduleConfig {
  return {
    landlordId,
    enabled: true,
    activeDays: [1, 2, 3, 4, 5, 6],
    startHour: '09:00',
    endHour: '16:00',
    slotDurationMinutes: 60,
    maxStudentsPerSlot: 2,
    autoConfirm: false,
    blockedSlotKeys: [],
  };
}

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatMinutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Generates automatic upcoming 7-day viewing slots from a landlord's schedule configuration.
 */
export function generateUpcomingViewingSlots(
  config: AutoScheduleConfig | undefined,
  existingRequests: ViewingRequest[],
  landlordId: string
): GeneratedSlot[] {
  if (!config || !config.enabled || config.activeDays.length === 0) {
    return [];
  }

  const startMin = parseTimeToMinutes(config.startHour);
  const endMin = parseTimeToMinutes(config.endHour);
  if (endMin <= startMin) return [];

  const slots: GeneratedSlot[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const activeBookings = existingRequests.filter(
    (r) => r.landlordId === landlordId && r.status !== 'Cancelled'
  );

  for (let offset = 1; offset <= 7; offset++) {
    const day = new Date(today);
    day.setDate(today.getDate() + offset);
    const weekday = day.getDay();

    if (!config.activeDays.includes(weekday)) continue;

    const yyyy = day.getFullYear();
    const mm = String(day.getMonth() + 1).padStart(2, '0');
    const dd = String(day.getDate()).padStart(2, '0');
    const dateISO = `${yyyy}-${mm}-${dd}`;
    const dateLabel = day.toLocaleDateString('en-KE', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    for (let cursor = startMin; cursor + config.slotDurationMinutes <= endMin; cursor += config.slotDurationMinutes) {
      const time = formatMinutesToHHMM(cursor);
      const slotKey = `${dateISO}_${time}`;
      const isBlocked = config.blockedSlotKeys.includes(slotKey);
      const bookedCount = activeBookings.filter((r) => r.slotKey === slotKey).length;

      slots.push({
        slotKey,
        dateISO,
        dateLabel,
        time,
        isBlocked,
        bookedCount,
        maxCapacity: config.maxStudentsPerSlot,
      });
    }
  }

  return slots;
}

/**
 * Haversine distance in meters between two lat/lng coordinates.
 */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Estimates walking minutes (~78 m/min average campus walk speed, +15% road factor).
 */
export function estimateWalkingMinutes(straightMeters: number): number {
  const roadAdjustedMeters = straightMeters * 1.18;
  return Math.max(2, Math.round(roadAdjustedMeters / 78));
}

export function formatDistanceLabel(meters: number): string {
  if (meters < 1000) {
    return `${meters} m`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatKes(amount: number): string {
  return `KES ${amount.toLocaleString('en-KE')}`;
}
