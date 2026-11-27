import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * `@common` is packages/common — the upload pipeline, the post write path, the image
 * compressors and the pure helpers, compiled straight out of source. That is not a
 * copy: there is one definition of what a post is and one of how an image is squeezed,
 * and both front ends compile the same files.
 *
 * It used to point at the website's `src/` under two names, `@web` and `@` — the second
 * only because the Next app's own files spell each other that way. The code both apps
 * need now lives somewhere that belongs to neither of them, so there is one alias and
 * the desktop build no longer reaches into the website at all. See
 * `packages/common/src/upload/pipeline.ts` for what the split looks like from the
 * other side.
 */
const alias = { '@common': resolve(__dirname, '../common/src') }

/**
 * No environment is read here. Which board a copy talks to is an activation key given to it
 * on first start (`src/main/activation-key.ts`, `npm run desktop:key`), so an installer
 * carries no credential and is the same for everybody. It used to `define` seven values into
 * the main bundle from the repo's environment file.
 */
export default defineConfig(() => ({
  main: {
    // Dependencies stay `require`d from node_modules rather than bundled: sharp is a
    // native module, postgres opens sockets, and the AWS SDK is large and does its own
    // dynamic loading — bundling any of them only makes the output harder to debug. That
    // is electron-vite's `build.externalizeDeps`, on by default — it was
    // `externalizeDepsPlugin()` until that plugin was deprecated in v5.
    resolve: { alias },
    build: { rollupOptions: { input: resolve(__dirname, 'src/main/index.ts') } },
  },
  preload: {
    resolve: { alias },
    build: { rollupOptions: { input: resolve(__dirname, 'src/preload/index.ts') } },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias },
    plugins: [react(), tailwindcss()],
    build: { rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') } },
  },
}))
