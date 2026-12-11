import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, QrCode, Utensils } from 'lucide-react';
import { StudentLayout } from '../../components/Layout.tsx';
import { FoodImage } from '../../components/FoodImage.tsx';
import { MealWindowStatusLabel } from '../../components/StatusLabel.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { formatTimeDisplay, getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { MealType, ResolvedMenuItem, Schedule } from '../../shared/types.ts';
import type { MealWindowState } from '../../shared/timeAndSlots.ts';

interface MenuPreviewResponse {
  date: string;
  meal: MealType;
  items: ResolvedMenuItem[];
  schedule: Schedule | null;
  window: { state: MealWindowState; closesAtUtc: string | null };
}

export default function LandingPage() {
  const [mealTab, setMealTab] = useState<MealType>(() => getDefaultMealForColomboNow());
  const [preview, setPreview] = useState<MenuPreviewResponse | null>(null);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [adminReady, setAdminReady] = useState(true);

  const today = getColomboToday();

  useEffect(() => {
    apiFetch<{ adminFirestoreReady: boolean }>('/api/public/health')
      .then((h) => setAdminReady(h.adminFirestoreReady))
      .catch(() => {});

    apiFetch<{ schedules: Schedule[] }>('/api/public/bootstrap')
      .then((res) => setSchedules(res.schedules || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    apiFetch<MenuPreviewResponse>(`/api/public/menu?date=${today}&meal=${mealTab}`)
      .then((res) => setPreview(res))
      .catch(() => setPreview(null))
      .finally(() => setLoading(false));
  }, [today, mealTab]);

  return (
    <StudentLayout>
      {!adminReady && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4 text-xs text-amber-900 dark:text-amber-200">
          Firebase server permissions for <span className="font-mono-tabular">unicanteen-83bc5</span> are not yet granted to the preview service account. See the setup instructions in README to grant Firestore & Auth roles so live menus and ordering activate.
        </div>
      )}

      {/* Hero Split */}
      <section className="grid lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center py-4 space-y-6">
          <div className="text-xs font-medium text-[#166534] dark:text-[#4ADE80]">
            {UI_STRINGS.facultySubtitle} · Pay at Counter
          </div>
          <h1
            className="font-display font-bold text-[#17212B] dark:text-[#F1F5F9] leading-[1.1] tracking-tight"
            style={{ fontSize: 'clamp(2.1rem, 4vw, 3.4rem)', textWrap: 'balance' }}
          >
            Skip the lecture-break queue at FoT Canteen.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            Pre-order Breakfast, Lunch, or Dinner with your University of Colombo student account, pick a 15-minute collection slot, and collect using your pickup code or QR.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-[#166534] text-white font-semibold text-sm hover:bg-green-800 transition-colors shadow-sm whitespace-nowrap"
            >
              <span>Order your meal</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/menu"
              className="inline-flex items-center min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Browse today&apos;s menu
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[280px] lg:min-h-[380px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
            <img
              src="/src/assets/images/hero_canteen_lunch_1796910933122.jpg"
              alt="FoT Smart Canteen fresh Sri Lankan rice and curry meal"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Meal Windows & How It Works */}
      <section className="mt-12 grid md:grid-cols-3 gap-6">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200/80 dark:border-slate-800 space-y-2">
          <Utensils className="w-5 h-5 text-[#166534] dark:text-[#4ADE80]" />
          <h2 className="font-semibold text-base">1. Pre-order before cutoff</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Sign in with your <span className="font-mono-tabular">@stu.cmb.ac.lk</span> email, choose dine-in or takeaway, and lock in your meal portions.
          </p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200/80 dark:border-slate-800 space-y-2">
          <Clock className="w-5 h-5 text-[#F97316]" />
          <h2 className="font-semibold text-base">2. Pick a 15-min slot</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Capacity-limited slots prevent counter bottlenecks between lectures so your food is freshly packed on time.
          </p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200/80 dark:border-slate-800 space-y-2">
          <QrCode className="w-5 h-5 text-[#166534] dark:text-[#4ADE80]" />
          <h2 className="font-semibold text-base">3. Pay at counter &amp; collect</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Show your pickup code or QR at the collection counter and pay via Cash or LankaQR.
          </p>
        </div>
      </section>

      {/* Today's Menu Preview */}
      <section className="mt-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Today&apos;s Menu Preview</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {today} · Colombo time
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#131B24] border border-slate-200 dark:border-slate-800">
            {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMealTab(m)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  mealTab === m
                    ? 'bg-white dark:bg-[#1B2633] text-[#166534] dark:text-[#4ADE80] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {UI_STRINGS.meals[m]}
              </button>
            ))}
          </div>
        </div>

        {preview?.window && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
            <MealWindowStatusLabel state={preview.window.state} />
            {preview.schedule && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Cutoff {formatTimeDisplay(preview.schedule.closesAt)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Pickup {formatTimeDisplay(preview.schedule.collectionStart)} –{' '}
                  {formatTimeDisplay(preview.schedule.collectionEnd)}
                </span>
              </>
            )}
          </div>
        )}

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-72 rounded-2xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
              />
            ))}
          </div>
        ) : preview && preview.items.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {preview.items.slice(0, 6).map((item) => {
              const minPrice = Math.min(...item.variants.map((v) => v.priceMinor));
              return (
                <Link
                  key={item.id}
                  to={`/menu/${item.id}?date=${today}&meal=${mealTab}`}
                  className="group rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200/80 dark:border-slate-800 overflow-hidden hover:border-[#166534]/50 transition-all"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <FoodImage
                      src={item.food.imageURL}
                      alt={item.food.name}
                      className="w-full h-full group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  </div>
                  <div className="p-4 space-y-1.5">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.food.dietaryType.replace('_', '-')} · {item.variants.length} portion option(s)
                    </div>
                    <h3 className="font-semibold text-base leading-snug">{item.food.name}</h3>
                    <div className="font-mono-tabular text-sm font-bold text-[#166534] dark:text-[#4ADE80]">
                      From {formatLkr(minPrice)}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No published {UI_STRINGS.meals[mealTab].toLowerCase()} menu for today yet.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Canteen managers publish daily menus from the Admin Portal.
            </p>
          </div>
        )}
      </section>

      {/* Meal Schedule Reference Table */}
      {schedules.length > 0 && (
        <section className="mt-12 rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200/80 dark:border-slate-800 p-6">
          <h2 className="text-lg font-bold mb-4">Daily Meal Windows (Asia/Colombo)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-4 font-medium">Meal</th>
                  <th className="py-2 pr-4 font-medium">Ordering Closes</th>
                  <th className="py-2 pr-4 font-medium">Collection Window</th>
                  <th className="py-2 pr-4 font-medium">Cancel Deadline</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((m) => {
                  const s = schedules.find((x) => x.meal === m && x.type === 'DEFAULT');
                  if (!s) return null;
                  return (
                    <tr key={m}>
                      <td className="py-3 pr-4 font-semibold">{UI_STRINGS.meals[m]}</td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {formatTimeDisplay(s.closesAt)}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {formatTimeDisplay(s.collectionStart)} – {formatTimeDisplay(s.collectionEnd)}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular">
                        {formatTimeDisplay(s.cancelDeadline)}
                      </td>
                      <td className="py-3">{s.isEnabled ? 'Active' : 'Disabled'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </StudentLayout>
  );
}
