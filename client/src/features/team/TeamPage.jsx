import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatDateTime } from '../../lib/format'
import { ROLE_OPTIONS } from '../../lib/permissions'
import { ToastBridge } from '../../lib/toast'
import { useRealtime } from '../../realtime/SocketProvider'

const INITIAL_FORM = { name: '', email: '', password: '', role: 'FRONT_DESK' }

export default function TeamPage() {
  const { user } = useAuth()
  const { revision } = useRealtime()
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(INITIAL_FORM)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [resetTarget, setResetTarget] = useState(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetClearTwoFactor, setResetClearTwoFactor] = useState(false)
  const [resetSubmitting, setResetSubmitting] = useState(false)

  useEffect(() => {
    api.get('/users')
      .then(({ data }) => {
        setUsers(data.users)
        setError('')
      })
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false))
  }, [revision])

  async function handleCreateUser(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const response = await api.post('/users', form)
      setUsers((prev) => [...prev, response.data.user])
      setForm(INITIAL_FORM)
      setNotice(`Account created for ${response.data.user.name}.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function updateUser(account, changes) {
    setError('')
    setNotice('')
    try {
      const response = await api.patch(`/users/${account.id}`, changes)
      setUsers((prev) => prev.map((item) => (item.id === account.id ? response.data.user : item)))
      setNotice(`Updated ${response.data.user.name}.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setResetSubmitting(true)
    try {
      await api.post(`/users/${resetTarget.id}/reset-password`, {
        newPassword: resetPassword,
        clearTwoFactor: resetClearTwoFactor,
      })
      setNotice(`Password reset for ${resetTarget.name}. Share the new password securely.`)
      setResetTarget(null)
      setResetPassword('')
      setResetClearTwoFactor(false)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setResetSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Staff Management</h1>
        <p className="mt-1 text-sm text-slate-400">Create team accounts and assign each member a position</p>
      </header>

      <ToastBridge error={error} notice={notice} />

      <form autoComplete="off" className="grid gap-3 rounded-2xl border border-slate-800 bg-[#131820] p-6 sm:grid-cols-2 xl:grid-cols-5" onSubmit={handleCreateUser}>
        <h2 className="text-base font-semibold text-white sm:col-span-2 xl:col-span-5">Add Team Member</h2>
        <input
          autoComplete="off"
          className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
          minLength="2"
          name="cafe147-staff-name"
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          placeholder="Full name"
          required
          value={form.name}
        />
        <input
          autoComplete="off"
          className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
          name="cafe147-staff-new-email"
          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          placeholder="Email address"
          required
          type="email"
          value={form.email}
        />
        <input
          autoComplete="new-password"
          className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
          minLength="8"
          name="cafe147-staff-new-password"
          onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
          placeholder="Initial password (min 8)"
          required
          type="password"
          value={form.password}
        />
        <select
          className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
          onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
          value={form.role}
        >
          {ROLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <button
          className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          disabled={submitting}
          type="submit"
        >
          {submitting ? 'Adding…' : 'Create Account'}
        </button>
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <h2 className="mb-4 text-base font-semibold text-white">Staff Directory</h2>
        {loading ? (
          <p className="text-sm text-slate-400">Loading staff…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Name</th>
                  <th className="py-3 pr-4">Email</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Created</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {users.map((account) => {
                  const isSelf = account.id === user?.id
                  return (
                    <tr key={account.id}>
                      <td className="py-3 pr-4 font-semibold text-white">{account.name}</td>
                      <td className="py-3 pr-4 text-slate-300">{account.email}</td>
                      <td className="py-3 pr-4">
                        <select
                          className="rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1 text-xs text-white disabled:opacity-50"
                          disabled={isSelf}
                          onChange={(e) => updateUser(account, { role: e.target.value })}
                          value={account.role}
                        >
                          {ROLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${account.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                          {account.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-400">{formatDateTime(account.createdAt)}</td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                            onClick={() => {
                              setError('')
                              setNotice('')
                              setResetPassword('')
                              setResetClearTwoFactor(false)
                              setResetTarget(account)
                            }}
                            type="button"
                          >
                            Reset password
                          </button>
                          <button
                            className="rounded-lg border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                            disabled={isSelf}
                            onClick={() => updateUser(account, { isActive: !account.isActive })}
                            type="button"
                          >
                            {account.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {resetTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <form
            autoComplete="off"
            className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#131820] p-6"
            onSubmit={handleResetPassword}
          >
            <h2 className="text-base font-semibold text-white">Reset password</h2>
            <p className="mt-1 text-sm text-slate-400">
              Set a new password for {resetTarget.name} ({resetTarget.email}).
            </p>

            <input
              autoComplete="new-password"
              className="mt-4 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              minLength="8"
              name="cafe147-reset-password"
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="New password (min 8)"
              required
              type="password"
              value={resetPassword}
            />

            <label className="mt-3 flex items-start gap-2 text-xs text-slate-400">
              <input
                checked={resetClearTwoFactor}
                className="mt-0.5"
                onChange={(e) => setResetClearTwoFactor(e.target.checked)}
                type="checkbox"
              />
              <span>
                Also turn off two-factor authentication for this account (use if
                the member lost their authenticator).
              </span>
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-slate-800"
                onClick={() => setResetTarget(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                disabled={resetSubmitting}
                type="submit"
              >
                {resetSubmitting ? 'Resetting…' : 'Reset password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
