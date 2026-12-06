import { Clock, Gamepad2, Plus, Settings, Square, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, formatDuration, formatElapsed, formatPricingSnapshot, statusBadgeClass } from '../../lib/format'

const RESPONSIBILITY_OPTIONS = [
  { value: 'LOSING_PLAYER', label: 'Losing player pays' },
  { value: 'LOSING_TEAM', label: 'Losing team pays' },
  { value: 'GROUP', label: 'Split across group' },
  { value: 'INDIVIDUAL_PLAYER', label: 'Individual player' },
]

function fetchGamingData() {
  return Promise.all([
    api.get('/gaming/sessions'),
    api.get('/gaming/pricing-rules'),
  ])
}

export default function GamingPage() {
  const { user } = useAuth()
  const [sessions, setSessions] = useState([])
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [nowMs, setNowMs] = useState(0)
  const [showRules, setShowRules] = useState(false)

  const [gameType, setGameType] = useState('SNOOKER')
  const [resourceLabel, setResourceLabel] = useState('Table 1')
  const [paymentResponsibility, setPaymentResponsibility] = useState('LOSING_PLAYER')
  const [players, setPlayers] = useState([
    { displayName: '', teamName: '', isResponsibleForCharge: false },
    { displayName: '', teamName: '', isResponsibleForCharge: false },
  ])
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [endingSession, setEndingSession] = useState(null)
  const [selectedPayers, setSelectedPayers] = useState([])

  async function loadData() {
    try {
      const [sessionsRes, rulesRes] = await fetchGamingData()
      setSessions(sessionsRes.data.sessions)
      setRules(rulesRes.data.rules)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchGamingData()
      .then(([sessionsRes, rulesRes]) => {
        if (!active) return
        setSessions(sessionsRes.data.sessions)
        setRules(rulesRes.data.rules)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  function updatePlayer(index, field, value) {
    setPlayers((prev) => prev.map((p, idx) => (idx === index ? { ...p, [field]: value } : p)))
  }

  async function handleStartSession(event) {
    event.preventDefault()
    const validPlayers = players.filter((p) => p.displayName.trim())
    if (validPlayers.length === 0) {
      setError('Enter at least one player name.')
      return
    }
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      await api.post('/gaming/sessions', {
        gameType,
        resourceLabel,
        paymentResponsibility,
        notes: notes || null,
        players: validPlayers,
      })
      setNotes('')
      setPlayers([
        { displayName: '', teamName: '', isResponsibleForCharge: false },
        { displayName: '', teamName: '', isResponsibleForCharge: false },
      ])
      setNotice(`Started ${gameType} session on ${resourceLabel}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  function openEndModal(session) {
    setEndingSession(session)
    const preset = session.players.filter((p) => p.isResponsibleForCharge).map((p) => p.id)
    setSelectedPayers(preset.length ? preset : session.players.map((p) => p.id))
  }

  async function confirmEndSession() {
    if (!endingSession) return
    setSubmitting(true)
    setError('')
    try {
      const res = await api.post(`/gaming/sessions/${endingSession.id}/end`, {
        responsiblePlayerIds: selectedPayers,
      })
      setEndingSession(null)
      setNotice(`Session ended. Generated ${res.data.bill.billNumber} for ${formatCurrency(res.data.bill.total)}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelSession(sessionId) {
    setError('')
    try {
      await api.post(`/gaming/sessions/${sessionId}/cancel`, {})
      setNotice('Session cancelled.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSaveRule(rule) {
    setError('')
    try {
      const timeBased = rule.pricingMode === 'TIME_BASED'
      await api.put(`/gaming/pricing-rules/${rule.gameType}`, {
        pricingMode: rule.pricingMode,
        ratePerInterval: timeBased && rule.ratePerInterval !== '' && rule.ratePerInterval !== null && rule.ratePerInterval !== undefined
          ? Number(rule.ratePerInterval)
          : null,
        billingIntervalMinutes: timeBased ? Number(rule.billingIntervalMinutes) : null,
        minimumCharge: timeBased && rule.minimumCharge !== '' && rule.minimumCharge !== null && rule.minimumCharge !== undefined
          ? Number(rule.minimumCharge)
          : null,
        fixedPrice: timeBased ? null : Number(rule.fixedPrice),
        isActive: rule.isActive,
      })
      setNotice(`Saved confirmed pricing for ${rule.gameType}.`)
      await loadData()
    } catch (requestError) {
      const details = requestError.response?.data?.details
        ?.map((detail) => `${detail.field}: ${detail.message}`)
        .join('; ')
      setError(details || getErrorMessage(requestError))
    }
  }

  const activeSessions = sessions.filter((s) => s.status === 'ACTIVE')
  const historySessions = sessions.filter((s) => s.status !== 'ACTIVE')
  const selectedPricingRule = rules.find((rule) => rule.gameType === gameType)
  const canStartSession = Boolean(selectedPricingRule && selectedPricingRule.isActive && !selectedPricingRule.isDemo)

  function updateRule(gameTypeToUpdate, changes) {
    setRules((previous) => previous.map((rule) =>
      rule.gameType === gameTypeToUpdate ? { ...rule, ...changes } : rule,
    ))
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950">Gaming Lounge</h1>
          <p className="text-sm text-slate-500">Manage Snooker, Pool, and PlayStation tables with live billing</p>
        </div>
        {user?.role === 'ADMIN' && (
          <button
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            onClick={() => setShowRules((v) => !v)}
            type="button"
          >
            <Settings size={16} />
            {showRules ? 'Hide Pricing Rules' : 'Pricing Rules'}
          </button>
        )}
      </div>

      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {notice && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {showRules && user?.role === 'ADMIN' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Gaming Pricing Rules</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">
            Demo prices are inactive. Configure and save actual business pricing before starting sessions.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            {rules.map((rule) => (
              <div key={rule.gameType} className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">{rule.gameType}</p>
                  {rule.isDemo && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">DEMO</span>
                  )}
                </div>
                <label className="block text-xs text-slate-600">
                  Pricing mode
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    onChange={(event) => updateRule(rule.gameType, { pricingMode: event.target.value })}
                    value={rule.pricingMode}
                  >
                    <option value="TIME_BASED">Time based</option>
                    <option value="FIXED">Fixed per session</option>
                  </select>
                </label>
                {rule.pricingMode === 'TIME_BASED' ? (
                  <>
                    <label className="block text-xs text-slate-600">
                      Rate per billing interval (₹)
                      <input
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                        min="0.0001"
                        onChange={(event) => updateRule(rule.gameType, { ratePerInterval: event.target.value })}
                        required
                        step="0.0001"
                        type="number"
                        value={rule.ratePerInterval ?? ''}
                      />
                    </label>
                    <label className="block text-xs text-slate-600">
                      Billing interval
                      <select
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        onChange={(event) => updateRule(rule.gameType, { billingIntervalMinutes: Number(event.target.value) })}
                        value={rule.billingIntervalMinutes ?? 1}
                      >
                        <option value={1}>Minute</option>
                        <option value={30}>30 minutes</option>
                        <option value={60}>Hour</option>
                      </select>
                    </label>
                    <label className="block text-xs text-slate-600">
                      Minimum session charge (optional, ₹)
                      <input
                        className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                        min="0"
                        onChange={(event) => updateRule(rule.gameType, { minimumCharge: event.target.value })}
                        step="0.01"
                        type="number"
                        value={rule.minimumCharge ?? ''}
                      />
                    </label>
                  </>
                ) : (
                  <label className="block text-xs text-slate-600">
                    Fixed price per session (₹)
                    <input
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                      min="0.01"
                      onChange={(event) => updateRule(rule.gameType, { fixedPrice: event.target.value })}
                      required
                      step="0.01"
                      type="number"
                      value={rule.fixedPrice ?? ''}
                    />
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    checked={rule.isActive}
                    onChange={(event) => updateRule(rule.gameType, { isActive: event.target.checked })}
                    type="checkbox"
                  />
                  Enable after saving
                </label>
                <button
                  className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  onClick={() => handleSaveRule(rule)}
                  type="button"
                >
                  Save {rule.gameType}
                </button>
                {!rule.isActive && (
                  <p className="text-xs text-slate-500">This rule cannot be used to start a session.</p>
                )}
                {rule.isDemo && (
                  <p className="text-xs text-amber-800">Save confirms these values as actual business pricing.</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
            <Gamepad2 size={18} className="text-amber-600" />
            Start New Session
          </h2>
          <form className="space-y-4" onSubmit={handleStartSession}>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Game Type</span>
                <select
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  onChange={(e) => setGameType(e.target.value)}
                  value={gameType}
                >
                  <option value="SNOOKER">Snooker</option>
                  <option value="POOL">Pool</option>
                  <option value="PLAYSTATION">PlayStation</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Table / Console</span>
                <input
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  onChange={(e) => setResourceLabel(e.target.value)}
                  placeholder="Table 1 / PS5-1"
                  required
                  value={resourceLabel}
                />
              </label>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Payment Responsibility</span>
              <select
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                onChange={(e) => setPaymentResponsibility(e.target.value)}
                value={paymentResponsibility}
              >
                {RESPONSIBILITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Players</span>
                <button
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"
                  onClick={() =>
                    setPlayers((prev) => [...prev, { displayName: '', teamName: '', isResponsibleForCharge: false }])
                  }
                  type="button"
                >
                  <Plus size={14} /> Add player
                </button>
              </div>
              {players.map((player, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    onChange={(e) => updatePlayer(idx, 'displayName', e.target.value)}
                    placeholder={`Player ${idx + 1}`}
                    value={player.displayName}
                  />
                  {players.length > 1 && (
                    <button
                      aria-label="Remove player"
                      className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                      onClick={() => setPlayers((prev) => prev.filter((_, i) => i !== idx))}
                      type="button"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Notes (optional)</span>
              <input
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Frame match, controller count…"
                value={notes}
              />
            </label>

            {selectedPricingRule?.isDemo ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Demo pricing is not enabled. Ask an administrator to confirm actual rates.
              </p>
            ) : selectedPricingRule && !selectedPricingRule.isActive ? (
              <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
                Pricing for this game is currently inactive.
              </p>
            ) : selectedPricingRule ? (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Applied rate: {selectedPricingRule.pricingMode === 'FIXED'
                  ? `${formatCurrency(selectedPricingRule.fixedPrice)} per session`
                  : `${formatCurrency(selectedPricingRule.ratePerInterval)} per ${selectedPricingRule.billingIntervalMinutes === 1 ? 'minute' : selectedPricingRule.billingIntervalMinutes === 60 ? 'hour' : `${selectedPricingRule.billingIntervalMinutes} minutes`}`}
              </p>
            ) : null}

            <button
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={submitting || !canStartSession}
              type="submit"
            >
              {submitting ? 'Starting…' : 'Start Session Timer'}
            </button>
          </form>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-base font-semibold text-slate-900">
              Active Tables & Consoles ({activeSessions.length})
            </h2>
            {loading ? (
              <p className="text-sm text-slate-500">Loading sessions…</p>
            ) : activeSessions.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                No running gaming sessions. Start one from the form.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {activeSessions.map((session) => (
                  <div key={session.id} className="flex flex-col justify-between rounded-xl border border-slate-200 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-slate-950 px-2 py-0.5 text-xs font-semibold text-amber-300">
                          {session.gameType}
                        </span>
                        <span className="flex items-center gap-1 font-mono text-sm font-semibold text-slate-900">
                          <Clock size={14} className="text-emerald-600" />
                          {formatElapsed(session.startedAt, nowMs)}
                        </span>
                      </div>
                      <h3 className="mt-2 text-lg font-semibold text-slate-950">{session.resourceLabel}</h3>
                      <p className="text-xs text-slate-500">
                        {session.players.map((p) => p.displayName).join(' · ')}
                      </p>
                      <p className="mt-2 text-xs text-slate-600">Started {formatDateTime(session.startedAt)}</p>
                      <p className="text-sm font-semibold text-emerald-700">{formatPricingSnapshot(session)}</p>
                    </div>
                    <div className="mt-4 flex gap-2">
                      {session.bill && (
                        <Link
                          className="flex flex-1 items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          to={`/bills?bill=${session.bill.id}`}
                        >
                          Add food to bill
                        </Link>
                      )}
                      <button
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                        onClick={() => openEndModal(session)}
                        type="button"
                      >
                        <Square size={13} /> End Session
                      </button>
                      <button
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => handleCancelSession(session.id)}
                        type="button"
                      >
                        <XCircle size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-base font-semibold text-slate-900">Recent Completed & Cancelled</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Table</th>
                    <th className="py-2 pr-4">Players</th>
                    <th className="py-2 pr-4">Start</th>
                    <th className="py-2 pr-4">End</th>
                    <th className="py-2 pr-4">Duration</th>
                    <th className="py-2 pr-4">Applied pricing</th>
                    <th className="py-2 pr-4">Final charge</th>
                    <th className="py-2">Bill</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historySessions.slice(0, 10).map((session) => (
                    <tr key={session.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {session.gameType} · {session.resourceLabel}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {session.players.map((p) => p.displayName).join(', ')}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-500">{formatDateTime(session.startedAt)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-500">{formatDateTime(session.endedAt)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-500">{formatDuration(session.startedAt, session.endedAt)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-600">{formatPricingSnapshot(session)}</td>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {session.calculatedCharge !== null && session.calculatedCharge !== undefined
                          ? formatCurrency(session.calculatedCharge)
                          : '—'}
                      </td>
                      <td className="py-3">
                        {session.bill ? (
                          <Link
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(session.bill.status)}`}
                            to="/bills"
                          >
                            {session.bill.billNumber} ({session.bill.status})
                          </Link>
                        ) : (
                          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(session.status)}`}>
                            {session.status}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {endingSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-950">
              End {endingSession.gameType} · {endingSession.resourceLabel}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Started {formatDateTime(endingSession.startedAt)} · Duration {formatDuration(endingSession.startedAt, nowMs)}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Applied pricing: <strong className="text-slate-900">{formatPricingSnapshot(endingSession)}</strong>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              The final amount is calculated by the server when you confirm.
            </p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Who is paying? ({endingSession.paymentResponsibility.replace('_', ' ')})
            </p>
            <div className="mt-2 space-y-2">
              {endingSession.players.map((player) => {
                const checked = selectedPayers.includes(player.id)
                return (
                  <label key={player.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2 text-sm">
                    <input
                      checked={checked}
                      onChange={() =>
                        setSelectedPayers((prev) =>
                          checked ? prev.filter((id) => id !== player.id) : [...prev, player.id],
                        )
                      }
                      type="checkbox"
                    />
                    <span>{player.displayName}</span>
                  </label>
                )
              })}
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                onClick={() => setEndingSession(null)}
                type="button"
              >
                Back
              </button>
              <button
                className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                disabled={submitting || selectedPayers.length === 0}
                onClick={confirmEndSession}
                type="button"
              >
                {submitting ? 'Ending session…' : 'Confirm & Add Game Charge'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
