import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatDateTime } from '../../lib/format'

const INITIAL_FORM = { name: '', email: '', password: '', role: 'STAFF' }

export default function TeamPage() {
  const { user } = useAuth()
  const [users, setUsers] = useState([])
  const [form, setForm] = useState(INITIAL_FORM)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api.get('/users')
      .then(({ data }) => {
        if (active) {
          setUsers(data.users)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function handleCreateUser(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const response = await api.post('/users', form)
      setUsers((previous) => [...previous, response.data.user])
      setForm(INITIAL_FORM)
      setNotice(`Account created for ${response.data.user.name}. Share the temporary password securely.`)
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
      setUsers((previous) => previous.map((item) => item.id === account.id ? response.data.user : item))
      setNotice(`Updated ${response.data.user.name}'s account.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Team & Access</h1>
        <p className="text-sm text-slate-500">Create staff accounts and manage administrator access</p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <form className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2 xl:grid-cols-5" onSubmit={handleCreateUser}>
        <h2 className="text-base font-semibold text-slate-900 sm:col-span-2 xl:col-span-5">Add team member</h2>
        <input
          autoComplete="name"
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          maxLength="80"
          minLength="2"
          onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
          placeholder="Full name"
          required
          value={form.name}
        />
        <input
          autoComplete="email"
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          onChange={(event) => setForm((previous) => ({ ...previous, email: event.target.value }))}
          placeholder="Email address"
          required
          type="email"
          value={form.email}
        />
        <input
          autoComplete="new-password"
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          minLength="8"
          onChange={(event) => setForm((previous) => ({ ...previous, password: event.target.value }))}
          placeholder="Temporary password"
          required
          type="password"
          value={form.password}
        />
        <select
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          onChange={(event) => setForm((previous) => ({ ...previous, role: event.target.value }))}
          value={form.role}
        >
          <option value="STAFF">Staff</option>
          <option value="ADMIN">Administrator</option>
        </select>
        <button className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60" disabled={submitting} type="submit">
          {submitting ? 'Creating…' : 'Create account'}
        </button>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Team members ({users.length})</h2>
        {loading ? <p className="text-sm text-slate-500">Loading team…</p> : users.length === 0 ? (
          <p className="text-sm text-slate-500">No accounts found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-4">Name</th><th className="py-2 pr-4">Email</th><th className="py-2 pr-4">Role</th><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Added</th><th className="py-2">Access</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((account) => (
                  <tr key={account.id}>
                    <td className="py-3 pr-4 font-medium text-slate-900">{account.name}{account.id === user?.id && <span className="ml-2 text-xs text-slate-400">You</span>}</td>
                    <td className="py-3 pr-4 text-slate-600">{account.email}</td>
                    <td className="py-3 pr-4">
                      <select
                        aria-label={`Role for ${account.name}`}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                        disabled={account.id === user?.id}
                        onChange={(event) => updateUser(account, { role: event.target.value })}
                        value={account.role}
                      >
                        <option value="STAFF">Staff</option>
                        <option value="ADMIN">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${account.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {account.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-500">{formatDateTime(account.createdAt)}</td>
                    <td className="py-3">
                      <button
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={account.id === user?.id}
                        onClick={() => updateUser(account, { isActive: !account.isActive })}
                        type="button"
                      >
                        {account.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
