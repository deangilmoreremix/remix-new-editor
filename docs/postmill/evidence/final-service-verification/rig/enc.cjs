require('/tmp/claude-0/s/590833020237/scratchpad/pf10b/patched/apps/backend/register-paths.cjs')
const { AuthService } = require('@postmill-ai/helpers/auth/auth.service')
console.log(AuthService.fixedEncryption(process.argv[2]))
