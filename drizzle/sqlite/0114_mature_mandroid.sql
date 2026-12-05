DROP INDEX `keyword_metrics_lookup_idx`;--> statement-breakpoint
CREATE INDEX `keyword_metrics_lookup_idx` ON `keyword_metrics` (`project_id`,`location_code`,`language_code`,`fetched_at`);--> statement-breakpoint
CREATE INDEX `rank_tracking_configs_active_next_check_idx` ON `rank_tracking_configs` (`is_active`,`next_check_at`);--> statement-breakpoint
CREATE INDEX `audits_project_started_idx` ON `audits` (`project_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `audits_status_started_idx` ON `audits` (`status`,`started_at`);--> statement-breakpoint
CREATE INDEX `audits_status_completed_idx` ON `audits` (`status`,`completed_at`);--> statement-breakpoint
CREATE INDEX `sam_sessions_project_user_updated_idx` ON `sam_sessions` (`project_id`,`user_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `sam_sessions_user_idx` ON `sam_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `account_providerId_updatedAt_idx` ON `account` (`provider_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `gsc_connections_connector_idx` ON `gsc_connections` (`connected_by_user_id`,`gsc_account_id`);--> statement-breakpoint
CREATE INDEX `ai_runs_created_at_idx` ON `ai_runs` (`created_at`);