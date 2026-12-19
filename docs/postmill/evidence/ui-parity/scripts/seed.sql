-- LOCAL throwaway DB only. Fixture rows so the Posts calendar and share pages have something to render. Removed by unseed.sql.
INSERT INTO "Integration" (id, "internalId", "organizationId", name, picture, "providerIdentifier", type, token, "createdAt", "updatedAt")
VALUES ('cparity0int0000000000001','parity-bsky-1','68001af6-d6c6-4518-8d33-64d09c088f25','Parity Fixture (Bluesky)',NULL,'bluesky','social','fixture-token',now(),now());
INSERT INTO "Post" (id, state, "publishDate", "organizationId", "integrationId", content, "group", "createdAt", "updatedAt") VALUES
('cparity0post0000000000001','PUBLISHED','2026-12-15 10:00:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: published post earlier this week</p>','parity-g1',now(),now()),
('cparity0post0000000000002','QUEUE','2026-12-17 15:00:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: scheduled post this afternoon</p>','parity-g2',now(),now()),
('cparity0post0000000000003','QUEUE','2026-12-17 18:30:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: second scheduled post tonight</p>','parity-g3',now(),now()),
('cparity0post0000000000004','DRAFT','2026-12-18 09:00:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: draft post</p>','parity-g4',now(),now()),
('cparity0post0000000000005','ERROR','2026-12-16 08:00:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: failed post</p>','parity-g5',now(),now()),
('cparity0post0000000000006','QUEUE','2026-12-28 12:00:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: later scheduled post</p>','parity-g6',now(),now()),
('cparity0post0000000000007','PUBLISHED','2026-12-03 12:00:00','68001af6-d6c6-4518-8d33-64d09c088f25','cparity0int0000000000001','<p>Fixture: earlier-month published post</p>','parity-g7',now(),now());
INSERT INTO "DesignShare" (id, "designId", "organizationId", token, enabled, "commentsEnabled", "expiresAt", "createdAt", "updatedAt")
SELECT 'parity-share-1', id, "organizationId", 'parity-share-token', true, false, '2027-12-31', now(), now() FROM "Design" ORDER BY "createdAt" LIMIT 1;
-- NOTE: after seeding, token column was set to AuthService.fixedEncryption('fixture-token') (v2: format) using the local JWT_SECRET; see capture notes.
