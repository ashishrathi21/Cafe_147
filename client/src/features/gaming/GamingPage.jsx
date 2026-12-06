import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Settings } from 'lucide-react'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, formatDuration, formatElapsed, formatPricingSnapshot, statusBadgeClass } from '../../lib/format'

const RESPONSIBILITY_OPTIONS = [
  { value: 'LOSING_PLAYER', label: 'Losing player pays' },
  { value: 'LOSING_TEAM', label: 'Losing team pays' },
  { value: 'GROUP', label: 'Split across group' },
  { value: 'INDIVIDUAL_PLAYER', label: 'Individual player' },
]

const RESOURCES = {
  SNOOKER: ['Snooker 1', 'Snooker 2', 'Snooker 3'],
  POOL: ['Pool 1', 'Pool 2', 'Pool 3'],
  PLAYSTATION: ['PS5 Station 1', 'PS5 Station 2'],
}

const GAME_LABELS = { SNOOKER: 'Snooker', POOL: 'Pool', PLAYSTATION: 'PlayStation' }
const GAME_RATES = { SNOOKER: '₹360/hr', POOL: '₹240/hr', PLAYSTATION: '₹200/hr' }
const FILTERS = [['ALL', 'All'], ['SNOOKER', 'Snooker'], ['POOL', 'Pool'], ['PLAYSTATION', 'PlayStation']]

function calculateRunningCharge(session, now) {
  if (session.pricingModeSnapshot === 'FIXED') return Number(session.fixedPriceSnapshot || 0)
  const interval = Number(session.billingIntervalMinutesSnapshot || 1)
  const rate = Number(session.ratePerIntervalSnapshot || 0)
  const elapsed = Math.max(0, now - new Date(session.startedAt).getTime())
  const intervals = Math.ceil(elapsed / (interval * 60_000))
  return Math.max(rate * intervals, Number(session.minimumChargeSnapshot || 0))
}

function orderTargetSession(order, sessions) {
  const reference = (order.reference || '').trim().toLocaleLowerCase()
  return sessions.find((session) => session.bill && (
    session.resourceLabel.toLocaleLowerCase() === reference
    || session.players.some((player) => player.displayName.toLocaleLowerCase() === reference)
  ))
}

export default function GamingPage() {
  const [sessions, setSessions] = useState([])
  const [rules, setRules] = useState([])
  const [orders, setOrders] = useState([])
  const [bills, setBills] = useState([])
  const [filter, setFilter] = useState('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [nowMs, setNowMs] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [startModalOpen, setStartModalOpen] = useState(false)
  const [gameType, setGameType] = useState('SNOOKER')
  const [resourceLabel, setResourceLabel] = useState('')
  const [paymentResponsibility, setPaymentResponsibility] = useState('LOSING_PLAYER')
  const [players, setPlayers] = useState([
    { displayName: '', teamName: '', isResponsibleForCharge: false },
    { displayName: '', teamName: '', isResponsibleForCharge: false },
  ])
  const [notes, setNotes] = useState('')
  const [endingSession, setEndingSession] = useState(null)
  const [selectedPayers, setSelectedPayers] = useState([])

  async function loadData() {
    try {
      const [sessionsResponse, rulesResponse, ordersResponse, billsResponse] = await Promise.all([
        api.get('/gaming/sessions'),
        api.get('/gaming/pricing-rules'),
        api.get('/orders'),
        api.get('/bills'),
      ])
      setSessions(sessionsResponse.data.sessions)
      setRules(rulesResponse.data.rules)
      setOrders(ordersResponse.data.orders)
      setBills(billsResponse.data.bills)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([
      api.get('/gaming/sessions'),
      api.get('/gaming/pricing-rules'),
      api.get('/orders'),
      api.get('/bills'),
    ])
      .then(([sessionsResponse, rulesResponse, ordersResponse, billsResponse]) => {
        if (!active) return
        setSessions(sessionsResponse.data.sessions)
        setRules(rulesResponse.data.rules)
        setOrders(ordersResponse.data.orders)
        setBills(billsResponse.data.bills)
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

  const activeSessions = sessions.filter((session) => session.status === 'ACTIVE')
  const pendingOrders = orders.filter((order) => ['PENDING', 'PREPARING'].includes(order.status))
  const unpaidBills = bills.filter((bill) => ['UNPAID', 'PARTIALLY_PAID'].includes(bill.status))
  const runningCount = activeSessions.length
  const freeCount = Object.values(RESOURCES).flat().filter((label) => (
    !activeSessions.some((session) => session.resourceLabel === label)
  )).length
  const selectedRule = rules.find((rule) => rule.gameType === gameType)

  function startAtResource(type, label) {
    setGameType(type)
    setResourceLabel(label)
    setStartModalOpen(true)
    setError('')
  }

  function updatePlayer(index, field, value) {
    setPlayers((previous) => previous.map((player, itemIndex) => (
      itemIndex === index ? { ...player, [field]: value } : player
    )))
  }

  async function handleStartSession(event) {
    event.preventDefault()
    const validPlayers = players.filter((player) => player.displayName.trim())
    if (!validPlayers.length) {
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
      setStartModalOpen(false)
      setNotes('')
      setPlayers([
        { displayName: '', teamName: '', isResponsibleForCharge: false },
        { displayName: '', teamName: '', isResponsibleForCharge: false },
      ])
      setNotice(`Started ${GAME_LABELS[gameType]} on ${resourceLabel}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  function openEndModal(session) {
    setEndingSession(session)
    const preset = session.players.filter((player) => player.isResponsibleForCharge).map((player) => player.id)
    setSelectedPayers(preset.length ? preset : session.players.map((player) => player.id))
  }

  async function confirmEndSession() {
    if (!endingSession) return
    setSubmitting(true)
    setError('')
    try {
      const response = await api.post(`/gaming/sessions/${endingSession.id}/end`, {
        responsiblePlayerIds: selectedPayers,
      })
      setEndingSession(null)
      setNotice(`Session ended. Added game charge ${formatCurrency(response.data.bill.total)} to ${response.data.bill.billNumber}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelSession(session) {
    if (!window.confirm(`Cancel ${session.resourceLabel}? This session will not be billed.`)) return
    setError('')
    try {
      await api.post(`/gaming/sessions/${session.id}/cancel`, {})
      setNotice(`${session.resourceLabel} session cancelled.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleOrderStatus(orderId, status) {
    setError('')
    try {
      await api.patch(`/orders/${orderId}/status`, { status })
      setNotice(`QR order marked ${status}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function attachOrderToSession(order, session) {
    setSubmitting(true)
    setError('')
    setNotice('')
    try {
      const response = await api.post(`/orders/${order.id}/attach-to-bill`, { billId: session.bill.id })
      setNotice(`${order.orderNumber} added to ${response.data.bill.billNumber}. Assign items to payers in Tabs.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  function hourlyRate(type) {
    const rule = rules.find((entry) => entry.gameType === type)
    if (!rule) return GAME_RATES[type]
    if (rule.pricingMode === 'FIXED') return `${formatCurrency(rule.fixedPrice)}/session`
    return `${formatCurrency(Number(rule.ratePerInterval) * 60 / Number(rule.billingIntervalMinutes || 60))}/hr`
  }

  function renderResource(type, label) {
    const session = activeSessions.find((entry) => entry.resourceLabel === label)
    const rule = rules.find((entry) => entry.gameType === type)
    const canStart = Boolean(rule && rule.isActive && !rule.isDemo)
    if (!session) {
      return (
        <article className="rounded-lg border border-slate-200 bg-white p-2" key={label}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[10px] font-semibold text-slate-100">{label}</h3>
              <p className="text-[8px] text-slate-500">Available · Match table</p>
            </div>
            <span className="rounded-full bg-emerald-950 px-1.5 py-0.5 text-[7px] font-semibold text-emerald-300">Free</span>
          </div>
          <div className="mt-2 flex items-center justify-between rounded bg-slate-950 px-2 py-1.5">
            <span className="text-[8px] text-slate-500">{rule?.pricingMode === 'FIXED' ? 'Fixed session rate' : 'Standard rate'}</span>
            <strong className="text-[9px] text-slate-200">{hourlyRate(type)}</strong>
          </div>
          <button className="mt-1.5 w-full rounded bg-emerald-600 px-2 py-1.5 text-[9px] font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40" disabled={!canStart} onClick={() => startAtResource(type, label)} type="button">
            {canStart ? 'Start' : 'Set pricing to start'}
          </button>
        </article>
      )
    }
    const charge = calculateRunningCharge(session, nowMs)
    return (
      <article className="rounded-lg border border-amber-700 bg-white p-2" key={`${label}-${session.id}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-amber-400" />
              <h3 className="text-[10px] font-semibold text-slate-100">{label}</h3>
            </div>
            <p className="truncate text-[8px] text-slate-400">{session.players.map((player) => player.displayName).join(' & ')} · {session.players.length} players</p>
          </div>
          <span className="shrink-0 font-mono text-[9px] font-bold text-amber-400">{formatElapsed(session.startedAt, nowMs)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between rounded bg-slate-950 px-2 py-1.5">
          <span className="text-[8px] text-slate-500">Running charge</span>
          <strong className="text-[9px] text-slate-100">{formatCurrency(charge)}</strong>
        </div>
        <div className="mt-1.5 grid grid-cols-[.8fr_1.2fr_auto] gap-1">
          {session.bill && <Link className="inline-flex items-center justify-center rounded bg-slate-200 px-2 py-1.5 text-[8px] font-semibold text-slate-300 hover:bg-slate-300" to={`/orders?bill=${session.bill.id}`}>+ Food</Link>}
          <button className="rounded bg-amber-500 px-2 py-1.5 text-[8px] font-semibold text-slate-950" onClick={() => openEndModal(session)} type="button">End Game</button>
          <button aria-label={`Cancel ${session.resourceLabel}`} className="rounded border border-rose-800 px-2 py-1 text-[9px] font-semibold text-rose-400" onClick={() => handleCancelSession(session)} title="Cancel session" type="button">×</button>
        </div>
      </article>
    )
  }

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-950">Floor</h1>
          <p className="text-[10px] text-slate-500">{runningCount} running · {unpaidBills.length} payment pending · {freeCount} free</p>
        </div>
        <Link className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-1.5 text-[9px] font-semibold text-slate-500" to="/settings"><Settings size={11} /> Pricing</Link>
      </header>

      {error && <p role="alert" className="rounded-md border border-rose-700 bg-rose-950/40 px-3 py-2 text-[10px] text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-[10px] text-emerald-300">{notice}</p>}

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_230px]">
        <section>
          <nav aria-label="Floor table filters" className="mb-2 flex flex-wrap justify-end gap-1">
            {FILTERS.map(([key, label]) => (
              <button aria-pressed={filter === key} className={`rounded-full border px-2.5 py-1 text-[8px] font-semibold ${filter === key ? 'border-emerald-600 bg-emerald-950 text-emerald-400' : 'border-slate-200 bg-slate-100 text-slate-500'}`} key={key} onClick={() => setFilter(key)} type="button">{label}</button>
            ))}
          </nav>
          {loading ? <p className="p-5 text-center text-xs text-slate-500">Loading floor…</p> : (
            <div className="space-y-3">
              {Object.entries(RESOURCES).filter(([type]) => filter === 'ALL' || filter === type).map(([type, defaultResources]) => {
                const customResources = sessions
                  .filter((session) => session.gameType === type)
                  .map((session) => session.resourceLabel)
                  .filter((label) => !defaultResources.includes(label))
                const resourceList = [...defaultResources, ...new Set(customResources)]
                return (
                  <section key={type}>
                    <div className="mb-1 flex items-center justify-between">
                      <h2 className="text-[10px] font-semibold text-slate-100">{GAME_LABELS[type]}</h2>
                      <span className="text-[8px] text-slate-500">{hourlyRate(type)}</span>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">{resourceList.map((label) => renderResource(type, label))}</div>
                  </section>
                )
              })}
            </div>
          )}
        </section>

        <aside className="space-y-2">
          <section className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[10px] font-semibold text-slate-100">Pending QR Orders</h2>
              <span className="rounded-full bg-amber-950 px-1.5 py-0.5 text-[8px] font-semibold text-amber-300">{pendingOrders.length}</span>
            </div>
            {pendingOrders.length === 0 ? <p className="text-[8px] text-slate-500">No pending orders.</p> : (
              <div className="space-y-1.5">
                {pendingOrders.map((order) => {
                  const targetSession = orderTargetSession(order, activeSessions)
                  const orderTotal = order.items.reduce((sum, item) => sum + Number(item.lineTotal), 0)
                  return (
                    <article className="rounded-md border border-slate-200 bg-slate-950 p-2" key={order.id}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[8px] font-semibold text-slate-200">{order.reference || order.orderNumber} · #{order.orderNumber}</span>
                        <span className="shrink-0 text-[7px] text-slate-500">{formatDateTime(order.createdAt).split(',').pop()?.trim()}</span>
                      </div>
                      <p className="mt-1 text-[8px] text-slate-400">{order.items.map((item) => `${item.productName} ×${item.quantity}`).join(', ')}</p>
                      <div className="mt-1 flex items-center justify-between">
                        <strong className="text-[9px] text-slate-100">{formatCurrency(orderTotal)}</strong>
                        {targetSession ? (
                          <button className="rounded bg-emerald-700 px-1.5 py-1 text-[7px] font-semibold text-white disabled:opacity-50" disabled={submitting} onClick={() => attachOrderToSession(order, targetSession)} type="button">Add to tab</button>
                        ) : (
                          <div className="flex gap-1">
                            <Link className="rounded border border-slate-200 px-1.5 py-1 text-[7px] font-semibold text-slate-400" to="/orders">Counter</Link>
                            <button className="rounded bg-emerald-950 px-1.5 py-1 text-[7px] font-semibold text-emerald-300" onClick={() => handleOrderStatus(order.id, order.status === 'PENDING' ? 'PREPARING' : 'READY')} type="button">{order.status === 'PENDING' ? 'Accept' : 'Ready'}</button>
                          </div>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[10px] font-semibold text-slate-100">Unpaid Tabs</h2>
              <Link className="text-[8px] font-semibold text-rose-400" to="/bills">{formatCurrency(unpaidBills.reduce((sum, bill) => sum + Number(bill.total) - Number(bill.amountPaid), 0))}</Link>
            </div>
            {unpaidBills.length === 0 ? <p className="text-[8px] text-slate-500">No unpaid tabs.</p> : (
              <div className="space-y-1.5">
                {unpaidBills.slice(0, 5).map((bill) => (
                  <Link className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-950 p-2 hover:border-amber-700" key={bill.id} to={`/bills?bill=${bill.id}`}>
                    <span className="min-w-0">
                      <span className="block truncate text-[8px] font-semibold text-slate-200">{bill.payers?.map((payer) => payer.name).join(', ') || bill.billNumber}</span>
                      <span className="block text-[7px] text-slate-500">{bill.gamingSession?.resourceLabel || bill.billNumber}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[8px] font-semibold text-rose-400">{formatCurrency(Number(bill.total) - Number(bill.amountPaid))}</span>
                      <span className={`rounded-full px-1 py-0.5 text-[7px] ${statusBadgeClass(bill.status)}`}>{bill.status}</span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      <details className="rounded-lg border border-slate-200 bg-white">
        <summary className="cursor-pointer px-2.5 py-2 text-[9px] font-semibold text-slate-400">Recent completed sessions</summary>
        <div className="overflow-x-auto px-2.5 pb-2.5">
          <table className="w-full min-w-[560px] text-left text-[8px]">
            <thead className="border-b border-slate-200 text-slate-500"><tr><th className="py-1.5">Table</th><th className="py-1.5">Players</th><th className="py-1.5">Start</th><th className="py-1.5">Duration</th><th className="py-1.5">Charge</th><th className="py-1.5">Tab</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {sessions.filter((session) => session.status !== 'ACTIVE').slice(0, 10).map((session) => (
                <tr key={session.id}>
                  <td className="py-1.5">{session.resourceLabel}</td>
                  <td className="py-1.5">{session.players.map((player) => player.displayName).join(', ')}</td>
                  <td className="py-1.5">{formatDateTime(session.startedAt)}</td>
                  <td className="py-1.5">{formatDuration(session.startedAt, session.endedAt)}</td>
                  <td className="py-1.5">{session.calculatedCharge === null ? '—' : formatCurrency(session.calculatedCharge)}</td>
                  <td className="py-1.5">{session.bill ? <Link className="text-emerald-400" to={`/bills?bill=${session.bill.id}`}>{session.bill.billNumber} · {session.bill.status}</Link> : session.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {startModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-3">
          <form className="max-h-[90vh] w-full max-w-[410px] space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3" onSubmit={handleStartSession}>
            <div className="flex items-start justify-between gap-2">
              <div><h2 className="text-sm font-semibold text-slate-100">Start {GAME_LABELS[gameType]}</h2><p className="text-[9px] text-slate-500">{resourceLabel} · {hourlyRate(gameType)}</p></div>
              <button className="text-[9px] text-slate-500" onClick={() => setStartModalOpen(false)} type="button">Close</button>
            </div>
            <label className="block text-[8px] text-slate-500">Payment responsibility
              <select className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => setPaymentResponsibility(event.target.value)} value={paymentResponsibility}>
                {RESPONSIBILITY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between"><span className="text-[9px] font-semibold text-slate-400">Players</span><button className="text-[8px] font-semibold text-emerald-400" onClick={() => setPlayers((previous) => [...previous, { displayName: '', teamName: '', isResponsibleForCharge: false }])} type="button">+ Add player</button></div>
            <div className="space-y-1.5">
              {players.map((player, index) => (
                <div className="grid grid-cols-[1fr_1fr_auto] gap-1" key={index}>
                  <input aria-label={`Player ${index + 1} name`} className="min-w-0 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => updatePlayer(index, 'displayName', event.target.value)} placeholder={`Player ${index + 1}`} value={player.displayName} />
                  <input aria-label={`Player ${index + 1} team`} className="min-w-0 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => updatePlayer(index, 'teamName', event.target.value)} placeholder="Team (optional)" value={player.teamName} />
                  {players.length > 1 && <button className="rounded border border-slate-200 px-2 text-[9px] text-slate-500" onClick={() => setPlayers((previous) => previous.filter((_, itemIndex) => itemIndex !== index))} type="button">×</button>}
                </div>
              ))}
            </div>
            <input className="w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[9px] text-slate-100" onChange={(event) => setNotes(event.target.value)} placeholder="Notes (optional)" value={notes} />
            {selectedRule?.isDemo && <p className="rounded border border-amber-700 bg-amber-950/30 p-2 text-[9px] text-amber-300">Demo price is inactive. Ask an administrator to confirm it in Settings.</p>}
            {!selectedRule?.isActive && <p className="rounded border border-amber-700 bg-amber-950/30 p-2 text-[9px] text-amber-300">Set an active rate in Settings before starting.</p>}
            <button className="w-full rounded bg-emerald-600 px-3 py-2 text-[9px] font-semibold text-slate-950 disabled:opacity-40" disabled={submitting || !selectedRule?.isActive || selectedRule.isDemo} type="submit">{submitting ? 'Starting…' : 'Start Table Timer'}</button>
          </form>
        </div>
      )}

      {endingSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-3">
          <div className="w-full max-w-[390px] rounded-lg border border-slate-200 bg-white p-3">
            <h2 className="text-sm font-semibold text-slate-100">End {endingSession.resourceLabel}</h2>
            <p className="mt-1 text-[9px] text-slate-500">{endingSession.players.map((player) => player.displayName).join(', ')} · {formatDuration(endingSession.startedAt, nowMs)}</p>
            <p className="mt-1 text-[9px] text-slate-400">Charge estimate: {formatCurrency(calculateRunningCharge(endingSession, nowMs))} · {formatPricingSnapshot(endingSession)}</p>
            <p className="mt-3 text-[9px] font-semibold text-slate-400">Who is paying? ({endingSession.paymentResponsibility.replaceAll('_', ' ').toLowerCase()})</p>
            <div className="mt-1.5 space-y-1">
              {endingSession.players.map((player) => {
                const checked = selectedPayers.includes(player.id)
                return (
                  <label className="flex items-center gap-2 rounded border border-slate-200 px-2 py-1.5 text-[9px] text-slate-200" key={player.id}>
                    <input checked={checked} onChange={() => setSelectedPayers((previous) => checked ? previous.filter((id) => id !== player.id) : [...previous, player.id])} type="checkbox" />
                    {player.displayName}{player.teamName ? ` · ${player.teamName}` : ''}
                  </label>
                )
              })}
            </div>
            <div className="mt-3 flex justify-end gap-1.5">
              <button className="rounded border border-slate-200 px-2.5 py-1.5 text-[9px] text-slate-400" onClick={() => setEndingSession(null)} type="button">Back</button>
              <button className="rounded bg-amber-500 px-2.5 py-1.5 text-[9px] font-semibold text-slate-950 disabled:opacity-40" disabled={submitting || selectedPayers.length === 0} onClick={confirmEndSession} type="button">{submitting ? 'Ending…' : 'End & Add Game Charge'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
