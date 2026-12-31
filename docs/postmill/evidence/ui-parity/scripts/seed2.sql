-- Second seed layer (LOCAL throwaway DB only): a campaign with a share token, an analytics share token. Removed by unseed.sql (which also detaches the posts).
INSERT INTO "Campaign" (id, "organizationId", name, color, description, "shareEnabled", "shareToken", "createdAt", "updatedAt")
VALUES ('cparity0campaign0000000001','68001af6-d6c6-4518-8d33-64d09c088f25','Parity Fixture Campaign','#2B5CD3','Fixture campaign for the UI parity check',true,'parity-campaign-token',now(),now());
UPDATE "Post" SET "campaignId"='cparity0campaign0000000001' WHERE id IN ('cparity0post0000000000002','cparity0post0000000000003','cparity0post0000000000001');
INSERT INTO "AnalyticsShare" (id, "organizationId", token, enabled, "createdAt", "updatedAt")
VALUES ('cparity0ashare00000000001','68001af6-d6c6-4518-8d33-64d09c088f25','parity-analytics-token',true,now(),now());
