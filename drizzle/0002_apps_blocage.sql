CREATE TABLE "user_apps" (
	"user_id" uuid NOT NULL,
	"app" text NOT NULL,
	"version" text,
	"device" text,
	"first_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_apps_user_id_app_pk" PRIMARY KEY("user_id","app")
);
--> statement-breakpoint
ALTER TABLE "evenements" ADD COLUMN "app" text;--> statement-breakpoint
ALTER TABLE "evenements" ADD COLUMN "detail" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blocked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "blocked_reason" text;--> statement-breakpoint
ALTER TABLE "user_apps" ADD CONSTRAINT "user_apps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_apps_app" ON "user_apps" USING btree ("app","last_at");