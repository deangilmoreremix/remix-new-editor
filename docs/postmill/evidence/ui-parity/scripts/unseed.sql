UPDATE "Post" SET "campaignId"=NULL WHERE id LIKE 'cparity0%';
DELETE FROM "AnalyticsShare" WHERE id LIKE 'cparity0%';
DELETE FROM "Campaign" WHERE id LIKE 'cparity0%';
DELETE FROM "Post" WHERE id LIKE 'cparity0%';
DELETE FROM "DesignShare" WHERE id LIKE 'parity-%';
DELETE FROM "Integration" WHERE id LIKE 'cparity0%';
