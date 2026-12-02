CREATE TABLE `round_adjudicators` (
	`round_id` text NOT NULL,
	`adjudicator_id` text NOT NULL,
	`letter` text NOT NULL,
	`name` text NOT NULL,
	PRIMARY KEY(`round_id`, `adjudicator_id`),
	FOREIGN KEY (`round_id`) REFERENCES `rounds`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`adjudicator_id`) REFERENCES `adjudicators`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
DROP INDEX `adjudicators_letter`;--> statement-breakpoint
ALTER TABLE `adjudicators` ADD `retired_at` text;--> statement-breakpoint
CREATE UNIQUE INDEX `adjudicators_letter` ON `adjudicators` (`letter`) WHERE "adjudicators"."retired_at" IS NULL;--> statement-breakpoint
INSERT OR IGNORE INTO round_adjudicators (round_id, adjudicator_id, letter, name)
SELECT r.id, a.id, a.letter, a.name FROM rounds r
JOIN round_sets s ON s.event_id = r.event_id AND s.round_type = r.type
JOIN adjudicators a ON a.id = s.adjudicator_id
WHERE r.status <> 'pending';
--> statement-breakpoint
INSERT OR IGNORE INTO round_adjudicators (round_id, adjudicator_id, letter, name)
SELECT r.id, a.id, a.letter, a.name FROM rounds r
JOIN panels p ON p.event_id = r.event_id
JOIN panel_members m ON m.panel_id = p.id
JOIN adjudicators a ON a.id = m.adjudicator_id
WHERE r.status <> 'pending'
AND NOT EXISTS (SELECT 1 FROM round_sets s WHERE s.event_id = r.event_id AND s.round_type = r.type);
