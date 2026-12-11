#!/usr/bin/env bash
# Runs the asserting SQL checks against a throwaway local Postgres database (no Supabase CLI / Docker).
# HARDEN=1 first applies supabase/tests/05_hardening_preamble.sql (live-project hardening) before the heatmap migration.
# Usage: PGHOST=127.0.0.1 PGUSER=postgres PGPASSWORD=... supabase/tests/run-assertions.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="svassert_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB" >/dev/null 2>&1' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/00_shim_local_postgres.sql >/dev/null
for m in 20260730_create_distributed_rate_limiter 20261104120000_create_video_leads 20261105120000_create_published_videos \
         20261105160000_published_video_events 20261112000000_create_timeline_projects \
         20261112010000_publish_hardening_slugs 20261112020000_video_analytics \
         20261112030000_retargeting_notifications 20261112040000_label_smartvideo_timeline_objects 20261112050000_drop_public_published_videos_read \
         20261114100000_heatmap_analytics 20261115000000_strip_all_notification_addresses 20261115000000_video_personalizations 20261115120000_guest_limits \
         20261119000000_guest_quota_locks 20261119150000_video_owner_custom_domain 20261119170000_custom_domain_verified 20261120120000_custom_domain_admin_alert 20261127120000_domain_claims_hardening 20261113120000_create_landing_pages 20261118210000_web_push_notifications 20261130000000_video_recipients 20261202090000_notifications_core 20261119100000_app_onboarding 20261120100000_app_tour_progress 20261121100000_onboarding_events 20261209100000_prospect_engagement_scores \
         20260803000001_create_content_library_table 20260806000000_add_pexels_fields_to_content_library 20261130120000_content_library_source_default_upload 20261210120000_content_library_owner_only 20261211000000_personalization_bulk_approvals; do  # heatmap_analytics redefines prune_video_analytics / delete_video_analytics (Stage 7): 50_assertions must still hold
  if [ "${HARDEN:-}" = 1 ] && [ "$m" = 20261114100000_heatmap_analytics ] && [ -z "${HARDENED_DONE:-}" ]; then  # live-project hardening, see 05_hardening_preamble.sql
    psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/05_hardening_preamble.sql >/dev/null; HARDENED_DONE=1
  fi
  PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "supabase/migrations/$m.sql" >/dev/null
done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/50_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/51_personalizations_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL PERSONALIZATION ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/52_guest_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL GUEST ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/53_custom_domain_alert_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL CUSTOM DOMAIN ALERT ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/54_domain_claims_hardening_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL DOMAIN CLAIMS ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/55_recipients_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/RECIPIENT ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/56_notifications_core_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL NOTIFICATION CORE ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/57_app_onboarding_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL APP ONBOARDING ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/58_app_tour_progress_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL APP TOUR ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/59_onboarding_events_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL ONBOARDING EVENTS ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/57_prospect_engagement_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL ENGAGEMENT ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/62_bulk_approvals_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL BULK APPROVAL ASSERTIONS/p;/ERROR/p'
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/73_content_library_assertions.sql 2>&1 | sed -n 's/^psql:.*NOTICE:  //p;/ALL CONTENT LIBRARY ASSERTIONS/p;/ERROR/p'
