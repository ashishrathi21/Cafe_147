import { Download, ExternalLink, Plus, Printer, QrCode, RefreshCw, Trash2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { api, getErrorMessage } from '../auth/api'
import { isAdminRole } from '../../lib/permissions'

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char])
}

export default function QrManagementPage() {
  const { user } = useAuth()
  const isAdmin = isAdminRole(user?.role)
  const [tables, setTables] = useState([])
  const [qrMap, setQrMap] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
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

  function printQr(table) {
    const entry = qrMap[table.id]
    if (!entry) return
    const win = window.open('', '_blank', 'width=440,height=600')
    if (!win) return
    const name = escapeHtml(table.name)
    const area = escapeHtml(table.area)
    win.document.write(`<!doctype html><html><head><meta charset="utf-8" /><title>${name} QR</title>
      <style>
        body { font-family: system-ui, sans-serif; text-align: center; padding: 28px; margin: 0; }
        img { width: 300px; height: 300px; }
        h1 { font-size: 22px; margin: 18px 0 4px; }
        p { color: #555; margin: 0; font-size: 14px; }
      </style></head>
      <body onload="window.print(); window.close();">
        <img src="${entry.dataUrl}" alt="QR" />
        <h1>${name}</h1>
        <p>${area}</p>
      </body></html>`)
    win.document.close()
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

  async function removeTable(table) {
    if (!window.confirm(`Delete ${table.name}? This permanently removes the table and its QR code and cannot be undone.`)) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/tables/${table.id}`)
      setNotice(`Deleted ${table.name}.`)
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
        <section className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {tables.map((table) => {
            const qr = qrMap[table.id]
            const active = table.qrEnabled && table.isActive
            return (
              <article
                key={table.id}
                className={`relative flex flex-col rounded-2xl border p-3 ${
                  active
                    ? 'border-slate-800 bg-[#131820]'
                    : 'border-rose-500/30 bg-[#131820]/60 opacity-75'
                }`}
              >
                <span className="absolute right-2.5 top-2.5 z-10 rounded-md bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] leading-none text-slate-400 ring-1 ring-slate-700">
                  {table.code}
                </span>

                <div className="mt-5 grid aspect-square place-items-center rounded-xl border border-slate-700 bg-white p-2">
                  {qr?.dataUrl ? (
                    <img alt={`QR code for ${table.name}`} className="size-full object-contain" src={qr.dataUrl} />
                  ) : (
                    <QrCode size={56} className="text-slate-400" />
                  )}
                </div>

                <p className="mt-2.5 truncate text-center font-display text-base font-bold text-white">
                  {table.name}
                </p>

                <div className="mt-1.5 text-center">
                  <a
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 hover:text-emerald-200"
                    href={qr?.url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Menu URL <ExternalLink size={12} />
                  </a>
                </div>

                <div className="mt-2.5 flex gap-2">
                  <button
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                    onClick={() => printQr(table)}
                    type="button"
                  >
                    <Printer size={13} /> Print
                  </button>
                  <button
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 px-2 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-800"
                    onClick={() => downloadSingleQr(table)}
                    type="button"
                  >
                    <Download size={13} /> Download
                  </button>
                </div>

                {isAdmin && (
                  <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-1.5">
                    <button
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                        table.qrEnabled
                          ? 'text-emerald-300 hover:bg-emerald-500/10'
                          : 'text-rose-300 hover:bg-rose-500/10'
                      }`}
                      onClick={() => toggleQr(table)}
                      type="button"
                    >
                      {table.qrEnabled ? 'QR Enabled' : 'QR Disabled'}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        aria-label={`Regenerate code for ${table.name}`}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        onClick={() => regenerateCode(table)}
                        title="Regenerate QR code"
                        type="button"
                      >
                        <RefreshCw size={12} />
                      </button>
                      <button
                        aria-label={`Delete ${table.name}`}
                        className="rounded-md p-1 text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                        onClick={() => removeTable(table)}
                        title="Delete table"
                        type="button"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </section>
      )}
    </div>
  )
}
