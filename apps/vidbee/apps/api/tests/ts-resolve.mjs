// [host patch] Lets plain Node (type stripping, no tsx) load the API's TypeScript sources, whose relative imports have no
// extension: `node --import ./apps/vidbee/apps/api/tests/ts-resolve.mjs --test …`. Only relative specifiers are touched.
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND' || !/^\\.{1,2}\\//.test(specifier) || /\\.[cm]?[jt]s$/.test(specifier)) throw error
    return next(specifier + '.ts', context)
  }
}`),
  import.meta.url
)
