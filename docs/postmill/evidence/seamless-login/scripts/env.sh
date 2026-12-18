# throwaway local rig for the seamless-login run: same values as the backend-e2e rig (sourced from it, never printed)
source /tmp/pm-e2e/run/env.sh
export SMARTVIDEO_SSO=1
export DISABLE_REGISTRATION=${SL_DISABLE_REGISTRATION:-true}
export POSTMILL_OAUTH_AUTH_URL=https://social.smartvid.test:5601/sso/authorize
