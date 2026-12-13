import { LogOut, User as UserIcon } from 'lucide-react';
import { User } from '../types';

export interface NavItem {
  id: string;
  label: string;
}

interface NavbarProps {
  portalLabel: string;
  navItems: NavItem[];
  activeNavId: string;
  onNavigate: (id: string) => void;
  onBrandClick: () => void;
  currentUser: User;
  onLogout: () => void;
}

export function Navbar({
  portalLabel,
  navItems,
  activeNavId,
  onNavigate,
  onBrandClick,
  currentUser,
  onLogout,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 bg-[#0B2820] text-white border-b border-emerald-950/80 shadow-xs">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Wordmark + Active Webpage Portal Context */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onBrandClick}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
          >
            TaitaStay
          </button>
          <span className="hidden sm:inline text-emerald-700" aria-hidden="true">
            /
          </span>
          <span className="hidden sm:inline text-xs font-semibold text-amber-300 whitespace-nowrap">
            {portalLabel}
          </span>
        </div>

        {/* Zone 2: Role-scoped single-line navigation links */}
        <nav
          aria-label="Portal Navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 ${
                  isActive
                    ? 'border-amber-400 text-white font-semibold'
                    : 'border-transparent text-emerald-100/80 hover:text-white hover:border-emerald-400/50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Signed-in user + Sign Out */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onLogout}
            title={`Signed in as ${currentUser.name} (${currentUser.role}) — Sign out`}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/18 border border-white/15 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <UserIcon className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="max-w-[140px] truncate">{currentUser.name}</span>
            <span className="text-emerald-300/60">·</span>
            <span className="capitalize text-emerald-100">{currentUser.role}</span>
            <LogOut className="w-3.5 h-3.5 text-emerald-200 ml-1 shrink-0" />
          </button>
        </div>
      </div>

      {/* Mobile secondary single-row nav */}
      {navItems.length > 0 && (
        <div className="md:hidden border-t border-emerald-900/80 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium bg-[#09211A]">
          {navItems.map((item) => {
            const isActive = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-amber-400 text-white font-semibold'
                    : 'border-transparent text-emerald-100/80'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
