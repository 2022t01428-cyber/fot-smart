import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarClock,
  ChefHat,
  ClipboardList,
  FileBarChart2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  MessageSquare,
  Moon,
  Package,
  QrCode,
  ScrollText,
  Settings,
  ShoppingBag,
  Sliders,
  Sun,
  Trash2,
  User,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/authContext.tsx';
import { useCart } from '../lib/cartStore.ts';
import { useTheme } from '../lib/theme.tsx';
import { formatLkr } from '../shared/pricingAndUnits.ts';
import { UI_STRINGS } from '../shared/strings.ts';
import { apiFetch } from '../lib/api.ts';
import { PWAInstallButton, OfflineIndicator } from './PWAComponents.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import type { Role } from '../shared/types.ts';

export function StudentLayout({ children }: { children: React.ReactNode }) {
  const { profile, firebaseUser, role, logout } = useAuth();
  const { totalItems, totalMinor, pendingConflict, confirmReplaceCart, dismissConflict } = useCart();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [announcement, setAnnouncement] = useState<{ enabled: boolean; text: string }>({
    enabled: false,
    text: '',
  });
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    apiFetch<{ publicSettings: { announcementEnabled: boolean; announcementBanner: string } }>(
      '/api/public/bootstrap'
    )
      .then((res) => {
        if (res.publicSettings?.announcementEnabled && res.publicSettings?.announcementBanner) {
          setAnnouncement({ enabled: true, text: res.publicSettings.announcementBanner });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setUnreadCount(0);
      return;
    }
    apiFetch<{ notifications: Array<{ isRead: boolean }> }>('/api/notifications')
      .then((res) => {
        setUnreadCount(res.notifications.filter((n) => !n.isRead).length);
      })
      .catch(() => {});
  }, [firebaseUser, location.pathname]);

  const isStaffUser = role === 'STAFF' || role === 'MANAGER' || role === 'SUPER_ADMIN';
  const showStickyCart =
    totalItems > 0 &&
    !location.pathname.startsWith('/cart') &&
    !location.pathname.startsWith('/checkout');

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFDF7] dark:bg-[#0B1117] text-[#17212B] dark:text-[#F1F5F9]">
      {announcement.enabled && (
        <div className="bg-[#166534] text-white text-xs font-medium px-4 py-2 text-center">
          {announcement.text}
        </div>
      )}

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-[#FFFDF7]/90 dark:bg-[#0B1117]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <Link
            to={profile ? '/home' : '/'}
            className="font-display text-lg font-bold tracking-tight text-[#166534] dark:text-[#4ADE80] whitespace-nowrap shrink-0"
          >
            {UI_STRINGS.brandName}
          </Link>

          {/* Zone 2: 4-5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <NavLink
              to={profile ? '/home' : '/'}
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors ${
                  isActive ? 'text-[#166534] dark:text-[#4ADE80] font-semibold' : ''
                }`
              }
            >
              Home
            </NavLink>
            <NavLink
              to="/menu"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors ${
                  isActive ? 'text-[#166534] dark:text-[#4ADE80] font-semibold' : ''
                }`
              }
            >
              Menu
            </NavLink>
            <NavLink
              to="/orders"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors ${
                  isActive ? 'text-[#166534] dark:text-[#4ADE80] font-semibold' : ''
                }`
              }
            >
              Orders
            </NavLink>
            <NavLink
              to="/notifications"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors ${
                  isActive ? 'text-[#166534] dark:text-[#4ADE80] font-semibold' : ''
                }`
              }
            >
              Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
            </NavLink>
            {isStaffUser ? (
              <NavLink
                to="/admin"
                className="whitespace-nowrap shrink-0 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors"
              >
                Staff Portal
              </NavLink>
            ) : (
              <NavLink
                to="/profile"
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 hover:text-[#166534] dark:hover:text-[#4ADE80] transition-colors ${
                    isActive ? 'text-[#166534] dark:text-[#4ADE80] font-semibold' : ''
                  }`
                }
              >
                Profile
              </NavLink>
            )}
          </nav>

          {/* Zone 3: Primary action + compact utilities */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            {firebaseUser ? (
              <Link
                to="/cart"
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold hover:bg-green-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-4 h-4" />
                <span className="tabular-nums">Cart ({totalItems})</span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center min-h-[40px] px-4 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold hover:bg-green-800 transition-colors whitespace-nowrap shrink-0"
              >
                Order your meal
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-28 md:pb-12">
        {children}
      </main>

      {/* Mobile Sticky Cart Bar (only when items exist, compact) */}
      {showStickyCart && (
        <div className="md:hidden fixed bottom-16 left-3 right-3 z-30">
          <button
            type="button"
            onClick={() => navigate('/cart')}
            className="w-full h-12 px-4 rounded-xl bg-[#166534] text-white flex items-center justify-between shadow-lg text-sm font-semibold"
          >
            <span className="tabular-nums">{totalItems} item(s) in cart</span>
            <span className="font-mono-tabular">{formatLkr(totalMinor)} · View Cart</span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Thumb Navigation (<= 15% sticky height cap) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 pb-safe bg-white/95 dark:bg-[#131B24]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4">
        <NavLink
          to={profile ? '/home' : '/'}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] font-medium ${
              isActive ? 'text-[#166534] dark:text-[#4ADE80]' : 'text-slate-500 dark:text-slate-400'
            }`
          }
        >
          <Home className="w-5 h-5 mb-0.5" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/menu"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] font-medium ${
              isActive ? 'text-[#166534] dark:text-[#4ADE80]' : 'text-slate-500 dark:text-slate-400'
            }`
          }
        >
          <UtensilsCrossed className="w-5 h-5 mb-0.5" />
          <span>Menu</span>
        </NavLink>
        <NavLink
          to="/orders"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] font-medium ${
              isActive ? 'text-[#166534] dark:text-[#4ADE80]' : 'text-slate-500 dark:text-slate-400'
            }`
          }
        >
          <ClipboardList className="w-5 h-5 mb-0.5" />
          <span>Orders</span>
        </NavLink>
        <NavLink
          to={firebaseUser ? '/profile' : '/login'}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center text-[11px] font-medium ${
              isActive ? 'text-[#166534] dark:text-[#4ADE80]' : 'text-slate-500 dark:text-slate-400'
            }`
          }
        >
          <User className="w-5 h-5 mb-0.5" />
          <span>{firebaseUser ? 'Profile' : 'Sign In'}</span>
        </NavLink>
      </nav>

      {/* Desktop Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-200/80 dark:border-slate-800 py-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between gap-4">
          <span>
            {UI_STRINGS.brandName} · {UI_STRINGS.facultySubtitle}
          </span>
          <div className="flex items-center gap-6">
            <Link to="/reviews" className="hover:text-slate-800 dark:hover:text-slate-200">
              My Reviews
            </Link>
            <Link to="/admin/login" className="hover:text-slate-800 dark:hover:text-slate-200">
              Staff Login
            </Link>
            {firebaseUser && (
              <button
                type="button"
                onClick={logout}
                className="hover:text-red-600 dark:hover:text-red-400"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </footer>

      <OfflineIndicator />

      <ConfirmDialog
        open={Boolean(pendingConflict)}
        title="Start a new meal cart?"
        message={
          pendingConflict
            ? `Your cart currently has items for another meal. Clear the existing cart and add ${pendingConflict.item.foodName} for ${pendingConflict.date} (${pendingConflict.meal.toLowerCase()})?`
            : ''
        }
        confirmLabel="Start new cart"
        onConfirm={confirmReplaceCart}
        onCancel={dismissConflict}
      />
    </div>
  );
}

interface NavGroupItem {
  to: string;
  label: string;
  minRole: Role;
  Icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const ADMIN_NAV: NavGroupItem[] = [
  { to: '/admin', label: 'Today Overview', minRole: 'STAFF', Icon: LayoutDashboard, end: true },
  { to: '/admin/counter', label: 'Counter Mode', minRole: 'STAFF', Icon: QrCode },
  { to: '/admin/kitchen', label: 'Kitchen Board', minRole: 'STAFF', Icon: ChefHat },
  { to: '/admin/orders', label: 'Orders & Kanban', minRole: 'STAFF', Icon: ClipboardList },
  { to: '/admin/menu', label: 'Daily Menu Builder', minRole: 'MANAGER', Icon: UtensilsCrossed },
  { to: '/admin/foods', label: 'Foods & Portions', minRole: 'MANAGER', Icon: Package },
  { to: '/admin/categories', label: 'Categories', minRole: 'MANAGER', Icon: Sliders },
  { to: '/admin/schedules', label: 'Meal Schedules', minRole: 'MANAGER', Icon: CalendarClock },
  { to: '/admin/preparation', label: 'Preparation Plan', minRole: 'MANAGER', Icon: ScrollText },
  { to: '/admin/waste', label: 'Food Waste Log', minRole: 'MANAGER', Icon: Trash2 },
  { to: '/admin/students', label: 'Students', minRole: 'MANAGER', Icon: Users },
  { to: '/admin/reviews', label: 'Reviews', minRole: 'MANAGER', Icon: MessageSquare },
  { to: '/admin/reports', label: 'Reports', minRole: 'MANAGER', Icon: FileBarChart2 },
  { to: '/admin/staff', label: 'Staff & Roles', minRole: 'SUPER_ADMIN', Icon: Users },
  { to: '/admin/settings', label: 'Settings', minRole: 'SUPER_ADMIN', Icon: Settings },
  { to: '/admin/audit', label: 'Audit Log', minRole: 'SUPER_ADMIN', Icon: Bell },
];

const ROLE_WEIGHT: Record<Role, number> = {
  STUDENT: 1,
  STAFF: 2,
  MANAGER: 3,
  SUPER_ADMIN: 4,
};

export function AdminLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { role, profile, firebaseUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const userWeight = role ? ROLE_WEIGHT[role] : 0;
  const visibleItems = ADMIN_NAV.filter((item) => userWeight >= ROLE_WEIGHT[item.minRole]);

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1117] text-[#17212B] dark:text-[#F1F5F9]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white dark:bg-[#131B24] border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <Link to="/admin" className="font-display font-bold text-[#166534] dark:text-[#4ADE80] truncate">
            FoT Canteen Ops
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#166534]/10 text-[#166534] dark:bg-[#22C55E]/15 dark:text-[#4ADE80] font-semibold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`
              }
            >
              <item.Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400">
            <div className="font-semibold text-[#17212B] dark:text-[#F1F5F9] truncate">
              {profile?.fullName || firebaseUser?.email}
            </div>
            <div>{role}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-14 px-4 sm:px-6 bg-white dark:bg-[#131B24] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <Link
              to="/menu"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Student View
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
