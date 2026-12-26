// Optional integration test in the parent repository. No Cloudflare services
// are needed for the separate HTML, JS, CSS and GLB distribution.
import { build, preview } from 'vite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const root = fileURLToPath(new URL('../../', import.meta.url))
const settings = {
  root,
  configFile: false,
  publicDir: false,
  build: {
    outDir: resolve(root, 'shio/build/http'),
    rollupOptions: { input: { shio: resolve(root, 'shio/index.html') } },
  },
}
await build(settings)
const server = await preview({ ...settings, preview: { host: '127.0.0.1', port: 0, open: false } })
try {
  const { port } = server.httpServer.address()
  process.env.PAGE = `http://127.0.0.1:${port}/shio/`
  await import('./release.mjs')
} finally {
  if (server.close) await server.close()
  else await new Promise((resolve) => server.httpServer.close(resolve))
}
