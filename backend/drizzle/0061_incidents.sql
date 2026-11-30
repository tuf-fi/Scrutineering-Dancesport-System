CREATE TABLE `incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`competitor_id` text NOT NULL,
	`back_number` integer,
	`names` text NOT NULL,
	`reason` text NOT NULL,
	`note` text NOT NULL,
	`status` text NOT NULL,
	`requested_at` text NOT NULL,
	`marks` text NOT NULL,
	`changes` text NOT NULL,
	`history` text NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `incidents_event` ON `incidents` (`event_id`);