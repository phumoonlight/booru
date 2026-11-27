import { useState } from 'react'
import type { AppStatus } from '../../../shared/api'
import { BUTTON_SUBMIT } from './buttons'
import { FIELD } from './panel'

/**
 * The whole window until this copy has an activation key — no header and no screens behind
 * it, since none of them can do anything without a board.
 *
 * The key is made by `npm run desktop:key` on the machine holding the environment file; it
 * is opened here with its passphrase, checked against the database, and kept encrypted by
 * the OS (`main/config.ts`), so later starts ask for nothing. The key and the passphrase are
 * cleared from the form once accepted, and never echoed back by main.
 */
export function Setup({ status, onActivated }: { status: AppStatus; onActivated: () => void }) {
  const [key, setKey] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = key.trim() !== '' && passphrase !== ''

  async function activate() {
    if (busy || !ready) return
    setBusy(true)
    setError(null)
    const result = await window.api.activate(key, passphrase)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setKey('')
    setPassphrase('')
    onActivated()
  }

  return (
    <div className="grid h-screen place-items-center overflow-y-auto px-4 py-10">
      <div className="flex w-full max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <span aria-hidden>🔑</span> Activate Pubooru
          </h1>
          <p className="text-sm text-muted">
            Connect this copy to your board. Paste the activation key from{' '}
            <code>npm run desktop:key</code> and type its passphrase — once; this machine keeps
            it after that.
          </p>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            void activate()
          }}
          className="flex flex-col gap-3 border border-border bg-surface px-4 py-4"
        >
          <label className="flex flex-col gap-1.5 text-sm">
            Activation key
            <textarea
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="pubooru1.…"
              rows={5}
              spellCheck={false}
              autoComplete="off"
              className={`${FIELD} resize-none py-2 font-mono text-xs break-all`}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Passphrase
            <input
              type="password"
              value={passphrase}
              onChange={(event) => setPassphrase(event.target.value)}
              placeholder="maple otter comet ribbon"
              autoComplete="off"
              className={FIELD}
            />
          </label>
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy || !ready} className={BUTTON_SUBMIT}>
              <span aria-hidden>🔌</span> {busy ? 'Checking…' : 'Activate'}
            </button>
            {error && <p className="text-sm text-[#ff5d5f]">{error}</p>}
          </div>
        </form>

        <p className="text-center text-xs text-muted">
          Version {status.versions.app}
          {status.development && ' · development build'}
        </p>
      </div>
    </div>
  )
}
