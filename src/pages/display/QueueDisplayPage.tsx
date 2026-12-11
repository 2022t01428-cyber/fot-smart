import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase.ts';
import { apiFetch } from '../../lib/api.ts';
import { UI_STRINGS } from '../../shared/strings.ts';
import type { MealType } from '../../shared/types.ts';

interface BoardState {
  date: string;
  meal: MealType;
  preparingCodes: string[];
  readyCodes: string[];
  updatedAt: string;
}

export default function QueueDisplayPage() {
  const { token } = useParams();
  const [board, setBoard] = useState<BoardState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    const loadViaApi = () => {
      apiFetch<BoardState>(`/api/public/display/${token}`)
        .then((res) => {
          setBoard(res);
          setError(null);
        })
        .catch(() => setError('Display token is invalid or has been rotated.'));
    };

    loadViaApi();

    // Real-time Firestore listener on sanitized displayBoards/{token}
    const unsub = onSnapshot(
      doc(db, 'displayBoards', token),
      (snap) => {
        if (snap.exists()) {
          setBoard(snap.data() as BoardState);
          setError(null);
        }
      },
      () => {}
    );

    const poll = setInterval(loadViaApi, 15000);
    return () => {
      unsub();
      clearInterval(poll);
    };
  }, [token]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B1117] text-white p-8 text-center">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">Queue Display Unavailable</h1>
          <p className="text-sm text-slate-400">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B1117] text-white p-6 sm:p-10 flex flex-col">
      <header className="flex items-center justify-between border-b border-slate-800 pb-6 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#4ADE80]">
            {UI_STRINGS.brandName}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {UI_STRINGS.facultySubtitle} · Pickup Queue
          </p>
        </div>
        {board && (
          <div className="text-right font-mono-tabular">
            <div className="text-2xl font-bold">{UI_STRINGS.meals[board.meal]}</div>
            <div className="text-sm text-slate-400">{board.date}</div>
          </div>
        )}
      </header>

      <div className="flex-1 grid md:grid-cols-2 gap-8">
        {/* Now Preparing */}
        <section className="rounded-3xl bg-[#131B24] border border-slate-800 p-6 sm:p-8 flex flex-col">
          <h2 className="text-2xl font-bold text-[#FB923C] mb-6">Now Preparing</h2>
          {!board || board.preparingCodes.length === 0 ? (
            <p className="text-slate-500 text-lg">No orders currently preparing.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {board.preparingCodes.map((code) => (
                <div
                  key={code}
                  className="rounded-2xl bg-[#1B2633] border border-slate-700 py-5 text-center font-mono-tabular text-4xl font-bold text-white"
                >
                  {code}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Ready for Collection */}
        <section className="rounded-3xl bg-[#166534]/25 border-2 border-[#22C55E] p-6 sm:p-8 flex flex-col">
          <h2 className="text-2xl font-bold text-[#4ADE80] mb-6">Ready for Collection</h2>
          {!board || board.readyCodes.length === 0 ? (
            <p className="text-slate-400 text-lg">No orders ready at counter yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {board.readyCodes.map((code) => (
                <div
                  key={code}
                  className="rounded-2xl bg-[#166534] py-6 text-center font-mono-tabular text-4xl sm:text-5xl font-bold text-white shadow-lg"
                >
                  {code}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
