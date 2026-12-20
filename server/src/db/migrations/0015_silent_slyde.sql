ALTER TABLE "agent_context_docs" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "skill_context_docs" ADD COLUMN "position" integer;--> statement-breakpoint
-- Existing attachments get the order they were shown in: path, by bytes.
UPDATE "agent_context_docs" AS d SET "position" = r.rn
FROM (
	SELECT "repo_id", "agent_id", "path",
		row_number() OVER (PARTITION BY "repo_id", "agent_id" ORDER BY "path" COLLATE "C") - 1 AS rn
	FROM "agent_context_docs"
) AS r
WHERE d."repo_id" = r."repo_id" AND d."agent_id" = r."agent_id" AND d."path" = r."path";--> statement-breakpoint
UPDATE "skill_context_docs" AS d SET "position" = r.rn
FROM (
	SELECT "repo_id", "skill_id", "path",
		row_number() OVER (PARTITION BY "repo_id", "skill_id" ORDER BY "path" COLLATE "C") - 1 AS rn
	FROM "skill_context_docs"
) AS r
WHERE d."repo_id" = r."repo_id" AND d."skill_id" = r."skill_id" AND d."path" = r."path";--> statement-breakpoint
ALTER TABLE "agent_context_docs" ALTER COLUMN "position" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "skill_context_docs" ALTER COLUMN "position" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_context_docs_position_idx" ON "agent_context_docs" USING btree ("repo_id","agent_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "skill_context_docs_position_idx" ON "skill_context_docs" USING btree ("repo_id","skill_id","position");
