import { useState, useEffect, FormEvent } from 'react';
import {
  Building2,
  GraduationCap,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  MapPin,
  CalendarClock,
  BadgeCheck,
  Smartphone,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { HERO_IMAGE, LANDLORD_REGISTRATION_FEE_KES } from '../data/seedData';
import { User, UserRole } from '../types';
import { formatKes } from '../utils/storage';

interface MpesaPromptSession {
  checkoutRequestId: string;
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  phone: string;
  amount: number;
  receiptNumber?: string;
  message: string;
  mode: 'daraja' | 'preview';
}

interface LoginPageProps {
  initialRole?: UserRole;
  users: User[];
  onLogin: (user: User) => void;
  onRegister: (newUser: User) => void;
}

export function LoginPage({
  initialRole = 'student',
  users,
  onLogin,
  onRegister,
}: LoginPageProps) {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<'login' | 'register'>('login');

  useEffect(() => {
    setRole(initialRole);
    setMode('login');
    setError(null);
    setSuccessMsg(null);
  }, [initialRole]);

  // Shared form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Student field
  const [studentRegNo, setStudentRegNo] = useState('');

  // Landlord registration fields
  const [businessName, setBusinessName] = useState('');
  const [nationalIdOrPermit, setNationalIdOrPermit] = useState('');
  const [mpesaPhone, setMpesaPhone] = useState('');
  const [mpesaPhoneEdited, setMpesaPhoneEdited] = useState(false);
  const [mpesaAmount, setMpesaAmount] = useState(String(LANDLORD_REGISTRATION_FEE_KES));
  const [mpesaLoading, setMpesaLoading] = useState(false);
  const [mpesaSession, setMpesaSession] = useState<MpesaPromptSession | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!mpesaPhoneEdited) {
      setMpesaPhone(phone);
    }
  }, [phone, mpesaPhoneEdited]);

  useEffect(() => {
    if (!mpesaSession || mpesaSession.status !== 'pending' || mpesaSession.mode !== 'daraja') {
      return;
    }

    let cancelled = false;
    const intervalId = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/mpesa/status/${encodeURIComponent(mpesaSession.checkoutRequestId)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as MpesaPromptSession;
        if (!cancelled) {
          setMpesaSession(data);
        }
      } catch {
        // Keep polling quietly on transient errors
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [mpesaSession]);

  const resetFormMessages = () => {
    setError(null);
    setSuccessMsg(null);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    if (nextRole === 'admin') {
      setMode('login');
    }
    setMpesaSession(null);
    resetFormMessages();
  };

  const handleTriggerMpesaPrompt = async () => {
    resetFormMessages();
    const targetPhone = (mpesaPhone || phone).trim();
    if (!targetPhone) {
      setError('Enter your M-Pesa phone number to receive the STK Push payment prompt.');
      return;
    }

    const parsedAmount = Number(mpesaAmount.trim());
    if (!Number.isFinite(parsedAmount) || !Number.isInteger(parsedAmount) || parsedAmount < 1 || parsedAmount > 150000) {
      setError('Enter a valid whole-number M-Pesa payment amount between KES 1 and KES 150,000.');
      return;
    }

    setMpesaLoading(true);
    try {
      const res = await fetch('/api/mpesa/stkpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: targetPhone,
          amount: parsedAmount,
          accountReference: 'TTU-LANDLORD',
          transactionDesc: 'TTU Registration Fee',
        }),
      });
      const data = (await res.json()) as Partial<MpesaPromptSession> & { error?: string };
      if (!res.ok || !data.checkoutRequestId) {
        setError(data.error || 'Could not send M-Pesa STK prompt. Check the phone number and try again.');
        return;
      }

      setMpesaSession({
        checkoutRequestId: data.checkoutRequestId,
        status: data.status ?? 'pending',
        phone: data.phone ?? targetPhone,
        amount: data.amount ?? parsedAmount,
        receiptNumber: data.receiptNumber,
        message:
          (data as { customerMessage?: string }).customerMessage ||
          data.message ||
          `M-Pesa prompt sent for ${formatKes(parsedAmount)}.`,
        mode: data.mode ?? 'preview',
      });
    } catch {
      setError('Unable to reach the M-Pesa payment gateway. Please try again.');
    } finally {
      setMpesaLoading(false);
    }
  };

  const handlePreviewAction = async (action: 'confirm' | 'cancel') => {
    if (!mpesaSession) return;
    resetFormMessages();
    setMpesaLoading(true);
    try {
      const res = await fetch('/api/mpesa/preview-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkoutRequestId: mpesaSession.checkoutRequestId,
          action,
        }),
      });
      const data = (await res.json()) as MpesaPromptSession & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not update M-Pesa prompt status.');
        return;
      }
      setMpesaSession(data);
    } catch {
      setError('Unable to update M-Pesa prompt status.');
    } finally {
      setMpesaLoading(false);
    }
  };

  const fillDemoUser = (emailToFill: string) => {
    const match = users.find((u) => u.email.toLowerCase() === emailToFill.toLowerCase());
    if (!match) return;
    setRole(match.role);
    setMode('login');
    setEmail(match.email);
    setPassword(match.password);
    setError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    resetFormMessages();

    if (mode === 'login') {
      const found = users.find(
        (u) =>
          u.email.trim().toLowerCase() === email.trim().toLowerCase() &&
          u.role === role
      );
      if (!found) {
        setError(
          `No ${role} account found for ${email.trim()}. Switch to Register or verify your selected role.`
        );
        return;
      }
      if (found.password !== password) {
        setError('Incorrect password. Please try again.');
        return;
      }
      onLogin(found);
      return;
    }

    // Registration validation
    if (!name.trim() || !email.trim() || !phone.trim() || password.length < 6) {
      setError('Please complete name, email, phone number, and a password (min 6 characters).');
      return;
    }

    const emailTaken = users.some(
      (u) => u.email.trim().toLowerCase() === email.trim().toLowerCase()
    );
    if (emailTaken) {
      setError('An account with this email already exists. Please sign in instead.');
      return;
    }

    if (role === 'landlord') {
      if (!businessName.trim() || !nationalIdOrPermit.trim()) {
        setError('Please enter your property or business name and National ID / Permit number.');
        return;
      }
      if (!mpesaSession || mpesaSession.status !== 'paid' || !mpesaSession.receiptNumber) {
        setError(
          `Please send and confirm the ${formatKes(LANDLORD_REGISTRATION_FEE_KES)} M-Pesa prompt on your phone before submitting registration.`
        );
        return;
      }
      if (mpesaSession.amount < LANDLORD_REGISTRATION_FEE_KES) {
        setError(
          `Landlord verification requires at least ${formatKes(LANDLORD_REGISTRATION_FEE_KES)}. Please prompt M-Pesa with ${formatKes(LANDLORD_REGISTRATION_FEE_KES)} before registering.`
        );
        return;
      }

      const newLandlord: User = {
        id: `landlord-${Date.now()}`,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: phone.trim(),
        role: 'landlord',
        businessName: businessName.trim(),
        nationalIdOrPermit: nationalIdOrPermit.trim(),
        registrationFeeAmount: mpesaSession.amount,
        registrationPaymentRef: mpesaSession.receiptNumber.toUpperCase(),
        approvalStatus: 'pending',
        registeredAt: new Date().toISOString(),
      };

      onRegister(newLandlord);
      return;
    }

    // Student registration
    const newStudent: User = {
      id: `student-${Date.now()}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      phone: phone.trim(),
      role: 'student',
      studentRegNo: studentRegNo.trim() || undefined,
      registeredAt: new Date().toISOString(),
    };
    onRegister(newStudent);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6]">
      <header className="bg-[#0B2820] text-white border-b border-emerald-950/80">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <span className="font-display text-xl font-bold tracking-tight text-white">
            TaitaStay
          </span>
          <span className="text-xs font-medium text-amber-300">
            Taita Taveta University · Student Housing Gateway
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch w-full">
          {/* Left: University Housing Overview */}
          <section className="lg:col-span-6 bg-[#0B2820] text-white border border-emerald-950 rounded-lg overflow-hidden flex flex-col justify-between shadow-sm">
            <div className="p-6 sm:p-8 space-y-5">
              <p className="text-xs font-semibold text-amber-300 tracking-wide">
                Voi &amp; Ngerenyi Off-Campus Rentals
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight leading-[1.15] text-balance">
                Dedicated portals for TTU students, verified landlords, and housing admins
              </h1>
              <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
                Sign in to find affordable, comfortable, and convenient houses around the campus.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
                <div className="p-3.5 bg-white/8 border border-white/15 rounded-md space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>Student Portal</span>
                  </div>
                  <p className="text-emerald-100/85">
                    Filter by rent in KES, gauge walking distance to TTU, and request viewing slots.
                  </p>
                </div>
                <div className="p-3.5 bg-white/8 border border-white/15 rounded-md space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <CalendarClock className="w-4 h-4 shrink-0" />
                    <span>Landlord Portal</span>
                  </div>
                  <p className="text-emerald-100/85">
                    Register at {formatKes(LANDLORD_REGISTRATION_FEE_KES)} via M-Pesa, post units, and auto-schedule viewings.
                  </p>
                </div>
                <div className="p-3.5 bg-white/8 border border-white/15 rounded-md space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <BadgeCheck className="w-4 h-4 shrink-0" />
                    <span>Admin Console</span>
                  </div>
                  <p className="text-emerald-100/85">
                    Verify landlord M-Pesa registration payments and moderate published listings.
                  </p>
                </div>
              </div>
            </div>

            <div className="relative h-56 sm:h-64 bg-emerald-950 border-t border-white/10">
              <img
                src={HERO_IMAGE}
                alt="Student housing near Taita Taveta University with Taita Hills in the background"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B2820]/70 via-transparent to-transparent pointer-events-none" />
            </div>
          </section>

          {/* Right: Login / Registration Window */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden flex flex-col justify-between">
            <div className="p-6 sm:p-8 space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  {mode === 'login' ? 'Sign in to your portal' : 'Create your account'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Your account role routes you directly to the Student, Landlord, or Admin webpage.
                </p>
              </div>

              {/* Role selector */}
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-2">
                  Select Account Role
                </span>
                <div className="grid grid-cols-3 gap-2 p-1 bg-[#EEF2F0] rounded-md">
                  <button
                    type="button"
                    onClick={() => handleRoleChange('student')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                      role === 'student'
                        ? 'bg-[#0B2820] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <GraduationCap className="w-4 h-4 shrink-0" />
                    <span>Student</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRoleChange('landlord')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                      role === 'landlord'
                        ? 'bg-[#0B2820] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>Landlord</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRoleChange('admin')}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                      role === 'admin'
                        ? 'bg-[#0B2820] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Admin</span>
                  </button>
                </div>
              </div>

              {/* Login / Register Toggle */}
              {role !== 'admin' && (
                <div className="flex border-b border-slate-200 text-sm font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      resetFormMessages();
                    }}
                    className={`pb-2.5 px-4 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'login'
                        ? 'border-emerald-700 text-emerald-800 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      resetFormMessages();
                    }}
                    className={`pb-2.5 px-4 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'register'
                        ? 'border-emerald-700 text-emerald-800 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {role === 'landlord'
                      ? `Register Landlord (${formatKes(LANDLORD_REGISTRATION_FEE_KES)} Fee)`
                      : 'Register Student'}
                  </button>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2.5 p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="flex items-start gap-2.5 p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={
                            role === 'student' ? 'e.g. Brian Ochieng' : 'e.g. Grace Mwacharo'
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+254 712 345 678"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        />
                      </div>
                    </div>

                    {role === 'student' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          TTU Student Reg. Number (Optional)
                        </label>
                        <input
                          type="text"
                          value={studentRegNo}
                          onChange={(e) => setStudentRegNo(e.target.value)}
                          placeholder="TU01-BE211-0123/2025"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        />
                      </div>
                    )}

                    {role === 'landlord' && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Residence / Business Name
                            </label>
                            <input
                              type="text"
                              required
                              value={businessName}
                              onChange={(e) => setBusinessName(e.target.value)}
                              placeholder="e.g. Voi Campus Heights"
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              National ID / Permit No.
                            </label>
                            <input
                              type="text"
                              required
                              value={nationalIdOrPermit}
                              onChange={(e) => setNationalIdOrPermit(e.target.value)}
                              placeholder="ID-31209844"
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                            />
                          </div>
                        </div>

                        <div className="p-4 bg-[#F5F7F6] border border-emerald-200/80 rounded-md space-y-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <Smartphone className="w-4 h-4 text-emerald-700 shrink-0" />
                              <span>School Registration Fee via M-Pesa</span>
                            </span>
                            <span className="font-mono font-bold text-emerald-800 tabular-nums">
                              {formatKes(LANDLORD_REGISTRATION_FEE_KES)}
                            </span>
                          </div>

                          <p className="text-xs text-slate-600 leading-relaxed">
                            Enter your M-Pesa phone number and payment amount (school registration fee is {formatKes(LANDLORD_REGISTRATION_FEE_KES)}) to receive an STK Push prompt on your handset. Rent payments are never handled on this site.
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                M-Pesa Phone
                              </label>
                              <input
                                type="tel"
                                value={mpesaPhone}
                                disabled={mpesaSession?.status === 'paid' || mpesaLoading}
                                onChange={(e) => {
                                  setMpesaPhoneEdited(true);
                                  setMpesaPhone(e.target.value);
                                }}
                                placeholder="0712 345 678"
                                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Amount (KES)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={150000}
                                step={1}
                                value={mpesaAmount}
                                disabled={mpesaSession?.status === 'paid' || mpesaLoading}
                                onChange={(e) => {
                                  setMpesaAmount(e.target.value);
                                  if (mpesaSession && mpesaSession.status !== 'paid') {
                                    setMpesaSession(null);
                                  }
                                }}
                                placeholder="500"
                                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700 disabled:bg-slate-100 tabular-nums"
                              />
                            </div>
                            <div className="sm:col-span-4 flex items-end">
                              <button
                                type="button"
                                disabled={mpesaLoading || mpesaSession?.status === 'paid'}
                                onClick={handleTriggerMpesaPrompt}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 rounded-md transition-colors whitespace-nowrap cursor-pointer h-[38px]"
                              >
                                {mpesaLoading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Smartphone className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {mpesaSession?.status === 'paid'
                                    ? 'M-Pesa Paid'
                                    : mpesaSession?.status === 'pending'
                                      ? 'Resend Prompt'
                                      : `Prompt KES ${Number(mpesaAmount) > 0 ? Number(mpesaAmount).toLocaleString() : LANDLORD_REGISTRATION_FEE_KES}`}
                                </span>
                              </button>
                            </div>
                          </div>

                          {mpesaSession?.status === 'pending' && (
                            <div className="p-3 bg-white border border-emerald-200 rounded-md space-y-2.5">
                              <div className="flex items-start gap-2 text-xs text-slate-800">
                                <Loader2 className="w-4 h-4 text-emerald-700 animate-spin shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    STK Push Prompt Active (+{mpesaSession.phone})
                                  </p>
                                  <p className="text-slate-600 mt-0.5">
                                    {mpesaSession.message} Check your handset and enter your M-Pesa PIN to authorize {formatKes(mpesaSession.amount)}.
                                  </p>
                                </div>
                              </div>

                              {mpesaSession.mode === 'preview' && (
                                <div className="pt-2 border-t border-slate-100 space-y-2">
                                  <p className="text-[11px] text-slate-500">
                                    Sandbox preview prompt (configure Daraja secrets for live SIM push):
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      disabled={mpesaLoading}
                                      onClick={() => handlePreviewAction('confirm')}
                                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-sm cursor-pointer"
                                    >
                                      Confirm on Phone ({formatKes(mpesaSession.amount)} Paid)
                                    </button>
                                    <button
                                      type="button"
                                      disabled={mpesaLoading}
                                      onClick={() => handlePreviewAction('cancel')}
                                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-sm cursor-pointer"
                                    >
                                      Cancel Prompt
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {(mpesaSession?.status === 'cancelled' || mpesaSession?.status === 'failed') && (
                            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-md flex items-center justify-between gap-2 text-xs text-amber-900">
                              <span>{mpesaSession.message}</span>
                              <button
                                type="button"
                                onClick={handleTriggerMpesaPrompt}
                                className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold bg-white border border-amber-300 rounded-sm hover:bg-amber-100 cursor-pointer shrink-0"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Retry</span>
                              </button>
                            </div>
                          )}

                          {mpesaSession?.status === 'paid' && (
                            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex items-center justify-between gap-3 text-xs text-emerald-950">
                              <div className="flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                <span>
                                  M-Pesa payment confirmed for Admin verification.
                                </span>
                              </div>
                              <span className="font-mono font-bold text-emerald-800 shrink-0">
                                {mpesaSession.receiptNumber}
                              </span>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={
                      role === 'student'
                        ? 'name@students.ttu.ac.ke'
                        : role === 'landlord'
                          ? 'owner@residence.co.ke'
                          : 'admin@taitastay.ac.ke'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                >
                  {mode === 'login'
                    ? `Sign In to ${role === 'student' ? 'Student' : role === 'landlord' ? 'Landlord' : 'Admin'} Page`
                    : role === 'landlord'
                      ? `Submit Landlord Registration (${formatKes(LANDLORD_REGISTRATION_FEE_KES)})`
                      : 'Create Student Account'}
                </button>
              </form>

              {/* Quick Demo Access */}
              {mode === 'login' && (
                <div className="pt-4 border-t border-slate-200">
                  <p className="text-xs font-medium text-slate-500 mb-2">
                    Quick Demo Accounts (click to pre-fill):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {role === 'student' && (
                      <button
                        type="button"
                        onClick={() => fillDemoUser('faith.mwangi@students.ttu.ac.ke')}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        Student: Faith Mwangi
                      </button>
                    )}
                    {role === 'landlord' && (
                      <>
                        <button
                          type="button"
                          onClick={() => fillDemoUser('jmwakio@taitaresidence.co.ke')}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          Approved: Joseph Mwakio
                        </button>
                        <button
                          type="button"
                          onClick={() => fillDemoUser('smwamburi@ngerenyiapartments.co.ke')}
                          className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md cursor-pointer"
                        >
                          Pending: Samuel Mwamburi
                        </button>
                      </>
                    )}
                    {role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => fillDemoUser('admin@taitastay.ac.ke')}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        Admin: TTU Housing Office
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 sm:px-8 py-3.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
              Rent payments are not supported on this website. Always inspect properties in person before making rental payments.
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
