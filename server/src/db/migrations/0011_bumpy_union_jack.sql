ALTER TABLE "skill_versions" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "skills" ADD COLUMN "vetted_at" timestamp with time zone;--> statement-breakpoint
-- Backfill: skills that are already enabled count as vetted (no "needs vetting" badge).
UPDATE "skills" SET "vetted_at" = now() WHERE "enabled" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "skills_workspace_name_uq" ON "skills" USING btree ("workspace_id","name");