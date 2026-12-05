import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, Lock, Radar, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  async function handleSignIn() {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setError(msg);
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#070B16] text-slate-100 grid lg:grid-cols-12">
      <div className="lg:col-span-5 flex flex-col justify-between p-8 sm:p-12 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0A1020]">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-violet-600/20 border border-violet-500/40 flex items-center justify-center">
              <Radar className="w-5 h-5 text-violet-400" />
            </div>
            <span className="text-lg font-semibold tracking-tight text-white">Echo Nexus</span>
          </div>

          <div className="mt-14 space-y-5 max-w-md">
            <p className="text-xs font-medium tracking-wider text-violet-400">
              Proactive Organizational Intelligence
            </p>
            <h1 className="text-3xl sm:text-4xl font-semibold text-white leading-tight">
              Never solve the same problem twice.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Transform scattered postmortems, architecture decisions, and meeting transcripts into a
              living memory that surfaces proven solutions before teams repeat past work.
            </p>
          </div>
        </div>

        <div className="mt-12 space-y-6 max-w-md">
          {error && (
            <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <span>{loading ? 'Connecting account...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-4 border-t border-white/10 space-y-2.5 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-violet-400 shrink-0" />
              <span>Workspace-isolated memory enforced by Firebase Auth &amp; Firestore rules</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Evidence-grounded retrieval with server-side Gemini inference</span>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 relative overflow-hidden bg-[#070B16] flex items-center justify-center p-8 lg:p-16">
        {!imgFailed ? (
          <img
            src="/src/assets/images/echo_nexus_hero_1796454860768.jpg"
            alt="Echo Nexus organizational knowledge constellation"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full max-h-[620px] object-cover rounded-xl border border-white/10"
          />
        ) : (
          <div className="w-full h-full min-h-[380px] rounded-xl border border-white/10 bg-gradient-to-br from-[#0F172A] via-[#131B38] to-[#070B16] flex items-center justify-center p-10">
            <div className="text-center space-y-2 max-w-sm">
              <Radar className="w-10 h-10 text-violet-400 mx-auto" />
              <p className="text-base font-medium text-white">Organizational Knowledge Graph</p>
              <p className="text-xs text-slate-400">
                Projects, incidents, decisions, and solutions connected automatically across teams.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
