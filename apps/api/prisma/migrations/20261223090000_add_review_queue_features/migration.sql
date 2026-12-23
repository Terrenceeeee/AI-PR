ALTER TABLE `review_reports`
ADD COLUMN `review_status` ENUM(
    'PENDING',
    'APPROVED',
    'REJECTED',
    'NEEDS_CHANGES'
) NOT NULL DEFAULT 'PENDING',
ADD COLUMN `review_note` TEXT NULL,
ADD COLUMN `reviewed_by` CHAR(36) NULL,
ADD COLUMN `reviewed_at` DATETIME(3) NULL;

CREATE INDEX `review_reports_review_status_reviewed_at_idx` ON `review_reports` (
    `review_status`,
    `reviewed_at`
);