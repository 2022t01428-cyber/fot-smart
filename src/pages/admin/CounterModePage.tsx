import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { AdminGuard } from '../../components/AdminGuard.tsx';
import { AdminLayout } from '../../components/Layout.tsx';
import { OrderStatusLabel } from '../../components/StatusLabel.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { formatLkr } from '../../shared/pricingAndUnits.ts';
import { getColomboToday, getDefaultMealForColomboNow } from '../../shared/timeAndSlots.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { MealType, Order, PaidMethod } from '../../shared/types.ts';

export default function CounterModePage() {
  const [date, setDate] = useState(getColomboToday());
  const [meal, setMeal] = useState<MealType>(() => getDefaultMealForColomboNow());
  const [paidMethod, setPaidMethod] = useState<PaidMethod>('CASH');
  const [lookupInput, setLookupInput] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [upcomingOrders, setUpcomingOrders] = useState<Order[]>([]);
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const loadQueue = () => {
    apiFetch<{ orders: Order[] }>(`/api/admin/orders?date=${date}&meal=${meal}`)
      .then((res) => {
        const active = (res.orders || []).filter((o) =>
          ['CONFIRMED', 'PREPARING', 'READY'].includes(o.status)
        );
        setUpcomingOrders(active);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadQueue();
    const t = setInterval(loadQueue, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, meal]);

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => {
      void stopScanner();
    };
  }, []);

  const startScanner = async () => {
    setScanning(true);
    setTimeout(async () => {
      try {
        const scanner = new Html5Qrcode('counter-qr-reader');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            await stopScanner();
            await handleQrCollect(decodedText);
          },
          () => {}
        );
      } catch {
        toast.error('Camera unavailable. Enter pickup code or index manually.');
        setScanning(false);
      }
    }, 100);
  };

  const handleQrCollect = async (token: string) => {
    setProcessing(true);
    try {
      const res = await apiFetch<{ ok: boolean; order: Order }>('/api/admin/orders/collect-qr', {
        method: 'POST',
        body: JSON.stringify({ token, paidMethod }),
      });
      setSelectedOrder(res.order);
      toast.success(`Collected ${res.order.pickupCode} (${paidMethod})!`);
      loadQueue();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'QR collection failed.');
    } finally {
      setProcessing(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    try {
      const res = await apiFetch<{ orders: Order[] }>('/api/admin/orders/collect-lookup', {
        method: 'POST',
        body: JSON.stringify({ query: lookupInput, date, meal }),
      });
      if (res.orders.length === 0) {
        toast.error('No matching order found for today.');
        setSelectedOrder(null);
      } else {
        setSelectedOrder(res.orders[0]);
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Lookup failed.');
    }
  };

  const handleOneTapCollect = async (order: Order, method: PaidMethod) => {
    setProcessing(true);
    try {
      // Advance through READY if needed then COLLECTED
      if (order.status === 'CONFIRMED' || order.status === 'PREPARING') {
        await apiFetch(`/api/admin/orders/${order.id}/transition`, {
          method: 'POST',
          body: JSON.stringify({ toStatus: 'READY' }),
        });
      }
      const res = await apiFetch<{ ok: boolean; order: Order }>(
        `/api/admin/orders/${order.id}/transition`,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus: 'COLLECTED', paidMethod: method }),
        }
      );
      setSelectedOrder(res.order);
      toast.success(`Order ${res.order.pickupCode} marked Paid (${method}) & Collected!`);
      loadQueue();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not collect order.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <AdminGuard minRole="STAFF">
      <AdminLayout title="Counter Mode">
        <div className="space-y-6">
          {/* Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono-tabular"
              />
              {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMeal(m)}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold ${
                    meal === m
                      ? 'bg-[#166534] text-white'
                      : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {UI_STRINGS.meals[m]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Default QR Payment:</span>
              {(['CASH', 'LANKAQR'] as PaidMethod[]).map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPaidMethod(pm)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-bold ${
                    paidMethod === pm
                      ? 'bg-[#F97316] text-white'
                      : 'border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Left: Scanner & Search + Selected Order */}
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <form onSubmit={handleLookup} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={lookupInput}
                      onChange={(e) => setLookupInput(e.target.value)}
                      placeholder="Pickup code (L-014) or Index (2022T01428)"
                      className="w-full min-h-[52px] pl-11 pr-4 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-base font-mono-tabular uppercase"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[52px] px-6 rounded-xl bg-[#166534] text-white font-semibold text-sm"
                  >
                    Find
                  </button>
                  <button
                    type="button"
                    onClick={scanning ? stopScanner : startScanner}
                    className="min-h-[52px] px-5 rounded-xl bg-[#F97316] text-white font-semibold text-sm inline-flex items-center gap-2"
                  >
                    {scanning ? <X className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
                    <span>{scanning ? 'Stop' : 'Scan QR'}</span>
                  </button>
                </form>

                {scanning && (
                  <div id="counter-qr-reader" className="w-full max-w-sm mx-auto rounded-xl overflow-hidden" />
                )}
              </div>

              {selectedOrder && (
                <div className="rounded-2xl bg-white dark:bg-[#131B24] border-2 border-[#166534] p-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="font-mono-tabular text-4xl font-bold text-[#166534] dark:text-[#4ADE80]">
                        {selectedOrder.pickupCode}
                      </div>
                      <div className="text-sm font-semibold mt-1">
                        {selectedOrder.studentName} ·{' '}
                        <span className="font-mono-tabular">{selectedOrder.studentIndex}</span>
                      </div>
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        Slot {selectedOrder.pickupSlotStart}–{selectedOrder.pickupSlotEnd} ·{' '}
                        {UI_STRINGS.diningMethods[selectedOrder.diningMethod]}
                      </div>
                    </div>
                    <OrderStatusLabel status={selectedOrder.status} />
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
                    {selectedOrder.items.map((it, idx) => (
                      <div key={idx} className="py-2.5 flex justify-between text-base">
                        <span className="font-medium">
                          {it.quantity} × {it.foodName} ({it.variantName})
                        </span>
                        <span className="font-mono-tabular font-semibold">
                          {formatLkr(it.subtotalMinor)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xl font-bold">
                    <span>Amount Due</span>
                    <span className="font-mono-tabular text-[#166534] dark:text-[#4ADE80]">
                      {formatLkr(selectedOrder.totalMinor)}
                    </span>
                  </div>

                  {selectedOrder.status !== 'COLLECTED' &&
                  selectedOrder.status !== 'CANCELLED' &&
                  selectedOrder.status !== 'NO_SHOW' ? (
                    <div className="grid sm:grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => handleOneTapCollect(selectedOrder, 'CASH')}
                        className="min-h-[60px] rounded-2xl bg-[#166534] text-white font-bold text-base hover:bg-green-800 flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        <span>Paid CASH + Collect</span>
                      </button>
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => handleOneTapCollect(selectedOrder, 'LANKAQR')}
                        className="min-h-[60px] rounded-2xl bg-[#F97316] text-white font-bold text-base hover:bg-orange-600 flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        <span>Paid LANKAQR + Collect</span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                      Order finalized: {selectedOrder.status}{' '}
                      {selectedOrder.paidMethod ? `(${selectedOrder.paidMethod})` : ''}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Upcoming Slots Queue */}
            <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h2 className="font-bold text-base">
                Upcoming &amp; Ready Queue ({upcomingOrders.length})
              </h2>
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                {upcomingOrders.length === 0 ? (
                  <p className="text-sm text-slate-500">No pending orders in queue.</p>
                ) : (
                  upcomingOrders.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedOrder(o)}
                      className={`w-full min-h-[64px] p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                        selectedOrder?.id === o.id
                          ? 'border-[#166534] bg-[#166534]/5'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-tabular text-lg font-bold text-[#166534] dark:text-[#4ADE80]">
                            {o.pickupCode}
                          </span>
                          <span className="text-xs font-mono-tabular text-slate-500">
                            {o.pickupSlotStart}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[200px]">
                          {o.items.map((i) => `${i.quantity}× ${i.foodName}`).join(', ')}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <OrderStatusLabel status={o.status} />
                        <div className="font-mono-tabular text-xs font-bold mt-0.5">
                          {formatLkr(o.totalMinor)}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </AdminLayout>
    </AdminGuard>
  );
}
