import { LogOut, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getErrorMessage } from '../auth/api'

export default function WorkspacePage() {
  const { user, logout } = useAuth()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleLogout() {
    setError('')
    setSubmitting(true)
    try {
      await logout()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 sm:px-10">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-slate-950 font-display font-black text-amber-300">147</div>
          <div>
            <p className="font-display font-semibold text-slate-900">Cafe 147</p>
            <p className="text-xs text-slate-500">Management workspace</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium text-slate-800">{user.name}</p>
            <p className="text-xs text-slate-500">{user.role === 'ADMIN' ? 'Administrator' : 'Staff'}</p>
          </div>
          <button
            aria-label="Sign out"
            className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            disabled={submitting}
            onClick={handleLogout}
          >
            <LogOut size={16} />
            <span className="hidden sm:inline">{submitting ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-12 sm:px-10">
        {error && <p role="alert" className="mb-5 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
          <div className="mb-5 grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
            <ShieldCheck size={24} />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Secure session active</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">You’re signed in, {user.name}.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
            Your account is authenticated with a secure, HTTP-only session cookie. The operations workspace will be built in the next project phase.
          </p>
          <div className="mt-8 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Account</p>
              <p className="mt-1 text-sm font-medium text-slate-800">{user.email}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Access level</p>
              <p className="mt-1 text-sm font-medium text-slate-800">{user.role === 'ADMIN' ? 'Administrator' : 'Staff'}</p>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
