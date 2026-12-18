// Test-only: resolve *.smartvid.test / *.test names to loopback inside the simulator processes (no /etc/hosts edit).
import dns from 'node:dns'
const orig = dns.lookup
dns.lookup = function (host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {} }
  if (typeof host === 'string' && /\.test$/.test(host)) return opts?.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)
  return orig.call(dns, host, opts, cb)
}
