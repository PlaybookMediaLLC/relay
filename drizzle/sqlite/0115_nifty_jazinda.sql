CREATE TABLE `weekly_report_sends` (
	`user_id` text NOT NULL,
	`week_start` text NOT NULL,
	`project_id` text,
	`status` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `week_start`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `user_onboarding_answers` ADD `seo_wrapped_seen_at` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `skills_outdated` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `last_project_id` text;--> statement-breakpoint
ALTER TABLE `user` ADD `currency` text;--> statement-breakpoint
ALTER TABLE `gsc_connections` ADD `platform` text;--> statement-breakpoint
ALTER TABLE `gsc_connections` ADD `platform_handle` text;--> statement-breakpoint
CREATE INDEX `session_updatedAt_userId_idx` ON `session` (`updated_at`,`user_id`);