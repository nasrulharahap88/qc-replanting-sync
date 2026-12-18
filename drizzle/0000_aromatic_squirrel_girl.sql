CREATE TABLE `inspection_answers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`inspection_id` text NOT NULL,
	`answers_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`inspection_id`) REFERENCES `inspections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `inspections` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`pt` text DEFAULT '' NOT NULL,
	`kebun` text DEFAULT '' NOT NULL,
	`afdeling` text DEFAULT '' NOT NULL,
	`blok` text DEFAULT '' NOT NULL,
	`inspection_date` text NOT NULL,
	`activity_date` text,
	`inspector` text DEFAULT '' NOT NULL,
	`score` real DEFAULT 0 NOT NULL,
	`category` text DEFAULT 'Very Poor' NOT NULL,
	`decision_note` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
