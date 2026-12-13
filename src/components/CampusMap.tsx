/// <reference types="google.maps" />
import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  Marker,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import { Footprints, MapPin, Navigation, School, AlertTriangle } from 'lucide-react';
import { CampusLocation, PropertyListing } from '../types';
import {
  calculateDistanceMeters,
  estimateWalkingMinutes,
  formatDistanceLabel,
  formatKes,
} from '../utils/storage';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

interface RouteMetrics {
  propertyId: string;
  distanceMeters: number;
  durationMillis: number;
  source: 'routes_api' | 'estimate';
}

interface CampusMapProps {
  listings: PropertyListing[];
  campus: CampusLocation;
  onCampusResolved?: (resolved: CampusLocation) => void;
  selectedPropertyId: string | null;
  onSelectProperty: (id: string | null) => void;
  routePropertyId: string | null;
  onRequestRoute: (id: string | null) => void;
  onBookProperty?: (property: PropertyListing) => void;
  // Pin-picker mode for landlords adding/editing a house
  pickMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  heightClass?: string;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('Quota') ||
    msg.includes('429')
  );
}

function buildPriceMarkerIcon(
  label: string,
  variant: 'default' | 'selected' | 'occupied'
): google.maps.Icon {
  const bg =
    variant === 'selected'
      ? '#0B2820'
      : variant === 'occupied'
        ? '#E2E8F0'
        : '#FFFFFF';
  const border =
    variant === 'selected'
      ? '#FBBF24'
      : variant === 'occupied'
        ? '#CBD5E1'
        : '#047857';
  const textFill =
    variant === 'selected'
      ? '#FFFFFF'
      : variant === 'occupied'
        ? '#475569'
        : '#0B2820';

  const width = Math.max(76, label.length * 7 + 22);
  const height = 34;
  const cx = width / 2;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect x="1" y="1" width="${width - 2}" height="25" rx="6" fill="${bg}" stroke="${border}" stroke-width="1.5"/>
      <polygon points="${cx - 5},26 ${cx + 5},26 ${cx},33" fill="${border}"/>
      <text x="${cx}" y="17.5" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700" fill="${textFill}">${label}</text>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, height),
    anchor: new google.maps.Point(cx, height),
  };
}

function buildCampusMarkerIcon(): google.maps.Icon {
  const width = 104;
  const height = 36;
  const cx = width / 2;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect x="1" y="1" width="${width - 2}" height="27" rx="6" fill="#0B2820" stroke="#FBBF24" stroke-width="1.75"/>
      <polygon points="${cx - 5},28 ${cx + 5},28 ${cx},35" fill="#0B2820"/>
      <text x="${cx}" y="18.5" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="11.5" font-weight="700" fill="#FDE68A">TTU Campus</text>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, height),
    anchor: new google.maps.Point(cx, height),
  };
}

function buildPickedPinIcon(): google.maps.Icon {
  const width = 32;
  const height = 40;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 32 40">
      <path d="M16 1C8.82 1 3 6.82 3 14c0 9.75 13 24.5 13 24.5S29 23.75 29 14C29 6.82 23.18 1 16 1z" fill="#047857" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="16" cy="14" r="5" fill="#FBBF24"/>
    </svg>
  `.trim();

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, height),
    anchor: new google.maps.Point(16, height),
  };
}

/**
 * Resolves Taita Taveta University location using Places API (New) Place.searchByText once per session.
 */
function CampusPlaceResolver({
  onCampusResolved,
}: {
  onCampusResolved?: (loc: CampusLocation) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const hasAttemptedRef = useRef(false);
  const callbackRef = useRef(onCampusResolved);
  callbackRef.current = onCampusResolved;

  useEffect(() => {
    if (!placesLib || hasAttemptedRef.current) return;
    hasAttemptedRef.current = true;
    let cancelled = false;

    placesLib.Place.searchByText({
      textQuery: 'Taita Taveta University, Voi, Kenya',
      fields: ['displayName', 'location', 'formattedAddress'],
      maxResultCount: 1,
      region: 'ke',
      language: 'en',
    })
      .then(({ places }) => {
        if (cancelled || !places || places.length === 0) return;
        const p = places[0];
        if (!p.location) return;
        callbackRef.current?.({
          name: p.displayName || 'Taita Taveta University',
          formattedAddress:
            p.formattedAddress || 'Voi–Mwatate Rd, Voi, Taita Taveta County, Kenya',
          lat: p.location.lat(),
          lng: p.location.lng(),
          source: 'places_api',
        });
      })
      .catch((err: unknown) => {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Keep fallback TTU campus coordinates quietly without retrying
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib]);

  return null;
}

/**
 * Computes walking route from selected property to Taita Taveta University campus
 * via Routes API (Route.computeRoutes) and renders polyline on the map.
 */
function WalkingRouteOverlay({
  originLat,
  originLng,
  destLat,
  destLng,
  propertyId,
  onRouteResolved,
}: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  propertyId: string;
  onRouteResolved: (metrics: RouteMetrics | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const callbackRef = useRef(onRouteResolved);
  callbackRef.current = onRouteResolved;

  const requestKey = `${propertyId}:${originLat.toFixed(5)},${originLng.toFixed(5)}->${destLat.toFixed(5)},${destLng.toFixed(5)}`;

  useEffect(() => {
    if (!routesLib || !map) return;

    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'WALKING' as google.maps.TravelModeString,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };
      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          const straight = calculateDistanceMeters(originLat, originLng, destLat, destLng);
          callbackRef.current({
            propertyId,
            distanceMeters: Math.round(straight * 1.18),
            durationMillis: estimateWalkingMinutes(straight) * 60000,
            source: 'estimate',
          });
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#047857',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        const straightFallback = calculateDistanceMeters(originLat, originLng, destLat, destLng);
        callbackRef.current({
          propertyId,
          distanceMeters: primaryRoute.distanceMeters ?? Math.round(straightFallback * 1.18),
          durationMillis:
            primaryRoute.durationMillis ?? estimateWalkingMinutes(straightFallback) * 60000,
          source: 'routes_api',
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        const straight = calculateDistanceMeters(originLat, originLng, destLat, destLng);
        callbackRef.current({
          propertyId,
          distanceMeters: Math.round(straight * 1.18),
          durationMillis: estimateWalkingMinutes(straight) * 60000,
          source: 'estimate',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, requestKey, originLat, originLng, destLat, destLng, propertyId]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function MapCameraFocus({
  selectedProperty,
  campus,
}: {
  selectedProperty: PropertyListing | null;
  campus: CampusLocation;
}) {
  const map = useMap();
  const lastFocusedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!map) return;
    if (selectedProperty && lastFocusedIdRef.current !== selectedProperty.id) {
      lastFocusedIdRef.current = selectedProperty.id;
      map.panTo({ lat: selectedProperty.lat, lng: selectedProperty.lng });
    } else if (!selectedProperty && lastFocusedIdRef.current !== null) {
      lastFocusedIdRef.current = null;
      map.panTo({ lat: campus.lat, lng: campus.lng });
    }
  }, [map, selectedProperty, campus.lat, campus.lng]);

  return null;
}

function RentalMarker({
  property,
  campus,
  isSelected,
  onSelect,
  onShowRoute,
  onBookProperty,
}: {
  property: PropertyListing;
  campus: CampusLocation;
  isSelected: boolean;
  onSelect: () => void;
  onShowRoute: () => void;
  onBookProperty?: (property: PropertyListing) => void;
}) {
  const [markerRef, marker] = useMarkerRef();
  const straightMeters = calculateDistanceMeters(
    property.lat,
    property.lng,
    campus.lat,
    campus.lng
  );
  const walkMins = estimateWalkingMinutes(straightMeters);
  const isOccupied = property.availability === 'Occupied';
  const variant = isSelected ? 'selected' : isOccupied ? 'occupied' : 'default';
  const label = `KSh ${property.monthlyRentKes.toLocaleString('en-KE')}`;

  return (
    <>
      <Marker
        ref={markerRef}
        position={{ lat: property.lat, lng: property.lng }}
        clickable={true}
        onClick={onSelect}
        title={`${property.title} — ${formatKes(property.monthlyRentKes)}/mo`}
        icon={buildPriceMarkerIcon(label, variant)}
        zIndex={isSelected ? 50 : isOccupied ? 5 : 20}
      />

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={270}
          onCloseClick={() => onSelect()}
        >
          <div className="p-1 space-y-2 text-slate-900 font-sans">
            {property.photos[0] && (
              <img
                src={property.photos[0]}
                alt={property.title}
                referrerPolicy="no-referrer"
                className="w-full h-24 object-cover rounded-sm"
              />
            )}
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                {property.roomType} · {property.availability}
              </p>
              <h4 className="font-display font-bold text-sm text-slate-900 leading-snug">
                {property.title}
              </h4>
              <p className="font-mono text-xs font-semibold text-emerald-800 mt-0.5 tabular-nums">
                {formatKes(property.monthlyRentKes)} / month
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <Footprints className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="tabular-nums">
                ~{walkMins} min walk ({formatDistanceLabel(straightMeters)}) to TTU
              </span>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onShowRoute}
                className="flex-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-sm cursor-pointer whitespace-nowrap"
              >
                Walking Route
              </button>
              {onBookProperty && (
                <button
                  type="button"
                  onClick={() => onBookProperty(property)}
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-sm cursor-pointer whitespace-nowrap"
                >
                  Book Slot
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function InnerGoogleMap({
  listings,
  campus,
  onCampusResolved,
  selectedPropertyId,
  onSelectProperty,
  routePropertyId,
  onRequestRoute,
  onBookProperty,
  pickMode,
  pickedCoords,
  onPickCoords,
}: CampusMapProps) {
  const loadingStatus = useApiLoadingStatus();
  const [campusInfoOpen, setCampusInfoOpen] = useState(false);
  const [campusMarkerRef, campusMarker] = useMarkerRef();
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);

  const selectedProperty =
    listings.find((l) => l.id === selectedPropertyId) ?? null;
  const routeProperty =
    listings.find((l) => l.id === routePropertyId) ?? null;

  useEffect(() => {
    if (!routePropertyId) {
      setRouteMetrics(null);
    }
  }, [routePropertyId]);

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <FallbackProximityMap
        listings={listings}
        campus={campus}
        selectedPropertyId={selectedPropertyId}
        onSelectProperty={onSelectProperty}
        pickMode={pickMode}
        pickedCoords={pickedCoords}
        onPickCoords={onPickCoords}
      />
    );
  }

  return (
    <div className="relative w-full h-full">
      <CampusPlaceResolver onCampusResolved={onCampusResolved} />

      <GoogleMap
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        defaultCenter={{ lat: campus.lat, lng: campus.lng }}
        defaultZoom={15}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={true}
        onClick={(ev) => {
          if (pickMode && onPickCoords && ev.detail.latLng) {
            onPickCoords({
              lat: ev.detail.latLng.lat,
              lng: ev.detail.latLng.lng,
            });
          }
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <MapCameraFocus selectedProperty={selectedProperty} campus={campus} />

        {routeProperty && (
          <WalkingRouteOverlay
            originLat={routeProperty.lat}
            originLng={routeProperty.lng}
            destLat={campus.lat}
            destLng={campus.lng}
            propertyId={routeProperty.id}
            onRouteResolved={setRouteMetrics}
          />
        )}

        {/* Taita Taveta University Campus Pin */}
        {loadingStatus === APILoadingStatus.LOADED && (
          <Marker
            ref={campusMarkerRef}
            position={{ lat: campus.lat, lng: campus.lng }}
            clickable={true}
            onClick={() => setCampusInfoOpen((v) => !v)}
            title="Taita Taveta University Campus"
            icon={buildCampusMarkerIcon()}
            zIndex={100}
          />
        )}

        {campusInfoOpen && campusMarker && (
          <InfoWindow
            anchor={campusMarker}
            maxWidth={240}
            onCloseClick={() => setCampusInfoOpen(false)}
          >
            <div className="p-1 text-slate-900">
              <p className="font-display font-bold text-sm">{campus.name}</p>
              <p className="text-xs text-slate-600 mt-0.5">{campus.formattedAddress}</p>
              <p className="text-[11px] text-emerald-700 font-medium mt-1">
                Origin reference for student walking times
              </p>
            </div>
          </InfoWindow>
        )}

        {/* Picked pin for Landlord listing creation */}
        {loadingStatus === APILoadingStatus.LOADED && pickMode && pickedCoords && (
          <Marker
            position={pickedCoords}
            title="Selected Property Location"
            icon={buildPickedPinIcon()}
          />
        )}

        {/* Rental Listing Pins */}
        {loadingStatus === APILoadingStatus.LOADED &&
          !pickMode &&
          listings.map((item) => (
            <RentalMarker
              key={item.id}
              property={item}
              campus={campus}
              isSelected={item.id === selectedPropertyId}
              onSelect={() =>
                onSelectProperty(item.id === selectedPropertyId ? null : item.id)
              }
              onShowRoute={() => onRequestRoute(item.id)}
              onBookProperty={onBookProperty}
            />
          ))}
      </GoogleMap>

      {/* Active walking route readout overlay */}
      {routeProperty && routeMetrics && routeMetrics.propertyId === routeProperty.id && (
        <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm bg-white/95 backdrop-blur-xs border border-slate-200 rounded-md shadow-md p-3 flex items-center justify-between gap-4 z-10">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500">
              Walking route to TTU Campus
            </p>
            <p className="text-sm font-semibold text-slate-900 truncate">
              {routeProperty.title}
            </p>
            <p className="font-mono text-xs text-emerald-800 font-semibold mt-0.5 tabular-nums">
              {Math.max(1, Math.round(routeMetrics.durationMillis / 60000))} min walk ·{' '}
              {formatDistanceLabel(routeMetrics.distanceMeters)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRequestRoute(null)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-sm cursor-pointer shrink-0"
          >
            Clear
          </button>
        </div>
      )}

      {pickMode && (
        <div className="absolute top-3 left-3 bg-white/95 border border-slate-200 rounded-md shadow-sm px-3 py-2 text-xs text-slate-700 z-10 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Click anywhere near TTU Campus to set your house location pin.</span>
        </div>
      )}
    </div>
  );
}

/**
 * Fallback campus proximity view if Maps API key is unavailable or blocked.
 */
function FallbackProximityMap({
  listings,
  campus,
  selectedPropertyId,
  onSelectProperty,
  pickMode,
  pickedCoords,
  onPickCoords,
}: Pick<
  CampusMapProps,
  | 'listings'
  | 'campus'
  | 'selectedPropertyId'
  | 'onSelectProperty'
  | 'pickMode'
  | 'pickedCoords'
  | 'onPickCoords'
>) {
  return (
    <div className="relative w-full h-full bg-slate-100 border border-slate-200 rounded-md p-5 flex flex-col justify-between overflow-hidden">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Interactive Map Fallback View</span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Showing relative campus proximity around {campus.name} ({campus.lat.toFixed(4)},{' '}
            {campus.lng.toFixed(4)}).
          </p>
        </div>
      </div>

      <div
        className="relative flex-1 my-4 border border-slate-200 bg-white rounded-md overflow-hidden"
        onClick={(e) => {
          if (!pickMode || !onPickCoords) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const dx = (e.clientX - rect.left) / rect.width - 0.5;
          const dy = 0.5 - (e.clientY - rect.top) / rect.height;
          onPickCoords({
            lat: Number((campus.lat + dy * 0.02).toFixed(6)),
            lng: Number((campus.lng + dx * 0.025).toFixed(6)),
          });
        }}
      >
        {/* Center Campus Node */}
        <div
          style={{ left: '50%', top: '50%' }}
          className="absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 bg-[#0B2820] text-amber-300 rounded-md text-xs font-semibold shadow-sm border border-amber-400"
        >
          <School className="w-3.5 h-3.5 text-amber-300" />
          <span>TTU Campus</span>
        </div>

        {/* Concentric 500m & 1km rings */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full border border-dashed border-slate-300 pointer-events-none" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full border border-dashed border-slate-200 pointer-events-none" />

        {pickMode && pickedCoords && (
          <div
            style={{
              left: `${Math.min(90, Math.max(10, 50 + ((pickedCoords.lng - campus.lng) / 0.025) * 100))}%`,
              top: `${Math.min(90, Math.max(10, 50 - ((pickedCoords.lat - campus.lat) / 0.02) * 100))}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-1 bg-emerald-700 text-white text-xs font-semibold rounded-md shadow-sm"
          >
            Selected Pin
          </div>
        )}

        {!pickMode &&
          listings.map((item) => {
            const leftPct = Math.min(
              88,
              Math.max(12, 50 + ((item.lng - campus.lng) / 0.025) * 100)
            );
            const topPct = Math.min(
              88,
              Math.max(12, 50 - ((item.lat - campus.lat) / 0.02) * 100)
            );
            const isSelected = item.id === selectedPropertyId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectProperty(item.id)}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-1 rounded-md border text-[11px] font-mono font-semibold cursor-pointer transition-transform ${
                  isSelected
                    ? 'bg-emerald-700 text-white border-emerald-900 scale-110 z-30'
                    : 'bg-white text-slate-900 border-slate-300 hover:border-emerald-700 z-10'
                }`}
              >
                {formatKes(item.monthlyRentKes).replace('KES ', 'KSh ')}
              </button>
            );
          })}
      </div>

      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 text-emerald-700" />
          <span>Dashed rings indicate ~500m and ~1km walking radius from campus</span>
        </span>
      </div>
    </div>
  );
}

export function CampusMap(props: CampusMapProps) {
  const heightClass = props.heightClass ?? 'h-[520px] lg:h-[620px]';

  if (!MAPS_API_KEY) {
    return (
      <div className={`w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200`}>
        <FallbackProximityMap
          listings={props.listings}
          campus={props.campus}
          selectedPropertyId={props.selectedPropertyId}
          onSelectProperty={props.onSelectProperty}
          pickMode={props.pickMode}
          pickedCoords={props.pickedCoords}
          onPickCoords={props.onPickCoords}
        />
      </div>
    );
  }

  return (
    <div className={`w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 bg-slate-100`}>
      <APIProvider
        apiKey={MAPS_API_KEY}
        libraries={['places', 'routes']}
        language="en"
        region="KE"
      >
        <InnerGoogleMap {...props} />
      </APIProvider>
    </div>
  );
}
