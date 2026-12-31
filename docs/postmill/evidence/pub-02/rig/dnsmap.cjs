// RIG ONLY (preloaded with node --require): maps the approved Bluesky hostnames to the local TLS double on 127.0.0.1:443. Not part of any patch.
const dns = require('node:dns');
const MAP = /^(bsky\.social|cdn\.bsky\.app|video\.bsky\.app|public\.api\.bsky\.app|plc\.directory|([a-z0-9-]+\.)+bsky\.network)$/;
const real = dns.lookup;
dns.lookup = function (hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  if (typeof options === 'number') options = { family: options };
  if (MAP.test(String(hostname))) {
    if (options && options.all) return process.nextTick(callback, null, [{ address: '127.0.0.1', family: 4 }]);
    return process.nextTick(callback, null, '127.0.0.1', 4);
  }
  return real.call(dns, hostname, options, callback);
};
const realP = dns.promises.lookup;
dns.promises.lookup = async function (hostname, options) {
  if (MAP.test(String(hostname))) return options && options.all ? [{ address: '127.0.0.1', family: 4 }] : { address: '127.0.0.1', family: 4 };
  return realP.call(dns.promises, hostname, options);
};
