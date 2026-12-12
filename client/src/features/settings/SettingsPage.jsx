import { AlertTriangle, MapPin, Phone, Plus, Save, Store, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import banner from '../../assets/banner.webp'
import cafeLogo from '../../assets/Cafe_Logo.jpg'
import { api, getErrorMessage } from '../auth/api'

const TABS = [
  { id: 'cafe', label: 'Cafe Profile' },
  { id: 'packages', label: 'Gaming Packages' },
  { id: 'resources', label: 'Gaming Resources' },
]

export default function SettingsPage() {
  const [settings, setSettings] = useState(null)
  const [packages, setPackages] = useState([])
  const [resources, setResources] = useState([])
  const [newResource, setNewResource] = useState({ name: '', gameType: 'SNOOKER' })
  const [resourceModal, setResourceModal] = useState(false)
  const [activeTab, setActiveTab] = useState('cafe')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadAll = useCallback(async () => {
    try {
      const [setRes, pkgRes, resRes] = await Promise.all([
        api.get('/settings'),
        api.get('/gaming/packages'),
        api.get('/gaming/resources'),
      ])
      setSettings(setRes.data.settings)
      setPackages(pkgRes.data.packages)
      setResources(resRes.data.resources)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(loadAll)
  }, [loadAll])

  async function saveBusinessSettings(event) {
    event.preventDefault()
    if (!settings) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.put('/settings', {
        businessName: settings.businessName,
        cafeTagline: settings.cafeTagline,
        businessPhone: settings.businessPhone,
        businessEmail: settings.businessEmail,
        businessAddress: settings.businessAddress,
        businessCity: settings.businessCity,
        gstRate: Number(settings.gstRate || 0),
        serviceChargeRate: Number(settings.serviceChargeRate || 0),
        qrOrderingEnabled: settings.qrOrderingEnabled,
      })
      setSettings(data.settings)
      setNotice('Cafe profile saved.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  function handleDeleteAccount() {
    window.alert('Delete Account is currently disabled in this build. Please contact support to remove your restaurant.')
  }

  async function savePackage(pkg) {
    setError('')
    setNotice('')
    try {
      await api.patch(`/gaming/packages/${pkg.id}`, {
        basePrice: Number(pkg.basePrice),
        peakPrice: pkg.peakPrice === '' || pkg.peakPrice === null ? null : Number(pkg.peakPrice),
        extraPlayerCharge: Number(pkg.extraPlayerCharge || 0),
        overtimeRatePerInterval: pkg.overtimeRatePerInterval === '' || pkg.overtimeRatePerInterval === null
          ? null
          : Number(pkg.overtimeRatePerInterval),
        overtimeIntervalMinutes: pkg.overtimeIntervalMinutes ? Number(pkg.overtimeIntervalMinutes) : null,
        isActive: pkg.isActive,
      })
      setNotice(`Saved pricing for ${pkg.name}.`)
      await loadAll()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function addResource(event) {
    event.preventDefault()
    if (!newResource.name.trim()) return
    setError('')
    try {
      await api.post('/gaming/resources', {
        name: newResource.name.trim(),
        gameType: newResource.gameType,
        displayOrder: resources.length + 1,
      })
      setNewResource({ name: '', gameType: 'SNOOKER' })
      setResourceModal(false)
      setNotice('Gaming resource added.')
      await loadAll()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function removeResource(res) {
    if (!window.confirm(`Delete "${res.name}" from the database? This cannot be undone.`)) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/gaming/resources/${res.id}`)
      setNotice(`Deleted ${res.name}.`)
      await loadAll()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  async function toggleResource(res) {
    setError('')
    try {
      await api.patch(`/gaming/resources/${res.id}`, { isActive: !res.isActive })
      await loadAll()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    }
  }

  if (loading || !settings) {
    return <p className="text-sm text-slate-400">Loading settings…</p>
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your cafe profile, taxes &amp; fees, gaming packages, and gaming resources
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <div className="flex flex-wrap gap-6 border-b border-slate-800">
        {TABS.map((tab) => (
          <button
            className={`-mb-px border-b-2 pb-3 text-sm font-semibold transition ${
              activeTab === tab.id
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'cafe' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[2.5fr_1fr]">
            <form className="space-y-4 rounded-2xl border border-slate-800 bg-[#131820] p-5" onSubmit={saveBusinessSettings}>
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Store size={20} />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-white">Cafe Profile</h2>
                  <p className="mt-0.5 text-xs text-slate-400">Basic details displayed on customer QR menus</p>
                </div>
              </div>

              <label className="block text-xs text-slate-400">
                Cafe Name
                <input className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white" onChange={(e) => setSettings((s) => ({ ...s, businessName: e.target.value }))} value={settings.businessName || ''} />
              </label>

              <label className="block text-xs text-slate-400">
                Location Address
                <div className="relative mt-1">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                  <input className="w-full rounded-xl border border-slate-700 bg-slate-100! py-2 pl-9 pr-3.5 text-sm font-semibold! text-white" onChange={(e) => setSettings((s) => ({ ...s, businessAddress: e.target.value }))} value={settings.businessAddress || ''} />
                </div>
              </label>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs text-slate-400">
                  Phone Contact
                  <div className="relative mt-1">
                    <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                    <input className="w-full rounded-xl border border-slate-700 bg-slate-100! py-2 pl-9 pr-3.5 text-sm font-semibold! text-white" onChange={(e) => setSettings((s) => ({ ...s, businessPhone: e.target.value }))} value={settings.businessPhone || ''} />
                  </div>
                </label>
                <label className="block text-xs text-slate-400">
                  Cafe Tagline
                  <input className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white" onChange={(e) => setSettings((s) => ({ ...s, cafeTagline: e.target.value }))} placeholder="Snooker · Pool · PlayStation" value={settings.cafeTagline || ''} />
                </label>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <label className="block text-xs text-slate-400">
                  Email
                  <input className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white" onChange={(e) => setSettings((s) => ({ ...s, businessEmail: e.target.value }))} type="email" value={settings.businessEmail || ''} />
                </label>
                <label className="block text-xs text-slate-400">
                  City
                  <input className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white" onChange={(e) => setSettings((s) => ({ ...s, businessCity: e.target.value }))} value={settings.businessCity || ''} />
                </label>
              </div>

              <div className="space-y-3.5 border-t border-slate-800 pt-4">
                <h3 className="text-sm font-semibold text-white">Taxes &amp; Fees</h3>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="block text-xs text-slate-400">
                    GST Rate (%)
                    <input className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white" max="100" min="0" onChange={(e) => setSettings((s) => ({ ...s, gstRate: e.target.value }))} step="0.01" type="number" value={settings.gstRate ?? 0} />
                  </label>
                  <label className="block text-xs text-slate-400">
                    Service Charges (%)
                    <input className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white" max="100" min="0" onChange={(e) => setSettings((s) => ({ ...s, serviceChargeRate: e.target.value }))} step="0.01" type="number" value={settings.serviceChargeRate ?? 0} />
                  </label>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-4">
                <label className="flex w-fit items-center gap-2.5 rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2.5 text-xs font-medium text-slate-200">
                  <input
                    checked={Boolean(settings.qrOrderingEnabled)}
                    onChange={(e) => setSettings((s) => ({ ...s, qrOrderingEnabled: e.target.checked }))}
                    type="checkbox"
                  />
                  <span>Enable Customer QR Ordering</span>
                </label>
              </div>

              <button
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                disabled={saving}
                type="submit"
              >
                <Save size={16} /> {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </form>

            <aside className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#131820]">
              <div className="relative">
                <img alt="Cafe banner" className="h-44 w-full object-cover" src={banner} />
                <img
                  alt="Cafe logo"
                  className="absolute -bottom-14 left-1/2 size-28 -translate-x-1/2 rounded-full border-4 border-[#131820] bg-white object-contain p-2"
                  src={cafeLogo}
                />
              </div>
              <div className="relative flex flex-1 flex-col items-center  gap-4 px-6 pb-8 pt-20 text-center">
                <div className="space-y-1.5">
                  <p className="text-2xl font-bold text-white">{settings.businessName || 'Cafe 147'}</p>
                  {settings.cafeTagline && (
                    <p className="text-sm font-bold leading-relaxed text-amber-400">{settings.cafeTagline}</p>
                  )}
                </div>
                {[settings.businessAddress, settings.businessCity].filter(Boolean).length > 0 && (
                  <p className="text-sm leading-relaxed text-slate-400">
                    {[settings.businessAddress, settings.businessCity].filter(Boolean).join(', ')}
                  </p>
                )}
                {settings.businessPhone && (
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-300">
                    <Phone size={13} /> {settings.businessPhone}
                  </p>
                )}
                <div className="flex h-full w-full flex-col items-stretch justify-center gap-2.5 rounded-md ">
                  <a
                    className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
                    href={`https://www.google.com/search?q=${encodeURIComponent(
                      `${settings.businessName || 'Cafe 147'} ${settings.businessCity || ''} reviews`.trim(),
                    )}`}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" fill="#34A853" />
                      <path d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" fill="#FBBC05" />
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1a11 11 0 0 0-9.82 6.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" fill="#EA4335" />
                    </svg>
                    Google Review
                  </a>
                  <a
                    className="flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
                    href="https://instagram.com/cafe147official"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24">
                      <defs>
                        <linearGradient id="ig-preview-gradient" x1="0%" x2="100%" y1="100%" y2="0%">
                          <stop offset="0%" stopColor="#feda75" />
                          <stop offset="26%" stopColor="#fa7e1e" />
                          <stop offset="52%" stopColor="#d62976" />
                          <stop offset="78%" stopColor="#962fbf" />
                          <stop offset="100%" stopColor="#4f5bd5" />
                        </linearGradient>
                      </defs>
                      <rect fill="url(#ig-preview-gradient)" height="24" rx="6" width="24" />
                      <rect fill="none" height="14" rx="4.5" stroke="#fff" strokeWidth="1.7" width="14" x="5" y="5" />
                      <circle cx="12" cy="12" fill="none" r="3.6" stroke="#fff" strokeWidth="1.7" />
                      <circle cx="16.6" cy="7.4" fill="#fff" r="1.1" />
                    </svg>
                    @cafe147official
                  </a>
                </div>
              </div> 
            </aside>
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-rose-500/15 text-rose-400">
                <AlertTriangle size={20} />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">Danger Zone — Delete Account</p>
                <p className="mt-0.5 text-xs text-slate-400">Permanently delete your account, restaurant, categories, dishes, and orders from database.</p>
              </div>
            </div>
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-500"
              onClick={handleDeleteAccount}
              type="button"
            >
              <Trash2 size={16} /> Delete Account
            </button>
          </div>
        </div>
      )}

      {activeTab === 'resources' && (
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">Snooker, Pool &amp; PlayStation Resources</h2>
            <button
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              onClick={() => {
                setNewResource({ name: '', gameType: 'SNOOKER' })
                setResourceModal(true)
              }}
              type="button"
            >
              <Plus size={14} /> Add Resource
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {resources.map((res) => (
              <div key={res.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{res.name}</p>
                  <p className="text-xs text-slate-400">{res.gameType}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${res.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}
                    onClick={() => toggleResource(res)}
                    type="button"
                  >
                    {res.isActive ? 'Active' : 'Disabled'}
                  </button>
                  <button
                    aria-label={`Delete ${res.name}`}
                    className="grid size-8 place-items-center rounded-lg text-rose-400 transition hover:bg-rose-500/15"
                    onClick={() => removeResource(res)}
                    type="button"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === 'packages' && (
        <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Gaming Packages (Snooker, Pool &amp; PlayStation)</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-2.5 pr-3">Game</th>
                  <th className="py-2.5 pr-3">Package</th>
                  <th className="py-2.5 pr-3">Base (₹)</th>
                  <th className="py-2.5 pr-3">Peak (₹)</th>
                  <th className="py-2.5 pr-3">Extra Player (₹)</th>
                  <th className="py-2.5 pr-3">Overtime Rate (₹)</th>
                  <th className="py-2.5 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {packages.map((pkg) => (
                  <tr key={pkg.id}>
                    <td className="py-2.5 pr-3 text-xs font-semibold text-slate-400">{pkg.gameType}</td>
                    <td className="py-2.5 pr-3 font-semibold text-white">{pkg.name}</td>
                    <td className="py-2.5 pr-3">
                      <input
                        className="w-24 rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-sm text-white"
                        onChange={(e) => setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, basePrice: e.target.value } : p)))}
                        type="number"
                        value={pkg.basePrice}
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        className="w-24 rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-sm text-white"
                        onChange={(e) => setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, peakPrice: e.target.value } : p)))}
                        placeholder="Unset"
                        type="number"
                        value={pkg.peakPrice ?? ''}
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        className="w-24 rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-sm text-white"
                        onChange={(e) => setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, extraPlayerCharge: e.target.value } : p)))}
                        type="number"
                        value={pkg.extraPlayerCharge ?? 0}
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <input
                        className="w-24 rounded-lg border border-slate-700 bg-[#0b0f15] px-2.5 py-1.5 text-sm text-white"
                        onChange={(e) => setPackages((prev) => prev.map((p) => (p.id === pkg.id ? { ...p, overtimeRatePerInterval: e.target.value } : p)))}
                        placeholder="Unset"
                        type="number"
                        value={pkg.overtimeRatePerInterval ?? ''}
                      />
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        onClick={() => savePackage(pkg)}
                        type="button"
                      >
                        Save
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {resourceModal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
          onClick={() => setResourceModal(false)}
        >
          <form
            className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#131820] p-6"
            onClick={(e) => e.stopPropagation()}
            onSubmit={addResource}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">Add Gaming Resource</h3>
                <p className="mt-0.5 text-xs text-slate-400">Add a snooker table, pool table, or PlayStation station.</p>
              </div>
              <button
                aria-label="Close"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-800/60"
                onClick={() => setResourceModal(false)}
                type="button"
              >
                <X size={16} />
              </button>
            </div>

            <label className="mt-5 block text-xs text-slate-400">
              Resource Name
              <input
                autoFocus
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white"
                onChange={(e) => setNewResource((r) => ({ ...r, name: e.target.value }))}
                placeholder="e.g. Snooker 4"
                value={newResource.name}
              />
            </label>

            <label className="mt-4 block text-xs text-slate-400">
              Game Type
              <select
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-100! px-3.5 py-2 text-sm font-semibold! text-white"
                onChange={(e) => setNewResource((r) => ({ ...r, gameType: e.target.value }))}
                value={newResource.gameType}
              >
                <option value="SNOOKER">Snooker</option>
                <option value="POOL">Pool</option>
                <option value="PLAYSTATION">PlayStation</option>
              </select>
            </label>

            <div className="mt-6 flex justify-end gap-2">
              <button
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800/60"
                onClick={() => setResourceModal(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-400"
                type="submit"
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
