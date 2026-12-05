CREATE INDEX `opportunity_runs_project_status_kind_site_started_idx` ON `opportunity_runs` (`project_id`,`status`,`kind`,`site_url`,`started_at`);--> statement-breakpoint
CREATE INDEX `audit_page_inlinks_target_page_idx` ON `audit_page_inlinks` (`target_page_id`);--> statement-breakpoint
CREATE INDEX `audit_page_inlinks_source_page_idx` ON `audit_page_inlinks` (`source_page_id`);--> statement-breakpoint
CREATE INDEX `opportunity_accessibility_evidence_audit_idx` ON `opportunity_accessibility_evidence` (`audit_id`);--> statement-breakpoint
CREATE INDEX `opportunity_audit_evidence_audit_idx` ON `opportunity_audit_evidence` (`audit_id`);--> statement-breakpoint
CREATE INDEX `opportunity_audit_evidence_issue_idx` ON `opportunity_audit_evidence` (`audit_issue_id`) WHERE "opportunity_audit_evidence"."audit_issue_id" is not null;--> statement-breakpoint
CREATE INDEX `opportunity_link_evidence_audit_idx` ON `opportunity_link_evidence` (`audit_id`);--> statement-breakpoint
CREATE INDEX `growth_job_runs_status_created_idx` ON `growth_job_runs` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `growth_job_runs_created_idx` ON `growth_job_runs` (`created_at`);--> statement-breakpoint
CREATE INDEX `growth_notification_reads_user_only_idx` ON `growth_notification_reads` (`user_id`);--> statement-breakpoint
CREATE INDEX `growth_notifications_created_idx` ON `growth_notifications` (`created_at`);--> statement-breakpoint
CREATE INDEX `growth_notifications_org_kind_dedupe_idx` ON `growth_notifications` (`organization_id`,`kind`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `audit_events_created_idx` ON `audit_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `ci_check_runs_created_idx` ON `ci_check_runs` (`created_at`);--> statement-breakpoint
CREATE INDEX `ci_webhook_deliveries_received_idx` ON `ci_webhook_deliveries` (`received_at`);--> statement-breakpoint
CREATE INDEX `github_app_installations_installation_idx` ON `github_app_installations` (`installation_id`);--> statement-breakpoint
CREATE INDEX `publishing_connections_active_repo_idx` ON `publishing_connections` (`repository_id`) WHERE "publishing_connections"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX `accessibility_fix_check_pages_project_check_idx` ON `accessibility_fix_check_pages` (`project_id`,`check_id`);--> statement-breakpoint
CREATE INDEX `audit_accessibility_results_page_idx` ON `audit_accessibility_results` (`page_id`);--> statement-breakpoint
CREATE INDEX `docs_page_headings_project_page_idx` ON `docs_page_headings` (`project_id`,`page_id`);