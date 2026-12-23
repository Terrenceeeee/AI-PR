ALTER TABLE `review_tasks`
ADD COLUMN `idempotency_key` VARCHAR(128) NULL;

CREATE UNIQUE INDEX `review_tasks_user_id_idempotency_key_key` ON `review_tasks` (`user_id`, `idempotency_key`);