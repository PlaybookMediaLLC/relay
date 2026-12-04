CREATE TABLE "invitation_projects" (
	"invitation_id" text NOT NULL,
	"project_id" text NOT NULL,
	CONSTRAINT "invitation_projects_invitation_id_project_id_pk" PRIMARY KEY("invitation_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "member_projects" (
	"member_id" text NOT NULL,
	"project_id" text NOT NULL,
	CONSTRAINT "member_projects_member_id_project_id_pk" PRIMARY KEY("member_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "project_embeds" (
	"project_id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"created_by_user_id" text NOT NULL,
	"created_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL
);
--> statement-breakpoint
CREATE TABLE "every_app_transfer_users" (
	"secret_hash" text NOT NULL,
	"previous_user_id" text NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "every_app_transfer_users_secret_hash_previous_user_id_pk" PRIMARY KEY("secret_hash","previous_user_id")
);
--> statement-breakpoint
CREATE TABLE "every_app_transfers" (
	"secret_hash" text PRIMARY KEY NOT NULL,
	"created_by_user_id" text NOT NULL,
	"expires_at" text NOT NULL,
	"active_at" text
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "distance_unit" text;--> statement-breakpoint
ALTER TABLE "invitation_projects" ADD CONSTRAINT "invitation_projects_invitation_id_invitation_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_projects" ADD CONSTRAINT "invitation_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_projects" ADD CONSTRAINT "member_projects_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_projects" ADD CONSTRAINT "member_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_embeds" ADD CONSTRAINT "project_embeds_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_embeds" ADD CONSTRAINT "project_embeds_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "every_app_transfer_users" ADD CONSTRAINT "every_app_transfer_users_secret_hash_every_app_transfers_secret_hash_fk" FOREIGN KEY ("secret_hash") REFERENCES "public"."every_app_transfers"("secret_hash") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "every_app_transfer_users" ADD CONSTRAINT "every_app_transfer_users_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "every_app_transfers" ADD CONSTRAINT "every_app_transfers_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_projects_project_idx" ON "invitation_projects" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "member_projects_project_idx" ON "member_projects" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_embeds_token_idx" ON "project_embeds" USING btree ("token");