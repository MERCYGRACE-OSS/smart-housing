import React, { useState, FormEvent } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Footprints,
  Info,
  MapPin,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AutoScheduleConfig,
  CampusLocation,
  PropertyListing,
  User,
  ViewingRequest,
} from '../types';
import {
  calculateDistanceMeters,
  estimateWalkingMinutes,
  formatDistanceLabel,
  formatKes,
  generateUpcomingViewingSlots,
} from '../utils/storage';

interface PropertyDetailModalProps {
  property: PropertyListing | null;
  campus: CampusLocation;
  scheduleConfig?: AutoScheduleConfig;
  existingRequests: ViewingRequest[];
  currentUser: User | null;
  onClose: () => void;
  onShowRouteOnMap: (propertyId: string) => void;
  onOpenAuthForStudent: () => void;
  onSubmitViewingRequest: (req: ViewingRequest) => void;
}

export function PropertyDetailModal({
  property,
  campus,
  scheduleConfig,
  existingRequests,
  currentUser,
  onClose,
  onShowRouteOnMap,
  onOpenAuthForStudent,
  onSubmitViewingRequest,
}: PropertyDetailModalProps) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState(currentUser?.phone ?? '');
  const [noteInput, setNoteInput] = useState('');
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  if (!property) return null;

  const straightMeters = calculateDistanceMeters(
    property.lat,
    property.lng,
    campus.lat,
    campus.lng
  );
  const walkMins = estimateWalkingMinutes(straightMeters);

  const generatedSlots = generateUpcomingViewingSlots(
    scheduleConfig,
    existingRequests,
    property.landlordId
  );

  // Group slots by dateLabel cleanly using Record
  const slotsByDate: Record<string, typeof generatedSlots> = {};
  for (const slot of generatedSlots) {
    if (!slotsByDate[slot.dateLabel]) {
      slotsByDate[slot.dateLabel] = [];
    }
    slotsByDate[slot.dateLabel].push(slot);
  }
  const dateGroups = Object.entries(slotsByDate).slice(0, 5);

  const handleBookSlot = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!currentUser || currentUser.role !== 'student') {
      onOpenAuthForStudent();
      return;
    }

    const chosenSlot = generatedSlots.find((s) => s.slotKey === selectedSlotKey);
    if (!chosenSlot) {
      setFormError('Please select an available viewing date and time slot.');
      return;
    }
    if (chosenSlot.isBlocked || chosenSlot.bookedCount >= chosenSlot.maxCapacity) {
      setFormError('This slot is no longer available. Please pick another time.');
      return;
    }

    const duplicate = existingRequests.some(
      (r) =>
        r.studentId === currentUser.id &&
        r.propertyId === property.id &&
        r.slotKey === chosenSlot.slotKey &&
        r.status !== 'Cancelled'
    );
    if (duplicate) {
      setFormError('You already have a viewing request for this exact slot.');
      return;
    }

    const finalPhone = phoneInput.trim() || currentUser.phone;
    if (!finalPhone) {
      setFormError('Please provide a phone number so the landlord can reach you.');
      return;
    }

    const newRequest: ViewingRequest = {
      id: `req-${Date.now()}`,
      propertyId: property.id,
      propertyTitle: property.title,
      landlordId: property.landlordId,
      studentId: currentUser.id,
      studentName: currentUser.name,
      studentPhone: finalPhone,
      studentEmail: currentUser.email,
      slotKey: chosenSlot.slotKey,
      dateISO: chosenSlot.dateISO,
      dateLabel: chosenSlot.dateLabel,
      time: chosenSlot.time,
      note: noteInput.trim(),
      status: scheduleConfig?.autoConfirm ? 'Confirmed' : 'Pending',
      createdAt: new Date().toISOString(),
    };

    onSubmitViewingRequest(newRequest);
    setSubmittedNotice(
      scheduleConfig?.autoConfirm
        ? `Confirmed! Your viewing on ${chosenSlot.dateLabel} at ${chosenSlot.time} is automatically scheduled.`
        : `Request sent! Waiting for ${property.landlordName} to confirm ${chosenSlot.dateLabel} at ${chosenSlot.time}.`
    );
    setSelectedSlotKey('');
    setNoteInput('');
  };

  const photos = property.photos.length > 0 ? property.photos : [];
  const mainPhoto = photos[activePhotoIndex] ?? photos[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="property-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xl w-full max-w-4xl my-auto overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {property.roomType} · {property.neighborhood} · {property.availability}
              {property.unitsLeft > 0 ? ` (${property.unitsLeft} units left)` : ''}
            </p>
            <h2
              id="property-detail-title"
              className="font-display text-xl font-bold text-slate-900 mt-0.5"
            >
              {property.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close property details"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[82vh] overflow-y-auto">
          {/* Left: Photos + Details */}
          <div className="lg:col-span-7 p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-slate-200">
            <div className="aspect-4/3 bg-slate-100 rounded-md overflow-hidden border border-slate-200">
              {mainPhoto ? (
                <img
                  src={mainPhoto}
                  alt={property.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm text-slate-500">
                  No property photo provided
                </div>
              )}
            </div>

            {photos.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto">
                {photos.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    className={`w-20 h-14 rounded-sm overflow-hidden border-2 shrink-0 cursor-pointer ${
                      idx === activePhotoIndex ? 'border-emerald-700' : 'border-slate-200'
                    }`}
                  >
                    <img
                      src={src}
                      alt={`${property.title} view ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {formatKes(property.monthlyRentKes)}
                  <span className="text-sm font-normal text-slate-500"> / month</span>
                </p>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Refundable deposit: {formatKes(property.depositKes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onShowRouteOnMap(property.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Footprints className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">
                  ~{walkMins} min walk ({formatDistanceLabel(straightMeters)}) — View Route
                </span>
              </button>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Property Overview</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{property.description}</p>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>{property.landmarkNote}</span>
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Available Amenities</h3>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-700">
                {property.amenities.map((amenity) => (
                  <div key={amenity} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{amenity}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Verified Landlord: {property.landlordName}</span>
              </span>
              <span className="flex items-center gap-1.5 font-mono tabular-nums">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{property.landlordPhone}</span>
              </span>
            </div>
          </div>

          {/* Right: Viewing Slot Scheduler */}
          <div className="lg:col-span-5 p-6 bg-slate-50/70 space-y-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-emerald-700 shrink-0" />
              <h3 className="font-display text-base font-bold text-slate-900">
                Request a Viewing Slot
              </h3>
            </div>

            <div className="p-3 bg-white border border-slate-200 rounded-md flex items-start gap-2 text-xs text-slate-600">
              <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                House viewings are free. <strong>Rent payments are not supported on this website</strong> — settle rent directly with the landlord after inspecting the house.
              </span>
            </div>

            {property.availability === 'Occupied' ? (
              <div className="p-4 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
                This residence is currently marked <strong>Occupied</strong>. Check nearby available listings on the map.
              </div>
            ) : !scheduleConfig?.enabled || dateGroups.length === 0 ? (
              <div className="p-4 bg-white border border-slate-200 rounded-md text-xs text-slate-600">
                The landlord has not opened automated viewing slots yet. Contact them directly at{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {property.landlordPhone}
                </span>
                .
              </div>
            ) : (
              <form onSubmit={handleBookSlot} className="space-y-4">
                <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                  {dateGroups.map(([dateLabel, daySlots]) => (
                    <div key={dateLabel} className="space-y-1.5">
                      <p className="text-xs font-semibold text-slate-700">{dateLabel}</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {daySlots.map((slot) => {
                          const isFull =
                            slot.isBlocked || slot.bookedCount >= slot.maxCapacity;
                          const isChosen = selectedSlotKey === slot.slotKey;
                          return (
                            <button
                              key={slot.slotKey}
                              type="button"
                              disabled={isFull}
                              onClick={() => {
                                setSelectedSlotKey(slot.slotKey);
                                setFormError(null);
                                setSubmittedNotice(null);
                              }}
                              className={`py-2 px-2 text-xs font-mono rounded-sm border transition-colors tabular-nums ${
                                isFull
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                                  : isChosen
                                    ? 'bg-emerald-700 text-white border-emerald-800 font-semibold cursor-pointer'
                                    : 'bg-white text-slate-800 border-slate-300 hover:border-emerald-700 cursor-pointer'
                              }`}
                            >
                              {slot.time}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {currentUser?.role === 'student' ? (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Your Contact Phone
                      </label>
                      <input
                        type="tel"
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="+254 712 340 891"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Short Note to Landlord (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="e.g. Confirming ground-floor unit availability"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-600">
                    Sign in as a <strong>Student</strong> to reserve your selected viewing slot.
                  </p>
                )}

                {formError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-md">
                    {formError}
                  </p>
                )}

                {submittedNotice && (
                  <p className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 p-2.5 rounded-md">
                    {submittedNotice}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
                >
                  {currentUser?.role === 'student'
                    ? scheduleConfig.autoConfirm
                      ? 'Confirm Viewing Slot'
                      : 'Request Viewing Slot'
                    : 'Sign In as Student to Book'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
