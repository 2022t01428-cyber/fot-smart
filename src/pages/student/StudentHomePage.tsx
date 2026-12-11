import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, QrCode } from 'lucide-react';
import { StudentLayout } from '../../components/Layout.tsx';
import { MealWindowStatusLabel, OrderStatusLabel } from '../../components/StatusLabel.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import {
  formatCountdown,
  formatTimeDisplay,
  getColomboToday,
} from '../../shared/timeAndSlots.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { MealType, Order, Schedule } from '../../shared/types.ts';
import type { MealWindowState } from '../../shared/timeAndSlots.ts';

interface MealWindowInfo {
  meal: MealType;
  state: MealWindowState;
  closesAtUtc: string | null;
  opensAtUtc: string | null;
  schedule: Schedule | null;
}

export default function StudentHomePage() {
  const { authReady, firebaseUser, profile, needsOnboarding } = useAuth();
  const navigate = useNavigate();
  const [windows, setWindows] = useState<MealWindowInfo[]>([]);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [loading, setLoading] = useState(true);

  const today = getColomboToday();

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    if (needsOnboarding) {
      navigate('/onboarding', { replace: true });
      return;
    }
    if (profile && profile.status !== 'APPROVED') {
      navigate('/pending', { replace: true });
    }
  }, [authReady, firebaseUser, profile, needsOnboarding, navigate]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    setLoading(true);
    Promise.all([
      ...(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((meal) =>
        apiFetch<{
          meal: MealType;
          schedule: Schedule | null;
          window: { state: MealWindowState; closesAtUtc: string | null; opensAtUtc: string | null };
        }>(`/api/public/menu?date=${today}&meal=${meal}`).then((r) => ({
          meal,
          state: r.window.state,
          closesAtUtc: r.window.closesAtUtc,
          opensAtUtc: r.window.opensAtUtc,
          schedule: r.schedule,
        }))
      ),
      apiFetch<{ orders: Order[] }>('/api/orders/mine').then((r) => {
        const active = r.orders
          .filter(
            (o) =>
              o.date >= today &&
              ['PLACED', 'CONFIRMED', 'PREPARING', 'READY'].includes(o.status)
          )
          .sort(
            (a, b) =>
              a.date.localeCompare(b.date) || a.pickupSlotStart.localeCompare(b.pickupSlotStart)
          )[0];
        setActiveOrder(active || null);
      }),
    ])
      .then((results) => {
        const mealRes = results.slice(0, 3) as MealWindowInfo[];
        setWindows(mealRes);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [firebaseUser, today]);

  return (
    <StudentLayout>
      <div className="space-y-8">
        {/* Greeting Header */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              {profile?.normalizedIndex || ''} · {today}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
              Hello, {profile?.fullName?.split(' ')[0] || 'Student'}
            </h1>
          </div>

          {profile?.orderingPausedUntil &&
            new Date(profile.orderingPausedUntil).getTime() > nowMs && (
              <div className="rounded-xl border border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
                Ordering paused due to no-show strikes until{' '}
                <span className="font-mono-tabular font-semibold">
                  {profile.orderingPausedUntil.slice(0, 10)}
                </span>
              </div>
            )}
        </section>

        {/* Active Order Spotlight */}
        {activeOrder && (
          <section className="rounded-2xl bg-[#166534] text-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="text-xs text-green-100">
                Active {UI_STRINGS.meals[activeOrder.meal]} Order
                {activeOrder.date !== today ? ` (${activeOrder.date})` : ''} · Slot{' '}
                {activeOrder.pickupSlotStart}–{activeOrder.pickupSlotEnd}
              </div>
              <div className="flex items-baseline gap-4">
                <span className="font-mono-tabular text-4xl font-bold tracking-tight">
                  {activeOrder.pickupCode}
                </span>
                <span className="text-sm text-green-100 font-mono-tabular">
                  {formatLkr(activeOrder.totalMinor)}
                </span>
              </div>
              <div className="pt-1">
                <span className="inline-block bg-white/15 px-2.5 py-1 rounded-lg">
                  <OrderStatusLabel status={activeOrder.status} />
                </span>
              </div>
            </div>

            <Link
              to={`/orders/${activeOrder.id}`}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-white text-[#166534] font-semibold text-sm hover:bg-green-50 transition-colors shrink-0"
            >
              <QrCode className="w-4 h-4" />
              <span>Track &amp; Show QR</span>
            </Link>
          </section>
        )}

        {/* Breakfast / Lunch / Dinner Live Cards */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold">Today&apos;s Meals</h2>

          {loading ? (
            <div className="grid md:grid-cols-3 gap-6">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-48 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-6">
              {windows.map((w) => {
                const closeMs = w.closesAtUtc ? new Date(w.closesAtUtc).getTime() - nowMs : 0;
                const openMs = w.opensAtUtc ? new Date(w.opensAtUtc).getTime() - nowMs : 0;

                return (
                  <div
                    key={w.meal}
                    className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-bold">{UI_STRINGS.meals[w.meal]}</h3>
                        <MealWindowStatusLabel state={w.state} />
                      </div>

                      {w.schedule ? (
                        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          <div>
                            Cutoff:{' '}
                            <span className="font-mono-tabular font-semibold">
                              {formatTimeDisplay(w.schedule.closesAt)}
                            </span>
                          </div>
                          <div>
                            Pickup:{' '}
                            <span className="font-mono-tabular">
                              {formatTimeDisplay(w.schedule.collectionStart)} –{' '}
                              {formatTimeDisplay(w.schedule.collectionEnd)}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">Schedule not configured.</div>
                      )}

                      {(w.state === 'OPEN' || w.state === 'CLOSING_SOON') && closeMs > 0 && (
                        <div className="pt-1">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Ordering closes in
                          </div>
                          <div className="font-mono-tabular text-xl font-bold text-[#F97316]">
                            {formatCountdown(closeMs)}
                          </div>
                        </div>
                      )}

                      {w.state === 'UPCOMING' && openMs > 0 && (
                        <div className="pt-1">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Opens in
                          </div>
                          <div className="font-mono-tabular text-xl font-bold">
                            {formatCountdown(openMs)}
                          </div>
                        </div>
                      )}
                    </div>

                    <Link
                      to={`/menu?date=${today}&meal=${w.meal}`}
                      className="inline-flex items-center justify-between min-h-[44px] px-4 py-2 rounded-xl bg-[#166534]/10 text-[#166534] dark:bg-[#22C55E]/15 dark:text-[#4ADE80] text-sm font-semibold hover:bg-[#166534]/15 transition-colors"
                    >
                      <span>View menu</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </StudentLayout>
  );
}
