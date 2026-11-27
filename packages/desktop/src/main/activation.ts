import postgres from 'postgres'
import { decodeActivationKey } from './activation-key'
import { storeConfig } from './config'
import { dropCollectionCache } from './collection-cache'
import { clearTagCache } from './tag-cache'

/**
 * The setup screen's two actions: open an activation key and keep what is inside, or forget
 * it. The key is made by `npm run desktop:key`; `main/activation-key.ts` is the format.
 *
 * A key is **checked against the board before it is kept** — one `select 1` as the login it
 * carries. A key that opens but whose password has since been changed would otherwise be
 * saved, and every screen behind it would fail in its own words instead of this one failing
 * in plain ones.
 *
 * Both drop the shelf and tag caches: they are copies of one board's rows, and a new key may
 * be another board. The image cache is left — it is keyed by the md5 of the bytes, which
 * means the same thing on any board.
 */
export async function activate(
  key: string,
  passphrase: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  let config
  try {
    config = await decodeActivationKey(key, passphrase)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }

  const probe = postgres(config.databaseUrl, { max: 1, prepare: false, connect_timeout: 15 })
  try {
    await probe`select 1`
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { ok: false, error: `The key opened, but the database refused it: ${reason}` }
  } finally {
    await probe.end({ timeout: 5 })
  }

  try {
    storeConfig(config)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  forgetBoardCaches()
  return { ok: true }
}

export function deactivate(): void {
  storeConfig(null)
  forgetBoardCaches()
}

function forgetBoardCaches(): void {
  dropCollectionCache()
  clearTagCache()
}
