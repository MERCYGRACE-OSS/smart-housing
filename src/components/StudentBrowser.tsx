import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Footprints,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { HERO_IMAGE } from '../data/seedData';
import {
  AutoScheduleConfig,
  CampusLocation,
  PropertyListing,
  RoomType,
  User,
  ViewingRequest,
} from '../types';
import {
  calculateDistanceMeters,
  estimateWalkingMinutes,
  formatDistanceLabel,
  formatKes,
} from '../utils/storage';
import { CampusMap } from './CampusMap';

export type StudentSection = 'browse' | 'map' | 'requests';

interface StudentBrowserProps {
  mode: StudentSection;
  onModeChange: (mode: StudentSection) => void;
  listings: PropertyListing[];
  campus: CampusLocation;
  onCampusResolved: (loc: CampusLocation) => void;
  schedules: Record<string, AutoScheduleConfig>;
  viewingRequests: ViewingRequest[];
  currentUser: User | null;
  onSelectForDetail: (property: PropertyListing) => void;
  onCancelRequest: (requestId: string) => void;
  onOpenAuth: (role?: 'student' | 'landlord' | 'admin') => void;
  selectedPropertyId: string | null;
  onSelectProperty: (id: string | null) => void;
  routePropertyId: string | null;
  onRequestRoute: (id: string | null) => void;
}

const QUICK_AMENITIES = [
  'Wi-Fi Included',
  '24/7 Borehole Water',
  'Perimeter Wall & Gate',
  'Study Desk & Chair',
];

export function StudentBrowser({
  mode,
  onModeChange,
  listings,
  campus,
  onCampusResolved,
  viewingRequests,
  currentUser,
  onSelectForDetail,
  onCancelRequest,
  onOpenAuth,
  selectedPropertyId,
  onSelectProperty: setSelectedPropertyId,
  routePropertyId,
  onRequestRoute: setRoutePropertyId,
}: StudentBrowserProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState<number>(15000);
  const [roomFilter, setRoomFilter] = useState<RoomType | 'All'>('All');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);

  const filteredListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings
      .filter((item) => {
        if (item.monthlyRentKes > maxPrice) return false;
        if (roomFilter !== 'All' && item.roomType !== roomFilter) return false;
        if (availableOnly && item.availability === 'Occupied') return false;
        if (
          selectedAmenities.length > 0 &&
          !selectedAmenities.every((a) => item.amenities.includes(a))
        ) {
          return false;
        }
        if (q) {
          const haystack =
            `${item.title} ${item.neighborhood} ${item.landmarkNote} ${item.roomType}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Available first, then closest to TTU campus
        if (a.availability === 'Occupied' && b.availability !== 'Occupied') return 1;
        if (b.availability === 'Occupied' && a.availability !== 'Occupied') return -1;
        const distA = calculateDistanceMeters(a.lat, a.lng, campus.lat, campus.lng);
        const distB = calculateDistanceMeters(b.lat, b.lng, campus.lat, campus.lng);
        return distA - distB;
      });
  }, [listings, searchQuery, maxPrice, roomFilter, availableOnly, selectedAmenities, campus]);

  const myStudentRequests = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return [];
    return viewingRequests
      .filter((r) => r.studentId === currentUser.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [viewingRequests, currentUser]);

  const toggleAmenity = (amenity: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(amenity) ? prev.filter((x) => x !== amenity) : [...prev, amenity]
    );
  };

  const resetFilters = () => {
    setSearchQuery('');
    setMaxPrice(15000);
    setRoomFilter('All');
    setAvailableOnly(false);
    setSelectedAmenities([]);
  };

  const availableCount = listings.filter((l) => l.availability !== 'Occupied').length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Hero section (shown on Browse view) */}
      {mode === 'browse' && (
        <section className="bg-[#0B2820] text-white border border-emerald-950 rounded-lg overflow-hidden shadow-sm">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <p className="text-xs font-semibold text-amber-300 tracking-wide">
                  Taita Taveta University · Voi Off-Campus Housing
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight leading-[1.15] text-balance max-w-2xl">
                  Find verified student rentals within walking distance of campus
                </h1>
                <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed max-w-xl">
                  Filter affordable bedsitters, single rooms, and shared hostels around Ngerenyi and Mwatate Road, inspect walking routes to TTU on the map, and book free viewing slots. Rent is paid offline directly to your landlord after viewing.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const el = document.getElementById('rental-filter-bar');
                    el?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="px-5 py-2.5 text-sm font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Explore {availableCount} Available Houses
                </button>
                {currentUser?.role === 'student' ? (
                  <button
                    type="button"
                    onClick={() => onModeChange('requests')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <CalendarClock className="w-4 h-4 text-amber-300" />
                    <span>My Viewing Requests ({myStudentRequests.length})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('student')}
                    className="px-4 py-2.5 text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Student Sign In
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs">
                <div>
                  <p className="font-mono text-base font-bold text-amber-300 tabular-nums">
                    From KES 3,200
                  </p>
                  <p className="text-emerald-100/80 mt-0.5">Monthly student rates</p>
                </div>
                <div>
                  <p className="font-mono text-base font-bold text-white tabular-nums">
                    5–15 min
                  </p>
                  <p className="text-emerald-100/80 mt-0.5">Walk to TTU Main Gate</p>
                </div>
                <div>
                  <p className="font-mono text-base font-bold text-white tabular-nums">
                    No Online Rent
                  </p>
                  <p className="text-emerald-100/80 mt-0.5">Pay landlord after viewing</p>
                </div>
              </div>
            </div>

            <div className="relative lg:col-span-5 min-h-[240px] lg:min-h-0 bg-emerald-950">
              <img
                src={HERO_IMAGE}
                alt="Student housing near Taita Taveta University with Taita Hills in the background"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B2820]/55 via-transparent to-transparent pointer-events-none lg:hidden" />
            </div>
          </div>
        </section>
      )}

      {/* Student's Viewing Requests Panel (Dedicated View) */}
      {mode === 'requests' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900">
                My Scheduled House Viewings
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Track confirmations from verified landlords. Viewings are free and rent is never paid online.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onModeChange('browse')}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer self-start sm:self-auto"
            >
              Browse More Rentals
            </button>
          </div>

          {myStudentRequests.length === 0 ? (
            <div className="py-6 space-y-3">
              <p className="text-sm text-slate-600">
                You have not requested any viewing slots yet. Browse available houses near TTU campus to book a free viewing slot.
              </p>
              <button
                type="button"
                onClick={() => onModeChange('browse')}
                className="px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
              >
                Explore Available Houses
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
              {myStudentRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{req.propertyTitle}</p>
                    <p className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                      {req.dateLabel} at {req.time} · Status:{' '}
                      <span
                        className={
                          req.status === 'Confirmed'
                            ? 'text-emerald-700 font-semibold'
                            : req.status === 'Cancelled'
                              ? 'text-slate-400'
                              : 'text-amber-700 font-semibold'
                        }
                      >
                        {req.status}
                      </span>
                    </p>
                    {req.note && (
                      <p className="text-xs text-slate-500 mt-1">Note: {req.note}</p>
                    )}
                  </div>
                  {req.status !== 'Cancelled' && req.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() => onCancelRequest(req.id)}
                      className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer self-start sm:self-auto"
                    >
                      Cancel Slot
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Price & Attribute Filter Bar */}
      {mode !== 'requests' && (
        <section
          id="rental-filter-bar"
          className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4 shadow-xs"
        >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Search input */}
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Search Area or Residence
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ngerenyi, Mwatate Rd, Mwakingali..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          {/* Max Price Slider */}
          <div className="md:col-span-4">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="price-range" className="font-semibold text-slate-700">
                Max Monthly Rent
              </label>
              <span className="font-mono font-bold text-emerald-800 tabular-nums">
                Up to {formatKes(maxPrice)}
              </span>
            </div>
            <input
              id="price-range"
              type="range"
              min={3000}
              max={15000}
              step={500}
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="w-full accent-emerald-700 cursor-pointer"
            />
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
              <span>KES 3,000</span>
              <span>KES 9,000</span>
              <span>KES 15,000</span>
            </div>
          </div>

          {/* Room Type Dropdown / Buttons */}
          <div className="md:col-span-4">
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Room Category
            </span>
            <div className="flex items-center gap-1 p-1 bg-[#EEF2F0] rounded-md overflow-x-auto">
              {(['All', 'Bedsitter', 'Single Room', '1-Bedroom', 'Shared Hostel'] as const).map(
                (type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setRoomFilter(type)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      roomFilter === type
                        ? 'bg-[#0B2820] text-white shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {type === 'Shared Hostel' ? 'Shared' : type}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* Secondary filter row: Price presets + Amenities + Availability */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium flex items-center gap-1">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Quick Budget:</span>
            </span>
            {[
              { label: 'Under KES 4,000', val: 4000 },
              { label: 'Under KES 6,000', val: 6000 },
              { label: 'Under KES 10,000', val: 10000 },
              { label: 'All Prices', val: 15000 },
            ].map((preset) => (
              <button
                key={preset.val}
                type="button"
                onClick={() => setMaxPrice(preset.val)}
                className={`px-2.5 py-1 rounded-sm border transition-colors cursor-pointer whitespace-nowrap ${
                  maxPrice === preset.val
                    ? 'bg-emerald-700 text-white border-emerald-800 font-semibold'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-700'
                }`}
              >
                {preset.label}
              </button>
            ))}

            <label className="inline-flex items-center gap-1.5 ml-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>Available units only</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {QUICK_AMENITIES.map((amenity) => (
              <label
                key={amenity}
                className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selectedAmenities.includes(amenity)}
                  onChange={() => toggleAmenity(amenity)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                />
                <span>{amenity}</span>
              </label>
            ))}
          </div>
        </div>
        </section>
      )}

      {/* Main Split Workspace: List + Interactive Google Map */}
      {mode === 'map' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                Taita Taveta University Campus Proximity Map
              </h2>
              <p className="text-xs text-slate-500">
                Click any price marker to inspect walking distance to TTU, view amenities, or request a viewing slot ({filteredListings.length} shown).
              </p>
            </div>
            {currentUser?.role === 'student' && (
              <button
                type="button"
                onClick={() => onModeChange('requests')}
                className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                My Viewings ({myStudentRequests.length})
              </button>
            )}
          </div>
          <CampusMap
            listings={filteredListings}
            campus={campus}
            onCampusResolved={onCampusResolved}
            selectedPropertyId={selectedPropertyId}
            onSelectProperty={setSelectedPropertyId}
            routePropertyId={routePropertyId}
            onRequestRoute={setRoutePropertyId}
            onBookProperty={onSelectForDetail}
            heightClass="h-[640px]"
          />
        </section>
      )}

      {mode === 'browse' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Rental Cards */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-700">
                Showing <span className="font-mono font-bold tabular-nums">{filteredListings.length}</span>{' '}
                {filteredListings.length === 1 ? 'rental' : 'rentals'} sorted by campus proximity
              </p>
              {(searchQuery || maxPrice < 15000 || roomFilter !== 'All' || availableOnly || selectedAmenities.length > 0) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>

            {filteredListings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3">
                <p className="font-display text-base font-bold text-slate-900">
                  No houses match your current filters
                </p>
                <p className="text-sm text-slate-600">
                  Try increasing your maximum monthly budget or clearing amenity checkboxes.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                >
                  Show All Rentals
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {filteredListings.map((property) => {
                  const straightMeters = calculateDistanceMeters(
                    property.lat,
                    property.lng,
                    campus.lat,
                    campus.lng
                  );
                  const walkMins = estimateWalkingMinutes(straightMeters);
                  const isSelected = property.id === selectedPropertyId;
                  const isRouteActive = property.id === routePropertyId;

                  return (
                    <article
                      key={property.id}
                      onMouseEnter={() => setSelectedPropertyId(property.id)}
                      className={`bg-white border rounded-lg overflow-hidden transition-all duration-150 flex flex-col justify-between hover:-translate-y-0.5 hover:shadow-md ${
                        isSelected
                          ? 'border-emerald-700 shadow-sm'
                          : 'border-slate-200 hover:border-emerald-300'
                      }`}
                    >
                      <div>
                        <div
                          onClick={() => onSelectForDetail(property)}
                          className="aspect-4/3 bg-slate-100 overflow-hidden cursor-pointer relative"
                        >
                          {property.photos[0] ? (
                            <img
                              src={property.photos[0]}
                              alt={property.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-200"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                              No photo
                            </div>
                          )}
                        </div>

                        <div className="p-4 space-y-2">
                          {/* Unboxed Zero-Pill Metadata Line */}
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                            <span className="font-medium text-slate-700">{property.roomType}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{property.neighborhood}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                property.availability === 'Available'
                                  ? 'text-emerald-700 font-semibold'
                                  : property.availability === 'Limited Units'
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-slate-500 font-medium'
                              }
                            >
                              {property.availability}
                            </span>
                          </div>

                          <h3
                            onClick={() => onSelectForDetail(property)}
                            className="font-display text-base font-bold text-slate-900 leading-snug cursor-pointer hover:text-emerald-800"
                          >
                            {property.title}
                          </h3>

                          <div className="flex items-baseline justify-between gap-2">
                            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                              {formatKes(property.monthlyRentKes)}
                              <span className="text-xs font-normal text-slate-500"> / mo</span>
                            </p>
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-800 font-semibold tabular-nums">
                              <Footprints className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                ~{walkMins} min ({formatDistanceLabel(straightMeters)})
                              </span>
                            </span>
                          </div>

                          <p className="text-xs text-slate-600 line-clamp-1">
                            {property.amenities.slice(0, 3).join(' · ')}
                            {property.amenities.length > 3
                              ? ` · +${property.amenities.length - 3} more`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPropertyId(property.id);
                            setRoutePropertyId(isRouteActive ? null : property.id);
                          }}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                            isRouteActive
                              ? 'bg-[#0B2820] text-white border-[#0B2820]'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{isRouteActive ? 'Hide Route' : 'Walking Route'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectForDetail(property)}
                          className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                        >
                          View & Book Slot
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Sticky Interactive Campus Map */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600 px-1">
              <span className="font-semibold text-slate-800">
                Campus Proximity Map (TTU Reference)
              </span>
              <span className="text-slate-500">Click any price pin to inspect</span>
            </div>
            <CampusMap
              listings={filteredListings}
              campus={campus}
              onCampusResolved={onCampusResolved}
              selectedPropertyId={selectedPropertyId}
              onSelectProperty={setSelectedPropertyId}
              routePropertyId={routePropertyId}
              onRequestRoute={setRoutePropertyId}
              onBookProperty={onSelectForDetail}
              heightClass="h-[460px] lg:h-[620px]"
            />
          </div>
        </section>
      )}
    </div>
  );
}
