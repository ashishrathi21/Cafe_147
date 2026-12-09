import { Ban, CheckCircle2, Download, Eye, FileText, MessageCircle, Plus, Receipt, RotateCcw, Search, Split, UserPlus, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { formatCurrency, formatDateTime, methodBadgeClass, newIdempotencyKey, statusBadgeClass } from '../../lib/format'

const PAYMENT_METHOD_LABELS = {
  CASH: 'Cash',
  UPI: 'UPI',
  CREDIT_CARD: 'Credit Card',
}

function getItemTypeLabel(item) {
  if (item.type === 'GAMING') return 'Gaming'
  if (item.type === 'ADJUSTMENT') return 'Adjustment'
  const catType = item.product?.category?.type
  if (catType === 'FOOD') return 'Food'
  if (catType === 'BEVERAGE') return 'Beverage'
  if (catType === 'SNACK') return 'Snack'
  if (catType === 'CIGARETTE') return 'Cigarette'
  return item.product?.category?.name || 'Product'
}

function getBillCustomer(bill) {
  return bill.tabName || bill.table?.name || (bill.payers || []).map((payer) => payer.name).join(', ') || 'Walk-in'
}

function getBillBreakdown(bill) {
  const items = bill.items || []
  return {
    gamingSubtotal: items.filter((item) => item.type === 'GAMING')
      .reduce((sum, item) => sum + Number(item.lineTotal), 0),
    foodSubtotal: items.filter((item) => item.type === 'PRODUCT')
      .reduce((sum, item) => sum + Number(item.lineTotal), 0),
    discount: items.filter((item) => item.type === 'ADJUSTMENT' && Number(item.lineTotal) < 0)
      .reduce((sum, item) => sum + Number(item.lineTotal), 0),
  }
}

function getPayerBalance(bill, payer) {
  const paid = (bill.payments || [])
    .filter((payment) => payment.status === 'SUCCEEDED' && payment.billPayerId === payer.id)
    .reduce((sum, payment) => sum + Number(payment.amount), 0)
  const allocated = Number(payer.allocated)
  return {
    paid,
    outstanding: Math.max(0, Math.round((allocated - paid) * 100) / 100),
  }
}

function buildInvoicePdf(doc, bill) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 14
  const items = bill.items || []
  const customer = getBillCustomer(bill)
  const amountDue = Math.max(0, Number(bill.total) - Number(bill.amountPaid))

  doc.setFillColor(11, 15, 21)
  doc.rect(0, 0, pageWidth, 38, 'F')
  doc.setTextColor(34, 197, 94)
  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.text('CAFE 147', margin, 15)
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(18)
  doc.text('INVOICE', margin, 26)
  doc.setFontSize(9)
  doc.setTextColor(148, 163, 184)
  doc.text(bill.billNumber, pageWidth - margin, 17, { align: 'right' })
  doc.text(String(bill.status || '').replace('_', ' '), pageWidth - margin, 25, { align: 'right' })

  let y = 49
  doc.setTextColor(71, 85, 105)
  doc.setFontSize(8)
  doc.text('CUSTOMER', margin, y)
  doc.text('DATE & TIME', pageWidth / 2, y)
  y += 6
  doc.setTextColor(15, 23, 42)
  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.text(doc.splitTextToSize(customer, 75), margin, y)
  doc.setFont('helvetica', 'normal')
  doc.text(new Date(bill.createdAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }), pageWidth / 2, y)
  y += 14

  const drawItemsHeader = () => {
    doc.setFillColor(15, 23, 42)
    doc.rect(margin, y, pageWidth - margin * 2, 9, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.text('ITEM', margin + 2, y + 6)
    doc.text('QTY', 135, y + 6, { align: 'right' })
    doc.text('RATE', 163, y + 6, { align: 'right' })
    doc.text('AMOUNT', pageWidth - margin - 2, y + 6, { align: 'right' })
    y += 9
  }
  drawItemsHeader()

  for (const item of items) {
    const descriptionLines = doc.splitTextToSize(item.description, 94)
    const rowHeight = Math.max(11, descriptionLines.length * 4.5 + 5)
    if (y + rowHeight > pageHeight - 38) {
      doc.addPage()
      y = 18
      drawItemsHeader()
    }
    doc.setDrawColor(226, 232, 240)
    doc.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight)
    doc.setTextColor(15, 23, 42)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.text(descriptionLines, margin + 2, y + 5)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.text(String(Number(item.quantity)), 135, y + 5, { align: 'right' })
    doc.text(`INR ${Number(item.unitPrice).toFixed(2)}`, 163, y + 5, { align: 'right' })
    doc.text(`INR ${Number(item.lineTotal).toFixed(2)}`, pageWidth - margin - 2, y + 5, { align: 'right' })
    y += rowHeight
  }

  if (y + 40 > pageHeight - 18) {
    doc.addPage()
    y = 20
  }
  y += 7
  const addTotalRow = (label, amount, emphasis = false) => {
    doc.setFont('helvetica', emphasis ? 'bold' : 'normal')
    doc.setFontSize(emphasis ? 11 : 9)
    doc.setTextColor(emphasis ? 15 : 71, emphasis ? 23 : 85, emphasis ? 42 : 105)
    doc.text(label, pageWidth - 80, y)
    doc.text(`INR ${Number(amount).toFixed(2)}`, pageWidth - margin, y, { align: 'right' })
    y += emphasis ? 8 : 6
  }
  addTotalRow('Grand total', bill.total, true)
  addTotalRow('Paid', bill.amountPaid)
  addTotalRow('Balance due', amountDue, true)

  const successfulPayments = (bill.payments || []).filter((payment) => payment.status === 'SUCCEEDED')
  if (successfulPayments.length) {
    y += 4
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(71, 85, 105)
    doc.text('PAYMENT HISTORY', margin, y)
    y += 6
    successfulPayments.forEach((payment) => {
      if (y > pageHeight - 18) {
        doc.addPage()
        y = 18
      }
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(15, 23, 42)
      doc.text(`${PAYMENT_METHOD_LABELS[payment.method] || payment.method} - ${payment.billPayer?.name || 'Customer'} - ${formatDateTime(payment.createdAt)}`, margin, y)
      doc.text(`INR ${Number(payment.amount).toFixed(2)}`, pageWidth - margin, y, { align: 'right' })
      y += 5
    })
  }

  return doc
}

export default function BillsPage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const requestedBillId = searchParams.get('bill')
  const [bills, setBills] = useState([])
  const [products, setProducts] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const selectedIdRef = useRef(null)
  const addProductIdRef = useRef('')
  const [statusFilter, setStatusFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [billDetailsOpen, setBillDetailsOpen] = useState(false)
  const [downloadingBillId, setDownloadingBillId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [addItemOpen, setAddItemOpen] = useState(false)
  const [addType, setAddType] = useState('PRODUCT')
  const [addProductId, setAddProductId] = useState('')
  const [addQty, setAddQty] = useState(1)
  const [adjDesc, setAdjDesc] = useState('')
  const [adjPrice, setAdjPrice] = useState('')
  const [addItemPayerId, setAddItemPayerId] = useState('')

  const [newPayerNames, setNewPayerNames] = useState('')
  const [splitEditorItem, setSplitEditorItem] = useState(null)
  const [splitPayerIds, setSplitPayerIds] = useState([])

  const [payPayerId, setPayPayerId] = useState('')
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('CASH')
  const [payRef, setPayRef] = useState('')
  const [paymentSubmitting, setPaymentSubmitting] = useState(false)
  const paymentInProgressRef = useRef(false)
  const paymentIdempotencyKeyRef = useRef(newIdempotencyKey())

  const [writeOffReason, setWriteOffReason] = useState('')
  const [closeModalOpen, setCloseModalOpen] = useState(false)

  const loadData = useCallback(async (keepSelected = true) => {
    try {
      const query = statusFilter ? `?status=${statusFilter}` : ''
      const [billsRes, prodRes] = await Promise.all([
        api.get(`/bills${query}`),
        api.get('/catalog/products?active=true'),
      ])
      const nextBills = billsRes.data.bills
      setBills(nextBills)
      setProducts(prodRes.data.products)
      if (prodRes.data.products.length && !addProductIdRef.current) {
        addProductIdRef.current = prodRes.data.products[0].id
        setAddProductId(addProductIdRef.current)
      }
      if (!keepSelected || !nextBills.some((b) => b.id === selectedIdRef.current)) {
        const preferred = nextBills.find((b) => b.id === requestedBillId)
        selectedIdRef.current = preferred?.id || nextBills[0]?.id || null
        setSelectedId(selectedIdRef.current)
      }
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [requestedBillId, statusFilter])

  useEffect(() => {
    Promise.resolve().then(() => loadData(false))
  }, [loadData])

  const selectedBill = bills.find((b) => b.id === selectedId) || null
  const items = selectedBill?.items || []
  const payers = selectedBill?.payers || []
  const payments = selectedBill?.payments || []
  const remaining = selectedBill ? Math.max(0, Number(selectedBill.total) - Number(selectedBill.amountPaid)) : 0
  const selectedPaymentPayer = payers.find((payer) => payer.id === payPayerId)
  const paymentLimit = selectedPaymentPayer
    ? getPayerBalance(selectedBill, selectedPaymentPayer).outstanding
    : remaining
  const unassignedCount = items.filter((item) => !item.billPayerId && (item.payerShares || []).length === 0).length
  const activeTabSessions = [
    ...(selectedBill?.gamingSession ? [selectedBill.gamingSession] : []),
    ...(selectedBill?.sessions || []),
  ].filter((s) => s.status === 'ACTIVE')
  const filteredBills = bills.filter((bill) => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return true
    const customer = getBillCustomer(bill)
    return `${bill.billNumber} ${customer}`.toLowerCase().includes(query)
  })

  async function handleAddItem(event) {
    event.preventDefault()
    if (!selectedBill) return
    setError('')
    setNotice('')
    try {
      await api.post(`/bills/${selectedBill.id}/items`, {
        type: addType,
        ...(addType === 'PRODUCT'
          ? { productId: addProductId, quantity: Number(addQty) }
          : { description: adjDesc.trim(), quantity: 1, unitPrice: Number(adjPrice) }),
        billPayerId: addItemPayerId || null,
      })
      setAddItemOpen(false)
      setAddQty(1)
      setAdjDesc('')
      setAdjPrice('')
      setNotice('Item added to tab.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleAddPayers(event) {
    event.preventDefault()
    if (!selectedBill) return
    const names = newPayerNames.split(',').map((n) => n.trim()).filter(Boolean)
    if (!names.length) return
    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/payers`, { payers: names.map((name) => ({ name })) })
      setNewPayerNames('')
      setNotice('Added payer(s) to tab.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleAssignSinglePayer(itemId, billPayerId) {
    if (!selectedBill) return
    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/items/${itemId}/payer`, {
        billPayerId: billPayerId || null,
      })
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleSaveItemSplit(event) {
    event.preventDefault()
    if (!selectedBill || !splitEditorItem || splitPayerIds.length < 2) return
    setError('')
    try {
      await api.put(`/bills/${selectedBill.id}/items/${splitEditorItem.id}/payer`, {
        splitPayerIds,
      })
      setSplitEditorItem(null)
      setSplitPayerIds([])
      setNotice('Split item equally among selected payers.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  function selectPaymentPayer(payerId, payerRemaining) {
    setPayPayerId(payerId)
    setPayAmount(payerRemaining.toFixed(2))
    setPayMethod('CASH')
    setPayRef('')
    paymentIdempotencyKeyRef.current = newIdempotencyKey()
  }

  async function handleCollectPayment(event) {
    event.preventDefault()
    if (!selectedBill || paymentInProgressRef.current) return
    paymentInProgressRef.current = true
    setPaymentSubmitting(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/bills/${selectedBill.id}/payments`, {
        amount: Number(payAmount),
        method: payMethod,
        billPayerId: payPayerId || null,
        reference: payRef.trim() || null,
        idempotencyKey: paymentIdempotencyKeyRef.current,
      })
      setBills((currentBills) => currentBills.map((bill) => (
        bill.id === data.bill.id ? data.bill : bill
      )))
      setNotice(`Collected ${formatCurrency(payAmount)} via ${PAYMENT_METHOD_LABELS[payMethod]} on ${data.bill.billNumber}.`)
      paymentIdempotencyKeyRef.current = newIdempotencyKey()
      const selectedPayer = data.bill.payers.find((payer) => payer.id === payPayerId)
      const nextAmount = selectedPayer
        ? getPayerBalance(data.bill, selectedPayer).outstanding
        : Math.max(0, Number(data.bill.total) - Number(data.bill.amountPaid))
      setPayAmount(nextAmount.toFixed(2))
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      paymentInProgressRef.current = false
      setPaymentSubmitting(false)
    }
  }

  async function handleCloseTab(event) {
    event.preventDefault()
    if (!selectedBill) return
    setError('')
    setNotice('')
    try {
      const { data } = await api.post(`/bills/${selectedBill.id}/close`, {
        ...(remaining > 0.01 && writeOffReason.trim() ? { writeOffReason: writeOffReason.trim() } : {}),
      })
      setCloseModalOpen(false)
      setWriteOffReason('')
      setNotice(`Tab ${data.bill.billNumber} closed.`)
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleReversePayment(paymentId) {
    const reason = window.prompt('Enter reversal reason:')
    if (!reason || reason.trim().length < 3) return
    setError('')
    try {
      await api.post(`/bills/payments/${paymentId}/reverse`, { reversalReason: reason.trim() })
      setNotice('Payment reversed.')
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleVoidBill() {
    if (!selectedBill || !window.confirm(`Void tab ${selectedBill.billNumber}?`)) return
    setError('')
    try {
      await api.post(`/bills/${selectedBill.id}/void`)
      setNotice(`Tab ${selectedBill.billNumber} voided.`)
      await loadData(true)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  function openBillDetails(bill) {
    selectedIdRef.current = bill.id
    setSelectedId(bill.id)
    setBillDetailsOpen(true)
    const billRemaining = Math.max(0, Number(bill.total) - Number(bill.amountPaid))
    const firstUnpaidPayer = (bill.payers || []).find((payer) => getPayerBalance(bill, payer).outstanding > 0)
    setPayPayerId(firstUnpaidPayer?.id || '')
    setPayAmount((firstUnpaidPayer
      ? getPayerBalance(bill, firstUnpaidPayer).outstanding
      : billRemaining).toFixed(2))
    setPayMethod('CASH')
    setPayRef('')
    setWriteOffReason('')
    paymentIdempotencyKeyRef.current = newIdempotencyKey()
    setNotice('')
    setError('')
  }

  function handleWhatsAppShare(bill) {
    const message = [
      `CAFE 147 invoice ${bill.billNumber}`,
      `Customer: ${getBillCustomer(bill)}`,
      ...(bill.items || []).map((item) => (
        `${item.description} × ${Number(item.quantity)}: ${formatCurrency(item.lineTotal)}`
      )),
      `Status: ${bill.status.replace('_', ' ')}`,
      `Total: ${formatCurrency(bill.total)}`,
      `Paid: ${formatCurrency(bill.amountPaid)}`,
      `Outstanding: ${formatCurrency(Math.max(0, Number(bill.total) - Number(bill.amountPaid)))}`,
    ].join('\n')
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')
  }

  async function handleDownloadBillPdf(bill) {
    setDownloadingBillId(bill.id)
    setError('')
    try {
      const { jsPDF } = await import('jspdf')
      buildInvoicePdf(new jsPDF(), bill).save(`${bill.billNumber}.pdf`)
      setNotice(`Downloaded ${bill.billNumber}.pdf.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setDownloadingBillId(null)
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <FileText className="mt-1 shrink-0 text-cyan-400" size={20} />
          <div>
            <h1 className="text-xl font-extrabold uppercase tracking-wide text-white">
              Invoices &amp; Billing  <span className="text-slate-400">({filteredBills.length})</span>
            </h1>
            <p className="mt-1 text-xs text-slate-400">All gaming sessions, POS orders, payments, and printable invoices.</p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
          <label className="relative min-w-[210px] flex-1 lg:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={15} />
            <input
              aria-label="Search invoices"
              className="w-full rounded-lg border border-slate-800 bg-[#101722] py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500"
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search invoice #, customer..."
              value={searchQuery}
            />
          </label>
          <select
            aria-label="Filter invoices by status"
            className="rounded-lg border border-slate-800 bg-[#101722] px-3 py-2 text-xs text-white"
            onChange={(e) => setStatusFilter(e.target.value)}
            value={statusFilter}
          >
            <option value="">All Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="VOID">Void</option>
          </select>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <section className="overflow-hidden rounded-xl border border-slate-800 bg-[#101722] shadow-sm">
        {loading ? (
          <p className="p-8 text-center text-sm text-slate-400">Loading invoices…</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0b0f15] text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-3">Invoice #</th>
                  <th className="px-3 py-3">Date &amp; Time</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3 text-right">Gaming subtotal</th>
                  <th className="px-3 py-3 text-right">Food subtotal</th>
                  <th className="px-3 py-3 text-right">Discount</th>
                  <th className="px-3 py-3 text-right">Grand total</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredBills.map((bill) => {
                  const breakdown = getBillBreakdown(bill)
                  return (
                    <tr className="bg-[#101722] hover:bg-[#151e2b]" key={bill.id}>
                      <td className="px-3 py-3 font-mono font-bold text-cyan-300">{bill.billNumber}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-300">{formatDateTime(bill.createdAt)}</td>
                      <td className="max-w-[170px] px-3 py-3">
                        <p className="truncate font-semibold text-slate-100">{getBillCustomer(bill)}</p>
                        {bill.table?.name && <p className="mt-0.5 truncate text-[10px] text-slate-500">{bill.table.name}</p>}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-200">{formatCurrency(breakdown.gamingSubtotal)}</td>
                      <td className="px-3 py-3 text-right text-slate-200">{formatCurrency(breakdown.foodSubtotal)}</td>
                      <td className={`px-3 py-3 text-right ${breakdown.discount < 0 ? 'text-emerald-400' : 'text-slate-500'}`}>{breakdown.discount < 0 ? formatCurrency(breakdown.discount) : '—'}</td>
                      <td className="px-3 py-3 text-right font-bold text-cyan-300">{formatCurrency(bill.total)}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(bill.status)}`}>{bill.status.replace('_', ' ')}</span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1.5">
                          <button
                            aria-label={`View bill ${bill.billNumber}`}
                            className="grid size-8 place-items-center rounded-lg border border-slate-700 bg-[#1a2533] text-cyan-300 hover:border-cyan-500/50 hover:bg-cyan-500/10"
                            onClick={() => openBillDetails(bill)}
                            title="View bill"
                            type="button"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            aria-label={`Download PDF for ${bill.billNumber}`}
                            className="grid size-8 place-items-center rounded-lg border border-slate-700 bg-[#1a2533] text-emerald-300 hover:border-emerald-500/50 hover:bg-emerald-500/10 disabled:opacity-50"
                            disabled={downloadingBillId === bill.id}
                            onClick={() => handleDownloadBillPdf(bill)}
                            title="Download invoice PDF"
                            type="button"
                          >
                            <Download size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!filteredBills.length && (
                  <tr><td className="px-4 py-10 text-center text-slate-400" colSpan="9">{bills.length ? 'No invoices match your search.' : 'No invoices found.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {billDetailsOpen && selectedBill && (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-2 sm:p-5">
        <section
          aria-labelledby="bill-details-title"
          aria-modal="true"
          className="mx-auto my-2 w-full max-w-7xl rounded-2xl border border-slate-700 bg-[#131820] p-4 shadow-2xl sm:my-5 sm:p-6"
          role="dialog"
        >
          <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">Cafe 147 · Invoice &amp; Billing</p>
              <h2 className="mt-1 truncate text-lg font-bold text-white" id="bill-details-title">
                Bill Details · {selectedBill.billNumber}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50"
                disabled={downloadingBillId === selectedBill.id}
                onClick={() => handleDownloadBillPdf(selectedBill)}
                type="button"
              >
                <Download size={14} /> Download Invoice
              </button>
              <button
                className="inline-flex items-center gap-2 rounded-lg border border-green-500/40 px-3 py-2 text-xs font-semibold text-green-300 hover:bg-green-500/10"
                onClick={() => handleWhatsAppShare(selectedBill)}
                type="button"
              >
                <MessageCircle size={14} /> WhatsApp Share
              </button>
              <button
                aria-label="Close bill details"
                className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={() => setBillDetailsOpen(false)}
                type="button"
              >
                <X size={16} />
              </button>
            </div>
          </header>
          {error && <p role="alert" className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
          {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}
          <section className="rounded-2xl border border-slate-800 bg-[#131820] p-4 sm:p-6">
            <div className="space-y-6">
              {/* Tab Header */}
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Bill Summary</h3>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Receipt size={20} className="text-emerald-400" />
                    <h2 className="text-xl font-bold text-white">{selectedBill.tabName || selectedBill.billNumber}</h2>
                    <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${statusBadgeClass(selectedBill.status)}`}>
                      Payment Status: {selectedBill.status.replace('_', ' ')}
                    </span>
                    {selectedBill.closedAt && (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-0.5 text-xs font-semibold text-emerald-300">
                        Closed
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-400">
                    Customer: <strong className="text-slate-200">{getBillCustomer(selectedBill)}</strong>
                    {' · '}Bill ID: <strong className="text-slate-200">{selectedBill.billNumber}</strong>
                    {' · '}Created {formatDateTime(selectedBill.createdAt)}
                  </p>
                  {activeTabSessions.length > 0 && (
                    <p className="mt-2 inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300">
                      Active gaming session: {activeTabSessions.map((s) => s.resourceLabel).join(', ')} —{' '}
                      <Link className="underline" to="/gaming">End on Floor before closing</Link>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-4 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3 text-right">
                  <div>
                    <p className="text-xs text-slate-400">Total</p>
                    <p className="text-base font-bold text-white">{formatCurrency(selectedBill.total)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Paid</p>
                    <p className="text-base font-bold text-emerald-400">{formatCurrency(selectedBill.amountPaid)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Outstanding</p>
                    <p className={`text-base font-bold ${remaining > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {formatCurrency(remaining)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Primary Actions Bar */}
              {selectedBill.status !== 'VOID' && !selectedBill.closedAt && (
                <div className="flex flex-wrap gap-2.5">
                  <button
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                    onClick={() => setAddItemOpen(true)}
                    type="button"
                  >
                    <Plus size={16} /> Add Item
                  </button>
                  <button
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0b0f15] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={
                      (remaining > 0.01 && user?.role !== 'ADMIN')
                      || activeTabSessions.length > 0
                      || unassignedCount > 0
                    }
                    onClick={() => setCloseModalOpen(true)}
                    title={remaining > 0.01 && user?.role !== 'ADMIN' ? 'An administrator must authorize a write-off before closing with an outstanding balance.' : undefined}
                    type="button"
                  >
                    <CheckCircle2 size={16} className="text-emerald-400" /> Close Tab
                  </button>
                  {user?.role === 'ADMIN' && Number(selectedBill.amountPaid) === 0 && (
                    <button
                      className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 px-4 py-2.5 text-sm font-semibold text-rose-300 hover:bg-rose-500/10"
                      onClick={handleVoidBill}
                      type="button"
                    >
                      <Ban size={16} /> Void Tab
                    </button>
                  )}
                </div>
              )}

              {/* Items Table */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Bill Items ({items.length})</h3>
                  {unassignedCount > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
                      {unassignedCount} item(s) need payer assignment
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="border-b border-slate-800 bg-[#0b0f15] text-xs uppercase text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3 text-right">Qty</th>
                        <th className="px-4 py-3 text-right">Unit Price</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3">Payer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {items.length === 0 ? (
                        <tr>
                          <td className="px-4 py-6 text-center text-slate-400" colSpan="6">
                            No items on this tab yet. Add gaming sessions, QR orders, or counter items.
                          </td>
                        </tr>
                      ) : items.map((item) => {
                        const isSplit = (item.payerShares || []).length > 1
                        const splitNames = isSplit
                          ? item.payerShares.map((s) => payers.find((p) => p.id === s.billPayerId)?.name).filter(Boolean).join(', ')
                          : ''
                        return (
                          <tr key={item.id}>
                            <td className="px-4 py-3 font-medium text-white">{item.description}</td>
                            <td className="px-4 py-3">
                              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                                {getItemTypeLabel(item)}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right text-slate-300">{Number(item.quantity)}</td>
                            <td className="px-4 py-3 text-right text-slate-300">{formatCurrency(item.unitPrice)}</td>
                            <td className="px-4 py-3 text-right font-semibold text-white">{formatCurrency(item.lineTotal)}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {isSplit ? (
                                  <span className="rounded-lg border border-blue-500/30 bg-blue-500/15 px-2.5 py-1 text-xs font-semibold text-blue-300">
                                    Split: {splitNames}
                                  </span>
                                ) : (
                                  <select
                                    aria-label={`Assign payer for ${item.description}`}
                                    className="rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-xs text-white"
                                    disabled={selectedBill.status === 'VOID' || Boolean(selectedBill.closedAt)}
                                    onChange={(e) => handleAssignSinglePayer(item.id, e.target.value)}
                                    value={item.billPayerId || ''}
                                  >
                                    <option value="">Unassigned</option>
                                    {payers.map((p) => (
                                      <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                  </select>
                                )}
                                {payers.length >= 2 && selectedBill.status !== 'VOID' && !selectedBill.closedAt && (
                                  <button
                                    className="rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                                    onClick={() => {
                                      setSplitEditorItem(item)
                                      setSplitPayerIds(
                                        isSplit
                                          ? item.payerShares.map((s) => s.billPayerId)
                                          : payers.map((p) => p.id),
                                      )
                                    }}
                                    title="Split item equally across payers"
                                    type="button"
                                  >
                                    <Split size={13} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payers Section */}
              <div className="border-t border-slate-800 pt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Payer Assignment &amp; Balances</h3>
                  {selectedBill.status !== 'VOID' && !selectedBill.closedAt && (
                    <form className="flex gap-2" onSubmit={handleAddPayers}>
                      <input
                        className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-1.5 text-sm text-white"
                        onChange={(e) => setNewPayerNames(e.target.value)}
                        placeholder="Add payers: Rahul, Amit…"
                        value={newPayerNames}
                      />
                      <button
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        type="submit"
                      >
                        <UserPlus size={14} /> Add Payer
                      </button>
                    </form>
                  )}
                </div>

                {payers.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-[#0b0f15] p-4 text-sm text-slate-400">
                    No payers added yet. Add payer names above to assign items and split payments.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {payers.map((payer) => {
                      const owed = Number(payer.allocated)
                      const { paid, outstanding: payerRemaining } = getPayerBalance(selectedBill, payer)

                      return (
                        <div key={payer.id} className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0b0f15] p-4">
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-white">{payer.name}</span>
                              <span className="text-sm font-bold text-white">{formatCurrency(owed)}</span>
                            </div>
                            <div className="mt-2 flex justify-between text-xs text-slate-400">
                              <span>Paid: <strong className="text-emerald-400">{formatCurrency(paid)}</strong></span>
                              <span>Due: <strong className={payerRemaining > 0 ? 'text-rose-400' : 'text-emerald-400'}>{formatCurrency(payerRemaining)}</strong></span>
                            </div>
                          </div>
                          {payerRemaining > 0 && selectedBill.status !== 'VOID' && !selectedBill.closedAt && (
                            <button
                              className="mt-3 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                              onClick={() => selectPaymentPayer(payer.id, payerRemaining)}
                              disabled={paymentSubmitting}
                              type="button"
                            >
                              Select for payment
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {remaining > 0 && selectedBill.status !== 'VOID' && !selectedBill.closedAt && (
                <div className="border-t border-slate-800 pt-5" id="bill-payment-form">
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">Collect Payment</h3>
                  <form className="grid gap-3 rounded-xl border border-slate-800 bg-[#0b0f15] p-4 sm:grid-cols-2 xl:grid-cols-5" onSubmit={handleCollectPayment}>
                    {payers.length > 0 && (
                      <label className="space-y-1 text-xs text-slate-400">
                        <span>Payer</span>
                        <select
                          className="w-full rounded-lg border border-slate-700 bg-[#101722] px-3 py-2.5 text-sm text-white"
                          onChange={(event) => {
                            const payerId = event.target.value
                            const payer = payers.find((entry) => entry.id === payerId)
                            setPayPayerId(payerId)
                            setPayAmount((payer
                              ? getPayerBalance(selectedBill, payer).outstanding
                              : remaining).toFixed(2))
                            paymentIdempotencyKeyRef.current = newIdempotencyKey()
                          }}
                          required
                          disabled={paymentSubmitting}
                          value={payPayerId}
                        >
                          <option value="">Select payer</option>
                          {payers.map((payer) => (
                            <option key={payer.id} value={payer.id}>{payer.name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="space-y-1 text-xs text-slate-400">
                      <span>Amount</span>
                      <input
                        className="w-full rounded-lg border border-slate-700 bg-[#101722] px-3 py-2.5 text-sm text-white"
                        max={paymentLimit}
                        min="0.01"
                        onChange={(event) => {
                          setPayAmount(event.target.value)
                          paymentIdempotencyKeyRef.current = newIdempotencyKey()
                        }}
                        disabled={paymentSubmitting}
                        required
                        step="0.01"
                        type="number"
                        value={payAmount}
                      />
                    </label>
                    <label className="space-y-1 text-xs text-slate-400">
                      <span>Payment Method</span>
                      <select
                        className="w-full rounded-lg border border-slate-700 bg-[#101722] px-3 py-2.5 text-sm text-white"
                        onChange={(event) => {
                          setPayMethod(event.target.value)
                          paymentIdempotencyKeyRef.current = newIdempotencyKey()
                        }}
                        disabled={paymentSubmitting}
                        value={payMethod}
                      >
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="CREDIT_CARD">Credit Card</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs text-slate-400">
                      <span>Reference (optional)</span>
                      <input
                        className="w-full rounded-lg border border-slate-700 bg-[#101722] px-3 py-2.5 text-sm text-white"
                        onChange={(event) => {
                          setPayRef(event.target.value)
                          paymentIdempotencyKeyRef.current = newIdempotencyKey()
                        }}
                        disabled={paymentSubmitting}
                        placeholder="Transaction / reference number"
                        value={payRef}
                      />
                    </label>
                    <div className="flex items-end">
                      <button
                        className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={paymentSubmitting || !payAmount || Number(payAmount) <= 0 || Number(payAmount) > paymentLimit || (payers.length > 0 && !payPayerId)}
                        type="submit"
                      >
                        {paymentSubmitting ? 'Collecting…' : 'Collect Payment'}
                      </button>
                    </div>
                  </form>
                  {unassignedCount > 0 && (
                    <p className="mt-2 text-xs text-amber-300">
                      Assign all items to payers before collecting the final payment.
                    </p>
                  )}
                </div>
              )}

              {/* Payment History */}
              <div className="border-t border-slate-800 pt-5">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">Payment History</h3>
                {payments.length === 0 ? (
                  <p className="text-sm text-slate-400">No payments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {payments.map((payment) => (
                      <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b0f15] px-4 py-3 text-sm">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-white">{formatCurrency(payment.amount)}</span>
                            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${methodBadgeClass(payment.method)}`}>
                              {PAYMENT_METHOD_LABELS[payment.method] || payment.method}
                            </span>
                            {payment.billPayer && <span className="text-slate-300">by {payment.billPayer.name}</span>}
                            {payment.reference && <span className="text-xs text-slate-400">Ref: {payment.reference}</span>}
                          </div>
                          <p className="mt-1 text-xs text-slate-400">
                            {formatDateTime(payment.createdAt)} · Received by {payment.receivedBy?.name}
                          </p>
                          {payment.reversalReason && (
                            <p className="mt-1 text-xs text-rose-400">Reversed: {payment.reversalReason}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(payment.status)}`}>
                            {payment.status}
                          </span>
                          {user?.role === 'ADMIN' && payment.status === 'SUCCEEDED' && (
                            <button
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"
                              onClick={() => handleReversePayment(payment.id)}
                              type="button"
                            >
                              <RotateCcw size={13} /> Reverse
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </section>
      </div>
      )}

      {/* Add Item Modal */}
      {addItemOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6" onSubmit={handleAddItem}>
            <h3 className="text-lg font-bold text-white">Add Item to Tab</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                className={`rounded-xl py-2 text-sm font-semibold ${addType === 'PRODUCT' ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}
                onClick={() => setAddType('PRODUCT')}
                type="button"
              >
                Menu Product
              </button>
              <button
                className={`rounded-xl py-2 text-sm font-semibold ${addType === 'ADJUSTMENT' ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}
                onClick={() => setAddType('ADJUSTMENT')}
                type="button"
              >
                Charge / Adjustment
              </button>
            </div>
            {addType === 'PRODUCT' ? (
              <div className="flex gap-2">
                <select
                  className="flex-1 rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-sm text-white"
                  onChange={(e) => setAddProductId(e.target.value)}
                  value={addProductId}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({formatCurrency(p.price)})</option>
                  ))}
                </select>
                <input
                  className="w-20 rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-sm text-white"
                  min="1"
                  onChange={(e) => setAddQty(e.target.value)}
                  type="number"
                  value={addQty}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                  onChange={(e) => setAdjDesc(e.target.value)}
                  placeholder="Description (e.g. Discount or Cue damage)"
                  required
                  value={adjDesc}
                />
                <input
                  className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
                  onChange={(e) => setAdjPrice(e.target.value)}
                  placeholder="Amount (negative for discount)"
                  required
                  step="0.01"
                  type="number"
                  value={adjPrice}
                />
              </div>
            )}
            <select
              className="w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
              onChange={(e) => setAddItemPayerId(e.target.value)}
              value={addItemPayerId}
            >
              <option value="">Assign later</option>
              {payers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300" onClick={() => setAddItemOpen(false)} type="button">Cancel</button>
              <button className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950" type="submit">Add Item</button>
            </div>
          </form>
        </div>
      )}

      {/* Split Item Modal */}
      {splitEditorItem && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6" onSubmit={handleSaveItemSplit}>
            <h3 className="text-lg font-bold text-white">Split Item Equally</h3>
            <p className="text-sm text-slate-400">{splitEditorItem.description} · {formatCurrency(splitEditorItem.lineTotal)}</p>
            <div className="space-y-2">
              {payers.map((p) => {
                const checked = splitPayerIds.includes(p.id)
                return (
                  <label key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white">
                    <input
                      checked={checked}
                      onChange={() =>
                        setSplitPayerIds((prev) => checked ? prev.filter((id) => id !== p.id) : [...prev, p.id])
                      }
                      type="checkbox"
                    />
                    <span>{p.name}</span>
                  </label>
                )
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300" onClick={() => setSplitEditorItem(null)} type="button">Cancel</button>
              <button className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50" disabled={splitPayerIds.length < 2} type="submit">
                Apply Split
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Close Tab Modal */}
      {closeModalOpen && selectedBill && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4">
          <form className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#131820] p-6" onSubmit={handleCloseTab}>
            <h3 className="text-lg font-bold text-white">Close Tab · {selectedBill.billNumber}</h3>
            <div className="space-y-1.5 rounded-xl border border-slate-800 bg-[#0b0f15] p-4 text-sm">
              <div className="flex justify-between"><span className="text-slate-400">Items</span><span className="text-white">{items.length}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Total Sales</span><span className="text-white">{formatCurrency(selectedBill.total)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Total Paid</span><span className="text-emerald-400">{formatCurrency(selectedBill.amountPaid)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Outstanding</span><span className={remaining > 0 ? 'text-rose-400' : 'text-emerald-400'}>{formatCurrency(remaining)}</span></div>
            </div>
            {remaining > 0.01 && (
              <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                <p>Outstanding balance remains. Collect payment first, or an administrator can authorize a write-off reason below:</p>
                {user?.role === 'ADMIN' && (
                  <input
                    className="w-full rounded-lg border border-amber-500/40 bg-[#0b0f15] px-3 py-2 text-sm text-white"
                    minLength={3}
                    onChange={(e) => setWriteOffReason(e.target.value)}
                    placeholder="Admin write-off reason (min 3 chars)"
                    required
                    value={writeOffReason}
                  />
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-300" onClick={() => setCloseModalOpen(false)} type="button">Cancel</button>
              <button
                className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={remaining > 0.01 && user?.role === 'ADMIN' && writeOffReason.trim().length < 3}
                type="submit"
              >
                Confirm Close Tab
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
