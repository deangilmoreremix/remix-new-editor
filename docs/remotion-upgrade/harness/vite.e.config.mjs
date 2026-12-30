import base from './vite.layers.config.mjs'
export default { ...base, cacheDir: process.env.VITE_CACHE_DIR ?? '/tmp/vite-cache-e' }
