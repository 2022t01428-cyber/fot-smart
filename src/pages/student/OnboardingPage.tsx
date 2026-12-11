import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { StudentLayout } from '../../components/Layout.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { apiFetch, ApiError } from '../../lib/api.ts';
import { uploadImageWithFallback } from '../../lib/firebase.ts';
import { onboardingSchema } from '../../shared/validation.ts';
import type { Department, UserDoc } from '../../shared/types.ts';
import { z } from 'zod';

type OnboardingFormValues = z.infer<typeof onboardingSchema>;

export default function OnboardingPage() {
  const { authReady, firebaseUser, profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      fullName: profile?.fullName || firebaseUser?.displayName || '',
      indexNumber: profile?.indexNumber || '',
      departmentId: profile?.departmentId || '',
      contactNumber: profile?.contactNumber || '',
      photoURL: profile?.photoURL || firebaseUser?.photoURL || '',
    },
  });

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/login', { replace: true });
      return;
    }
    if (profile && profile.status !== 'REJECTED') {
      navigate(profile.status === 'APPROVED' ? '/home' : '/pending', { replace: true });
    }
  }, [authReady, firebaseUser, profile, navigate]);

  useEffect(() => {
    if (firebaseUser) {
      if (!watch('fullName')) setValue('fullName', firebaseUser.displayName || '');
      if (!watch('photoURL')) setValue('photoURL', firebaseUser.photoURL || '');
    }
  }, [firebaseUser, setValue, watch]);

  useEffect(() => {
    apiFetch<{ departments: Department[] }>('/api/public/bootstrap')
      .then((res) => setDepartments(res.departments || []))
      .catch(() => {});
  }, []);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Please upload a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Photo must be under 2 MB.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const { url, usedFallback } = await uploadImageWithFallback(
        file,
        `students/${firebaseUser.uid}/avatar.webp`
      );
      setValue('photoURL', url);
      toast.success(usedFallback ? 'Compressed photo attached.' : 'Photo uploaded.');
    } catch {
      toast.error('Could not process photo; using Google profile photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const onSubmit = async (values: OnboardingFormValues) => {
    try {
      const res = await apiFetch<{ ok: boolean; profile: UserDoc }>('/api/auth/onboarding', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      await refreshProfile();
      if (res.profile.status === 'APPROVED') {
        toast.success('Registration complete! Welcome to FoT Smart Canteen.');
        navigate('/home', { replace: true });
      } else {
        toast.info('Registration submitted for manager approval.');
        navigate('/pending', { replace: true });
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Onboarding failed.');
    }
  };

  const photoPreview = watch('photoURL');

  return (
    <StudentLayout>
      <div className="max-w-lg mx-auto py-4">
        <div className="rounded-2xl bg-white dark:bg-[#131B24] border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Complete Student Registration</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Verify your Faculty of Technology index number and contact details once.
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">University Email</label>
              <input
                type="email"
                readOnly
                value={firebaseUser?.email || ''}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-500 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" htmlFor="fullName">
                Full Name
              </label>
              <input
                id="fullName"
                type="text"
                {...register('fullName')}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-sm"
              />
              {errors.fullName && (
                <p className="text-xs text-red-600 mt-1">{errors.fullName.message}</p>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5" htmlFor="indexNumber">
                  FoT Index Number
                </label>
                <input
                  id="indexNumber"
                  type="text"
                  placeholder="2022T01428"
                  {...register('indexNumber')}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-sm font-mono-tabular uppercase"
                />
                {errors.indexNumber && (
                  <p className="text-xs text-red-600 mt-1">{errors.indexNumber.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5" htmlFor="contactNumber">
                  Mobile Number (Sri Lanka)
                </label>
                <input
                  id="contactNumber"
                  type="tel"
                  placeholder="0771234567"
                  {...register('contactNumber')}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-sm font-mono-tabular"
                />
                {errors.contactNumber && (
                  <p className="text-xs text-red-600 mt-1">{errors.contactNumber.message}</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" htmlFor="departmentId">
                Department
              </label>
              <select
                id="departmentId"
                {...register('departmentId')}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#0B1117] border border-slate-300 dark:border-slate-700 text-sm"
              >
                <option value="">Select your FoT department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
              {errors.departmentId && (
                <p className="text-xs text-red-600 mt-1">{errors.departmentId.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Profile Photo (Optional)</label>
              <div className="flex items-center gap-4">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Profile preview"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-slate-200 dark:bg-slate-800" />
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  disabled={uploadingPhoto}
                  className="text-xs text-slate-600 dark:text-slate-300"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || uploadingPhoto}
              className="w-full min-h-[48px] rounded-xl bg-[#166534] text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? 'Reserving index & saving...' : 'Complete Registration'}
            </button>
          </form>
        </div>
      </div>
    </StudentLayout>
  );
}
