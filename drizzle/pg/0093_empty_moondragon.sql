CREATE TABLE "weekly_report_sends" (
	"user_id" text NOT NULL,
	"week_start" text NOT NULL,
	"project_id" text,
	"status" text NOT NULL,
	"updated_at" text NOT NULL,
	CONSTRAINT "weekly_report_sends_user_id_week_start_pk" PRIMARY KEY("user_id","week_start")
);
--> statement-breakpoint
ALTER TABLE "user_onboarding_answers" ADD COLUMN "seo_wrapped_seen_at" text;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "skills_outdated" boolean;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "last_project_id" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "gsc_connections" ADD COLUMN "platform" text;--> statement-breakpoint
ALTER TABLE "gsc_connections" ADD COLUMN "platform_handle" text;--> statement-breakpoint
ALTER TABLE "weekly_report_sends" ADD CONSTRAINT "weekly_report_sends_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
-- db:migrate:pg builds the session activity index outside this transaction in scripts/session-index.ts.
