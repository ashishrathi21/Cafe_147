import { Plus, Save } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'

export default function SettingsPage() {
  const [settings, setSettings] = useState(null)
  const [packages, setPackages] = useState([])
  const [resources, setResources] = useState([])
  const [newResource, setNewResource] = useState({ name: '', gameType: 'SNOOKER' })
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
        businessAddress: settings.businessAddress,
        businessPhone: settings.businessPhone,
        receiptFooter: settings.receiptFooter,
        upiId: settings.upiId,
        defaultOpeningCash: Number(settings.defaultOpeningCash || 0),
        qrOrderingEnabled: settings.qrOrderingEnabled,
        overtimeRoundingMinutes: Number(settings.overtimeRoundingMinutes || 15),
        peakHoursEnabled: settings.peakHoursEnabled,
        peakWeekendDays: settings.peakWeekendDays,
        peakStartTime: settings.peakStartTime,
        peakEndTime: settings.peakEndTime,
        rdExtraChargeOn30Min: settings.rdExtraChargeOn30Min,
        allowOvernightTabs: settings.allowOvernightTabs,
        allowMultipleGroupsPerTable: settings.allowMultipleGroupsPerTable,
        staffCanRecordExpenses: settings.staffCanRecordExpenses,
      })
      setSettings(data.settings)
      setNotice('Business & floor settings saved.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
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
      setNotice('Gaming resource added.')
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
        <h1 className="text-2xl font-bold tracking-tight text-white">Settings &amp; Pricing Configuration</h1>
        <p className="mt-1 text-sm text-slate-400">
          Configure business details, peak hours, overtime rounding, gaming tables/screens, and package rates
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>}

      <form className="space-y-5 rounded-2xl border border-slate-800 bg-[#131820] p-6" onSubmit={saveBusinessSettings}>
        <h2 className="text-base font-semibold text-white">Business, Receipt &amp; Floor Rules</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-xs text-slate-400">
            Business Name
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, businessName: e.target.value }))} value={settings.businessName || ''} />
          </label>
          <label className="block text-xs text-slate-400">
            Phone Number
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, businessPhone: e.target.value }))} value={settings.businessPhone || ''} />
          </label>
          <label className="block text-xs text-slate-400">
            Lounge UPI ID
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, upiId: e.target.value }))} placeholder="cafe147@upi" value={settings.upiId || ''} />
          </label>
          <label className="block text-xs text-slate-400 sm:col-span-2">
            Business Address
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, businessAddress: e.target.value }))} value={settings.businessAddress || ''} />
          </label>
          <label className="block text-xs text-slate-400">
            Default Opening Cash (₹)
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" min="0" onChange={(e) => setSettings((s) => ({ ...s, defaultOpeningCash: e.target.value }))} step="0.01" type="number" value={settings.defaultOpeningCash ?? 0} />
          </label>
          <label className="block text-xs text-slate-400">
            Overtime Rounding (minutes)
            <select className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, overtimeRoundingMinutes: Number(e.target.value) }))} value={settings.overtimeRoundingMinutes || 15}>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
            </select>
          </label>
          <label className="block text-xs text-slate-400">
            Peak Weekend Days (e.g. SAT,SUN)
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, peakWeekendDays: e.target.value }))} value={settings.peakWeekendDays || ''} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-slate-400">
              Peak Start (HH:MM)
              <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, peakStartTime: e.target.value }))} placeholder="18:00" value={settings.peakStartTime || ''} />
            </label>
            <label className="block text-xs text-slate-400">
              Peak End (HH:MM)
              <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, peakEndTime: e.target.value }))} placeholder="23:00" value={settings.peakEndTime || ''} />
            </label>
          </div>
          <label className="block text-xs text-slate-400 sm:col-span-3">
            Receipt Footer Note
            <input className="mt-1 w-full rounded-xl border border-slate-700 bg-[#0b0f15] px-3.5 py-2.5 text-sm text-white" onChange={(e) => setSettings((s) => ({ ...s, receiptFooter: e.target.value }))} placeholder="Thanks for visiting Cafe 147!" value={settings.receiptFooter || ''} />
          </label>
        </div>

        <div className="grid gap-3 border-t border-slate-800 pt-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['qrOrderingEnabled', 'Enable Customer QR Ordering'],
            ['peakHoursEnabled', 'Enable Peak-Hour Pricing (requires Peak Times & Peak Prices)'],
            ['rdExtraChargeOn30Min', 'Apply ₹50 Extra Player Charge on RD 30-min Package'],
            ['allowOvernightTabs', 'Allow Unpaid Tabs to Remain Open Overnight'],
            ['allowMultipleGroupsPerTable', 'Allow Multiple Customer Groups per Table'],
            ['staffCanRecordExpenses', 'Allow Staff Role to Record Expenses'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2.5 text-xs font-medium text-slate-200">
              <input
                checked={Boolean(settings[key])}
                onChange={(e) => setSettings((s) => ({ ...s, [key]: e.target.checked }))}
                type="checkbox"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            disabled={saving}
            type="submit"
          >
            <Save size={16} /> {saving ? 'Saving…' : 'Save Business Settings'}
          </button>
        </div>
      </form>

      {/* Gaming Resources */}
      <section className="rounded-2xl border border-slate-800 bg-[#131820] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">Snooker, Pool &amp; PlayStation Resources</h2>
          <form className="flex gap-2" onSubmit={addResource}>
            <input
              className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
              onChange={(e) => setNewResource((r) => ({ ...r, name: e.target.value }))}
              placeholder="Resource name (e.g. Snooker 4)"
              value={newResource.name}
            />
            <select
              className="rounded-xl border border-slate-700 bg-[#0b0f15] px-3 py-2 text-sm text-white"
              onChange={(e) => setNewResource((r) => ({ ...r, gameType: e.target.value }))}
              value={newResource.gameType}
            >
              <option value="SNOOKER">Snooker</option>
              <option value="POOL">Pool</option>
              <option value="PLAYSTATION">PlayStation</option>
            </select>
            <button className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950" type="submit">
              <Plus size={14} /> Add
            </button>
          </form>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {resources.map((res) => (
            <div key={res.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b0f15] px-3.5 py-2.5 text-sm">
              <div>
                <p className="font-semibold text-white">{res.name}</p>
                <p className="text-xs text-slate-400">{res.gameType}</p>
              </div>
              <button
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${res.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}
                onClick={() => toggleResource(res)}
                type="button"
              >
                {res.isActive ? 'Active' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Gaming Packages Pricing Table */}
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

      <section className="grid gap-3 sm:grid-cols-3">
        <Link className="rounded-2xl border border-slate-800 bg-[#131820] p-4 text-sm font-semibold text-white hover:border-emerald-500/50" to="/catalog">
          Menu &amp; Products <span className="block text-xs font-normal text-slate-400">Manage categories, prices &amp; images →</span>
        </Link>
        <Link className="rounded-2xl border border-slate-800 bg-[#131820] p-4 text-sm font-semibold text-white hover:border-emerald-500/50" to="/qr-management">
          QR Management <span className="block text-xs font-normal text-slate-400">Download 15+ table QR stickers →</span>
        </Link>
        <Link className="rounded-2xl border border-slate-800 bg-[#131820] p-4 text-sm font-semibold text-white hover:border-emerald-500/50" to="/team">
          Staff Management <span className="block text-xs font-normal text-slate-400">Manage ADMIN &amp; STAFF accounts →</span>
        </Link>
      </section>
    </div>
  )
}
