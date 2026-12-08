import { Check, Copy, Download, Plus, QrCode, RefreshCw } from 'lucide-react'
import QRCode from 'qrcode'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'

export default function QrManagementPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [tables, setTables] = useState([])
  const [qrMap, setQrMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copiedId, setCopiedId] = useState('')
  const [newTable, setNewTable] = useState({ tableNumber: '', name: '', area: 'Cafe Lounge' })

  const origin = window.location.origin

  const buildQrImages = useCallback(async (list) => {
    const entries = await Promise.all(
      list.map(async (table) => {
        const url = `${origin}/qr-order?table=${encodeURIComponent(table.code)}`
        const dataUrl = await QRCode.toDataURL(url, {
          width: 420,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        })
        return [table.id, { url, dataUrl }]
      }),
    )
    setQrMap(Object.fromEntries(entries))
  }, [origin])

  const loadTables = useCallback(async () => {
    try {
      const { data } = await api.get('/tables')
      setTables(data.tables)
      await buildQrImages(data.tables)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [buildQrImages])

  useEffect(() => {
    Promise.resolve().then(loadTables)
  }, [loadTables])

  function downloadSingleQr(table) {
    const entry = qrMap[table.id]
    if (!entry) return
    const link = document.createElement('a')
    link.href = entry.dataUrl
    link.download = `cafe147-${table.code.toLowerCase()}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  async function downloadAllQrs() {
    for (const table of tables.filter((t) => t.qrEnabled && t.isActive)) {
      downloadSingleQr(table)
      await new Promise((r) => setTimeout(r, 140))
    }
    setNotice('Downloaded QR PNG files for active tables.')
  }

  async function copyUrl(table) {
    const entry = qrMap[table.id]
    if (!entry) return
    await navigator.clipboard.writeText(entry.url)
    setCopiedId(table.id)
    setTimeout(() => setCopiedId(''), 1800)
  }

  async function toggleQr(table) {
    setError('')
    try {
      await api.patch(`/tables/${table.id}`, { qrEnabled: !table.qrEnabled })
      setNotice(`${table.name} QR ${table.qrEnabled ? 'disabled' : 'enabled'}.`)
      await loadTables()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function regenerateCode(table) {
    if (!window.confirm(`Regenerate QR code for ${table.name}? Existing printed stickers for this table will stop working.`)) return
    setError('')
    try {
      await api.post(`/tables/${table.id}/regenerate-code`)
      setNotice(`Generated new QR code for ${table.name}.`)
      await loadTables()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function handleCreateTable(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      await api.post('/tables', {
        tableNumber: Number(newTable.tableNumber),
        name: newTable.name.trim() || `Table ${newTable.tableNumber}`,
        area: newTable.area.trim() || 'Main Floor',
      })
      setNewTable({ tableNumber: '', name: '', area: 'Cafe Lounge' })
      setNotice('New table QR added.')
      await loadTables()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">QR Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage table-wise QR ordering codes, download printable PNG stickers, or enable/disable table ordering
          </p>
        </div>
        <button
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          onClick={downloadAllQrs}
          type="button"
        >
          <Download size={17} /> Download All Active QRs
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      {isAdmin && (
        <form className="grid gap-3 rounded-2xl border border-slate-800 bg-[#131820] p-5 sm:grid-cols-4" onSubmit={handleCreateTable}>
          <input
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            min="1"
            onChange={(e) => setNewTable((p) => ({ ...p, tableNumber: e.target.value }))}
            placeholder="Table # (e.g. 16)"
            required
            type="number"
            value={newTable.tableNumber}
          />
          <input
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setNewTable((p) => ({ ...p, name: e.target.value }))}
            placeholder="Label (e.g. Table 16)"
            required
            value={newTable.name}
          />
          <input
            className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white"
            onChange={(e) => setNewTable((p) => ({ ...p, area: e.target.value }))}
            placeholder="Area (e.g. Gaming Floor)"
            value={newTable.area}
          />
          <button
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            type="submit"
          >
            <Plus size={16} /> Add Table QR
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">Generating QR codes…</p>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {tables.map((table) => {
            const qr = qrMap[table.id]
            return (
              <article
                key={table.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 ${
                  table.qrEnabled && table.isActive
                    ? 'border-slate-800 bg-[#131820]'
                    : 'border-rose-500/30 bg-[#131820]/60 opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{table.name}</span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-300">{table.code}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">{table.area}</p>

                  <div className="mt-3 grid place-items-center rounded-xl bg-white p-3">
                    {qr?.dataUrl ? (
                      <img alt={`QR code for ${table.name}`} className="size-36 object-contain" src={qr.dataUrl} />
                    ) : (
                      <QrCode size={80} className="text-slate-400" />
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="flex gap-2">
                    <button
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                      onClick={() => downloadSingleQr(table)}
                      type="button"
                    >
                      <Download size={14} /> PNG
                    </button>
                    <button
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                      onClick={() => copyUrl(table)}
                      type="button"
                    >
                      {copiedId === table.id ? <><Check size={14} className="text-emerald-400" /> Copied</> : <><Copy size={14} /> URL</>}
                    </button>
                  </div>
                  {isAdmin && (
                    <div className="flex gap-2">
                      <button
                        className={`flex-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                          table.qrEnabled
                            ? 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10'
                            : 'border-rose-500/30 text-rose-300 hover:bg-rose-500/10'
                        }`}
                        onClick={() => toggleQr(table)}
                        type="button"
                      >
                        {table.qrEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        aria-label={`Regenerate code for ${table.name}`}
                        className="rounded-xl border border-slate-700 px-2.5 py-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        onClick={() => regenerateCode(table)}
                        title="Regenerate QR code"
                        type="button"
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </section>
      )}
    </div>
  )
}
