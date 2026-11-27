import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'

/**
 * The activation key: every value the desktop app needs to reach its board, sealed with a
 * passphrase into one line of text.
 *
 *   pubooru1.<salt>.<nonce>.<ciphertext+tag>      (each part base64url, no padding)
 *
 * Made by `npm run desktop:key` (`scripts/desktop-key.mts`) on the machine holding the
 * environment file, and opened by the setup screen (`main/activation.ts`). Both import this
 * file, so the two sides cannot disagree on a constant — which is also why it imports
 * nothing but `node:crypto`: the script runs it under plain Node, with no Electron and no
 * `@common` alias.
 *
 * The key is scrypt(passphrase, salt; N = 2^17, r = 8, p = 1) → 32 bytes, slow on purpose so
 * guessing passphrases offline is expensive. The values are JSON sealed with AES-256-GCM, the
 * prefix authenticated alongside, so a wrong passphrase and a damaged key are both refused
 * rather than half-read. The passphrase is trimmed and NFC-normalized first, so the same
 * characters typed differently open the same key.
 *
 * It replaced compiling the values into the bundle. An installer was then built *for* one
 * board and carried its writing credential in plain text to anyone it was copied to; now an
 * installer is the same for everybody and reaches nothing until it is given a key.
 */

export type AppConfig = {
  /** `booru_app` — reads and writes every row, owns nothing. See `main/db.ts`. */
  databaseUrl: string
  /** The bucket's public origin, for building an image URL. No credential in it. */
  cdnUrl: string
  /** Where a shelf or an image can be opened. */
  siteUrl: string
  /** Writing to the bucket — `main/r2.ts`. */
  r2: {
    accountId: string
    accessKeyId: string
    secretAccessKey: string
    bucket: string
  }
  /** Purging the CDN's cache of one URL — `main/cdn-purge.ts`. Null when the key carries
   *  none, which is allowed: a rebuilt thumbnail is then left for the edge to evict. */
  purge: { zoneId: string; token: string } | null
}

const PREFIX = 'pubooru1'
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }

export const MIN_PASSPHRASE = 12

export const NOT_A_KEY = `That is not a Pubooru activation key — it starts with ${PREFIX}.`
export const WRONG_PASSPHRASE = 'Wrong passphrase, or the key was not copied whole.'

export function normalizePassphrase(raw: string): string {
  return raw.trim().normalize('NFC')
}

/** Async: scrypt at these settings is most of a second, which main must not block on. */
function deriveKey(passphrase: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(normalizePassphrase(passphrase), salt, 32, SCRYPT, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  })
}

export async function encodeActivationKey(config: AppConfig, passphrase: string): Promise<string> {
  const salt = randomBytes(16)
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', await deriveKey(passphrase, salt), nonce)
  cipher.setAAD(Buffer.from(PREFIX))
  const sealed = Buffer.concat([
    cipher.update(JSON.stringify(config), 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ])
  return [PREFIX, ...[salt, nonce, sealed].map((part) => part.toString('base64url'))].join('.')
}

/** Opens a key, or throws with a sentence a person can act on. */
export async function decodeActivationKey(key: string, passphrase: string): Promise<AppConfig> {
  const [prefix, salt, nonce, sealed, ...rest] = key.replace(/\s+/g, '').split('.')
  if (prefix !== PREFIX || !salt || !nonce || !sealed || rest.length > 0) {
    throw new Error(NOT_A_KEY)
  }
  const saltBytes = Buffer.from(salt, 'base64url')
  const nonceBytes = Buffer.from(nonce, 'base64url')
  const bytes = Buffer.from(sealed, 'base64url')
  if (saltBytes.length !== 16 || nonceBytes.length !== 12 || bytes.length <= 16) {
    throw new Error(NOT_A_KEY)
  }

  let json: string
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      await deriveKey(passphrase, saltBytes),
      nonceBytes
    )
    decipher.setAAD(Buffer.from(PREFIX))
    decipher.setAuthTag(bytes.subarray(bytes.length - 16))
    json = Buffer.concat([
      decipher.update(bytes.subarray(0, bytes.length - 16)),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    throw new Error(WRONG_PASSPHRASE)
  }

  let config: unknown
  try {
    config = JSON.parse(json)
  } catch {
    throw new Error('The key opened, but what is inside is not a connection.')
  }
  const problem = configProblem(config)
  if (problem) throw new Error(problem)
  return config as AppConfig
}

/**
 * What is wrong with a set of values, or null — the same test for the script that seals them
 * and the app that opens them, so a key the script printed is a key the app will take.
 */
export function configProblem(value: unknown): string | null {
  const config = value as Partial<AppConfig> | null
  const url = (text: unknown, schemes: string[]) => {
    if (typeof text !== 'string') return false
    try {
      const parsed = new URL(text)
      return schemes.includes(parsed.protocol) && parsed.hostname !== ''
    } catch {
      return false
    }
  }
  const filled = (text: unknown) => typeof text === 'string' && text.trim() !== ''

  if (!config || typeof config !== 'object') return 'The key holds no connection.'
  if (!url(config.databaseUrl, ['postgres:', 'postgresql:'])) {
    return 'The database address is not a postgres:// URL.'
  }
  if (!url(config.cdnUrl, ['http:', 'https:']) || !url(config.siteUrl, ['http:', 'https:'])) {
    return 'The image or site address is not an http(s) URL.'
  }
  const r2 = config.r2
  if (!r2 || ![r2.accountId, r2.accessKeyId, r2.secretAccessKey, r2.bucket].every(filled)) {
    return 'A bucket value is missing.'
  }
  if (config.purge != null && !(filled(config.purge.zoneId) && filled(config.purge.token))) {
    return 'The Cloudflare purge values are half there — both or neither.'
  }
  return null
}
