import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getErrorMessage } from '../auth/api'

const GAME_LABELS = {
  SNOOKER: 'Snooker',
  POOL: 'Pool',
  PLAYSTATION: 'PlayStation 5',
}

function hourlyRate(rule) {
  if (rule.pricingMode === 'FIXED') return ''
  return (Number(rule.ratePerInterval) * 60 / Number(rule.billingIntervalMinutes || 60)).toFixed(2)
}

export default function SettingsPage() {
  const [settings, setSettings] = useState({ upiId: '', defaultOpeningCash: '0' })
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [savingRule, setSavingRule] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([api.get('/settings'), api.get('/gaming/pricing-rules')])
      .then(([settingsResponse, rulesResponse]) => {
        if (!active) return
        setSettings({
          upiId: settingsResponse.data.settings.upiId || '',
          defaultOpeningCash: String(settingsResponse.data.settings.defaultOpeningCash ?? 0),
        })
        setRules(rulesResponse.data.rules)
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

  function updateRule(gameType, value) {
    setRules((previous) => previous.map((rule) => (
      rule.gameType === gameType ? { ...rule, settingsHourlyRate: value } : rule
    )))
  }

  async function saveRule(rule) {
    setError('')
    setNotice('')
    setSavingRule(rule.gameType)
    try {
      const interval = Number(rule.billingIntervalMinutes || 60)
      await api.put(`/gaming/pricing-rules/${rule.gameType}`, {
        pricingMode: 'TIME_BASED',
        ratePerInterval: Number(rule.settingsHourlyRate) * interval / 60,
        billingIntervalMinutes: interval,
        minimumCharge: rule.minimumCharge === '' ? null : Number(rule.minimumCharge),
        fixedPrice: null,
        isActive: true,
      })
      setRules((previous) => previous.map((item) => item.gameType === rule.gameType
        ? { ...item, isDemo: false, isActive: true, pricingMode: 'TIME_BASED', ratePerInterval: Number(rule.settingsHourlyRate) * interval / 60 }
        : item))
      setNotice(`${GAME_LABELS[rule.gameType]} hourly rate saved.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSavingRule('')
    }
  }

  async function saveSettings(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSavingSettings(true)
    try {
      const { data } = await api.put('/settings', {
        upiId: settings.upiId.trim() || null,
        defaultOpeningCash: Number(settings.defaultOpeningCash),
      })
      setSettings({
        upiId: data.settings.upiId || '',
        defaultOpeningCash: String(data.settings.defaultOpeningCash ?? 0),
      })
      setNotice('Business settings saved.')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSavingSettings(false)
    }
  }

  return (
    <div className="mx-auto max-w-[920px] space-y-4">
      <header>
        <h1 className="text-lg font-semibold text-slate-950">Settings</h1>
        <p className="text-[11px] text-slate-500">Table hourly rates, UPI merchant details, and staff access</p>
      </header>

      {error && <p role="alert" className="rounded-lg border border-rose-700 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300">{notice}</p>}
      {loading ? <p className="text-xs text-slate-500">Loading settings…</p> : (
        <>
          <section className="rounded-lg border border-slate-200 bg-white p-3">
            <h2 className="text-xs font-semibold text-slate-900">Table Hourly Rates</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {rules.map((rule) => (
                <form
                  className="rounded-md border border-slate-200 bg-slate-50 p-2"
                  key={rule.gameType}
                  onSubmit={(event) => {
                    event.preventDefault()
                    saveRule(rule)
                  }}
                >
                  <label className="block text-[9px] text-slate-500">
                    {GAME_LABELS[rule.gameType] || rule.gameType} (₹/hr)
                    <span className="mt-1 flex gap-1">
                      <input
                        aria-label={`${GAME_LABELS[rule.gameType] || rule.gameType} hourly rate`}
                        className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
                        min="0.01"
                        onChange={(event) => updateRule(rule.gameType, event.target.value)}
                        required
                        step="0.01"
                        type="number"
                        value={rule.settingsHourlyRate ?? hourlyRate(rule)}
                      />
                      <button
                        className="rounded bg-emerald-600 px-2 text-[9px] font-semibold text-slate-950 disabled:opacity-50"
                        disabled={savingRule === rule.gameType}
                        type="submit"
                      >
                        Save
                      </button>
                    </span>
                  </label>
                  {rule.pricingMode === 'FIXED' && (
                    <p className="mt-1 text-[9px] text-amber-400">Current price is per session; saving converts this game to hourly billing.</p>
                  )}
                </form>
              ))}
            </div>
          </section>

          <form className="rounded-lg border border-slate-200 bg-white p-3" onSubmit={saveSettings}>
            <h2 className="text-xs font-semibold text-slate-900">Payment & QR Menu</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-[9px] text-slate-500">
                Lounge UPI ID
                <input
                  autoComplete="off"
                  className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
                  maxLength="120"
                  onChange={(event) => setSettings((previous) => ({ ...previous, upiId: event.target.value }))}
                  placeholder="cafe147@upi"
                  value={settings.upiId}
                />
              </label>
              <label className="text-[9px] text-slate-500">
                Default Opening Cash (₹)
                <input
                  className="mt-1 w-full rounded border border-slate-200 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
                  min="0"
                  onChange={(event) => setSettings((previous) => ({ ...previous, defaultOpeningCash: event.target.value }))}
                  required
                  step="0.01"
                  type="number"
                  value={settings.defaultOpeningCash}
                />
              </label>
            </div>
            <div className="mt-2 flex justify-end">
              <button
                className="rounded bg-emerald-600 px-3 py-1.5 text-[10px] font-semibold text-slate-950 disabled:opacity-50"
                disabled={savingSettings}
                type="submit"
              >
                {savingSettings ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          </form>

          <section className="grid gap-2 sm:grid-cols-3">
            <Link className="rounded-lg border border-slate-200 bg-white p-3 text-[10px] font-semibold text-slate-700 hover:border-emerald-600" to="/catalog">
              Menu & stock <span className="ml-1 text-slate-500">Manage products and categories →</span>
            </Link>
            <Link className="rounded-lg border border-slate-200 bg-white p-3 text-[10px] font-semibold text-slate-700 hover:border-emerald-600" to="/team">
              Staff access <span className="ml-1 text-slate-500">Roles and accounts →</span>
            </Link>
            <Link className="rounded-lg border border-slate-200 bg-white p-3 text-[10px] font-semibold text-slate-700 hover:border-emerald-600" target="_blank" to="/qr-order">
              Public QR menu <span className="ml-1 text-slate-500">Preview customer menu →</span>
            </Link>
          </section>

        </>
      )}
    </div>
  )
}
