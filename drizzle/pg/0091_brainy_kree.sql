CREATE INDEX "opportunity_runs_project_status_kind_site_started_idx" ON "opportunity_runs" USING btree ("project_id","status","kind","site_url","started_at");--> statement-breakpoint
CREATE INDEX "audit_page_inlinks_target_page_idx" ON "audit_page_inlinks" USING btree ("target_page_id");--> statement-breakpoint
CREATE INDEX "audit_page_inlinks_source_page_idx" ON "audit_page_inlinks" USING btree ("source_page_id");--> statement-breakpoint
CREATE INDEX "opportunity_accessibility_evidence_audit_idx" ON "opportunity_accessibility_evidence" USING btree ("audit_id");--> statement-breakpoint
CREATE INDEX "opportunity_audit_evidence_audit_idx" ON "opportunity_audit_evidence" USING btree ("audit_id");--> statement-breakpoint
CREATE INDEX "opportunity_audit_evidence_issue_idx" ON "opportunity_audit_evidence" USING btree ("audit_issue_id") WHERE "opportunity_audit_evidence"."audit_issue_id" is not null;--> statement-breakpoint
CREATE INDEX "opportunity_link_evidence_audit_idx" ON "opportunity_link_evidence" USING btree ("audit_id");--> statement-breakpoint
CREATE INDEX "growth_job_runs_status_created_idx" ON "growth_job_runs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "growth_job_runs_created_idx" ON "growth_job_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "growth_notification_reads_user_only_idx" ON "growth_notification_reads" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "growth_notifications_created_idx" ON "growth_notifications" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "growth_notifications_org_kind_dedupe_idx" ON "growth_notifications" USING btree ("organization_id","kind","dedupe_key");--> statement-breakpoint
CREATE INDEX "audit_events_created_idx" ON "audit_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ci_check_runs_created_idx" ON "ci_check_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ci_webhook_deliveries_received_idx" ON "ci_webhook_deliveries" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "github_app_installations_installation_idx" ON "github_app_installations" USING btree ("installation_id");--> statement-breakpoint
CREATE INDEX "publishing_connections_active_repo_idx" ON "publishing_connections" USING btree ("repository_id") WHERE "publishing_connections"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "accessibility_fix_check_pages_project_check_idx" ON "accessibility_fix_check_pages" USING btree ("project_id","check_id");--> statement-breakpoint
CREATE INDEX "audit_accessibility_results_page_idx" ON "audit_accessibility_results" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX "docs_page_headings_project_page_idx" ON "docs_page_headings" USING btree ("project_id","page_id");