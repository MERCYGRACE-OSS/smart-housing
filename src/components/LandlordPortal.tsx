import React, { useState, FormEvent, ChangeEvent } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  ImagePlus,
  Plus,
  Trash2,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  ALL_AMENITIES,
  LANDLORD_REGISTRATION_FEE_KES,
  SAMPLE_PROPERTY_IMAGES,
} from '../data/seedData';
import {
  AutoScheduleConfig,
  AvailabilityStatus,
  CampusLocation,
  PropertyListing,
  RoomType,
  User,
  ViewingRequest,
  ViewingRequestStatus,
} from '../types';
import {
  createDefaultScheduleConfig,
  formatKes,
  generateUpcomingViewingSlots,
} from '../utils/storage';
import { CampusMap } from './CampusMap';

export type LandlordSection = 'properties' | 'scheduler' | 'requests';

interface LandlordPortalProps {
  currentUser: User | null;
  campus: CampusLocation;
  listings: PropertyListing[];
  scheduleConfig?: AutoScheduleConfig;
  viewingRequests: ViewingRequest[];
  activeTab?: LandlordSection;
  onTabChange?: (tab: LandlordSection) => void;
  onOpenAuthLandlord: () => void;
  onSaveProperty: (property: PropertyListing) => void;
  onUpdateAvailability: (propertyId: string, availability: AvailabilityStatus, unitsLeft: number) => void;
  onDeleteProperty: (propertyId: string) => void;
  onSaveScheduleConfig: (config: AutoScheduleConfig) => void;
  onUpdateViewingStatus: (requestId: string, status: ViewingRequestStatus) => void;
}

const WEEKDAYS = [
  { num: 1, label: 'Mon' },
  { num: 2, label: 'Tue' },
  { num: 3, label: 'Wed' },
  { num: 4, label: 'Thu' },
  { num: 5, label: 'Fri' },
  { num: 6, label: 'Sat' },
  { num: 0, label: 'Sun' },
];

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 800;
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function LandlordPortal({
  currentUser,
  campus,
  listings,
  scheduleConfig,
  viewingRequests,
  activeTab: controlledTab,
  onTabChange,
  onOpenAuthLandlord,
  onSaveProperty,
  onUpdateAvailability,
  onDeleteProperty,
  onSaveScheduleConfig,
  onUpdateViewingStatus,
}: LandlordPortalProps) {
  const [internalTab, setInternalTab] = useState<LandlordSection>('properties');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: LandlordSection) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };
  const [showPropertyForm, setShowPropertyForm] = useState(false);

  // Property creation / edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [neighborhood, setNeighborhood] = useState('Campus Gate / Mwatate Rd');
  const [landmarkNote, setLandmarkNote] = useState('');
  const [description, setDescription] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('Bedsitter');
  const [monthlyRentKes, setMonthlyRentKes] = useState<number>(5000);
  const [depositKes, setDepositKes] = useState<number>(5000);
  const [availability, setAvailability] = useState<AvailabilityStatus>('Available');
  const [unitsLeft, setUnitsLeft] = useState<number>(3);
  const [amenities, setAmenities] = useState<string[]>([
    '24/7 Borehole Water',
    'Perimeter Wall & Gate',
    'Pre-paid Electricity Token',
  ]);
  const [photos, setPhotos] = useState<string[]>([SAMPLE_PROPERTY_IMAGES[0].url]);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number }>({
    lat: Number((campus.lat + 0.0025).toFixed(6)),
    lng: Number((campus.lng + 0.0028).toFixed(6)),
  });
  const [formNotice, setFormNotice] = useState<string | null>(null);

  if (!currentUser || currentUser.role !== 'landlord') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-5">
          <div className="flex items-center gap-3">
            <Building2 className="w-7 h-7 text-emerald-700 shrink-0" />
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Landlord Advertising & Viewing Portal
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                List verified student rentals near Taita Taveta University and automate student house viewings.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs text-slate-600">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
              <p className="font-semibold text-slate-900">1. Register at {formatKes(LANDLORD_REGISTRATION_FEE_KES)}</p>
              <p>One-time verification fee and National ID / permit check.</p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
              <p className="font-semibold text-slate-900">2. Admin Approval</p>
              <p>Housing admin reviews your payment code and approves your account.</p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md space-y-1">
              <p className="font-semibold text-slate-900">3. Publish & Auto-Schedule</p>
              <p>Post photos, pricing, amenities, and set automated viewing hours.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAuthLandlord}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer"
          >
            Sign In or Register as Landlord
          </button>
        </div>
      </div>
    );
  }

  // Pending or Rejected Landlord Gates
  if (currentUser.approvalStatus === 'pending') {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-amber-800">
            <Clock className="w-6 h-6 shrink-0" />
            <h1 className="font-display text-xl font-bold text-slate-900">
              Landlord Registration Pending Admin Approval
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Thank you, <strong>{currentUser.name}</strong> ({currentUser.businessName}). Your registration fee of{' '}
            <strong className="font-mono tabular-nums">
              {formatKes(currentUser.registrationFeeAmount ?? LANDLORD_REGISTRATION_FEE_KES)}
            </strong>{' '}
            (Reference:{' '}
            <span className="font-mono font-semibold text-slate-900">
              {currentUser.registrationPaymentRef}
            </span>
            ) has been received and is awaiting Admin verification.
          </p>
          <p className="text-xs text-slate-500">
            Once an Admin approves your account on the Admin Console, you will immediately unlock property publishing and the automated viewing scheduler.
          </p>
        </div>
      </div>
    );
  }

  if (currentUser.approvalStatus === 'rejected') {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-red-200 rounded-lg p-8 space-y-3">
          <div className="flex items-center gap-2.5 text-red-700">
            <AlertCircle className="w-6 h-6 shrink-0" />
            <h1 className="font-display text-xl font-bold text-slate-900">
              Registration Not Approved
            </h1>
          </div>
          <p className="text-sm text-slate-600">
            Reason: {currentUser.rejectionReason || 'Verification details could not be confirmed.'}
          </p>
        </div>
      </div>
    );
  }

  const myListings = listings.filter((l) => l.landlordId === currentUser.id);
  const myRequests = viewingRequests
    .filter((r) => r.landlordId === currentUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const currentConfig: AutoScheduleConfig =
    scheduleConfig ?? createDefaultScheduleConfig(currentUser.id);
  const previewSlots = generateUpcomingViewingSlots(
    currentConfig,
    viewingRequests,
    currentUser.id
  );

  const openNewForm = () => {
    setEditingId(null);
    setTitle('');
    setNeighborhood('Campus Gate / Mwatate Rd');
    setLandmarkNote('');
    setDescription('');
    setRoomType('Bedsitter');
    setMonthlyRentKes(5000);
    setDepositKes(5000);
    setAvailability('Available');
    setUnitsLeft(3);
    setAmenities(['24/7 Borehole Water', 'Perimeter Wall & Gate', 'Pre-paid Electricity Token']);
    setPhotos([SAMPLE_PROPERTY_IMAGES[0].url]);
    setPickedCoords({
      lat: Number((campus.lat + 0.0025).toFixed(6)),
      lng: Number((campus.lng + 0.0028).toFixed(6)),
    });
    setFormNotice(null);
    setShowPropertyForm(true);
  };

  const openEditForm = (item: PropertyListing) => {
    setEditingId(item.id);
    setTitle(item.title);
    setNeighborhood(item.neighborhood);
    setLandmarkNote(item.landmarkNote);
    setDescription(item.description);
    setRoomType(item.roomType);
    setMonthlyRentKes(item.monthlyRentKes);
    setDepositKes(item.depositKes);
    setAvailability(item.availability);
    setUnitsLeft(item.unitsLeft);
    setAmenities(item.amenities);
    setPhotos(item.photos);
    setPickedCoords({ lat: item.lat, lng: item.lng });
    setFormNotice(null);
    setShowPropertyForm(true);
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const uploaded: string[] = [];
    for (let i = 0; i < Math.min(files.length, 4); i++) {
      try {
        const dataUrl = await resizeImageFileToDataUrl(files[i]);
        uploaded.push(dataUrl);
      } catch {
        // Skip unreadable file
      }
    }
    if (uploaded.length > 0) {
      setPhotos((prev) => [...prev, ...uploaded].slice(0, 6));
    }
    e.target.value = '';
  };

  const toggleAmenity = (amenity: string) => {
    setAmenities((prev) =>
      prev.includes(amenity) ? prev.filter((a) => a !== amenity) : [...prev, amenity]
    );
  };

  const handleSavePropertySubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setFormNotice('Please enter a property title and short description.');
      return;
    }
    if (photos.length === 0) {
      setFormNotice('Please include at least one property photo.');
      return;
    }

    const record: PropertyListing = {
      id: editingId ?? `prop-${Date.now()}`,
      landlordId: currentUser.id,
      landlordName: currentUser.businessName || currentUser.name,
      landlordPhone: currentUser.phone,
      title: title.trim(),
      neighborhood: neighborhood.trim(),
      landmarkNote: landmarkNote.trim() || `Near ${neighborhood}`,
      description: description.trim(),
      roomType,
      monthlyRentKes: Number(monthlyRentKes),
      depositKes: Number(depositKes),
      availability,
      unitsLeft: availability === 'Occupied' ? 0 : Math.max(1, Number(unitsLeft)),
      amenities,
      photos,
      lat: pickedCoords.lat,
      lng: pickedCoords.lng,
      createdAt: new Date().toISOString(),
    };

    onSaveProperty(record);
    setShowPropertyForm(false);
  };

  const toggleScheduleDay = (dayNum: number) => {
    const exists = currentConfig.activeDays.includes(dayNum);
    const nextDays = exists
      ? currentConfig.activeDays.filter((d) => d !== dayNum)
      : [...currentConfig.activeDays, dayNum];
    onSaveScheduleConfig({ ...currentConfig, activeDays: nextDays });
  };

  const toggleBlockSlot = (slotKey: string) => {
    const blocked = currentConfig.blockedSlotKeys.includes(slotKey);
    const nextBlocked = blocked
      ? currentConfig.blockedSlotKeys.filter((k) => k !== slotKey)
      : [...currentConfig.blockedSlotKeys, slotKey];
    onSaveScheduleConfig({ ...currentConfig, blockedSlotKeys: nextBlocked });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header Summary */}
      <div className="bg-[#0B2820] text-white border border-emerald-950 rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div>
          <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Verified Landlord · M-Pesa Fee Paid ({currentUser.registrationPaymentRef})</span>
          </p>
          <h1 className="font-display text-2xl font-bold text-white mt-1">
            {currentUser.businessName || currentUser.name}
          </h1>
          <p className="text-xs text-emerald-100/85 mt-0.5">
            Advertise rentals, update availability, and configure automated house viewing slots.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md transition-colors cursor-pointer whitespace-nowrap self-start md:self-auto"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Advertise New House</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('properties')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'properties'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          My Houses ({myListings.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('scheduler')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'scheduler'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Auto-Schedule Viewing Panel
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'requests'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Viewing Requests ({myRequests.length})
        </button>
      </div>

      {/* Tab 1: My Properties */}
      {activeTab === 'properties' && (
        <div className="space-y-4">
          {myListings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3">
              <p className="font-display text-lg font-bold text-slate-900">
                No properties listed yet
              </p>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Publish your first student rental with photos, monthly rent in KES, amenities, and exact map location near TTU.
              </p>
              <button
                type="button"
                onClick={openNewForm}
                className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
              >
                Advertise Your First House
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {myListings.map((item) => (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-4/3 bg-slate-100">
                      {item.photos[0] && (
                        <img
                          src={item.photos[0]}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="p-4 space-y-2">
                      <p className="text-xs text-slate-500">
                        {item.roomType} · {item.neighborhood}
                      </p>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="font-mono text-base font-bold text-emerald-800 tabular-nums">
                        {formatKes(item.monthlyRentKes)} / month
                      </p>

                      {/* Availability quick control */}
                      <div className="pt-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Availability Status
                        </label>
                        <select
                          value={item.availability}
                          onChange={(e) => {
                            const nextStatus = e.target.value as AvailabilityStatus;
                            onUpdateAvailability(
                              item.id,
                              nextStatus,
                              nextStatus === 'Occupied' ? 0 : Math.max(1, item.unitsLeft || 2)
                            );
                          }}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        >
                          <option value="Available">Available</option>
                          <option value="Limited Units">Limited Units</option>
                          <option value="Occupied">Occupied</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      Edit Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProperty(item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Automatic Viewing Scheduling Panel */}
      {activeTab === 'scheduler' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-emerald-700" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Automatic Schedule Rules
                </h2>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentConfig.enabled}
                  onChange={(e) =>
                    onSaveScheduleConfig({ ...currentConfig, enabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
                <span>Active</span>
              </label>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Define your weekly viewing window once. TaitaStay automatically generates open 7-day viewing slots across all your available properties and prevents overbooking.
            </p>

            {/* Active Days */}
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-2">
                Viewing Days
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day) => {
                  const active = currentConfig.activeDays.includes(day.num);
                  return (
                    <button
                      key={day.num}
                      type="button"
                      onClick={() => toggleScheduleDay(day.num)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-sm border transition-colors cursor-pointer ${
                        active
                          ? 'bg-emerald-700 text-white border-emerald-800'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hours */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opening Hour
                </label>
                <select
                  value={currentConfig.startHour}
                  onChange={(e) =>
                    onSaveScheduleConfig({ ...currentConfig, startHour: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md bg-white"
                >
                  {['08:00', '09:00', '10:00', '11:00', '12:00'].map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Closing Hour
                </label>
                <select
                  value={currentConfig.endHour}
                  onChange={(e) =>
                    onSaveScheduleConfig({ ...currentConfig, endHour: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md bg-white"
                >
                  {['13:00', '14:00', '15:00', '16:00', '17:00', '18:00'].map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Slot Duration & Capacity */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Slot Duration
                </label>
                <select
                  value={currentConfig.slotDurationMinutes}
                  onChange={(e) =>
                    onSaveScheduleConfig({
                      ...currentConfig,
                      slotDurationMinutes: Number(e.target.value) as 30 | 45 | 60,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value={30}>30 minutes</option>
                  <option value={45}>45 minutes</option>
                  <option value={60}>60 minutes</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Students per Slot
                </label>
                <select
                  value={currentConfig.maxStudentsPerSlot}
                  onChange={(e) =>
                    onSaveScheduleConfig({
                      ...currentConfig,
                      maxStudentsPerSlot: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value={1}>1 student</option>
                  <option value={2}>2 students</option>
                  <option value={3}>3 students</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={currentConfig.autoConfirm}
                onChange={(e) =>
                  onSaveScheduleConfig({ ...currentConfig, autoConfirm: e.target.checked })
                }
                className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>
                <strong>Auto-confirm student viewing requests</strong> immediately without manual approval (recommended if your caretaker is always on-site).
              </span>
            </label>
          </div>

          {/* Right: Live Auto-Generated Slots Preview */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Generated 7-Day Viewing Slots ({previewSlots.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Click any slot below to block or unblock that specific time.
                </p>
              </div>
            </div>

            {!currentConfig.enabled || previewSlots.length === 0 ? (
              <p className="text-sm text-slate-600 py-6">
                Enable automatic scheduling and select at least one day to generate viewing slots.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[440px] overflow-y-auto pr-1">
                {previewSlots.map((slot) => (
                  <button
                    key={slot.slotKey}
                    type="button"
                    onClick={() => toggleBlockSlot(slot.slotKey)}
                    className={`p-2.5 text-left rounded-md border text-xs transition-colors cursor-pointer ${
                      slot.isBlocked
                        ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                        : slot.bookedCount > 0
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-700'
                    }`}
                  >
                    <p className="font-semibold truncate">{slot.dateLabel}</p>
                    <p className="font-mono font-bold tabular-nums mt-0.5">{slot.time}</p>
                    <p className="text-[11px] mt-1 tabular-nums">
                      {slot.isBlocked
                        ? 'Blocked'
                        : `${slot.bookedCount}/${slot.maxCapacity} booked`}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Viewing Requests */}
      {activeTab === 'requests' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {myRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600">
              No student viewing requests yet. Students can request slots from your property cards.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Property</th>
                    <th className="py-3 px-4">Scheduled Slot</th>
                    <th className="py-3 px-4">Note</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {myRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{req.studentName}</p>
                        <p className="text-xs font-mono text-slate-500 tabular-nums">
                          {req.studentPhone}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-800">{req.propertyTitle}</td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700">
                        {req.dateLabel} · {req.time}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                        {req.note || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            req.status === 'Confirmed'
                              ? 'text-emerald-700'
                              : req.status === 'Completed'
                                ? 'text-emerald-800'
                                : req.status === 'Cancelled'
                                  ? 'text-slate-400'
                                  : 'text-amber-700'
                          }
                        >
                          {req.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {req.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => onUpdateViewingStatus(req.id, 'Confirmed')}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-sm cursor-pointer"
                            >
                              Confirm
                            </button>
                          )}
                          {req.status === 'Confirmed' && (
                            <button
                              type="button"
                              onClick={() => onUpdateViewingStatus(req.id, 'Completed')}
                              className="px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-sm cursor-pointer"
                            >
                              Mark Viewed
                            </button>
                          )}
                          {req.status !== 'Cancelled' && req.status !== 'Completed' && (
                            <button
                              type="button"
                              onClick={() => onUpdateViewingStatus(req.id, 'Cancelled')}
                              className="px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-sm cursor-pointer"
                            >
                              Decline
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Property Modal */}
      {showPropertyForm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-3xl my-auto overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'Edit Rental Property' : 'Advertise New Rental Property'}
              </h2>
              <button
                type="button"
                onClick={() => setShowPropertyForm(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSavePropertySubmit}
              className="p-6 space-y-5 max-h-[82vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Property / Block Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Taita Ridge Bedsitters — Wing B"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Neighborhood / Area
                  </label>
                  <input
                    type="text"
                    required
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="e.g. Ngerenyi / Mwatate Rd"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Room Type
                  </label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as RoomType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Bedsitter">Bedsitter</option>
                    <option value="Single Room">Single Room</option>
                    <option value="1-Bedroom">1-Bedroom</option>
                    <option value="Shared Hostel">Shared Hostel</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Monthly Rent (KES)
                  </label>
                  <input
                    type="number"
                    min={1500}
                    max={50000}
                    required
                    value={monthlyRentKes}
                    onChange={(e) => setMonthlyRentKes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Deposit (KES)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    required
                    value={depositKes}
                    onChange={(e) => setDepositKes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Availability
                  </label>
                  <select
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Available">Available</option>
                    <option value="Limited Units">Limited Units</option>
                    <option value="Occupied">Occupied</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Walking Landmark Note
                  </label>
                  <input
                    type="text"
                    value={landmarkNote}
                    onChange={(e) => setLandmarkNote(e.target.value)}
                    placeholder="e.g. 500m from TTU Main Gate past the Stage"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Units Available
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={availability === 'Occupied' ? 0 : unitsLeft}
                    disabled={availability === 'Occupied'}
                    onChange={(e) => setUnitsLeft(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe room layout, water reliability, security, and house rules..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              {/* Amenities */}
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-2">
                  Available Amenities
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {ALL_AMENITIES.map((amenity) => (
                    <label key={amenity} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={amenities.includes(amenity)}
                        onChange={() => toggleAmenity(amenity)}
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                      />
                      <span>{amenity}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Photos */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    Property Photos ({photos.length}/6)
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer">
                    <ImagePlus className="w-4 h-4" />
                    <span>Upload Photos</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-2">
                  {photos.map((src, idx) => (
                    <div
                      key={`${idx}-${src.slice(0, 24)}`}
                      className="relative w-24 h-18 rounded-sm overflow-hidden border border-slate-200"
                    >
                      <img
                        src={src}
                        alt={`Upload ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 p-0.5 bg-slate-900/75 text-white rounded-xs cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">Or attach sample room photos:</span>
                  {SAMPLE_PROPERTY_IMAGES.map((sample) => (
                    <button
                      key={sample.url}
                      type="button"
                      onClick={() =>
                        setPhotos((prev) =>
                          prev.includes(sample.url) ? prev : [...prev, sample.url].slice(0, 6)
                        )
                      }
                      className="px-2 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-sm cursor-pointer"
                    >
                      + {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pin location on campus map */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">
                    House Location Relative to TTU Campus
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {pickedCoords.lat.toFixed(5)}, {pickedCoords.lng.toFixed(5)}
                  </span>
                </div>
                <CampusMap
                  listings={[]}
                  campus={campus}
                  selectedPropertyId={null}
                  onSelectProperty={() => {}}
                  routePropertyId={null}
                  onRequestRoute={() => {}}
                  pickMode={true}
                  pickedCoords={pickedCoords}
                  onPickCoords={setPickedCoords}
                  heightClass="h-[260px]"
                />
              </div>

              {formNotice && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-md">
                  {formNotice}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowPropertyForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                >
                  {editingId ? 'Save Changes' : 'Publish House Listing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
