-- LOCAL throwaway DB only (UI parity v2 fixture). Same rows applied to both trees.
DO $$ DECLARE o text := '9f1c0a54-0000-4000-8000-0000000000a1'; u text := '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc'; BEGIN
INSERT INTO "Campaign" (id,"organizationId",name,color,description,"shareEnabled","shareToken","createdAt","updatedAt")
 VALUES ('cparity0campaign0000000001',o,'Parity Fixture Campaign','#2B5CD3','Fixture campaign for the UI parity check',true,'parity-campaign-token',now(),now());
INSERT INTO "Post" (id,state,"publishDate","organizationId","integrationId",content,"group","createdAt","updatedAt","campaignId") VALUES
('cparity0post0000000000001','PUBLISHED','2026-12-15 10:00:00',o,'int-bluesky','<p>Fixture: published post earlier this week</p>','pg1',now(),now(),'cparity0campaign0000000001'),
('cparity0post0000000000002','QUEUE','2026-12-17 15:00:00',o,'int-bluesky','<p>Fixture: scheduled post this afternoon</p>','pg2',now(),now(),'cparity0campaign0000000001'),
('cparity0post0000000000003','QUEUE','2026-12-17 18:30:00',o,'int-bluesky','<p>Fixture: second scheduled post tonight</p>','pg3',now(),now(),'cparity0campaign0000000001'),
('cparity0post0000000000004','DRAFT','2026-12-18 09:00:00',o,'int-bluesky','<p>Fixture: draft post</p>','pg4',now(),now(),NULL),
('cparity0post0000000000005','ERROR','2026-12-16 08:00:00',o,'int-bluesky','<p>Fixture: failed post</p>','pg5',now(),now(),NULL),
('cparity0post0000000000006','QUEUE','2026-12-28 12:00:00',o,'int-bluesky','<p>Fixture: later scheduled post</p>','pg6',now(),now(),NULL),
('cparity0post0000000000007','PUBLISHED','2026-12-03 12:00:00',o,'int-bluesky','<p>Fixture: earlier-month published post</p>','pg7',now(),now(),NULL),
('cparity0post0000000000008','QUEUE','2026-12-17 11:00:00',o,'int-x','<p>Fixture: scheduled X post (second channel)</p>','pg8',now(),now(),NULL);
INSERT INTO "Design" (id,"organizationId",name,doc,width,height,"createdById","createdAt","updatedAt")
 VALUES ('cmxppm20b000d7d1m57v8dohn',o,'Parity Fixture Design','{"version":1,"pages":[],"objects":[]}'::jsonb,1080,1080,u,now(),now());
INSERT INTO "DesignShare" (id,"designId","organizationId",token,enabled,"commentsEnabled","expiresAt","createdAt","updatedAt")
 VALUES ('parity-share-1','cmxppm20b000d7d1m57v8dohn',o,'parity-share-token',true,false,'2027-12-31',now(),now());
INSERT INTO "AnalyticsShare" (id,"organizationId",token,enabled,"createdAt","updatedAt") VALUES ('cparity0ashare00000000001',o,'parity-analytics-token',true,now(),now());
INSERT INTO "CalendarShare" (id,"organizationId",scope,"scopeKey",token,enabled,"approvalsEnabled","expiresAt","createdAt","updatedAt")
 SELECT 'cparity0cshare00000000001',o,(enum_range(NULL::"CalendarShareScope"))[1],'org',  'parity-calendar-token',true,false,'2027-12-31',now(),now();
INSERT INTO "AIBrandProfile" (id,"organizationId",name,"isDefault",slug,instructions,language,timezone,enabled,palette,"createdAt","updatedAt")
 VALUES ('cparity0brand0000000001',o,'Parity Brand',true,'parity-brand','Friendly and concise.','en','UTC',true,'["#2B5CD3","#111111"]'::jsonb,now(),now());
INSERT INTO "File" (id,name,"originalName",path,"organizationId",type,"fileSize","createdAt","updatedAt") VALUES
('cparity0file00000000001','parity-image.png','parity-image.png','/uploads/parity-image.png',o,'image/png',1234,now(),now()),
('cparity0file00000000002','parity-video.mp4','parity-video.mp4','/uploads/parity-video.mp4',o,'video/mp4',5678,now(),now());
INSERT INTO "Notifications" (id,"organizationId",content,type,"createdAt","updatedAt") VALUES ('cparity0notif00000000001',o,'Fixture notification: your post was scheduled','info',now(),now());
INSERT INTO mastra_threads (id,"resourceId",title,metadata,"createdAt","updatedAt") VALUES ('parity-thread-1',o,'Fixture agent thread','{}','2026-12-16 10:00:00','2026-12-16 10:00:00');
END $$;
