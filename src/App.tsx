import { useEffect, useMemo, useState } from 'react';
import { FALLBACK_TTU_CAMPUS } from './data/seedData';
import {
  AutoScheduleConfig,
  AvailabilityStatus,
  CampusLocation,
  PropertyListing,
  User,
  UserRole,
  ViewingRequest,
  ViewingRequestStatus,
} from './types';
import {
  AppPersistedState,
  createDefaultScheduleConfig,
  loadPersistedState,
  savePersistedState,
} from './utils/storage';
import { Navbar, NavItem } from './components/Navbar';
import { LoginPage } from './components/LoginPage';
import { StudentBrowser, StudentSection } from './components/StudentBrowser';
import { PropertyDetailModal } from './components/PropertyDetailModal';
import { LandlordPortal, LandlordSection } from './components/LandlordPortal';
import { AdminPortal, AdminSection } from './components/AdminPortal';

function roleToPath(role: UserRole): string {
  if (role === 'student') return '/student';
  if (role === 'landlord') return '/landlord';
  return '/admin';
}

function inferRoleFromPath(pathname: string): UserRole {
  if (pathname.startsWith('/landlord')) return 'landlord';
  if (pathname.startsWith('/admin')) return 'admin';
  return 'student';
}

export default function App() {
  const [appState, setAppState] = useState<AppPersistedState>(() => loadPersistedState());
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  const [studentSection, setStudentSection] = useState<StudentSection>('browse');
  const [landlordSection, setLandlordSection] = useState<LandlordSection>('properties');
  const [adminSection, setAdminSection] = useState<AdminSection>('pending');

  const [campus, setCampus] = useState<CampusLocation>(FALLBACK_TTU_CAMPUS);
  const [detailProperty, setDetailProperty] = useState<PropertyListing | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [routePropertyId, setRoutePropertyId] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const navigateToPath = (nextPath: string, replace = false) => {
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState(null, '', nextPath);
      } else {
        window.history.pushState(null, '', nextPath);
      }
    }
    setPathname(nextPath);
  };

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    savePersistedState(appState);
  }, [appState]);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const currentUser = useMemo(
    () => appState.users.find((u) => u.id === appState.currentUserId) ?? null,
    [appState.users, appState.currentUserId]
  );

  // Enforce strict role-to-webpage isolation in URL and page title
  useEffect(() => {
    if (!currentUser) {
      document.title = 'Sign In — TaitaStay | TTU Student Housing';
      return;
    }

    const expectedPath = roleToPath(currentUser.role);
    if (pathname !== expectedPath) {
      navigateToPath(expectedPath, true);
    }

    if (currentUser.role === 'student') {
      document.title = 'Student Housing Portal — TaitaStay';
    } else if (currentUser.role === 'landlord') {
      document.title = 'Landlord Portal — TaitaStay';
    } else {
      document.title = 'Admin Console — TaitaStay';
    }
  }, [currentUser, pathname]);

  // Only show listings whose landlord has been approved by Admin
  const approvedListings = useMemo(() => {
    const approvedIds = new Set(
      appState.users
        .filter((u) => u.role === 'landlord' && u.approvalStatus === 'approved')
        .map((u) => u.id)
    );
    return appState.listings.filter((l) => approvedIds.has(l.landlordId));
  }, [appState.users, appState.listings]);

  const pendingLandlordCount = useMemo(
    () =>
      appState.users.filter(
        (u) => u.role === 'landlord' && u.approvalStatus === 'pending'
      ).length,
    [appState.users]
  );

  const studentRequestCount = useMemo(() => {
    if (!currentUser || currentUser.role !== 'student') return 0;
    return appState.viewingRequests.filter((r) => r.studentId === currentUser.id).length;
  }, [appState.viewingRequests, currentUser]);

  const landlordRequestCount = useMemo(() => {
    if (!currentUser || currentUser.role !== 'landlord') return 0;
    return appState.viewingRequests.filter((r) => r.landlordId === currentUser.id).length;
  }, [appState.viewingRequests, currentUser]);

  const handleLogin = (user: User) => {
    setAppState((prev) => ({ ...prev, currentUserId: user.id }));
    setStudentSection('browse');
    setLandlordSection('properties');
    setAdminSection('pending');
    navigateToPath(roleToPath(user.role));
  };

  const handleRegister = (newUser: User) => {
    setAppState((prev) => ({
      ...prev,
      users: [...prev.users, newUser],
      schedules:
        newUser.role === 'landlord'
          ? { ...prev.schedules, [newUser.id]: createDefaultScheduleConfig(newUser.id) }
          : prev.schedules,
      currentUserId: newUser.id,
    }));
    setStudentSection('browse');
    setLandlordSection('properties');
    navigateToPath(roleToPath(newUser.role));
  };

  const handleLogout = () => {
    setDetailProperty(null);
    setSelectedPropertyId(null);
    setRoutePropertyId(null);
    setAppState((prev) => ({ ...prev, currentUserId: null }));
    navigateToPath('/');
  };

  const handleSaveProperty = (property: PropertyListing) => {
    setAppState((prev) => {
      const exists = prev.listings.some((l) => l.id === property.id);
      const nextListings = exists
        ? prev.listings.map((l) => (l.id === property.id ? property : l))
        : [property, ...prev.listings];
      return { ...prev, listings: nextListings };
    });
  };

  const handleUpdateAvailability = (
    propertyId: string,
    availability: AvailabilityStatus,
    unitsLeft: number
  ) => {
    setAppState((prev) => ({
      ...prev,
      listings: prev.listings.map((l) =>
        l.id === propertyId ? { ...l, availability, unitsLeft } : l
      ),
    }));
  };

  const handleDeleteProperty = (propertyId: string) => {
    setAppState((prev) => ({
      ...prev,
      listings: prev.listings.filter((l) => l.id !== propertyId),
    }));
  };

  const handleSaveScheduleConfig = (config: AutoScheduleConfig) => {
    setAppState((prev) => ({
      ...prev,
      schedules: {
        ...prev.schedules,
        [config.landlordId]: config,
      },
    }));
  };

  const handleSubmitViewingRequest = (req: ViewingRequest) => {
    setAppState((prev) => ({
      ...prev,
      viewingRequests: [req, ...prev.viewingRequests],
    }));
  };

  const handleUpdateViewingStatus = (
    requestId: string,
    status: ViewingRequestStatus
  ) => {
    setAppState((prev) => ({
      ...prev,
      viewingRequests: prev.viewingRequests.map((r) =>
        r.id === requestId ? { ...r, status } : r
      ),
    }));
  };

  const handleApproveLandlord = (landlordId: string) => {
    setAppState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === landlordId
          ? { ...u, approvalStatus: 'approved', rejectionReason: undefined }
          : u
      ),
    }));
  };

  const handleRejectLandlord = (landlordId: string, reason: string) => {
    setAppState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === landlordId
          ? { ...u, approvalStatus: 'rejected', rejectionReason: reason }
          : u
      ),
    }));
  };

  // Unauthenticated view: dedicated Login & Registration gateway
  if (!currentUser) {
    return (
      <>
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <LoginPage
          initialRole={inferRoleFromPath(pathname)}
          users={appState.users}
          onLogin={handleLogin}
          onRegister={handleRegister}
        />
      </>
    );
  }

  // Role-scoped navigation and webpage rendering
  let portalLabel = 'Student Webpage';
  let navItems: NavItem[] = [];
  let activeNavId = '';
  let onNavigate = (_id: string) => {};
  let onBrandClick = () => {};

  if (currentUser.role === 'student') {
    portalLabel = 'Student Portal';
    navItems = [
      { id: 'browse', label: 'Browse Houses' },
      { id: 'map', label: 'Campus Map' },
      {
        id: 'requests',
        label:
          studentRequestCount > 0
            ? `My Viewings (${studentRequestCount})`
            : 'My Viewings',
      },
    ];
    activeNavId = studentSection;
    onNavigate = (id) => setStudentSection(id as StudentSection);
    onBrandClick = () => setStudentSection('browse');
  } else if (currentUser.role === 'landlord') {
    portalLabel = 'Landlord Portal';
    navItems =
      currentUser.approvalStatus === 'approved'
        ? [
            { id: 'properties', label: 'My Houses' },
            { id: 'scheduler', label: 'Auto-Schedule Panel' },
            {
              id: 'requests',
              label:
                landlordRequestCount > 0
                  ? `Viewing Requests (${landlordRequestCount})`
                  : 'Viewing Requests',
            },
          ]
        : [];
    activeNavId = landlordSection;
    onNavigate = (id) => setLandlordSection(id as LandlordSection);
    onBrandClick = () => setLandlordSection('properties');
  } else {
    portalLabel = 'Admin Console';
    navItems = [
      {
        id: 'pending',
        label:
          pendingLandlordCount > 0
            ? `Pending Approvals (${pendingLandlordCount})`
            : 'Pending Approvals',
      },
      { id: 'landlords', label: 'All Landlords' },
      { id: 'listings', label: 'Listings Moderation' },
      { id: 'mpesa', label: 'M-Pesa Ledger' },
    ];
    activeNavId = adminSection;
    onNavigate = (id) => setAdminSection(id as AdminSection);
    onBrandClick = () => setAdminSection('pending');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-slate-900">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <Navbar
        portalLabel={portalLabel}
        navItems={navItems}
        activeNavId={activeNavId}
        onNavigate={onNavigate}
        onBrandClick={onBrandClick}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {currentUser.role === 'student' && (
          <StudentBrowser
            mode={studentSection}
            onModeChange={setStudentSection}
            listings={approvedListings}
            campus={campus}
            onCampusResolved={setCampus}
            schedules={appState.schedules}
            viewingRequests={appState.viewingRequests}
            currentUser={currentUser}
            onSelectForDetail={(p) => setDetailProperty(p)}
            onCancelRequest={(id) => handleUpdateViewingStatus(id, 'Cancelled')}
            onOpenAuth={handleLogout}
            selectedPropertyId={selectedPropertyId}
            onSelectProperty={setSelectedPropertyId}
            routePropertyId={routePropertyId}
            onRequestRoute={setRoutePropertyId}
          />
        )}

        {currentUser.role === 'landlord' && (
          <LandlordPortal
            currentUser={currentUser}
            campus={campus}
            listings={appState.listings}
            scheduleConfig={appState.schedules[currentUser.id]}
            viewingRequests={appState.viewingRequests}
            activeTab={landlordSection}
            onTabChange={setLandlordSection}
            onOpenAuthLandlord={handleLogout}
            onSaveProperty={handleSaveProperty}
            onUpdateAvailability={handleUpdateAvailability}
            onDeleteProperty={handleDeleteProperty}
            onSaveScheduleConfig={handleSaveScheduleConfig}
            onUpdateViewingStatus={handleUpdateViewingStatus}
          />
        )}

        {currentUser.role === 'admin' && (
          <AdminPortal
            currentUser={currentUser}
            users={appState.users}
            listings={appState.listings}
            viewingRequests={appState.viewingRequests}
            activeTab={adminSection}
            onTabChange={setAdminSection}
            onOpenAuthAdmin={handleLogout}
            onApproveLandlord={handleApproveLandlord}
            onRejectLandlord={handleRejectLandlord}
            onDeleteListing={handleDeleteProperty}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-display font-bold text-slate-800">TaitaStay</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Off-Campus Housing Discovery for Taita Taveta University</span>
          </div>
          <p>
            Rent payments are not supported on this website. Always inspect properties in person before making rental payments.
          </p>
        </div>
      </footer>

      {currentUser.role === 'student' && (
        <PropertyDetailModal
          property={detailProperty}
          campus={campus}
          scheduleConfig={
            detailProperty ? appState.schedules[detailProperty.landlordId] : undefined
          }
          existingRequests={appState.viewingRequests}
          currentUser={currentUser}
          onClose={() => setDetailProperty(null)}
          onShowRouteOnMap={(propertyId) => {
            setSelectedPropertyId(propertyId);
            setRoutePropertyId(propertyId);
            setStudentSection('map');
          }}
          onOpenAuthForStudent={() => {
            setDetailProperty(null);
            handleLogout();
          }}
          onSubmitViewingRequest={handleSubmitViewingRequest}
        />
      )}
    </div>
  );
}
