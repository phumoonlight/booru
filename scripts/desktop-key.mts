import { randomInt } from 'node:crypto'
import {
  configProblem,
  decodeActivationKey,
  encodeActivationKey,
  MIN_PASSPHRASE,
  normalizePassphrase,
  type AppConfig,
} from '../packages/desktop/src/main/activation-key.ts'

/**
 * `npm run desktop:key` — prints the activation key the desktop app asks for on first start:
 * the values it needs, read from this machine's `.env.local`, sealed with a passphrase.
 * `packages/desktop/src/main/activation-key.ts` is the format, and both sides import it.
 *
 * The passphrase comes from `DESKTOP_KEY_PASSPHRASE` when it is set and not empty (the shell
 * or the environment file); otherwise it is typed (hidden, twice), or generated when Enter is
 * pressed on an empty line. The key is opened again before it is printed — a key that does
 * not open is worse than no key.
 */

const REQUIRED = {
  databaseUrl: 'DATABASE_URL_APP',
  cdnUrl: 'NEXT_PUBLIC_CDN_URL',
  siteUrl: 'NEXT_PUBLIC_SITE_URL',
  accountId: 'R2_ACCOUNT_ID',
  accessKeyId: 'R2_ACCESS_KEY_ID',
  secretAccessKey: 'R2_SECRET_ACCESS_KEY',
  bucket: 'R2_BUCKET',
} as const

/** `DATABASE_URL_APP`, not `DATABASE_URL`: that one is `booru_web`, which cannot write, and a
 *  key carrying it would fail on the first upload rather than here. */
function read(name: string): string {
  const value = (process.env[name] ?? '').trim()
  return value && !value.includes('YOUR_') ? value : ''
}

const values = Object.fromEntries(
  Object.entries(REQUIRED).map(([field, name]) => [field, read(name)])
) as Record<keyof typeof REQUIRED, string>
const missing = Object.entries(REQUIRED).filter(([field]) => !values[field as keyof typeof REQUIRED])
if (missing.length > 0) {
  console.error(`Not set: ${missing.map(([, name]) => name).join(', ')} — see .env.example.`)
  process.exit(1)
}

// Optional, both or neither — see .env.example.
const zoneId = read('CLOUDFLARE_ZONE_ID')
const token = read('CLOUDFLARE_PURGE_TOKEN')
if (Boolean(zoneId) !== Boolean(token)) {
  console.error('Set both CLOUDFLARE_ZONE_ID and CLOUDFLARE_PURGE_TOKEN, or neither.')
  process.exit(1)
}

const config: AppConfig = {
  databaseUrl: values.databaseUrl,
  cdnUrl: values.cdnUrl.replace(/\/+$/, ''),
  siteUrl: values.siteUrl.replace(/\/+$/, ''),
  r2: {
    accountId: values.accountId,
    accessKeyId: values.accessKeyId,
    secretAccessKey: values.secretAccessKey,
    bucket: values.bucket,
  },
  purge: zoneId ? { zoneId, token } : null,
}
const problem = configProblem(config)
if (problem) {
  console.error(problem)
  process.exit(1)
}

/**
 * Lines read with nothing echoed, so the passphrase is not left on the screen. One reader for
 * every prompt, closed once at the end: pausing stdin between prompts lets the process run out
 * of things to wait for on Windows, and it exits at the second prompt without a word.
 */
function hiddenReader() {
  const input = process.stdin
  let typed = ''
  let waiting: ((line: string) => void) | null = null

  const close = () => {
    input.off('data', onData)
    input.setRawMode(false)
    input.pause()
  }

  function onData(chunk: string) {
    for (const ch of chunk) {
      if (ch === '\r' || ch === '\n') {
        // A `\r\n` pair is one Enter; a stray `\n` with nobody asking is dropped.
        if (!waiting) continue
        const done = waiting
        const line = typed
        waiting = null
        typed = ''
        process.stdout.write('\n')
        done(line)
      } else if (ch === '\u0003') {
        close()
        process.stdout.write('\n')
        process.exit(130)
      } else if (ch === '\u007f' || ch === '\b') {
        typed = [...typed].slice(0, -1).join('')
      } else if (ch >= ' ') {
        typed += ch
      }
    }
  }

  input.setRawMode(true)
  input.setEncoding('utf8')
  input.on('data', onData)
  input.resume()

  return {
    read(prompt: string): Promise<string> {
      process.stdout.write(prompt)
      return new Promise((resolve) => {
        waiting = resolve
      })
    },
    close,
  }
}

/**
 * Short, common, unambiguous words. Six of them from this list is about 46 bits — with
 * scrypt's cost per guess, far past what an offline attacker can try — and still typeable.
 */
const WORDS = (
  'acorn actor album amber anchor angle apple apron arena arrow atlas attic autumn badge ' +
  'bagel baker bamboo banjo basil beach berry birch blade blanket bloom bonus bottle brave ' +
  'bread brick bridge broom bubble bucket butter cabin cactus camel candle canoe canyon ' +
  'carbon castle cedar cello chalk cherry circle cliff clock cloud clover cobalt cocoa comet ' +
  'copper coral cotton crane crayon crystal daisy delta denim desert dolphin domino dragon ' +
  'eagle echo ember engine falcon feather fern fiddle flute forest fossil galaxy garden ' +
  'garlic ginger glacier globe granite grape gravel harbor hazel helmet heron honey igloo ' +
  'island ivory jacket jasmine jelly jungle kayak kettle koala ladder lagoon lantern lemon ' +
  'lily lizard lotus magnet mango maple marble meadow melon meteor mint mitten mosaic moss ' +
  'muffin nectar needle noodle nutmeg oasis ocean olive orbit orchid otter paddle panda paper ' +
  'parrot peach pebble pepper piano pickle pillow pine planet plum pocket prism pumpkin ' +
  'puzzle quartz quill rabbit radar raven ribbon river robin rocket ruby saddle salmon satin ' +
  'scarf shell silver sketch sloth snail spark sponge spruce statue storm sugar summit ' +
  'sunset swan tablet tango teapot thistle thunder tiger timber tomato topaz torch tulip ' +
  'tundra turtle umbrella valley velvet violet violin walnut walrus whale willow window ' +
  'winter wizard yacht yarn zebra zipper'
).split(' ')

function generatePassphrase(words = 6): string {
  return Array.from({ length: words }, () => WORDS[randomInt(WORDS.length)]).join(' ')
}

/** `DESKTOP_KEY_PASSPHRASE` first, and the prompt when it is unset or empty. */
async function choosePassphrase(): Promise<{ passphrase: string; generated: boolean }> {
  const given = process.env.DESKTOP_KEY_PASSPHRASE ?? ''
  if (normalizePassphrase(given) !== '') return { passphrase: given, generated: false }
  if (!process.stdin.isTTY) {
    console.error('Not a terminal — set DESKTOP_KEY_PASSPHRASE to pass the passphrase.')
    process.exit(1)
  }

  const reader = hiddenReader()
  try {
    for (;;) {
      const first = await reader.read(
        `Passphrase (at least ${MIN_PASSPHRASE} characters, Enter to generate one): `
      )
      if (normalizePassphrase(first) === '') {
        return { passphrase: generatePassphrase(), generated: true }
      }
      if (normalizePassphrase(first).length < MIN_PASSPHRASE) {
        console.log(`Too short — at least ${MIN_PASSPHRASE} characters. A few words work well.`)
        continue
      }
      if (normalizePassphrase(await reader.read('Again: ')) !== normalizePassphrase(first)) {
        console.log('Those did not match. Try again.')
        continue
      }
      return { passphrase: first, generated: false }
    }
  } finally {
    reader.close()
  }
}

const { passphrase, generated } = await choosePassphrase()
if (normalizePassphrase(passphrase).length < MIN_PASSPHRASE) {
  console.error(`The passphrase must be at least ${MIN_PASSPHRASE} characters.`)
  process.exit(1)
}

const key = await encodeActivationKey(config, passphrase)
if (JSON.stringify(await decodeActivationKey(key, passphrase)) !== JSON.stringify(config)) {
  console.error('The key did not open back to the same values — nothing printed.')
  process.exit(1)
}

console.log('\nActivation key — paste it into Pubooru on first start:\n')
console.log(key)
if (generated) {
  console.log('\nGenerated passphrase — keep it somewhere other than the key:\n')
  console.log(`  ${passphrase}`)
}
console.log(
  '\nThe key holds the database login and the bucket keys. Without the passphrase it is' +
    '\nunreadable; keep the two apart.'
)
