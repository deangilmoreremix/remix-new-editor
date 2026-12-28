# Server-side version history for Video Pages

Migration (not applied; the lead reviews and applies it): `supabase/migrations/20261216110000_landing_page_revisions.sql`. It has exact DOWN SQL in its header.

Client: `src/lib/landingPages/serverRevisions.js` (best-effort save and list, merge), wired into the History panel and the save path in `src/components/LandingPagesStudio.js`. A restored version is loaded into the editor and only reaches the server through `updatePage` when the person presses Save.

Guards: owner-only select and insert (policy on `auth.jwt()->>'sub'`, insert also requires the page to be the caller's), no update or delete for clients, config must be an object under 1.5 MB, `rev` assigned by the database, an insert identical to the newest revision is dropped, newest 50 per page kept, cascade on page delete. Public pages and the public read policy are untouched.

Policies use `to anon, authenticated` like `landing_pages`, because the app's signed-in client may use either role. The gate is the `sub` check, so a caller with no identity sees nothing. If the live project only ever uses `authenticated`, the lead may narrow the policies to that role.

## Scratch Postgres 16 output

Stub tables mirror live `landing_pages`, `auth.jwt()` is stubbed from `request.jwt.claims`, roles `anon` and `authenticated` exist. Run order: up, behaviour test, down, re-up.

```
=== UP
NOTICE:  policy "Owners read own page revisions" for relation "public.landing_page_revisions" does not exist, skipping
NOTICE:  policy "Owners insert own page revisions" for relation "public.landing_page_revisions" does not exist, skipping
up-ok
=== BEHAVIOUR
--- alice inserts 3 (one duplicate of newest)
   set_config    
-----------------
 {"sub":"alice"}
(1 row)

 rev | title |   label   
-----+-------+-----------
   1 | v1    | Saved
   2 | v2    | Published
(2 rows)

--- alice cannot insert for bob page / as bob / huge config / update / delete
ERROR:  new row violates row-level security policy for table "landing_page_revisions"
ERROR:  new row violates row-level security policy for table "landing_page_revisions"
ERROR:  new row for relation "landing_page_revisions" violates check constraint "landing_page_revisions_config_size"
ERROR:  permission denied for table landing_page_revisions
ERROR:  permission denied for table landing_page_revisions
 alice_rows_after 
------------------
                2
(1 row)

--- retention: insert 60 more
 kept | min_rev | max_rev 
------+---------+---------
   50 |      13 |      62
(1 row)

--- bob (second user) sees / inserts
  set_config   
---------------
 {"sub":"bob"}
(1 row)

 bob_sees 
----------
        0
(1 row)

ERROR:  new row violates row-level security policy for table "landing_page_revisions"
ERROR:  new row violates row-level security policy for table "landing_page_revisions"
--- anon with no identity
 set_config 
------------
 
(1 row)

 anon_sees 
-----------
         0
(1 row)

ERROR:  new row violates row-level security policy for table "landing_page_revisions"
--- anon with a JWT of no sub
   set_config    
-----------------
 {"role":"anon"}
(1 row)

 anon_nosub_sees 
-----------------
               0
(1 row)

ERROR:  new row violates row-level security policy for table "landing_page_revisions"
--- page delete cascades (superuser)
 after_cascade 
---------------
             0
(1 row)

=== DOWN
drop trigger if exists landing_page_revisions_after_insert on public.landing_page_revisions;
drop trigger if exists landing_page_revisions_before_insert on public.landing_page_revisions;
drop function if exists public.landing_page_revisions_retain();
drop function if exists public.landing_page_revisions_prepare();
drop table if exists public.landing_page_revisions;
 table_after_down 
------------------
 
(1 row)

=== RE-UP (idempotent)
NOTICE:  policy "Owners read own page revisions" for relation "public.landing_page_revisions" does not exist, skipping
NOTICE:  policy "Owners insert own page revisions" for relation "public.landing_page_revisions" does not exist, skipping
reup-ok
```

Reading it: alice's duplicate was skipped (2 rows from 3 inserts); inserts for another user's page, as another user, over 1.5 MB, update and delete were all refused; 62 inserts kept 50 (revs 13 to 62); bob and anon (no identity, and a JWT without `sub`) saw 0 rows and could not insert; deleting the page removed its revisions; after DOWN the table is gone and the migration re-applies cleanly.

## Not verified

The live database (migration not applied), a real signed-in Clerk session against Supabase, and whether the live client role is `anon` or `authenticated` for owner calls.
