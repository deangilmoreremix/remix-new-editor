# throwaway rig env: local Postgres 16 + Redis :6390 only, no external service
export PATH=/opt/node24/bin:$PATH
export DATABASE_URL="postgresql://pm_b2b:throwaway_b2b@127.0.0.1:5432/pm_b2b?schema=postmill"
export REDIS_URL="redis://127.0.0.1:6390"
export JWT_SECRET="rig-only-$(cat jwt.secret)"
export FRONTEND_URL="http://localhost:4200"
export NEXT_PUBLIC_BACKEND_URL="http://127.0.0.1:3611"
export BACKEND_INTERNAL_URL="http://127.0.0.1:3611"
export PORT=3611
export IS_GENERAL=true
export NOT_SECURED=true
export SMARTVIDEO_SCALE_TO_ZERO=1
export STORAGE_PROVIDER=local
export UPLOAD_DIRECTORY=/tmp/claude-0/s/590833020237/scratchpad/v2b2b/rt/uploads
export NEXT_PUBLIC_UPLOAD_DIRECTORY=/uploads
export NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY=/uploads
export OPENAI_API_KEY=rig-not-used
unset SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS USE_INNGEST
