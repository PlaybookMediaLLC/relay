CREATE TABLE `invitation_projects` (
	`invitation_id` text NOT NULL,
	`project_id` text NOT NULL,
	PRIMARY KEY(`invitation_id`, `project_id`),
	FOREIGN KEY (`invitation_id`) REFERENCES `invitation`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `invitation_projects_project_idx` ON `invitation_projects` (`project_id`);--> statement-breakpoint
CREATE TABLE `member_projects` (
	`member_id` text NOT NULL,
	`project_id` text NOT NULL,
	PRIMARY KEY(`member_id`, `project_id`),
	FOREIGN KEY (`member_id`) REFERENCES `member`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `member_projects_project_idx` ON `member_projects` (`project_id`);--> statement-breakpoint
CREATE TABLE `project_embeds` (
	`project_id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_embeds_token_idx` ON `project_embeds` (`token`);--> statement-breakpoint
CREATE TABLE `every_app_transfer_users` (
	`secret_hash` text NOT NULL,
	`previous_user_id` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`secret_hash`, `previous_user_id`),
	FOREIGN KEY (`secret_hash`) REFERENCES `every_app_transfers`(`secret_hash`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `every_app_transfers` (
	`secret_hash` text PRIMARY KEY NOT NULL,
	`created_by_user_id` text NOT NULL,
	`expires_at` text NOT NULL,
	`active_at` text,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `user` ADD `distance_unit` text;