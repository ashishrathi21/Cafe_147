import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { getErrorMessage } from "./api";
import { useAuth } from "./AuthContext";
import { ToastBridge } from "../../lib/toast";

export default function LoginPage() {
  const { login, completeTwoFactorLogin } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [step, setStep] = useState("credentials");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await login({ email, password });
      if (data?.twoFactorRequired) {
        setChallengeToken(data.challengeToken);
        setCode("");
        setStep("twofa");
        return;
      }
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await completeTwoFactorLogin({ challengeToken, code });
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function backToCredentials() {
    setStep("credentials");
    setCode("");
    setChallengeToken("");
    setError("");
  }

  return (
    <main className="app-page-surface grid min-h-screen text-slate-100 lg:grid-cols-2">
      <section className="hidden flex-col justify-between border-r border-slate-800 bg-[#10151d] p-12 lg:flex">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-emerald-500 font-display text-sm font-black text-slate-950">
            147
          </div>
          <span className="font-display text-lg font-bold tracking-wide text-white">
            CAFE 147
          </span>
        </div>
        <div className="max-w-lg pb-8">
          <p className="mb-4 font-display text-xs font-semibold uppercase tracking-[0.22em] text-emerald-400">
            Gaming lounge & cafe management
          </p>
          <h1 className="text-5xl font-semibold leading-tight tracking-tight text-white">
            Every table, tab, and rupee accounted for.
          </h1>
          <p className="mt-5 max-w-md text-base leading-7 text-slate-400">
            Manage Snooker, Pool, PlayStation, QR orders, consolidated group
            tabs, and daily cash reconciliation from one place.
          </p>
        </div>
        <p className="text-sm text-slate-500">
          Cafe 147 · Staff & Owner Workspace
        </p>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#131820] p-8 shadow-xl">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="grid size-10 place-items-center rounded-xl bg-emerald-500 font-display text-sm font-black text-slate-950">
              147
            </div>
            <span className="font-display text-base font-bold tracking-wide text-white">
              CAFE 147
            </span>
          </div>

          {step === "twofa" ? (
            <>
              <div className="mb-8">
                <div className="mb-5 grid size-12 place-items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                  <KeyRound size={24} strokeWidth={1.8} />
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-white">
                  Two-factor check
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Enter the 6-digit code from your authenticator app, or one of
                  your saved recovery codes.
                </p>
              </div>

              <form
                autoComplete="off"
                className="space-y-5"
                onSubmit={handleVerify}
              >
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-300">
                    Authentication code
                  </span>
                  <input
                    autoComplete="one-time-code"
                    autoFocus
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-4 py-3 text-center text-lg tracking-[0.3em] text-white outline-none transition focus:border-emerald-500"
                    inputMode="numeric"
                    name="cafe147-otp"
                    onChange={(event) => setCode(event.target.value)}
                    placeholder="000000"
                    required
                    type="text"
                    value={code}
                  />
                </label>

                <ToastBridge error={error} />

                <button
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={submitting}
                  type="submit"
                >
                  {submitting ? "Verifying…" : "Verify & sign in"}
                  {!submitting && <ArrowRight size={17} />}
                </button>

                <button
                  className="w-full text-center text-xs font-medium text-slate-400 transition hover:text-slate-200"
                  onClick={backToCredentials}
                  type="button"
                >
                  Back to sign in
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-8">
                <div className="mb-5 grid size-12 place-items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                  <ShieldCheck size={24} strokeWidth={1.8} />
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-white">
                  Welcome back
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Sign in with your Cafe 147 staff or admin account.
                </p>
              </div>

              <form
                autoComplete="off"
                onSubmit={handleSubmit}
                className="space-y-5"
              >
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-300">
                    Email address
                  </span>
                  <input
                    autoComplete="off"
                    autoFocus
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-500"
                    name="cafe147-staff-email"
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="admin@cafe147.local"
                    required
                    type="email"
                    value={email}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-300">
                    Password
                  </span>
                  <input
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-500"
                    name="cafe147-staff-password"
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    required
                    type="password"
                    value={password}
                  />
                </label>

                <ToastBridge error={error} />

                <button
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={submitting}
                  type="submit"
                >
                  {submitting ? "Signing in…" : "Sign in"}
                  {!submitting && <ArrowRight size={17} />}
                </button>
              </form>
            </>
          )}

          <p className="mt-6 text-center text-xs text-slate-500">
            Access is restricted to authorized Cafe 147 staff.
          </p>
        </div>
      </section>
    </main>
  );
}
