-- Video Outreach: stop duplicate owner alerts.
--
-- 1. One outreach click alerted twice. A cta_click/call_click on an outreach video (session tied to a prospect) fired
--    both triggers on video_events: _on_video_event (contact_cta / pricing_cta) and _on_outreach_event
--    (followup_opportunity, "<prospect> clicked your booking button"). Different dedupe keys, so two notifications,
--    two pushes, two emails. _on_outreach_event is the specific one, so _on_video_event now leaves those clicks to it.
--    Everything else in _on_video_event is unchanged (lead_submit, product_select, overlay_click, non-outreach videos,
--    and outreach sessions without a prospect).
--
-- 2. outreach_alert_queue rows could be sent twice: the outreach-alerts function read pending rows without claiming
--    them, and runs on every new alert plus a 10-minute cron. These columns let it claim a row first ('sending' with
--    claimed_at) and record email and Slack separately, so a retry only re-sends the part that failed.

create or replace function public._on_video_event()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  pv record;
  lbl text;
  hour text := to_char(now() at time zone 'utc', 'YYYYMMDDHH24');
begin
  if new.type not in ('lead_submit', 'cta_click', 'call_click', 'product_select', 'overlay_click') then return new; end if;
  select clerk_user_id, title, project into pv from public.published_videos where id = new.video_id;
  if not found then return new; end if;

  -- An outreach prospect's click is alerted once, by _on_outreach_event (followup_opportunity).
  if new.type in ('cta_click', 'call_click')
     and coalesce(pv.project ->> 'kind', '') = 'outreach'
     and exists (select 1 from public.video_view_sessions s where s.id = new.session_id and s.contact_id is not null) then
    return new;
  end if;

  lbl := public._clip_label(pv.project, new.clip_id);

  if new.type = 'lead_submit' then
    perform public._notify(pv.clerk_user_id, new.video_id, 'new_lead', 'New lead captured',
      format('A viewer submitted a form on "%s".', pv.title), 'Review the inquiry in your leads.', null,
      jsonb_build_object('clip', new.clip_id, 'label', lbl, 'count', 1), 'lead:' || new.session_id || ':' || coalesce(new.clip_id, ''));
  elsif public._is_pricing_label(lbl) then
    perform public._notify(pv.clerk_user_id, new.video_id, 'pricing_cta', 'Pricing interest',
      format('Viewers clicked "%s" on "%s".', coalesce(lbl, 'a pricing link'), pv.title),
      'Consider a pricing explainer or quote follow-up video.', 'Pricing',
      jsonb_build_object('clip', new.clip_id, 'label', lbl, 'count', 1), 'price:' || new.video_id || ':' || hour, true);
  elsif new.type = 'call_click' or public._is_contact_label(lbl) then
    perform public._notify(pv.clerk_user_id, new.video_id, 'contact_cta', 'Contact action taken',
      format('Viewers used "%s" on "%s".', coalesce(lbl, 'a contact button'), pv.title),
      'Be ready to respond quickly to new inquiries.', null,
      jsonb_build_object('clip', new.clip_id, 'label', lbl, 'count', 1), 'contact:' || new.video_id || ':' || hour, true);
  end if;
  return new;
end;
$function$;

alter table public.outreach_alert_queue
  add column if not exists claimed_at timestamptz,
  add column if not exists email_sent_at timestamptz,
  add column if not exists slack_sent_at timestamptz;

alter table public.outreach_alert_queue drop constraint if exists outreach_alert_queue_status_check;
alter table public.outreach_alert_queue add constraint outreach_alert_queue_status_check
  check (status = any (array['pending', 'sending', 'sent', 'failed', 'skipped']));

-- The sender claims a row atomically (pending -> sending), and takes back rows a crashed run left in 'sending'.
-- It returns the row's delivery state as of the claim (not as the sender first read it), so a run that claims a row
-- another run already partly delivered sees what was sent and does not send it again. No row = not claimed.
create or replace function public.claim_outreach_alert(p_id bigint, p_stale_after interval default interval '15 minutes')
 returns table (attempts integer, email_sent_at timestamptz, slack_sent_at timestamptz)
 language sql
 security definer
 set search_path to ''
as $function$
  update public.outreach_alert_queue q
     set status = 'sending', claimed_at = now()
   where q.id = p_id
     and (q.status = 'pending' or (q.status = 'sending' and q.claimed_at < now() - p_stale_after))
  returning q.attempts, q.email_sent_at, q.slack_sent_at;
$function$;

revoke all on function public.claim_outreach_alert(bigint, interval) from public, anon, authenticated;
grant execute on function public.claim_outreach_alert(bigint, interval) to service_role;

-- Retries: the 10-minute job also wakes the sender for rows a crashed run left in 'sending' past the 15-minute lease,
-- so they are retried even when no new alert arrives.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'outreach-alerts-retry') then
    perform cron.unschedule('outreach-alerts-retry');
  end if;
  perform cron.schedule('outreach-alerts-retry', '*/10 * * * *',
    $cron$select net.http_post(url := 'https://bzxohkrxcwodllketcpz.supabase.co/functions/v1/outreach-alerts', body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb) where exists (select 1 from public.outreach_alert_queue where status = 'pending' or (status = 'sending' and claimed_at < now() - interval '15 minutes'))$cron$);
end $$;
