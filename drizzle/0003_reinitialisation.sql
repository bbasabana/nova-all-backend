ALTER TABLE "user_apps" ADD COLUMN "reset_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_apps" ADD COLUMN "reset_mode" text;