import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, safeStorage, shell } from 'electron'
import { imageUrl } from '@common/storage'
import { configProblem, type AppConfig } from './activation-key'
import { clearSection, readSection, savePath } from './save-file'

export type { AppConfig } from './activation-key'

/**
 * Which board this copy talks to — the database, the bucket, and the site a shelf is opened
 * on. Given to the app as an activation key on the setup screen (`main/activation.ts`), and
 * kept here between launches.
 *
 * **Kept encrypted by the OS, not in `save.json`.** `connection.bin` in `userData` is the
 * values sealed with `safeStorage` — DPAPI on Windows, so the file opens only for the same
 * Windows user on the same machine. Copied anywhere else it is noise, which is what lets
 * `save.json` stay plain, exportable text with nothing secret in it.
 *
 * Before this the values were compiled into the bundle at build time. That made an installer
 * a copy of the board's writing credential in plain text, and a build *for* one board; an
 * installer is now the same for everyone and asks once.
 *
 * There is no read-only credential beside the writing one: the reads and the writes go down
 * the same connection, so a second would be a key held for the sake of symmetry.
 */

const FILE = 'connection.bin'

function connectionPath(): string {
  return join(app.getPath('userData'), FILE)
}

/** Undefined until `loadStoredConfig` has run; null once it has and found nothing usable. */
let current: AppConfig | null | undefined

/**
 * Reads `connection.bin`, after `app.whenReady()` — `safeStorage` cannot decrypt before it.
 * A file that will not open or parse counts as none: the window asks for a key again rather
 * than failing, which is also what happens after a Windows profile is reset.
 */
export function loadStoredConfig(): void {
  current = null
  const path = connectionPath()
  if (!existsSync(path)) return
  try {
    const config: unknown = JSON.parse(safeStorage.decryptString(readFileSync(path)))
    if (configProblem(config) === null) current = config as AppConfig
  } catch (error) {
    console.error('Could not open the stored connection:', error)
  }
}

/** The board's values, or null when this copy has not been activated. */
export function loadConfig(): AppConfig | null {
  return current ?? null
}

/**
 * Saves a connection the setup screen has opened and checked, or forgets it with null. The
 * pools in `main/db.ts` and `main/r2.ts` notice the new object and rebuild on their next use.
 */
export function storeConfig(config: AppConfig | null): void {
  const path = connectionPath()
  if (config === null) {
    rmSync(path, { force: true })
    current = null
    return
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('This machine has no OS encryption to keep the connection in.')
  }
  writeFileSync(path, safeStorage.encryptString(JSON.stringify(config)))
  current = config
}

/**
 * Builds before the activation key kept the values in the bundle, and before that a settings
 * screen wrote a `config` section here, service-role key and all. Nothing reads it, so it is
 * dropped on the way past rather than left on disk: an unused copy of a credential that can
 * write the whole board is a liability the app itself created.
 */
export function dropStoredConfig(): void {
  if (readSection('config')) {
    clearSection('config')
    console.info('Removed the old plain-text connection settings.')
  }
}

/**
 * The same housekeeping for the login that used to be here. A copy that upgraded from a
 * version with accounts still has a refresh token and, if the box was ticked, the
 * account's password sitting in `save.json` in plain text. Neither is read by anything
 * any more, so both are deleted on the way past rather than left for whoever eventually
 * opens the file.
 */
export function dropStoredLogin(): void {
  const hadSession = readSection('session') !== null
  const hadCredentials = readSection('credentials') !== null
  if (!hadSession && !hadCredentials) return

  clearSection('session')
  clearSection('credentials')
  console.info('Removed the stored login — the app no longer signs in.')
}

/**
 * And the same again for the tag rules, which are the board's now rather than this
 * machine's. A copy that upgraded from a version that kept them here has two sections
 * nothing reads; leaving them would invite hand-editing a file the app has stopped
 * looking at. The rules on the board are not touched — this only clears the local copy,
 * which is why it says how many rules it is dropping rather than doing it silently.
 */
export function dropStoredRules(): void {
  const implications = readSection<Record<string, unknown>>('implications')
  const recommendations = readSection<Record<string, unknown>>('recommendations')
  if (!implications && !recommendations) return

  const kept = Object.keys(implications ?? {}).length + Object.keys(recommendations ?? {}).length
  clearSection('implications')
  clearSection('recommendations')
  console.info(`Removed ${kept} locally stored tag rules — they live on the board now.`)
}

/**
 * Shows `save.json` in the OS file manager — the answer to "where did that actually
 * go", which is otherwise a path nobody would guess. It holds the
 * preferences; the connection is `connection.bin` beside it, encrypted.
 *
 * Falls back to the folder when there is no file yet, which is the case until something
 * has been saved once.
 */
export function revealSaveFile(): void {
  const file = savePath()
  if (existsSync(file)) shell.showItemInFolder(file)
  else void shell.openPath(app.getPath('userData'))
}

/**
 * The public URL of a stored image, built from this copy's own base.
 *
 * There was an `exportConfigToEnv` here that set `NEXT_PUBLIC_SUPABASE_URL` on the
 * process at startup, because `@common/storage` read it to build the same URL. That was
 * a shared module reaching for one host's environment (invariant 4) and a desktop app
 * pretending to be Next to satisfy it. The base is an argument now, and this is where
 * this host supplies it.
 */
export function boardImageUrl(path: string): string {
  const config = loadConfig()
  return config ? imageUrl(config.cdnUrl, path) : ''
}
