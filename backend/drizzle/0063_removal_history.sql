CREATE TABLE `competition_competitors` (
	`competition_id` text NOT NULL,
	`competitor_id` text NOT NULL,
	`back_number` integer,
	`team_id` text NOT NULL,
	`team_name` text NOT NULL,
	`coach_id` text,
	`coach_name` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`competition_id`, `competitor_id`),
	FOREIGN KEY (`competition_id`) REFERENCES `competitions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`competitor_id`) REFERENCES `competitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `back_number_per_competition` ON `competition_competitors` (`competition_id`,`back_number`);--> statement-breakpoint
DROP INDEX `athletes_email_unique`;--> statement-breakpoint
ALTER TABLE `athletes` ADD `retired_at` text;--> statement-breakpoint
CREATE UNIQUE INDEX `athletes_email_unique` ON `athletes` (`email`) WHERE "athletes"."retired_at" IS NULL;--> statement-breakpoint
ALTER TABLE `coaches` ADD `retired_at` text;--> statement-breakpoint
ALTER TABLE `competitors` ADD `retired_at` text;--> statement-breakpoint
ALTER TABLE `teams` ADD `retired_at` text;
--> statement-breakpoint
-- Written by hand. Rebuilding competitors, entries, teams or coaches in a later migration drops these triggers: add them again there.
INSERT INTO competition_competitors (competition_id, competitor_id, back_number, team_id, team_name, coach_id, coach_name)
SELECT DISTINCT e.competition_id, c.id, c.back_number, c.team_id, t.name, o.id, coalesce(o.name, '')
FROM entries n JOIN events e ON e.id = n.event_id JOIN competitors c ON c.id = n.competitor_id
JOIN teams t ON t.id = c.team_id LEFT JOIN coaches o ON o.id = json_extract(c.details, '$.coachId');
--> statement-breakpoint
CREATE TRIGGER entries_register AFTER INSERT ON entries BEGIN
  INSERT INTO competition_competitors (competition_id, competitor_id, team_id, team_name, coach_id, coach_name)
  SELECT e.competition_id, c.id, c.team_id, t.name, o.id, coalesce(o.name, '')
  FROM events e JOIN competitors c ON c.id = NEW.competitor_id
  JOIN teams t ON t.id = c.team_id LEFT JOIN coaches o ON o.id = json_extract(c.details, '$.coachId')
  WHERE e.id = NEW.event_id AND NOT EXISTS (SELECT 1 FROM competition_competitors x WHERE x.competition_id = e.competition_id AND x.competitor_id = c.id);
END;
--> statement-breakpoint
CREATE TRIGGER competitors_move AFTER UPDATE OF team_id, details ON competitors BEGIN
  UPDATE competition_competitors SET
    team_id = NEW.team_id,
    team_name = (SELECT name FROM teams WHERE id = NEW.team_id),
    coach_id = (SELECT id FROM coaches WHERE id = json_extract(NEW.details, '$.coachId')),
    coach_name = coalesce((SELECT name FROM coaches WHERE id = json_extract(NEW.details, '$.coachId')), '')
  WHERE competitor_id = NEW.id AND NOT EXISTS (SELECT 1 FROM rounds r JOIN events e ON e.id = r.event_id WHERE e.competition_id = competition_competitors.competition_id AND r.status <> 'pending');
END;
--> statement-breakpoint
CREATE TRIGGER teams_rename AFTER UPDATE OF name ON teams BEGIN
  UPDATE competition_competitors SET team_name = NEW.name WHERE team_id = NEW.id AND NOT EXISTS (SELECT 1 FROM rounds r JOIN events e ON e.id = r.event_id WHERE e.competition_id = competition_competitors.competition_id AND r.status <> 'pending');
END;
--> statement-breakpoint
CREATE TRIGGER coaches_rename AFTER UPDATE OF name ON coaches BEGIN
  UPDATE competition_competitors SET coach_name = NEW.name WHERE coach_id = NEW.id AND NOT EXISTS (SELECT 1 FROM rounds r JOIN events e ON e.id = r.event_id WHERE e.competition_id = competition_competitors.competition_id AND r.status <> 'pending');
END;
