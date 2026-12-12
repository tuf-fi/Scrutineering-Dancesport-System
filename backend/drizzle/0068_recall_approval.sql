CREATE TABLE `recall_overrides` (
	`round_id` text NOT NULL,
	`competitor_id` text NOT NULL,
	`action` text NOT NULL,
	`reason` text NOT NULL,
	`decided_by` text NOT NULL,
	`decided_at` text NOT NULL,
	PRIMARY KEY(`round_id`, `competitor_id`),
	FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `rounds` ADD `approval_requested_at` text;--> statement-breakpoint
ALTER TABLE `rounds` ADD `approval_requested_by` text;