import React from 'react';
import {
  CheckCircle2,
  Clock,
  Flame,
  PackageCheck,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import type { OrderStatus } from '../shared/types.ts';
import type { MealWindowState } from '../shared/timeAndSlots.ts';

export function OrderStatusLabel({ status }: { status: OrderStatus }) {
  const config: Record<
    OrderStatus,
    { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    PLACED: {
      label: 'Placed',
      colorClass: 'text-amber-700 dark:text-amber-400',
      Icon: Clock,
    },
    CONFIRMED: {
      label: 'Confirmed',
      colorClass: 'text-[#166534] dark:text-[#4ADE80]',
      Icon: CheckCircle2,
    },
    PREPARING: {
      label: 'Preparing',
      colorClass: 'text-[#F97316] dark:text-orange-400',
      Icon: Flame,
    },
    READY: {
      label: 'Ready at Counter',
      colorClass: 'text-emerald-700 dark:text-emerald-300',
      Icon: PackageCheck,
    },
    COLLECTED: {
      label: 'Collected',
      colorClass: 'text-slate-700 dark:text-slate-300',
      Icon: CheckCircle2,
    },
    CANCELLED: {
      label: 'Cancelled',
      colorClass: 'text-red-700 dark:text-red-400',
      Icon: XCircle,
    },
    NO_SHOW: {
      label: 'No-Show',
      colorClass: 'text-red-700 dark:text-red-400',
      Icon: AlertTriangle,
    },
  };

  const { label, colorClass, Icon } = config[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function MealWindowStatusLabel({ state }: { state: MealWindowState }) {
  const config: Record<
    MealWindowState,
    { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    OPEN: {
      label: 'Orders open',
      colorClass: 'text-[#166534] dark:text-[#4ADE80]',
      Icon: CheckCircle2,
    },
    CLOSING_SOON: {
      label: 'Closing soon',
      colorClass: 'text-[#F97316] dark:text-orange-400',
      Icon: AlertTriangle,
    },
    UPCOMING: {
      label: 'Opens later',
      colorClass: 'text-slate-600 dark:text-slate-300',
      Icon: Clock,
    },
    CLOSED: {
      label: 'Closed',
      colorClass: 'text-red-700 dark:text-red-400',
      Icon: XCircle,
    },
    UNAVAILABLE: {
      label: 'Not available',
      colorClass: 'text-slate-500 dark:text-slate-400',
      Icon: XCircle,
    },
  };

  const { label, colorClass, Icon } = config[state];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
