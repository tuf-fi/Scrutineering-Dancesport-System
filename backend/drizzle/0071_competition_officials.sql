ALTER TABLE `competitions` ADD `scrutineer` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `competitions` ADD `chief_of_adjudicator` text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE `competitions` SET `chief_of_adjudicator` = COALESCE((SELECT `chief_of_adjudicator` FROM `events` WHERE `events`.`competition_id` = `competitions`.`id` AND `events`.`chief_of_adjudicator` <> '' LIMIT 1), '');--> statement-breakpoint
ALTER TABLE `events` DROP COLUMN `chief_of_adjudicator`;