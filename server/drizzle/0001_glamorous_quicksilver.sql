ALTER TABLE `cards` ADD `stability_fast` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cards` ADD `scheduled_days` real DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cards` ADD `learning_step` integer DEFAULT 0 NOT NULL;