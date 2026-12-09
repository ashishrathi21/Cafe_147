import { CalendarClock, Gamepad2, History, Minus, MoreHorizontal, Pencil, Plus, RefreshCw, Search, ShieldAlert, ShoppingBasket, Square, Trash2, Wrench, X, XCircle } from 'lucide-react'
import { memo, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Toaster, toast } from 'sonner'
import poolIcon from '../../assets/pool.png'
import playStationIcon from '../../assets/play_station.png'
import snookerIcon from '../../assets/snooker.png'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { estimateSessionCharge, formatCurrency, formatDateTime, newIdempotencyKey } from '../../lib/format'
import { useVisibleNowMs } from '../../hooks/useVisibleNowMs'

const RESPONSIBILITY_OPTIONS = [
  { value: 'GROUP', label: 'Group tab (assign items later)' },
  { value: 'LOSING_PLAYER', label: 'Losing player pays' },
  { value: 'LOSING_TEAM', label: 'Losing team pays' },
  { value: 'INDIVIDUAL_PLAYER', label: 'Individual player' },
]

const FILTERS = [
  ['ALL', 'All Floor'],
  ['SNOOKER', 'Snooker'],
  ['POOL', 'Pool'],
  ['PLAYSTATION', 'PlayStation'],
]

const STATUS_FILTERS = [
  ['ALL', 'All'],
  ['AVAILABLE', 'Available'],
  ['PLAYING', 'Playing'],
  ['RESERVED', 'Reserved'],
  ['MAINTENANCE', 'Maintenance'],
  ['INACTIVE', 'Inactive'],
]

function getResourceDisplayName(name) {
  const displayNames = {
    'PS5 Station 1': 'PS 5 -1',
    'PS5 Station 2': 'PS 5 - 2',
  }
  return displayNames[name] || name
}

function formatSessionClock(startedAt, nowMs) {
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000))
  const hours = Math.floor(elapsedSeconds / 3600)
  const minutes = Math.floor((elapsedSeconds % 3600) / 60)
  const seconds = elapsedSeconds % 60
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
}

const SessionLiveValues = memo(function SessionLiveValues({ session, overtimeRoundingMinutes, foodAddonTotal }) {
  const nowMs = useVisibleNowMs()
  return (
    <>
      <div className="mt-2 flex items-center justify-between rounded-md bg-rose-500/10 px-2.5 py-2">
        <span className="text-[10px] font-bold uppercase tracking-wide text-rose-300">◷ Time</span>
        <span className="font-mono text-sm font-bold tracking-wide text-rose-200">
          {formatSessionClock(session.startedAt, nowMs)}
        </span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Current charge</p>
          <p className="mt-0.5 text-[10px] text-slate-500">{session.packageNameSnapshot || 'Standard Rate'}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-emerald-300">
            {formatCurrency(estimateSessionCharge(session, nowMs, overtimeRoundingMinutes))}
          </p>
          {foodAddonTotal > 0 && (
            <p className="text-[10px] font-semibold text-amber-400">(Food: {formatCurrency(foodAddonTotal)})</p>
          )}
        </div>
      </div>
    </>
  )
})

function getBillItemPayerSelection(item) {
  if ((item.payerShares || []).length > 1) return 'SPLIT'
  return item.billPayerId || ''
}

function getPayerRemaining(bill, payerId) {
  const payer = bill.payers.find((entry) => entry.id === payerId)
  if (!payer) return 0
  const paid = bill.payments
    .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payerId)
    .reduce((sum, payment) => sum + Number(payment.amount), 0)
  return Math.max(0, Number(payer.allocated) - paid)
}

function getBillItemTypeLabel(item) {
  if (item.type === 'GAMING') return 'Gaming'
  if (item.type === 'ADJUSTMENT') return 'Adjustment'
  const categoryType = item.product?.category?.type
  if (categoryType === 'FOOD') return 'Food'
  if (categoryType === 'BEVERAGE') return 'Beverage'
  if (categoryType === 'SNACK') return 'Snack'
  if (categoryType === 'CIGARETTE') return 'Cigarette'
  return item.product?.category?.name || 'Product'
}

export default function GamingPage() {
  const { user } = useAuth()
  const [resources, setResources] = useState([])
  const [packages, setPackages] = useState([])
  const [sessions, setSessions] = useState([])
  const [openTabs, setOpenTabs] = useState([])
  const [settings, setSettings] = useState({ overtimeRoundingMinutes: 15 })
  const [filter, setFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [startModalOpen, setStartModalOpen] = useState(false)
  const [selectedResource, setSelectedResource] = useState(null)
  const [gameType, setGameType] = useState('SNOOKER')
  const [packageId, setPackageId] = useState('')
  const [targetBillId, setTargetBillId] = useState('')
  const [tabName, setTabName] = useState('')
  const [paymentResponsibility, setPaymentResponsibility] = useState('GROUP')
  const [currentGameTitle, setCurrentGameTitle] = useState('')
  const [allowPlayerOverride, setAllowPlayerOverride] = useState(false)
  const [players, setPlayers] = useState([{ displayName: '', teamName: '', isResponsibleForCharge: false }, { displayName: '', teamName: '', isResponsibleForCharge: false }])
  const [notes, setNotes] = useState('')

  const [endingSession, setEndingSession] = useState(null)
  const [finalizedBill, setFinalizedBill] = useState(null)
  const [paymentPayerId, setPaymentPayerId] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('CASH')
  const [paymentReference, setPaymentReference] = useState('')

  const [switchModal, setSwitchModal] = useState(null)
  const [nextGameTitle, setNextGameTitle] = useState('')
  const [switchOverride, setSwitchOverride] = useState(false)

  const [chargeModal, setChargeModal] = useState(null)
  const [damageAmount, setDamageAmount] = useState('')
  const [damageReason, setDamageReason] = useState('')
  const [resourceEditor, setResourceEditor] = useState(null)
  const [reservationEditor, setReservationEditor] = useState(null)
  const [reservationFields, setReservationFields] = useState({ customerName: '', reservedFor: '', durationMinutes: 60, notes: '' })
  const [reservationForStart, setReservationForStart] = useState(null)
  const [maintenanceEditor, setMaintenanceEditor] = useState(null)
  const [maintenanceReason, setMaintenanceReason] = useState('')
  const [historyResource, setHistoryResource] = useState(null)
  const [resourceHistory, setResourceHistory] = useState(null)
  const [foodSession, setFoodSession] = useState(null)
  const [foodProducts, setFoodProducts] = useState([])
  const [foodCategories, setFoodCategories] = useState([])
  const [foodCategoryId, setFoodCategoryId] = useState('ALL')
  const [foodCart, setFoodCart] = useState({})
  const [foodSearch, setFoodSearch] = useState('')
  const [foodLoading, setFoodLoading] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const [resRes, pkgRes, sessRes, billsRes, setRes] = await Promise.all([
        api.get('/gaming/resources'),
        api.get('/gaming/packages'),
        api.get('/gaming/sessions'),
        api.get('/bills'),
        api.get('/settings'),
      ])
      setResources(resRes.data.resources)
      setPackages(pkgRes.data.packages)
      setSessions(sessRes.data.sessions)
      setOpenTabs(billsRes.data.bills.filter((b) => b.status !== 'VOID' && !b.closedAt))
      setSettings(setRes.data.settings)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(loadData)
    const refreshVisibleData = () => {
      if (document.visibilityState === 'visible') loadData()
    }
    const refreshTimer = setInterval(refreshVisibleData, 30000)
    document.addEventListener('visibilitychange', refreshVisibleData)
    return () => {
      clearInterval(refreshTimer)
      document.removeEventListener('visibilitychange', refreshVisibleData)
    }
  }, [loadData])

  useEffect(() => {
    if (!foodSession && !endingSession && !finalizedBill) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [foodSession, endingSession, finalizedBill])

  const activeSessions = sessions.filter((s) => s.status === 'ACTIVE')

  function openStartModal(resource, reservation = null) {
    const type = resource.gameType
    const typePackages = packages.filter((p) => p.gameType === type && p.isActive)
    setSelectedResource(resource)
    setGameType(type)
    setPackageId(typePackages[0]?.id || '')
    setTargetBillId('')
    setTabName(reservation?.customerName || '')
    setReservationForStart(reservation)
    setCurrentGameTitle('')
    setAllowPlayerOverride(false)
    setNotes('')
    setPlayers([
      { displayName: '', teamName: '', isResponsibleForCharge: false },
      { displayName: '', teamName: '', isResponsibleForCharge: false },
    ])
    setError('')
    setStartModalOpen(true)
  }

  function updatePlayer(index, field, value) {
    setPlayers((prev) => prev.map((p, idx) => (idx === index ? { ...p, [field]: value } : p)))
  }

  const gamePackages = packages.filter((p) => p.gameType === gameType && p.isActive)
  const selectedPkg = gamePackages.find((p) => p.id === packageId) || null
  const validPlayers = players.filter((p) => p.displayName.trim())
  const exceedsMaxPlayers = Boolean(selectedPkg?.maxPlayers && !selectedPkg.extraPlayerApplies && validPlayers.length > selectedPkg.maxPlayers)

  async function handleStartSession(event) {
    event.preventDefault()
    if (!validPlayers.length) {
      setError('Enter at least one player name.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      await api.post('/gaming/sessions', {
        gameType,
        resourceId: selectedResource?.id,
        resourceLabel: selectedResource?.name,
        reservationId: reservationForStart?.id || null,
        packageId,
        billId: targetBillId || null,
        tabName: tabName.trim() || null,
        playerGroup: tabName.trim() || null,
        paymentResponsibility,
        currentGameTitle: currentGameTitle.trim() || null,
        notes: notes.trim() || null,
        allowPlayerOverride,
        players: validPlayers,
      })
      setStartModalOpen(false)
      toast.success(`Started ${selectedPkg?.name || gameType} on ${getResourceDisplayName(selectedResource?.name || '')}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function openEndModal(session) {
    if (submitting) return
    setEndingSession(session)
    setFinalizedBill(null)
    setPaymentPayerId('')
    setPaymentAmount('')
    setPaymentMethod('CASH')
    setPaymentReference('')
    setError('')
    setSubmitting(true)
    try {
      const responsiblePlayerIds = session.players
        .filter((player) => player.isResponsibleForCharge)
        .map((player) => player.id)
      const { data } = await api.post(`/gaming/sessions/${session.id}/end`, {
        responsiblePlayerIds,
        extraChargeAmount: 0,
        extraChargeReason: null,
      })
      setEndingSession(null)
      if (!data.bill) throw new Error('The session ended, but the final bill was not returned.')
      setFinalizedBill(data.bill)
      const firstPayer = data.bill.payers.find((payer) => getPayerRemaining(data.bill, payer.id) > 0)
      setPaymentPayerId(firstPayer?.id || '')
      setPaymentAmount(firstPayer
        ? getPayerRemaining(data.bill, firstPayer.id).toFixed(2)
        : Math.max(0, Number(data.bill.total) - Number(data.bill.amountPaid)).toFixed(2))
      setPaymentReference('')
      toast.success(`Session ended. Bill ${data.bill.billNumber} is ready for payment.`)
      await loadData()
    } catch (requestError) {
      setEndingSession(null)
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleBillItemPayerChange(item, selectedAssignment) {
    if (!finalizedBill || submitting) return
    if (selectedAssignment === 'SPLIT' && finalizedBill.payers.length < 2) {
      setError('At least two payers are required to split an item.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const assignment = selectedAssignment === 'SPLIT'
        ? { splitPayerIds: finalizedBill.payers.map((payer) => payer.id) }
        : { billPayerId: selectedAssignment || null }
      const { data } = await api.put(`/bills/${finalizedBill.id}/items/${item.id}/payer`, assignment)
      setFinalizedBill(data.bill)
      const currentPayer = data.bill.payers.find((payer) => payer.id === paymentPayerId)
      const nextPayer = currentPayer && getPayerRemaining(data.bill, currentPayer.id) > 0
        ? currentPayer
        : data.bill.payers.find((payer) => getPayerRemaining(data.bill, payer.id) > 0)
      setPaymentPayerId(nextPayer?.id || '')
      setPaymentAmount(nextPayer ? getPayerRemaining(data.bill, nextPayer.id).toFixed(2) : '')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function collectSessionPayment() {
    if (!finalizedBill) return
    const amount = Number(paymentAmount)
    const due = Math.max(0, Number(finalizedBill.total) - Number(finalizedBill.amountPaid))
    if (!amount || amount <= 0 || amount > due + 0.001) {
      setError(`Enter a payment between ₹0.01 and ${formatCurrency(due)}.`)
      return
    }
    if (finalizedBill.payers.length && !paymentPayerId) {
      setError('Select who is paying.')
      return
    }
    if (paymentPayerId && amount > getPayerRemaining(finalizedBill, paymentPayerId) + 0.001) {
      setError('Payment is higher than this payer’s remaining share.')
      return
    }
    if (finalizedBill.items.some((item) => !item.billPayerId && !(item.payerShares || []).length)) {
      setError('Assign every bill item to a payer before collecting payment.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      const { data } = await api.post(`/bills/${finalizedBill.id}/payments`, {
        amount,
        method: paymentMethod,
        billPayerId: paymentPayerId || null,
        reference: paymentReference.trim() || null,
        idempotencyKey: newIdempotencyKey(),
      })
      const updatedBill = data.bill
      setFinalizedBill(updatedBill)
      toast.success(`Collected ${formatCurrency(amount)} via ${paymentMethod} on ${updatedBill.billNumber}.`)
      if (updatedBill.status === 'PAID') {
        setFinalizedBill(null)
        await loadData()
      } else {
        const payerRemaining = paymentPayerId ? getPayerRemaining(updatedBill, paymentPayerId) : 0
        setPaymentAmount(payerRemaining > 0 ? payerRemaining.toFixed(2) : '')
        await loadData()
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSwitchGame(event) {
    event.preventDefault()
    if (!switchModal) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/gaming/sessions/${switchModal.id}/switch-game`, {
        gameTitle: nextGameTitle.trim(),
        adminOverride: switchOverride,
      })
      setSwitchModal(null)
      setNextGameTitle('')
      setSwitchOverride(false)
      toast.success('PlayStation game switch recorded.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAddExtraCharge(event) {
    event.preventDefault()
    if (!chargeModal) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/gaming/sessions/${chargeModal.id}/extra-charge`, {
        amount: Number(damageAmount),
        reason: damageReason.trim(),
      })
      setChargeModal(null)
      setDamageAmount('')
      setDamageReason('')
      toast.success('Additional charge recorded on active session.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelSession(sessionId) {
    if (!window.confirm('Cancel this active gaming session without billing?')) return
    setError('')
    try {
      await api.post(`/gaming/sessions/${sessionId}/cancel`, {})
      toast.success('Gaming session cancelled.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSaveResource(event) {
    event.preventDefault()
    if (!resourceEditor) return
    setSubmitting(true)
    setError('')
    try {
      const body = {
        name: resourceEditor.name.trim(),
        gameType: resourceEditor.gameType,
        displayOrder: Number(resourceEditor.displayOrder || 0),
        isActive: Boolean(resourceEditor.isActive),
      }
      if (resourceEditor.id) {
        await api.patch(`/gaming/resources/${resourceEditor.id}`, body)
        toast.success('Gaming resource updated.')
      } else {
        await api.post('/gaming/resources', body)
        toast.success('Gaming resource added.')
      }
      setResourceEditor(null)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCreateReservation(event) {
    event.preventDefault()
    if (!reservationEditor) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/gaming/resources/${reservationEditor.id}/reservations`, {
        ...reservationFields,
        reservedFor: new Date(`${reservationFields.reservedFor}:00+05:30`).toISOString(),
        durationMinutes: Number(reservationFields.durationMinutes),
      })
      setReservationEditor(null)
      toast.success(`Reserved ${getResourceDisplayName(reservationEditor.name)} for ${reservationFields.customerName}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelReservation(reservation) {
    if (!window.confirm(`Cancel the reservation for ${reservation.customerName}?`)) return
    setError('')
    try {
      await api.post(`/gaming/reservations/${reservation.id}/cancel`, {})
      toast.success('Reservation cancelled.')
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleStartMaintenance(event) {
    event.preventDefault()
    if (!maintenanceEditor) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/gaming/resources/${maintenanceEditor.id}/maintenance`, { reason: maintenanceReason.trim() })
      setMaintenanceEditor(null)
      setMaintenanceReason('')
      toast.success(`${maintenanceEditor.name} moved to maintenance.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRestoreResource(resource) {
    setError('')
    try {
      await api.post(`/gaming/resources/${resource.id}/maintenance/restore`, {})
      toast.success(`${getResourceDisplayName(resource.name)} is available again.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function showResourceHistory(resource) {
    setHistoryResource(resource)
    setResourceHistory(null)
    setError('')
    try {
      const { data } = await api.get(`/gaming/resources/${resource.id}/history`)
      setResourceHistory(data.history)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
      setHistoryResource(null)
    }
  }

  async function openFoodPicker(session) {
    setFoodSession(session)
    setFoodCart({})
    setFoodCategoryId('ALL')
    setFoodSearch('')
    setFoodLoading(true)
    setError('')
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        api.get('/catalog/products?active=true'),
        api.get('/catalog/categories?active=true'),
      ])
      setFoodProducts(productsRes.data.products.filter((product) => product.counterOrderEnabled))
      setFoodCategories(categoriesRes.data.categories)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
      setFoodSession(null)
    } finally {
      setFoodLoading(false)
    }
  }

  async function handleAddFoodToTab(event) {
    event.preventDefault()
    const bill = foodSession?.tab || foodSession?.bill
    const items = Object.entries(foodCart)
      .filter(([, quantity]) => quantity > 0)
      .map(([productId, quantity]) => ({ productId, quantity }))
    if (!bill?.id || !items.length) return
    setSubmitting(true)
    setError('')
    try {
      await api.post(`/bills/${bill.id}/items/bulk`, { items })
      setFoodSession(null)
      setFoodCart({})
      toast.success(`Added ${items.length} product${items.length === 1 ? '' : 's'} to tab ${bill.billNumber}.`)
      await loadData()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  const activeByResource = new Map(
    activeSessions.filter((session) => session.resourceId).map((session) => [session.resourceId, session]),
  )
  const getResourceStatus = (resource) => {
    if (activeByResource.has(resource.id)) return 'PLAYING'
    if (resource.status) return resource.status
    if (!resource.isActive) return 'INACTIVE'
    return 'AVAILABLE'
  }
  const filteredResources = resources.filter((resource) => (
    (filter === 'ALL' || resource.gameType === filter)
    && (statusFilter === 'ALL' || getResourceStatus(resource) === statusFilter)
  ))
  const finalizedBillDue = finalizedBill
    ? Math.max(0, Number(finalizedBill.total) - Number(finalizedBill.amountPaid))
    : 0
  const finalizedBillHasUnassignedItems = Boolean(finalizedBill?.items.some((item) => (
    !item.billPayerId && !(item.payerShares || []).length
  )))
  const finalizedGameItems = finalizedBill?.items.filter((item) => item.type === 'GAMING') || []
  const finalizedFoodItems = finalizedBill?.items.filter((item) => item.type === 'PRODUCT') || []
  const finalizedOtherItems = finalizedBill?.items.filter((item) => item.type === 'ADJUSTMENT') || []
  const renderFinalBillItem = (item) => {
    const assignment = getBillItemPayerSelection(item)
    return (
      <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto_112px] items-center gap-2 border-b border-slate-800 py-1.5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_150px]">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white sm:text-sm">{item.description}</p>
          <p className="text-[10px] text-slate-500">{getBillItemTypeLabel(item)} · {Number(item.quantity)} × {formatCurrency(item.unitPrice)}</p>
        </div>
        <span className="text-right text-xs font-bold text-white">{formatCurrency(item.lineTotal)}</span>
        <select
          aria-label={`Payer for ${item.description}`}
          className="w-full rounded-lg border border-slate-700 bg-[#060b14] px-2 py-1.5 text-[10px] text-white disabled:opacity-60 sm:px-2.5 sm:text-xs"
          disabled={submitting}
          onChange={(event) => handleBillItemPayerChange(item, event.target.value)}
          value={assignment}
        >
          <option value="">Choose payer</option>
          {finalizedBill.payers.length > 1 && <option value="SPLIT">Split equally</option>}
          {finalizedBill.payers.map((payer) => <option key={payer.id} value={payer.id}>{payer.name}</option>)}
        </select>
      </div>
    )
  }
  const visibleFoodProducts = foodProducts.filter((product) => (
    (foodCategoryId === 'ALL' || product.categoryId === foodCategoryId)
    && product.name.toLowerCase().includes(foodSearch.trim().toLowerCase())
  ))
  const foodOrderSubtotal = Object.entries(foodCart).reduce((subtotal, [productId, quantity]) => {
    const product = foodProducts.find((entry) => entry.id === productId)
    return subtotal + Number(product?.price || 0) * quantity
  }, 0)

  return (
    <div className="space-y-7">
      <Toaster position="top-right" theme="dark" richColors closeButton />
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="text-sm font-semibold text-emerald-400">
            {new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date())}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Game Sessions</h1>
          <p className="mt-2 text-base text-slate-400">Manage game sessions, reservations, and gaming resources.</p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 lg:w-auto">
          {user?.role === 'ADMIN' && (
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              onClick={() => setResourceEditor({ name: '', gameType: 'SNOOKER', displayOrder: resources.length + 1, isActive: true })}
              type="button"
            >
              <Plus size={17} /> Add resource
            </button>
          )}
          <label className="block min-w-[145px] flex-1 sm:w-40 sm:flex-none">
            <span className="mb-1.5 block text-sm font-semibold uppercase tracking-wide text-slate-400">Game type</span>
            <select className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(event) => setFilter(event.target.value)} value={filter}>
              {FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="block min-w-[145px] flex-1 sm:w-40 sm:flex-none">
            <span className="mb-1.5 block text-sm font-semibold uppercase tracking-wide text-slate-400">Resource status</span>
            <select className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
              {STATUS_FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}

      {loading ? (
        <p className="rounded-2xl border border-slate-800 bg-[#121723] p-8 text-center text-base text-slate-400">Loading gaming floor…</p>
      ) : filteredResources.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-[#121723] p-10 text-center">
          <Gamepad2 className="mx-auto text-slate-500" size={30} />
          <p className="mt-3 text-lg font-semibold text-white">No resources match these filters</p>
          <p className="mt-1 text-sm text-slate-400">Choose another game type or status to see the floor.</p>
        </div>
      ) : (
        <section aria-label="Gaming resources" className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredResources.map((resource) => {
            const session = activeByResource.get(resource.id)
              || activeSessions.find((item) => item.resourceLabel === resource.name)
            const reservation = resource.reservations?.find((item) => item.status === 'RESERVED')
            const maintenance = resource.maintenances?.find((item) => !item.endedAt)
            const status = getResourceStatus(resource)
            const linkedTab = session?.tab || session?.bill
            const sessionBill = openTabs.find((bill) => bill.id === linkedTab?.id)
            const foodAddonTotal = (sessionBill?.items || [])
              .filter((item) => item.type === 'PRODUCT')
              .reduce((total, item) => total + Number(item.lineTotal), 0)
            const resourcePackages = packages.filter((pkg) => pkg.gameType === resource.gameType && pkg.isActive)
            const gameTypeLabel = resource.gameType === 'PLAYSTATION' ? 'PS' : resource.gameType === 'SNOOKER' ? 'SNK' : 'POOL'
            const gameTypeIcon = resource.gameType === 'PLAYSTATION'
              ? playStationIcon
              : resource.gameType === 'SNOOKER'
                ? snookerIcon
                : poolIcon
            const statusStyle = {
              PLAYING: 'border-rose-500/30',
              RESERVED: 'border-amber-500/30',
              MAINTENANCE: 'border-slate-700',
              INACTIVE: 'border-slate-800 opacity-70',
              AVAILABLE: 'border-slate-800',
            }[status]
            const statusDot = {
              PLAYING: 'bg-rose-400',
              RESERVED: 'bg-amber-400',
              MAINTENANCE: 'bg-slate-400',
              INACTIVE: 'bg-slate-500',
              AVAILABLE: 'bg-emerald-400',
            }[status]
            const statusFooter = (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-300">
                <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                {status.charAt(0) + status.slice(1).toLowerCase()}
              </span>
            )

            return (
              <article key={resource.id} className={`flex min-h-[220px] flex-col rounded-xl border bg-[#0b111c] p-3.5 shadow-sm ${statusStyle}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <img alt="" aria-hidden="true" className="h-5 w-5 " src={gameTypeIcon} />
                      <h2 className="truncate text-sm font-bold text-white">{getResourceDisplayName(resource.name)}</h2>
                     

                    </div>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {resource.gameType === 'PLAYSTATION' ? 'PlayStation' : `${resource.gameType.charAt(0) + resource.gameType.slice(1).toLowerCase()} table`}
                      {resourcePackages[0] ? ` · ${resourcePackages[0].name}` : ''}
                    </p>
                  </div>
                  {status === 'PLAYING' && session ? (
                    <span className="shrink-0 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-rose-300">
                      Playing
                    </span>
                  ) : resourcePackages[0] ? (
                    <span className="shrink-0 text-xs font-bold text-emerald-300">
                      {formatCurrency(resourcePackages[0].basePrice)} / {resourcePackages[0].durationMinutes}m
                    </span>
                  ) : <span className="shrink-0 text-[11px] text-slate-500">No price</span>}
                </div>

                {status === 'PLAYING' && session ? (
                  <>
                    <div className="mt-3 rounded-lg border border-slate-800 bg-[#060b14] p-3">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-slate-400">Gamer:</span>
                        <span className="truncate text-right font-semibold text-white">{session.players.map((player) => player.displayName).join(', ')}</span>
                      </div>
                      <SessionLiveValues
                        foodAddonTotal={foodAddonTotal}
                        overtimeRoundingMinutes={settings.overtimeRoundingMinutes}
                        session={session}
                      />
                    </div>
                    <div className="mt-auto flex items-center gap-2 pt-3">
                      <button className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#151e2b] px-3 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800" onClick={() => openFoodPicker(session)} type="button">
                        <ShoppingBasket size={15} /> + Food
                      </button>
                      <button className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-500" onClick={() => openEndModal(session)} type="button">
                        <Square size={13} /> STOP &amp; BILL
                      </button>
                      <details className="relative">
                        <summary aria-label="More session actions" className="flex cursor-pointer list-none items-center justify-center rounded-lg border border-slate-700 bg-[#151e2b] p-2 text-slate-300 hover:bg-slate-800">
                          <MoreHorizontal size={16} />
                        </summary>
                        <div className="absolute bottom-full right-0 z-20 mb-2 flex w-48 flex-col gap-1 rounded-lg border border-slate-700 bg-[#131820] p-1.5 shadow-xl">
                          {linkedTab && <Link className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800" to={`/bills?bill=${linkedTab.id}`}>View Group Tab</Link>}
                          {session.gameType === 'PLAYSTATION' && <button className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800" onClick={() => { setSwitchModal(session); setNextGameTitle(''); setSwitchOverride(false) }} type="button"><RefreshCw className="mr-2 inline" size={13} />Switch game</button>}
                          <button className="rounded-md px-2.5 py-2 text-left text-xs text-slate-200 hover:bg-slate-800" onClick={() => { setChargeModal(session); setDamageAmount(''); setDamageReason('') }} type="button"><ShieldAlert className="mr-2 inline" size={13} />Add charge</button>
                          <button className="rounded-md px-2.5 py-2 text-left text-xs text-rose-300 hover:bg-slate-800" onClick={() => handleCancelSession(session.id)} type="button"><XCircle className="mr-2 inline" size={13} />Cancel session</button>
                        </div>
                      </details>
                    </div>
                  </>
                ) : status === 'RESERVED' && reservation ? (
                  <>
                    <div className="mt-3 flex-1 space-y-1.5 rounded-lg border border-amber-500/20 bg-[#060b14] p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-200"><CalendarClock size={14} /> Reservation</div>
                      <p className="text-sm font-bold text-white">{reservation.customerName}</p>
                      <p className="text-xs text-slate-300">{formatDateTime(reservation.reservedFor)} · {reservation.durationMinutes} minutes</p>
                      {reservation.notes && <p className="text-xs text-slate-400">{reservation.notes}</p>}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      <div className="flex gap-2">
                        <button className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400" onClick={() => openStartModal(resource, reservation)} type="button">Start</button>
                        <button className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800" onClick={() => handleCancelReservation(reservation)} type="button">Cancel</button>
                      </div>
                    </div>
                  </>
                ) : status === 'MAINTENANCE' ? (
                  <>
                    <div className="mt-3 flex-1 rounded-lg border border-slate-800 bg-[#060b14] p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-300"><Wrench size={14} /> Under maintenance</div>
                      <p className="mt-2 text-xs text-slate-300">{maintenance?.reason || 'Maintenance in progress'}</p>
                      {maintenance && <p className="mt-1 text-[11px] text-slate-500">Since {formatDateTime(maintenance.startedAt)}</p>}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      {user?.role === 'ADMIN' && <button className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800" onClick={() => handleRestoreResource(resource)} type="button">Restore</button>}
                    </div>
                  </>
                ) : status === 'INACTIVE' ? (
                  <>
                    <p className="mt-3 flex-1 rounded-lg border border-slate-800 bg-[#060b14] p-3 text-xs text-slate-400">This resource is disabled and hidden from normal operations.</p>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      {user?.role === 'ADMIN' && <button className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-800" onClick={() => setResourceEditor({ ...resource })} type="button">Enable</button>}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-3 flex-1 rounded-lg border border-slate-800 bg-[#060b14] p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Packages</p>
                      <div className="mt-2 space-y-1.5">
                        {resourcePackages.slice(0, 3).map((pkg) => (
                          <div key={pkg.id} className="flex justify-between gap-3 text-xs">
                            <span className="truncate text-slate-200">{pkg.name} · {pkg.durationMinutes}m</span>
                            <span className="shrink-0 font-semibold text-emerald-300">{formatCurrency(pkg.basePrice)}</span>
                          </div>
                        ))}
                        {resourcePackages.length > 3 && <p className="text-[11px] text-slate-500">+ {resourcePackages.length - 3} more packages</p>}
                        {!resourcePackages.length && <p className="text-xs text-amber-300">No active prices configured.</p>}
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                      {statusFooter}
                      <div className="flex items-center gap-1.5">
                        <button aria-label={`Reserve ${getResourceDisplayName(resource.name)}`} title="Reserve" className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800" onClick={() => { setReservationEditor(resource); setReservationFields({ customerName: '', reservedFor: '', durationMinutes: 60, notes: '' }) }} type="button"><CalendarClock size={15} /></button>
                        <button aria-label={`Start maintenance for ${getResourceDisplayName(resource.name)}`} title="Maintenance" className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800" onClick={() => { setMaintenanceEditor(resource); setMaintenanceReason('') }} type="button"><Wrench size={15} /></button>
                        {user?.role === 'ADMIN' && <button aria-label={`Edit ${getResourceDisplayName(resource.name)}`} title="Edit" className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800" onClick={() => setResourceEditor({ ...resource })} type="button"><Pencil size={15} /></button>}
                        <button aria-label={`View ${getResourceDisplayName(resource.name)} history`} title="History" className="rounded-lg border border-slate-700 bg-[#121b28] p-2 text-slate-300 hover:bg-slate-800" onClick={() => showResourceHistory(resource)} type="button"><History size={15} /></button>
                        <button className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50" disabled={!resourcePackages.length} onClick={() => openStartModal(resource)} type="button">Start</button>
                      </div>
                    </div>
                  </>
                )}
              </article>
            )
          })}
        </section>
      )}

      {startModalOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl">
            <h3 className="text-xl font-bold text-white">Start Session · {getResourceDisplayName(selectedResource?.name || '')}</h3>
            <form className="mt-5 space-y-4" onSubmit={handleStartSession}>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">Pricing Package</span>
                <select
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                  onChange={(e) => setPackageId(e.target.value)}
                  required
                  value={packageId}
                >
                  {gamePackages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} — {formatCurrency(pkg.basePrice)}
                      {pkg.maxPlayers ? ` (Max ${pkg.maxPlayers} players)` : ''}
                      {pkg.extraPlayerApplies ? ` · +₹${Number(pkg.extraPlayerCharge)}/extra` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-300">Attach to Existing Group Tab</span>
                  <select
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                    onChange={(e) => setTargetBillId(e.target.value)}
                    value={targetBillId}
                  >
                    <option value="">Create new Group Tab</option>
                    {openTabs.map((tab) => (
                      <option key={tab.id} value={tab.id}>
                        {tab.tabName || tab.billNumber} ({formatCurrency(tab.total)})
                      </option>
                    ))}
                  </select>
                </label>

                {!targetBillId && (
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-slate-300">Group / Tab Name</span>
                    <input
                      className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                      onChange={(e) => setTabName(e.target.value)}
                      placeholder="e.g. Rahul & Friends"
                      value={tabName}
                    />
                  </label>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-medium text-slate-300">Payment Responsibility</span>
                  <select
                    className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                    onChange={(e) => setPaymentResponsibility(e.target.value)}
                    value={paymentResponsibility}
                  >
                    {RESPONSIBILITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </label>

                {gameType === 'PLAYSTATION' && (
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-slate-300">Initial Game Title</span>
                    <input
                      className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                      onChange={(e) => setCurrentGameTitle(e.target.value)}
                      placeholder="e.g. FC 25 / GTA V"
                      value={currentGameTitle}
                    />
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-300">
                    Players {selectedPkg?.maxPlayers ? `(Limit: ${selectedPkg.maxPlayers})` : ''}
                  </span>
                  <button
                    className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400"
                    onClick={() => setPlayers((prev) => [...prev, { displayName: '', teamName: '', isResponsibleForCharge: false }])}
                    type="button"
                  >
                    <Plus size={15} /> Add player
                  </button>
                </div>
                {players.map((player, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      className="flex-1 rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2 text-sm text-white"
                      onChange={(e) => updatePlayer(idx, 'displayName', e.target.value)}
                      placeholder={`Player ${idx + 1} name`}
                      value={player.displayName}
                    />
                    {players.length > 1 && (
                      <button
                        aria-label="Remove player"
                        className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-rose-400"
                        onClick={() => setPlayers((prev) => prev.filter((_, i) => i !== idx))}
                        type="button"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
                {exceedsMaxPlayers && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                    Exceeds package limit of {selectedPkg.maxPlayers} players.
                    {user?.role === 'ADMIN' ? (
                      <label className="mt-2 flex items-center gap-2 font-semibold">
                        <input
                          checked={allowPlayerOverride}
                          onChange={(e) => setAllowPlayerOverride(e.target.checked)}
                          type="checkbox"
                        />
                        Admin override: allow extra players
                      </label>
                    ) : (
                      <p className="mt-1">Ask an administrator to override the player limit.</p>
                    )}
                  </div>
                )}
              </div>

              <input
                className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Session notes (optional)"
                value={notes}
              />

              <div className="flex justify-end gap-3 pt-2">
                <button
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300"
                  onClick={() => setStartModalOpen(false)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  disabled={submitting || (exceedsMaxPlayers && !allowPlayerOverride)}
                  type="submit"
                >
                  {submitting ? 'Starting…' : 'Start Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {endingSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3">
          <div aria-live="polite" className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#131820] p-5 text-center shadow-2xl">
            <RefreshCw className="mx-auto animate-spin text-emerald-400" size={24} />
            <h3 className="mt-3 text-base font-bold text-white">Preparing final bill</h3>
            <p className="mt-1 text-sm text-slate-400">{getResourceDisplayName(endingSession.resourceLabel)} · ending session…</p>
          </div>
        </div>
      )}

      {finalizedBill && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-2 sm:p-3">
          <div className="w-full max-w-3xl rounded-xl border border-slate-700 bg-[#131820] p-3 shadow-2xl sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Bill {finalizedBill.billNumber}</h3>
                <p className="mt-0.5 text-xs text-slate-400">{finalizedBill.tabName || 'Game session tab'} · assign items and collect payment.</p>
              </div>
              <button aria-label="Close payment popup" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800" onClick={() => { setFinalizedBill(null); setError('') }} type="button"><X size={17} /></button>
            </div>
            {error && <p role="alert" className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300">{error}</p>}

            <section className="mt-2 rounded-xl border border-slate-800 bg-[#0b0f15] px-3 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Bill items ({finalizedBill.items.length})</h4>
                {finalizedBillHasUnassignedItems && <span className="text-[10px] font-semibold text-amber-300">Assign every item</span>}
              </div>
              {finalizedGameItems.length > 0 && (
                <div className="mt-2">
                  <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Game session charges</h5>
                  {finalizedGameItems.map(renderFinalBillItem)}
                </div>
              )}
              {finalizedFoodItems.length > 0 && (
                <div className="mt-2">
                  <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Food &amp; refreshments</h5>
                  {finalizedFoodItems.map(renderFinalBillItem)}
                </div>
              )}
              {finalizedOtherItems.length > 0 && (
                <div className="mt-2">
                  <h5 className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Other charges</h5>
                  {finalizedOtherItems.map(renderFinalBillItem)}
                </div>
              )}
              {!finalizedBill.items.length && <p className="py-2 text-xs text-slate-500">No bill items.</p>}
              <div className="mt-2 flex justify-between border-t border-slate-700 pt-2 text-sm font-bold text-white">
                <span>Grand total</span><span>{formatCurrency(finalizedBill.total)}</span>
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                <span>Paid</span><span>{formatCurrency(finalizedBill.amountPaid)}</span>
              </div>
              <div className="mt-0.5 flex justify-between text-xs font-semibold text-amber-300">
                <span>Balance due</span><span>{formatCurrency(finalizedBillDue)}</span>
              </div>
            </section>

            <section className="mt-2 rounded-xl border border-slate-800 bg-[#0b0f15] p-2.5">
              <h4 className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Collect payment</h4>
              {finalizedBillDue <= 0 ? (
                <p className="mt-2 text-xs font-semibold text-emerald-300">This bill is paid in full.</p>
              ) : (
                <>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {finalizedBill.payers.length > 0 && (
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-medium text-slate-400">Who is paying?</span>
                        <select
                          className="w-full rounded-lg border border-slate-700 bg-[#060b14] px-2.5 py-2 text-xs text-white"
                          onChange={(event) => {
                            setPaymentPayerId(event.target.value)
                            setPaymentAmount(event.target.value ? getPayerRemaining(finalizedBill, event.target.value).toFixed(2) : '')
                          }}
                          value={paymentPayerId}
                        >
                          <option value="">Select payer</option>
                          {finalizedBill.payers.map((payer) => (
                            <option key={payer.id} disabled={getPayerRemaining(finalizedBill, payer.id) <= 0} value={payer.id}>
                              {payer.name} · {formatCurrency(getPayerRemaining(finalizedBill, payer.id))} due
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-medium text-slate-400">Payment method</span>
                      <select className="w-full rounded-lg border border-slate-700 bg-[#060b14] px-2.5 py-2 text-xs text-white" onChange={(event) => setPaymentMethod(event.target.value)} value={paymentMethod}>
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="CREDIT_CARD">Credit card</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-medium text-slate-400">Amount</span>
                      <input className="w-full rounded-lg border border-slate-700 bg-[#060b14] px-2.5 py-2 text-xs text-white" max={paymentPayerId ? getPayerRemaining(finalizedBill, paymentPayerId) : finalizedBillDue} min="0.01" onChange={(event) => setPaymentAmount(event.target.value)} step="0.01" type="number" value={paymentAmount} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-medium text-slate-400">Reference (optional)</span>
                      <input className="w-full rounded-lg border border-slate-700 bg-[#060b14] px-2.5 py-2 text-xs text-white" maxLength="80" onChange={(event) => setPaymentReference(event.target.value)} placeholder="UPI / receipt reference" value={paymentReference} />
                    </label>
                  </div>
                  <div className="mt-2 flex justify-end">
                    <button
                      className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      disabled={submitting || finalizedBillHasUnassignedItems || (finalizedBill.payers.length > 0 && !paymentPayerId) || !paymentAmount}
                      onClick={collectSessionPayment}
                      type="button"
                    >
                      {submitting ? 'Processing…' : 'Collect payment'}
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      )}

      {switchModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6" onSubmit={handleSwitchGame}>
            <h3 className="text-lg font-bold text-white">Switch PlayStation Game</h3>
            <p className="text-sm text-slate-400">Switches used: {switchModal.gameSwitchesCount} / 1 allowed without override.</p>
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              onChange={(e) => setNextGameTitle(e.target.value)}
              placeholder="New game title (e.g. Tekken 8)"
              required
              value={nextGameTitle}
            />
            {switchModal.gameSwitchesCount >= 1 && (
              <label className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                <input checked={switchOverride} onChange={(e) => setSwitchOverride(e.target.checked)} type="checkbox" />
                Administrator override for extra switch
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300" onClick={() => setSwitchModal(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950" type="submit">Confirm Switch</button>
            </div>
          </form>
        </div>
      )}

      {chargeModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6" onSubmit={handleAddExtraCharge}>
            <h3 className="text-lg font-bold text-white">Add Damage / Extra Charge</h3>
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              min="1"
              onChange={(e) => setDamageAmount(e.target.value)}
              placeholder="Amount (₹)"
              required
              step="0.01"
              type="number"
              value={damageAmount}
            />
            <input
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              minLength="3"
              onChange={(e) => setDamageReason(e.target.value)}
              placeholder="Reason (e.g. Controller grip / cue tip damage)"
              required
              value={damageReason}
            />
            <div className="flex justify-end gap-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300" onClick={() => setChargeModal(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950" type="submit">Add Charge</button>
            </div>
          </form>
        </div>
      )}

      {resourceEditor && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl" onSubmit={handleSaveResource}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-white">{resourceEditor.id ? 'Edit resource' : 'Add gaming resource'}</h3>
                <p className="mt-1 text-sm text-slate-400">Configure an actual Snooker, Pool or PlayStation station.</p>
              </div>
              <button aria-label="Close resource form" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800" onClick={() => setResourceEditor(null)} type="button"><X size={18} /></button>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">Display name / identifier</span>
              <input autoFocus className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white" maxLength="50" minLength="2" onChange={(event) => setResourceEditor((prev) => ({ ...prev, name: event.target.value }))} required value={resourceEditor.name} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">Game type</span>
                <select className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white" onChange={(event) => setResourceEditor((prev) => ({ ...prev, gameType: event.target.value }))} value={resourceEditor.gameType}>
                  <option value="SNOOKER">Snooker</option><option value="POOL">Pool</option><option value="PLAYSTATION">PlayStation</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">Display order</span>
                <input className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white" min="0" onChange={(event) => setResourceEditor((prev) => ({ ...prev, displayOrder: event.target.value }))} type="number" value={resourceEditor.displayOrder ?? 0} />
              </label>
            </div>
            {resourceEditor.id && (
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input checked={Boolean(resourceEditor.isActive)} onChange={(event) => setResourceEditor((prev) => ({ ...prev, isActive: event.target.checked }))} type="checkbox" />
                Resource enabled
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300" onClick={() => setResourceEditor(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50" disabled={submitting} type="submit">{submitting ? 'Saving…' : 'Save resource'}</button>
            </div>
          </form>
        </div>
      )}

      {reservationEditor && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl" onSubmit={handleCreateReservation}>
            <div>
              <h3 className="text-xl font-bold text-white">Reserve {getResourceDisplayName(reservationEditor.name)}</h3>
              <p className="mt-1 text-sm text-slate-400">The resource will remain unavailable until the reservation is started or cancelled.</p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">Customer / group name</span>
              <input autoFocus className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white" maxLength="80" onChange={(event) => setReservationFields((prev) => ({ ...prev, customerName: event.target.value }))} required value={reservationFields.customerName} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">Reservation date / time (IST)</span>
                <input className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-3 text-sm text-white" onChange={(event) => setReservationFields((prev) => ({ ...prev, reservedFor: event.target.value }))} required type="datetime-local" value={reservationFields.reservedFor} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-300">Duration (minutes)</span>
                <input className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-3 text-sm text-white" max="600" min="1" onChange={(event) => setReservationFields((prev) => ({ ...prev, durationMinutes: event.target.value }))} required type="number" value={reservationFields.durationMinutes} />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">Notes (optional)</span>
              <textarea className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white" maxLength="300" onChange={(event) => setReservationFields((prev) => ({ ...prev, notes: event.target.value }))} rows="2" value={reservationFields.notes} />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300" onClick={() => setReservationEditor(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50" disabled={submitting} type="submit">{submitting ? 'Reserving…' : 'Confirm reservation'}</button>
            </div>
          </form>
        </div>
      )}

      {maintenanceEditor && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl" onSubmit={handleStartMaintenance}>
            <div>
              <h3 className="text-xl font-bold text-white">Start maintenance</h3>
              <p className="mt-1 text-sm text-slate-400">{maintenanceEditor.name} will be unavailable until restored by an administrator.</p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-300">Reason (required)</span>
              <textarea autoFocus className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-3 text-sm text-white" maxLength="300" minLength="3" onChange={(event) => setMaintenanceReason(event.target.value)} required rows="3" value={maintenanceReason} />
            </label>
            <div className="flex justify-end gap-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300" onClick={() => setMaintenanceEditor(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50" disabled={submitting} type="submit">{submitting ? 'Saving…' : 'Start maintenance'}</button>
            </div>
          </form>
        </div>
      )}

      {historyResource && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#131820] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><h3 className="text-xl font-bold text-white">{historyResource.name} history</h3><p className="mt-1 text-sm text-slate-400">Recent sessions, reservations and maintenance records.</p></div>
              <button aria-label="Close history" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800" onClick={() => { setHistoryResource(null); setResourceHistory(null) }} type="button"><X size={18} /></button>
            </div>
            {!resourceHistory ? <p className="py-8 text-center text-slate-400">Loading resource history…</p> : (
              <div className="mt-5 space-y-6">
                <section>
                  <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Sessions</h4>
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                    {resourceHistory.sessions.map((session) => <div key={session.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span className="text-white">{session.packageNameSnapshot || session.gameType} · {session.status}</span><span className="text-slate-400">{formatDateTime(session.startedAt)} · {session.calculatedCharge ? formatCurrency(session.calculatedCharge) : '—'}</span></div>)}
                    {!resourceHistory.sessions.length && <p className="p-3 text-sm text-slate-500">No session history.</p>}
                  </div>
                </section>
                <section>
                  <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Reservations</h4>
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                    {resourceHistory.reservations.map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span className="text-white">{item.customerName} · {item.status}</span><span className="text-slate-400">{formatDateTime(item.reservedFor)} · {item.durationMinutes} min</span></div>)}
                    {!resourceHistory.reservations.length && <p className="p-3 text-sm text-slate-500">No reservation history.</p>}
                  </div>
                </section>
                <section>
                  <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Maintenance</h4>
                  <div className="divide-y divide-slate-800 rounded-xl border border-slate-800">
                    {resourceHistory.maintenances.map((item) => <div key={item.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span className="text-white">{item.reason}</span><span className="text-slate-400">{formatDateTime(item.startedAt)} → {item.endedAt ? formatDateTime(item.endedAt) : 'In progress'}</span></div>)}
                    {!resourceHistory.maintenances.length && <p className="p-3 text-sm text-slate-500">No maintenance history.</p>}
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {foodSession && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-3 sm:p-5">
          <form className="flex h-[min(40rem,92vh)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#101722] shadow-2xl" onSubmit={handleAddFoodToTab}>
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"><ShoppingBasket size={19} /></span>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-white">Add food &amp; refreshments</h3>
                  <p className="mt-0.5 truncate text-xs text-slate-400">Delivering to: {foodSession.playerGroup || getResourceDisplayName(foodSession.resourceLabel)}</p>
                </div>
              </div>
              <button aria-label="Close food selector" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white" onClick={() => setFoodSession(null)} type="button"><X size={18} /></button>
            </div>

            <div className="space-y-3 border-b border-slate-800 px-4 py-3 sm:px-5">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                <input
                  aria-label="Search products"
                  className="w-full rounded-xl border border-slate-800 bg-[#0b111b] py-2.5 pl-10 pr-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-emerald-500/60"
                  onChange={(event) => setFoodSearch(event.target.value)}
                  placeholder="Search food & refreshments..."
                  value={foodSearch}
                />
              </label>
              <div aria-label="Product categories" className="flex gap-2 overflow-x-auto pb-0.5">
                <button className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${foodCategoryId === 'ALL' ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`} onClick={() => setFoodCategoryId('ALL')} type="button">All</button>
                {foodCategories.map((category) => <button key={category.id} className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${foodCategoryId === category.id ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`} onClick={() => setFoodCategoryId(category.id)} type="button">{category.name}</button>)}
              </div>
            </div>

            <div className="min-h-0 flex-1 overscroll-contain overflow-y-auto px-4 py-3 sm:px-5">
              {foodLoading ? <p className="py-10 text-center text-sm text-slate-400">Loading products…</p> : visibleFoodProducts.length ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {visibleFoodProducts.map((product) => {
                    const quantity = foodCart[product.id] || 0
                    const outOfStock = product.stockTracked && product.stockQuantity < 1
                    return (
                      <div key={product.id} className="flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#0b111b] p-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-100 sm:text-sm">{product.name}</p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            <span className="font-bold text-emerald-300">{formatCurrency(product.price)}</span>
                            <span className="mx-1.5">·</span>
                            {product.stockTracked ? `${product.stockQuantity} in stock` : 'Stock not tracked'}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button aria-label={`Decrease ${product.name}`} className="grid size-8 place-items-center rounded-lg border border-slate-800 bg-[#080d15] text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40" disabled={!quantity} onClick={() => setFoodCart((prev) => ({ ...prev, [product.id]: Math.max(0, (prev[product.id] || 0) - 1) }))} type="button"><Minus size={13} /></button>
                          <span className="w-6 text-center text-xs font-bold text-white">{quantity}</span>
                          <button aria-label={`Increase ${product.name}`} className="grid size-8 place-items-center rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40" disabled={outOfStock || (product.stockTracked && quantity >= product.stockQuantity)} onClick={() => setFoodCart((prev) => ({ ...prev, [product.id]: (prev[product.id] || 0) + 1 }))} type="button"><Plus size={14} /></button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="py-10 text-center text-sm text-slate-400">{foodProducts.length ? 'No products match your search or category.' : 'No counter products are available.'}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#0b111b] px-4 py-3.5 sm:px-5">
              <p className="text-xs text-slate-400">Order Subtotal: <span className="font-bold text-emerald-300">{formatCurrency(foodOrderSubtotal)}</span></p>
              <div className="flex items-center gap-2">
                <button className="rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white" onClick={() => setFoodSession(null)} type="button">Cancel</button>
                <button className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50" disabled={submitting || foodLoading || !Object.values(foodCart).some((quantity) => quantity > 0)} type="submit">
                  <Plus size={15} /> {submitting ? 'Adding to session bill…' : 'Add to session bill'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
