import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  Upload,
  ClipboardCheck,
  CopyCheck,
  Settings,
  Sun,
  Moon,
  ShieldCheck,
  Menu,
  X,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const NAV_ITEMS = [
  { to: '/', label: 'Upload', icon: Upload, end: true },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/review-queue', label: 'Needs Attention', icon: ClipboardCheck },
];

const MORE_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/duplicates', label: 'Duplicates', icon: CopyCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ROUTE_TITLES = {
  '/': 'Upload Invoice',
  '/dashboard': 'Dashboard',
  '/invoices': 'Invoices',
  '/upload': 'Upload Invoice',
  '/review-queue': 'Needs Attention',
  '/duplicates': 'Duplicate Detection',
  '/settings': 'Settings',
};

export function AppLayout() {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDetail = location.pathname.startsWith('/invoices/') && location.pathname !== '/invoices';
  const pageTitle = isDetail ? 'Invoice Review' : ROUTE_TITLES[location.pathname] || 'InvoiceGate';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#181818] border-r border-[#E5E5E0] dark:border-[#333333]">
      {/* Brand */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#E5E5E0] dark:border-[#333333]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-[#1F6F4A] dark:bg-[#2F7D57] flex items-center justify-center text-white shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#171717] dark:text-[#EAEAEA] leading-tight truncate">
              InvoiceGate
            </div>
            <div className="text-[11px] text-[#737373] dark:text-[#A1A1AA] truncate leading-tight">
              City Council AP
            </div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-[#525252] dark:text-[#A1A1AA]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[#F2F2EE] dark:bg-[#252525] text-[#171717] dark:text-[#EAEAEA]'
                  : 'text-[#525252] dark:text-[#A1A1AA] hover:bg-[#F7F7F5] dark:hover:bg-[#222222] hover:text-[#171717] dark:hover:text-[#EAEAEA]'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
        <div className="pt-4 pb-1 px-3 text-[11px] font-semibold text-[#737373] dark:text-[#A1A1AA]">
          More
        </div>
        {MORE_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-[#F2F2EE] dark:bg-[#252525] text-[#171717] dark:text-[#EAEAEA]'
                  : 'text-[#525252] dark:text-[#A1A1AA] hover:bg-[#F7F7F5] dark:hover:bg-[#222222] hover:text-[#171717] dark:hover:text-[#EAEAEA]'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom Theme + Profile */}
      <div className="p-3 border-t border-[#E5E5E0] dark:border-[#333333] space-y-2.5">
        <button
          type="button"
          onClick={toggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium border border-[#E5E5E0] dark:border-[#333333] bg-[#F7F7F5] dark:bg-[#252525] text-[#171717] dark:text-[#EAEAEA] hover:bg-[#EFEFEA] dark:hover:bg-[#2E2E2E] transition-colors"
        >
          <span>{theme === 'dark' ? 'Dark mode' : 'Light mode'}</span>
          {theme === 'dark' ? (
            <Moon className="w-3.5 h-3.5 text-[#A1A1AA]" />
          ) : (
            <Sun className="w-3.5 h-3.5 text-[#525252]" />
          )}
        </button>

        <div className="flex items-center gap-2.5 px-2 py-1">
          <div className="w-7 h-7 rounded-full bg-[#E9E9E4] dark:bg-[#2E2E2E] border border-[#D4D4CE] dark:border-[#3F3F46] flex items-center justify-center text-[11px] font-semibold text-[#171717] dark:text-[#EAEAEA]">
            AC
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#171717] dark:text-[#EAEAEA] truncate">
              Accounts Clerk
            </div>
            <div className="text-[11px] text-[#737373] dark:text-[#A1A1AA] truncate">
              Finance Department
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F7F5] dark:bg-[#121212] text-[#171717] dark:text-[#EAEAEA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-60 h-full relative z-50">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 sticky top-0 z-20 px-4 lg:px-6 flex items-center justify-between border-b border-[#E5E5E0] dark:border-[#333333] bg-white/95 dark:bg-[#181818]/95 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-[#E5E5E0] dark:border-[#333333] text-[#171717] dark:text-[#EAEAEA]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-[#737373] dark:text-[#A1A1AA] hidden sm:inline">
                  InvoiceGate
                </span>
                <span className="text-[#A3A3A3] dark:text-[#525252] hidden sm:inline">/</span>
                <h1 className="font-semibold text-[#171717] dark:text-[#EAEAEA] truncate">
                  {pageTitle}
                </h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-xs text-[#737373] dark:text-[#A1A1AA]">
              Checks every invoice before money leaves.
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-md border border-[#E5E5E0] dark:border-[#333333] bg-white dark:bg-[#252525] text-[#525252] dark:text-[#EAEAEA] hover:bg-[#F2F2EE] dark:hover:bg-[#2E2E2E] transition-colors"
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
