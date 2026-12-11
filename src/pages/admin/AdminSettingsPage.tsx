import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from '../../components/Layout.tsx';
import { apiFetch } from '../../lib/api.ts';
import type { Department, Faculty, GlobalSettings } from '../../shared/types.ts';

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<GlobalSettings | null>(null);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        settings: GlobalSettings;
        faculties: Faculty[];
        departments: Department[];
      }>('/api/admin/settings');
      setSettings(res.settings);
      setFaculties(res.faculties);
      setDepartments(res.departments);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          approvalMode: settings.approvalMode,
          acceptanceMode: settings.acceptanceMode,
          closingSoonMinutes: Number(settings.closingSoonMinutes),
          maxQtyPerItem: Number(settings.maxQtyPerItem),
          maxActiveOrdersPerMeal: Number(settings.maxActiveOrdersPerMeal),
          noShowGraceMinutes: Number(settings.noShowGraceMinutes),
          noShowStrikeLimit: Number(settings.noShowStrikeLimit),
          noShowWindowDays: Number(settings.noShowWindowDays),
          noShowPauseDays: Number(settings.noShowPauseDays),
          announcementBanner: settings.announcementBanner,
          announcementEnabled: settings.announcementEnabled,
        }),
      });
      toast.success('Global policy settings saved');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleRotateDisplayToken = async () => {
    try {
      const res = await apiFetch<{ displayToken: string }>('/api/admin/settings/rotate-display-token', {
        method: 'POST',
      });
      setSettings((prev) => (prev ? { ...prev, displayToken: res.displayToken } : null));
      toast.success('TV Queue Display token rotated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to rotate token');
    }
  };

  const handleSeedDefaults = async () => {
    try {
      await apiFetch('/api/admin/settings/seed-defaults', { method: 'POST' });
      toast.success('FoT Faculty, Departments, Categories, and Schedules initialized');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Seed failed');
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim() || !deptCode.trim()) return;
    try {
      await apiFetch('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify({
          id: '',
          facultyId: faculties[0]?.id || 'fot',
          name: deptName.trim(),
          code: deptCode.trim().toUpperCase(),
          isActive: true,
        }),
      });
      setDeptName('');
      setDeptCode('');
      toast.success('Department saved');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save department');
    }
  };

  return (
    <AdminLayout title="System Settings & Faculty Rules">
      {loading || !settings ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading system settings...</div>
      ) : (
        <div className="max-w-4xl space-y-6">
          {/* Quick Setup Card */}
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-bold text-sm">FoT Pilot Configuration Bootstrap</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Seeds FoT Faculty (`^\d{4}T\d{5}$`), standard FoT departments (ICT, EGT, BST, IAT, AT), categories, and Breakfast/Lunch/Dinner schedules.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSeedDefaults()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#166534] text-[#166534] dark:text-[#4ADE80] text-xs font-semibold hover:bg-[#166534]/5"
            >
              <Sparkles className="w-4 h-4" />
              Initialize FoT Defaults
            </button>
          </div>

          <form
            onSubmit={handleSave}
            className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-5"
          >
            <h2 className="font-bold text-base">Operational Policies</h2>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Student Onboarding Approval</label>
                <select
                  value={settings.approvalMode}
                  onChange={(e) =>
                    setSettings({ ...settings, approvalMode: e.target.value as 'AUTO' | 'MANUAL' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
                >
                  <option value="AUTO">AUTO (Instant @stu.cmb.ac.lk)</option>
                  <option value="MANUAL">MANUAL (Manager Approval)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Order Acceptance Mode</label>
                <select
                  value={settings.acceptanceMode}
                  onChange={(e) =>
                    setSettings({ ...settings, acceptanceMode: e.target.value as 'AUTO' | 'MANUAL' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131B24]"
                >
                  <option value="AUTO">AUTO (Confirmed on Checkout)</option>
                  <option value="MANUAL">MANUAL (Staff Confirms PLACED)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Closing Soon Warning (mins)</label>
                <input
                  type="number"
                  value={settings.closingSoonMinutes}
                  onChange={(e) =>
                    setSettings({ ...settings, closingSoonMinutes: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Max Qty Per Item / Order</label>
                <input
                  type="number"
                  value={settings.maxQtyPerItem}
                  onChange={(e) => setSettings({ ...settings, maxQtyPerItem: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Max Active Orders / Meal</label>
                <input
                  type="number"
                  value={settings.maxActiveOrdersPerMeal}
                  onChange={(e) =>
                    setSettings({ ...settings, maxActiveOrdersPerMeal: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">No-Show Grace (mins)</label>
                <input
                  type="number"
                  value={settings.noShowGraceMinutes}
                  onChange={(e) =>
                    setSettings({ ...settings, noShowGraceMinutes: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Strike Limit</label>
                <input
                  type="number"
                  value={settings.noShowStrikeLimit}
                  onChange={(e) =>
                    setSettings({ ...settings, noShowStrikeLimit: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Strike Window (days)</label>
                <input
                  type="number"
                  value={settings.noShowWindowDays}
                  onChange={(e) =>
                    setSettings({ ...settings, noShowWindowDays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Ordering Pause (days)</label>
                <input
                  type="number"
                  value={settings.noShowPauseDays}
                  onChange={(e) => setSettings({ ...settings, noShowPauseDays: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
                />
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.announcementEnabled}
                  onChange={(e) => setSettings({ ...settings, announcementEnabled: e.target.checked })}
                  className="w-4 h-4 accent-[#166534]"
                />
                Show Announcement Banner to Students
              </label>
              <input
                type="text"
                value={settings.announcementBanner}
                onChange={(e) => setSettings({ ...settings, announcementBanner: e.target.value })}
                placeholder="e.g. Special Kiribath available for Wednesday breakfast!"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-[#166534] text-white text-xs font-semibold disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Global Settings'}
            </button>
          </form>

          {/* TV Queue Display Token */}
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-bold text-sm">Counter TV Queue Display URL</h3>
              <p className="text-xs font-mono-tabular text-slate-500 break-all">
                /display/{settings.displayToken}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRotateDisplayToken()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              Rotate Display Token
            </button>
          </div>

          {/* Departments */}
          <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-bold text-base">FoT Departments</h3>
            <div className="flex flex-wrap gap-2">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <span className="font-mono-tabular font-bold">{d.code}</span> · {d.name}
                </div>
              ))}
            </div>
            <form onSubmit={handleAddDepartment} className="flex flex-wrap gap-2 text-xs">
              <input
                type="text"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="Code (e.g. ICT)"
                className="w-32 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-mono-tabular"
              />
              <input
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department Name"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#166534] text-white font-semibold"
              >
                Add Department
              </button>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
