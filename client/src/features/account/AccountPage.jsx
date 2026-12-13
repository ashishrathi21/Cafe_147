import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import QRCode from "qrcode";
import { useAuth } from "../auth/AuthContext";
import { api, getErrorMessage } from "../auth/api";
import { roleLabel } from "../../lib/permissions";
import { ToastBridge, toast } from "../../lib/toast";

const EMPTY_PASSWORD_FORM = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

export default function AccountPage() {
  const { user, refreshUser } = useAuth();

  const [passwordForm, setPasswordForm] = useState(EMPTY_PASSWORD_FORM);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Two-factor setup flow: `setup` holds the pending secret + QR while the
  // user scans it, `recoveryCodes` is shown once right after enabling.
  const [setup, setSetup] = useState(null);
  const [setupCode, setSetupCode] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [disableCode, setDisableCode] = useState("");
  const [disableBusy, setDisableBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const twoFactorEnabled = Boolean(user?.twoFactorEnabled);

  useEffect(() => {
    if (!setup?.otpauthUrl) return;
    let active = true;
    QRCode.toDataURL(setup.otpauthUrl, {
      width: 220,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((dataUrl) => {
        if (active) setSetup((prev) => (prev ? { ...prev, qrDataUrl: dataUrl } : prev));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setup?.otpauthUrl]);

  async function handleChangePassword(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError("The new password and confirmation do not match.");
      return;
    }

    setPasswordSubmitting(true);
    try {
      await api.post("/auth/change-password", {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm(EMPTY_PASSWORD_FORM);
      setNotice("Your password has been updated.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setPasswordSubmitting(false);
    }
  }

  async function startTwoFactorSetup() {
    setError("");
    setNotice("");
    setSetupBusy(true);
    try {
      const { data } = await api.post("/auth/2fa/setup");
      setRecoveryCodes(null);
      setSetupCode("");
      setSetup(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSetupBusy(false);
    }
  }

  async function confirmTwoFactorSetup(event) {
    event.preventDefault();
    setError("");
    setSetupBusy(true);
    try {
      const { data } = await api.post("/auth/2fa/enable", { code: setupCode });
      setRecoveryCodes(data.recoveryCodes);
      setSetup(null);
      setSetupCode("");
      await refreshUser();
      toast.success("Two-factor authentication is now on.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSetupBusy(false);
    }
  }

  async function handleDisableTwoFactor(event) {
    event.preventDefault();
    setError("");
    setDisableBusy(true);
    try {
      await api.post("/auth/2fa/disable", { code: disableCode });
      setDisableCode("");
      setRecoveryCodes(null);
      await refreshUser();
      toast.success("Two-factor authentication is off.");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setDisableBusy(false);
    }
  }

  async function copyText(value, key) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      toast.error("Could not copy to the clipboard.");
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          My Account
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your sign-in details and account security
        </p>
      </header>

      <ToastBridge error={error} notice={notice} />

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl border border-slate-700 bg-[#0b0f15] text-slate-300">
            <Lock size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-white">
              {user?.name}
            </h2>
            <p className="text-xs text-slate-400">
              {user?.email} · {roleLabel(user?.role)}
            </p>
          </div>
        </div>

        <form className="grid gap-3 sm:max-w-md" onSubmit={handleChangePassword}>
          <h3 className="text-sm font-semibold text-white">Change password</h3>
          <input
            autoComplete="current-password"
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            name="cafe147-current-password"
            onChange={(event) =>
              setPasswordForm((prev) => ({
                ...prev,
                currentPassword: event.target.value,
              }))
            }
            placeholder="Current password"
            required
            type="password"
            value={passwordForm.currentPassword}
          />
          <input
            autoComplete="new-password"
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            minLength="8"
            name="cafe147-new-password"
            onChange={(event) =>
              setPasswordForm((prev) => ({
                ...prev,
                newPassword: event.target.value,
              }))
            }
            placeholder="New password (min 8)"
            required
            type="password"
            value={passwordForm.newPassword}
          />
          <input
            autoComplete="new-password"
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            minLength="8"
            name="cafe147-confirm-password"
            onChange={(event) =>
              setPasswordForm((prev) => ({
                ...prev,
                confirmPassword: event.target.value,
              }))
            }
            placeholder="Confirm new password"
            required
            type="password"
            value={passwordForm.confirmPassword}
          />
          <button
            className="w-fit rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            disabled={passwordSubmitting}
            type="submit"
          >
            {passwordSubmitting ? "Updating…" : "Update password"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-slate-700 bg-[#0b0f15] text-slate-300">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">
                Two-factor authentication
              </h2>
              <p className="text-xs text-slate-400">
                Require a code from your authenticator app at sign-in
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              twoFactorEnabled
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-slate-500/15 text-slate-300"
            }`}
          >
            {twoFactorEnabled ? "Enabled" : "Off"}
          </span>
        </div>

        {recoveryCodes && (
          <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
            <p className="text-sm font-semibold text-amber-200">
              Save these recovery codes
            </p>
            <p className="mt-1 text-xs text-amber-200/80">
              Each code works once if you lose access to your authenticator app.
              They will not be shown again.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {recoveryCodes.map((code) => (
                <code
                  className="rounded-lg bg-[#0b0f15] px-2.5 py-1.5 text-center font-mono text-xs text-slate-200"
                  key={code}
                >
                  {code}
                </code>
              ))}
            </div>
            <button
              className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              onClick={() => copyText(recoveryCodes.join("\n"), "recovery")}
              type="button"
            >
              {copied === "recovery" ? <Check size={14} /> : <Copy size={14} />}
              {copied === "recovery" ? "Copied" : "Copy codes"}
            </button>
          </div>
        )}

        {twoFactorEnabled ? (
          <form
            className="mt-5 grid gap-3 sm:max-w-md"
            onSubmit={handleDisableTwoFactor}
          >
            <p className="text-xs text-slate-400">
              Enter a current code to turn two-factor authentication off.
            </p>
            <input
              autoComplete="one-time-code"
              className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              inputMode="numeric"
              name="cafe147-disable-otp"
              onChange={(event) => setDisableCode(event.target.value)}
              placeholder="Authentication or recovery code"
              required
              value={disableCode}
            />
            <button
              className="inline-flex w-fit items-center gap-2 rounded-xl border border-rose-500/40 px-4 py-2.5 text-sm font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
              disabled={disableBusy}
              type="submit"
            >
              <ShieldOff size={16} />
              {disableBusy ? "Turning off…" : "Turn off two-factor"}
            </button>
          </form>
        ) : setup ? (
          <div className="mt-5 grid gap-5 sm:grid-cols-[auto_1fr]">
            <div className="rounded-xl border border-slate-700 bg-white p-3">
              {setup.qrDataUrl ? (
                <img
                  alt="Authenticator setup QR code"
                  className="size-[188px]"
                  height="188"
                  src={setup.qrDataUrl}
                  width="188"
                />
              ) : (
                <div className="grid size-[188px] place-items-center text-slate-400">
                  <Loader2 className="animate-spin" size={22} />
                </div>
              )}
            </div>
            <div className="space-y-3">
              <p className="text-sm text-slate-300">
                Scan the QR code with Google Authenticator, Authy, or any TOTP
                app. You can also enter this key manually.
              </p>
              <button
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-1.5 font-mono text-xs text-slate-200 hover:bg-slate-800"
                onClick={() => copyText(setup.secret, "secret")}
                type="button"
              >
                {copied === "secret" ? <Check size={14} /> : <Copy size={14} />}
                <span className="tracking-widest">{setup.secret}</span>
              </button>
              <form className="flex flex-wrap items-end gap-3" onSubmit={confirmTwoFactorSetup}>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-400">
                    Enter the 6-digit code to confirm
                  </span>
                  <input
                    autoComplete="one-time-code"
                    className="w-44 rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-center text-sm tracking-[0.3em] text-white"
                    inputMode="numeric"
                    name="cafe147-setup-otp"
                    onChange={(event) => setSetupCode(event.target.value)}
                    placeholder="000000"
                    required
                    value={setupCode}
                  />
                </label>
                <button
                  className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  disabled={setupBusy}
                  type="submit"
                >
                  {setupBusy ? "Confirming…" : "Confirm & enable"}
                </button>
                <button
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800"
                  onClick={() => {
                    setSetup(null);
                    setSetupCode("");
                  }}
                  type="button"
                >
                  Cancel
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="mt-5">
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              disabled={setupBusy}
              onClick={startTwoFactorSetup}
              type="button"
            >
              <KeyRound size={16} />
              {setupBusy ? "Preparing…" : "Enable two-factor"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
