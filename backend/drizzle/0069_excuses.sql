CREATE TABLE `excuses` (
	`event_id` text NOT NULL,
	`competitor_id` text NOT NULL,
	`reason` text NOT NULL,
	`excused_by` text NOT NULL,
	`excused_at` text NOT NULL,
	PRIMARY KEY(`event_id`, `competitor_id`),
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
