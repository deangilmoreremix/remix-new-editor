import base from './vite.layers.config.mjs'
export default { ...base, cacheDir: process.env.VITE_CACHE_DIR ?? '/tmp/claude-0/s/642985684886/scratchpad/vitecache-f' }
