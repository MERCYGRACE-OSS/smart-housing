import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, XCircle, Trash2, RefreshCw } from 'lucide-react';
import { LANDLORD_REGISTRATION_FEE_KES } from '../data/seedData';
import { PropertyListing, User, ViewingRequest } from '../types';
import { formatKes } from '../utils/storage';

export type AdminSection = 'pending' | 'landlords' | 'listings' | 'mpesa';

interface MpesaLedgerTx {
  checkoutRequestId: string;
  merchantRequestId: string;
  phoneMasked: string;
  amount: number;
  accountReference: string;
  transactionDesc: string;
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  receiptNumber: string | null;
  resultCode: number | null;
  message: string;
  mode: 'daraja' | 'preview';
  environment: 'sandbox' | 'production';
  createdAt: number;
  updatedAt: number;
}

interface MpesaLedgerLog {
  id: number;
  checkoutRequestId: string | null;
  eventType: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  createdAt: number;
}

interface MpesaLedgerPayload {
  gateway: {
    mode: 'daraja' | 'preview';
    environment: 'sandbox' | 'production';
    darajaConfigured: boolean;
  };
  transactions: MpesaLedgerTx[];
  logs: MpesaLedgerLog[];
}

interface AdminPortalProps {
  currentUser: User | null;
  users: User[];
  listings: PropertyListing[];
  viewingRequests: ViewingRequest[];
  activeTab?: AdminSection;
  onTabChange?: (tab: AdminSection) => void;
  onOpenAuthAdmin: () => void;
  onApproveLandlord: (landlordId: string) => void;
  onRejectLandlord: (landlordId: string, reason: string) => void;
  onDeleteListing: (propertyId: string) => void;
}

export function AdminPortal({
  currentUser,
  users,
  listings,
  viewingRequests,
  activeTab = 'pending',
  onTabChange,
  onOpenAuthAdmin,
  onApproveLandlord,
  onRejectLandlord,
  onDeleteListing,
}: AdminPortalProps) {
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [ledger, setLedger] = useState<MpesaLedgerPayload | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const loadMpesaLedger = async () => {
    setLedgerLoading(true);
    try {
      const res = await fetch('/api/mpesa/transactions');
      if (res.ok) {
        const data = (await res.json()) as MpesaLedgerPayload;
        setLedger(data);
      }
    } catch {
      // Ignore transient fetch errors
    } finally {
      setLedgerLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'admin' && activeTab === 'mpesa') {
      void loadMpesaLedger();
    }
  }, [currentUser?.role, activeTab]);

  if (!currentUser || currentUser.role !== 'admin') {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0" />
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Admin Verification Console
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in with an Administrator account to verify landlord registration fee payments ({formatKes(LANDLORD_REGISTRATION_FEE_KES)}), approve new landlords, and moderate campus rental listings.
          </p>
          <button
            type="button"
            onClick={onOpenAuthAdmin}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
          >
            Sign In as Admin
          </button>
        </div>
      </div>
    );
  }

  const landlords = users.filter((u) => u.role === 'landlord');
  const pendingLandlords = landlords.filter((l) => l.approvalStatus === 'pending');
  const approvedLandlords = landlords.filter((l) => l.approvalStatus === 'approved');

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="bg-[#0B2820] text-white border border-emerald-950 rounded-lg p-6 shadow-sm">
        <p className="text-xs font-semibold text-amber-300">
          University Housing Governance
        </p>
        <h1 className="font-display text-2xl font-bold text-white mt-1">
          TTU Housing Admin Verification
        </h1>
        <p className="text-sm text-emerald-100/85 mt-0.5">
          Approve landlord registrations after verifying their {formatKes(LANDLORD_REGISTRATION_FEE_KES)} M-Pesa onboarding payment reference.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Pending Landlord Approvals</p>
          <p className="font-mono text-2xl font-bold text-amber-600 tabular-nums mt-1">
            {pendingLandlords.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Approved Landlords</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {approvedLandlords.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Published Rentals</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {listings.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Total Viewing Bookings</p>
          <p className="font-mono text-2xl font-bold text-emerald-800 tabular-nums mt-1">
            {viewingRequests.length}
          </p>
        </div>
      </div>

      {/* Admin Section Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => onTabChange?.('pending')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'pending'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Pending Approvals ({pendingLandlords.length})
        </button>
        <button
          type="button"
          onClick={() => onTabChange?.('landlords')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'landlords'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          All Landlords ({landlords.length})
        </button>
        <button
          type="button"
          onClick={() => onTabChange?.('listings')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'listings'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Listings Moderation ({listings.length})
        </button>
        <button
          type="button"
          onClick={() => onTabChange?.('mpesa')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'mpesa'
              ? 'border-emerald-700 text-slate-900 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          M-Pesa Ledger
        </button>
      </div>

      {/* Pending Landlord Queue */}
      {activeTab === 'pending' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900">
            Pending Landlord Registrations
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {pendingLandlords.length} awaiting review
          </span>
        </div>

        {pendingLandlords.length === 0 ? (
          <div className="p-6 text-sm text-slate-600">
            All landlord applications have been reviewed. New registrations will appear here.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pendingLandlords.map((landlord) => (
              <div
                key={landlord.id}
                className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {landlord.businessName || 'Independent Landlord'} ·{' '}
                    <span className="font-mono">{landlord.nationalIdOrPermit}</span>
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {landlord.name}
                  </h3>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {landlord.email} · {landlord.phone}
                  </p>
                  <p className="text-xs text-slate-700 pt-1">
                    Registration Fee:{' '}
                    <span className="font-mono font-bold text-emerald-800 tabular-nums">
                      {formatKes(landlord.registrationFeeAmount ?? LANDLORD_REGISTRATION_FEE_KES)}
                    </span>{' '}
                    · Ref:{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {landlord.registrationPaymentRef}
                    </span>
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={rejectReasons[landlord.id] ?? ''}
                    onChange={(e) =>
                      setRejectReasons((prev) => ({
                        ...prev,
                        [landlord.id]: e.target.value,
                      }))
                    }
                    placeholder="Optional rejection reason"
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md sm:w-52"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onRejectLandlord(
                        landlord.id,
                        rejectReasons[landlord.id]?.trim() ||
                          'Registration fee reference could not be verified.'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApproveLandlord(landlord.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve Landlord</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* All Landlords */}
      {activeTab === 'landlords' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              All Registered Landlords ({landlords.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {landlords.map((l) => (
              <div key={l.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 text-sm">
                    {l.businessName || l.name}
                  </p>
                  <p className="text-slate-500 font-mono tabular-nums">
                    {l.name} · Fee: {formatKes(l.registrationFeeAmount ?? LANDLORD_REGISTRATION_FEE_KES)} · Ref: {l.registrationPaymentRef}
                  </p>
                </div>
                <span
                  className={`font-semibold capitalize ${
                    l.approvalStatus === 'approved'
                      ? 'text-emerald-700'
                      : l.approvalStatus === 'rejected'
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {l.approvalStatus}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Published Listings Moderation */}
      {activeTab === 'listings' && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900">
              Published Listings Moderation ({listings.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {listings.map((item) => (
              <div
                key={item.id}
                className="px-6 py-3.5 flex items-center justify-between gap-4 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 text-sm truncate">
                    {item.title}
                  </p>
                  <p className="text-slate-500 font-mono tabular-nums">
                    {formatKes(item.monthlyRentKes)} · {item.landlordName} · {item.availability}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteListing(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-red-700 hover:bg-red-50 rounded-sm cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* M-Pesa Transactions & Callback Log Ledger */}
      {activeTab === 'mpesa' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  M-Pesa STK Push Transactions
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Environment:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {ledger?.gateway.environment ?? 'sandbox'}
                  </span>{' '}
                  · Mode:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {ledger?.gateway.mode === 'daraja' ? 'Daraja API' : 'Sandbox Preview'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadMpesaLedger()}
                disabled={ledgerLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ledgerLoading ? 'animate-spin' : ''}`} />
                <span>Refresh Ledger</span>
              </button>
            </div>

            {!ledger || ledger.transactions.length === 0 ? (
              <div className="p-6 text-sm text-slate-600">
                No M-Pesa STK Push transactions recorded yet. Prompts initiated during landlord registration will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {ledger.transactions.map((tx) => (
                  <div
                    key={tx.checkoutRequestId}
                    className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-mono font-semibold text-slate-900 truncate">
                        {tx.checkoutRequestId}
                      </p>
                      <p className="text-slate-600 font-mono tabular-nums">
                        {tx.phoneMasked} · {formatKes(tx.amount)} · {tx.accountReference}
                        {tx.receiptNumber ? ` · Receipt: ${tx.receiptNumber}` : ''}
                      </p>
                      <p className="text-slate-500">{tx.message}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`px-2 py-0.5 font-mono font-semibold uppercase rounded-sm border ${
                          tx.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : tx.status === 'pending'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900">
                Transaction Event Logs
              </h2>
            </div>
            {!ledger || ledger.logs.length === 0 ? (
              <div className="p-6 text-sm text-slate-600">
                No M-Pesa transaction events logged yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {ledger.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-800">
                        [{entry.eventType}]
                      </span>{' '}
                      <span className="text-slate-700">{entry.message}</span>
                    </div>
                    <span className="font-mono text-slate-500 tabular-nums shrink-0">
                      {new Date(entry.createdAt).toLocaleString('en-KE')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
