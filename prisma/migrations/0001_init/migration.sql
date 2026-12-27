-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tenant_id` VARCHAR(64) NOT NULL,
    `object_id` VARCHAR(64) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `team` ENUM('frontend', 'backend', 'other') NOT NULL DEFAULT 'other',
    `is_admin` BOOLEAN NOT NULL DEFAULT false,
    `version` INTEGER NOT NULL DEFAULT 1,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `users_tenant_id_object_id_key`(`tenant_id`, `object_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `apps` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `base_url` VARCHAR(500) NULL,
    `repo_url` VARCHAR(500) NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `apps_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_editors` (
    `app_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,

    PRIMARY KEY (`app_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `api_tokens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `app_id` INTEGER NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `last_used_at` DATETIME(3) NULL,

    UNIQUE INDEX `api_tokens_token_hash_key`(`token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `modules` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `app_id` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `order_no` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `modules_app_id_name_key`(`app_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `app_roles` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `app_id` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `app_roles_app_id_name_key`(`app_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `flows` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `app_id` INTEGER NOT NULL,
    `module_id` INTEGER NULL,
    `name` VARCHAR(200) NOT NULL,
    `goal` VARCHAR(1000) NULL,
    `start_condition` VARCHAR(500) NULL,
    `end_condition` VARCHAR(500) NULL,
    `fe_checked_at` DATETIME(3) NULL,
    `fe_stale` BOOLEAN NOT NULL DEFAULT false,
    `be_checked_at` DATETIME(3) NULL,
    `be_stale` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `flow_roles` (
    `flow_id` INTEGER NOT NULL,
    `app_role_id` INTEGER NOT NULL,
    `access` ENUM('yes', 'no') NOT NULL,

    PRIMARY KEY (`flow_id`, `app_role_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `flow_steps` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `flow_id` INTEGER NOT NULL,
    `seq` SMALLINT NOT NULL,
    `screen_id` INTEGER NOT NULL,
    `label` VARCHAR(200) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `flow_step_markers` (
    `flow_step_id` INTEGER NOT NULL,
    `marker_id` INTEGER NOT NULL,
    `seq` SMALLINT NOT NULL,

    PRIMARY KEY (`flow_step_id`, `marker_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `flow_branches` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `from_step_id` INTEGER NOT NULL,
    `condition_text` VARCHAR(500) NOT NULL,
    `to_step_id` INTEGER NULL,
    `result_text` VARCHAR(500) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `screens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `app_id` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `route` VARCHAR(500) NOT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `screens_app_id_route_key`(`app_id`, `route`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `screen_versions` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `screen_id` INTEGER NOT NULL,
    `version_no` INTEGER NOT NULL,
    `image_key` VARCHAR(100) NOT NULL,
    `width` INTEGER NOT NULL,
    `height` INTEGER NOT NULL,
    `source` ENUM('manual', 'capture') NOT NULL,
    `state` ENUM('review', 'current', 'old') NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `screen_versions_screen_id_version_no_key`(`screen_id`, `version_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `markers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `screen_id` INTEGER NOT NULL,
    `shape` ENUM('area', 'point') NOT NULL,
    `kind` ENUM('section', 'button', 'field', 'other') NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `description` VARCHAR(1000) NULL,
    `test_id` VARCHAR(200) NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `marker_positions` (
    `marker_id` INTEGER NOT NULL,
    `screen_version_id` INTEGER NOT NULL,
    `x` DOUBLE NOT NULL,
    `y` DOUBLE NOT NULL,
    `w` DOUBLE NOT NULL DEFAULT 0,
    `h` DOUBLE NOT NULL DEFAULT 0,
    `not_found` BOOLEAN NOT NULL DEFAULT false,

    PRIMARY KEY (`marker_id`, `screen_version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `marker_roles` (
    `marker_id` INTEGER NOT NULL,
    `app_role_id` INTEGER NOT NULL,
    `access` ENUM('yes', 'no') NOT NULL,

    PRIMARY KEY (`marker_id`, `app_role_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `marker_fields` (
    `marker_id` INTEGER NOT NULL,
    `validation_text` VARCHAR(1000) NULL,
    `request_name` VARCHAR(200) NULL,
    `column_id` INTEGER NULL,

    PRIMARY KEY (`marker_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `api_usages` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `marker_id` INTEGER NOT NULL,
    `endpoint_id` INTEGER NOT NULL,
    `trigger_type` ENUM('load', 'click', 'type', 'submit', 'interval') NOT NULL,
    `seq` SMALLINT NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `services` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(100) NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `owner_team` VARCHAR(200) NULL,
    `repo_url` VARCHAR(500) NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `services_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `endpoints` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `service_id` INTEGER NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `method` ENUM('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS') NOT NULL,
    `path` VARCHAR(500) NOT NULL,
    `path_key` VARCHAR(500) NOT NULL,
    `gateway_path` VARCHAR(500) NULL,
    `gateway_key` VARCHAR(500) NULL,
    `request` MEDIUMTEXT NULL,
    `response` MEDIUMTEXT NULL,
    `missing_in_import` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `endpoints_service_id_method_path_key_key`(`service_id`, `method`, `path_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `endpoint_errors` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `endpoint_id` INTEGER NOT NULL,
    `http_status` SMALLINT NOT NULL,
    `meaning` VARCHAR(500) NOT NULL,
    `user_sees` VARCHAR(500) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `db_tables` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `service_id` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `db_tables_service_id_name_key`(`service_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `db_columns` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `table_id` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `db_columns_table_id_name_key`(`table_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `producer_service_id` INTEGER NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `label` VARCHAR(200) NOT NULL,
    `topic` VARCHAR(200) NULL,
    `payload` TEXT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `events_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `event_consumers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `event_id` INTEGER NOT NULL,
    `service_id` INTEGER NOT NULL,
    `subscription` VARCHAR(200) NOT NULL,
    `status` ENUM('active', 'archived') NOT NULL DEFAULT 'active',
    `archived_reason` VARCHAR(500) NULL,
    `archived_at` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `event_consumers_event_id_service_id_subscription_key`(`event_id`, `service_id`, `subscription`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trace_steps` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `endpoint_id` INTEGER NULL,
    `consumer_id` INTEGER NULL,
    `seq` SMALLINT NOT NULL,
    `type` ENUM('rule', 'call', 'read', 'write', 'publish', 'external') NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `target_endpoint_id` INTEGER NULL,
    `target_table_id` INTEGER NULL,
    `target_event_id` INTEGER NULL,
    `is_async` BOOLEAN NOT NULL DEFAULT false,
    `on_failure` VARCHAR(500) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trace_step_columns` (
    `trace_step_id` INTEGER NOT NULL,
    `column_id` INTEGER NOT NULL,

    PRIMARY KEY (`trace_step_id`, `column_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `flow_checks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `flow_id` INTEGER NOT NULL,
    `side` ENUM('FE', 'BE') NOT NULL,
    `checked_by` INTEGER NOT NULL,
    `checked_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `source` VARCHAR(500) NOT NULL,
    `note` VARCHAR(1000) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `analyses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(200) NOT NULL,
    `note` TEXT NULL,
    `result_snapshot` JSON NOT NULL,
    `created_by` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `analysis_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `analysis_id` INTEGER NOT NULL,
    `entity` VARCHAR(30) NOT NULL,
    `entity_id` INTEGER NOT NULL,
    `change_type` VARCHAR(100) NOT NULL,
    `note` VARCHAR(500) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `app_id` INTEGER NULL,
    `entity` VARCHAR(30) NOT NULL,
    `entity_id` INTEGER NOT NULL,
    `action` VARCHAR(30) NOT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `user_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entity_entity_id_idx`(`entity`, `entity_id`),
    INDEX `audit_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `app_editors` ADD CONSTRAINT `app_editors_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `app_editors` ADD CONSTRAINT `app_editors_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `api_tokens` ADD CONSTRAINT `api_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `api_tokens` ADD CONSTRAINT `api_tokens_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `modules` ADD CONSTRAINT `modules_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `app_roles` ADD CONSTRAINT `app_roles_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flows` ADD CONSTRAINT `flows_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flows` ADD CONSTRAINT `flows_module_id_fkey` FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_roles` ADD CONSTRAINT `flow_roles_flow_id_fkey` FOREIGN KEY (`flow_id`) REFERENCES `flows`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_roles` ADD CONSTRAINT `flow_roles_app_role_id_fkey` FOREIGN KEY (`app_role_id`) REFERENCES `app_roles`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_steps` ADD CONSTRAINT `flow_steps_flow_id_fkey` FOREIGN KEY (`flow_id`) REFERENCES `flows`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_steps` ADD CONSTRAINT `flow_steps_screen_id_fkey` FOREIGN KEY (`screen_id`) REFERENCES `screens`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_step_markers` ADD CONSTRAINT `flow_step_markers_flow_step_id_fkey` FOREIGN KEY (`flow_step_id`) REFERENCES `flow_steps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_step_markers` ADD CONSTRAINT `flow_step_markers_marker_id_fkey` FOREIGN KEY (`marker_id`) REFERENCES `markers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_branches` ADD CONSTRAINT `flow_branches_from_step_id_fkey` FOREIGN KEY (`from_step_id`) REFERENCES `flow_steps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_branches` ADD CONSTRAINT `flow_branches_to_step_id_fkey` FOREIGN KEY (`to_step_id`) REFERENCES `flow_steps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `screens` ADD CONSTRAINT `screens_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `screen_versions` ADD CONSTRAINT `screen_versions_screen_id_fkey` FOREIGN KEY (`screen_id`) REFERENCES `screens`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `markers` ADD CONSTRAINT `markers_screen_id_fkey` FOREIGN KEY (`screen_id`) REFERENCES `screens`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `marker_positions` ADD CONSTRAINT `marker_positions_marker_id_fkey` FOREIGN KEY (`marker_id`) REFERENCES `markers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `marker_positions` ADD CONSTRAINT `marker_positions_screen_version_id_fkey` FOREIGN KEY (`screen_version_id`) REFERENCES `screen_versions`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `marker_roles` ADD CONSTRAINT `marker_roles_marker_id_fkey` FOREIGN KEY (`marker_id`) REFERENCES `markers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `marker_roles` ADD CONSTRAINT `marker_roles_app_role_id_fkey` FOREIGN KEY (`app_role_id`) REFERENCES `app_roles`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `marker_fields` ADD CONSTRAINT `marker_fields_marker_id_fkey` FOREIGN KEY (`marker_id`) REFERENCES `markers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `marker_fields` ADD CONSTRAINT `marker_fields_column_id_fkey` FOREIGN KEY (`column_id`) REFERENCES `db_columns`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `api_usages` ADD CONSTRAINT `api_usages_marker_id_fkey` FOREIGN KEY (`marker_id`) REFERENCES `markers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `api_usages` ADD CONSTRAINT `api_usages_endpoint_id_fkey` FOREIGN KEY (`endpoint_id`) REFERENCES `endpoints`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `endpoints` ADD CONSTRAINT `endpoints_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `endpoint_errors` ADD CONSTRAINT `endpoint_errors_endpoint_id_fkey` FOREIGN KEY (`endpoint_id`) REFERENCES `endpoints`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `db_tables` ADD CONSTRAINT `db_tables_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `db_columns` ADD CONSTRAINT `db_columns_table_id_fkey` FOREIGN KEY (`table_id`) REFERENCES `db_tables`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `events` ADD CONSTRAINT `events_producer_service_id_fkey` FOREIGN KEY (`producer_service_id`) REFERENCES `services`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `event_consumers` ADD CONSTRAINT `event_consumers_event_id_fkey` FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `event_consumers` ADD CONSTRAINT `event_consumers_service_id_fkey` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_steps` ADD CONSTRAINT `trace_steps_endpoint_id_fkey` FOREIGN KEY (`endpoint_id`) REFERENCES `endpoints`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_steps` ADD CONSTRAINT `trace_steps_consumer_id_fkey` FOREIGN KEY (`consumer_id`) REFERENCES `event_consumers`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_steps` ADD CONSTRAINT `trace_steps_target_endpoint_id_fkey` FOREIGN KEY (`target_endpoint_id`) REFERENCES `endpoints`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_steps` ADD CONSTRAINT `trace_steps_target_table_id_fkey` FOREIGN KEY (`target_table_id`) REFERENCES `db_tables`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_steps` ADD CONSTRAINT `trace_steps_target_event_id_fkey` FOREIGN KEY (`target_event_id`) REFERENCES `events`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_step_columns` ADD CONSTRAINT `trace_step_columns_trace_step_id_fkey` FOREIGN KEY (`trace_step_id`) REFERENCES `trace_steps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `trace_step_columns` ADD CONSTRAINT `trace_step_columns_column_id_fkey` FOREIGN KEY (`column_id`) REFERENCES `db_columns`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_checks` ADD CONSTRAINT `flow_checks_flow_id_fkey` FOREIGN KEY (`flow_id`) REFERENCES `flows`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `flow_checks` ADD CONSTRAINT `flow_checks_checked_by_fkey` FOREIGN KEY (`checked_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `analyses` ADD CONSTRAINT `analyses_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `analysis_items` ADD CONSTRAINT `analysis_items_analysis_id_fkey` FOREIGN KEY (`analysis_id`) REFERENCES `analyses`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_app_id_fkey` FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Aturan yang tidak bisa ditulis di schema.prisma (butuh MySQL >= 8.0.16)
ALTER TABLE `trace_steps`
  ADD CONSTRAINT `ck_owner` CHECK ((`endpoint_id` IS NULL) <> (`consumer_id` IS NULL)),
  ADD CONSTRAINT `ck_call` CHECK ((`type` = 'call') = (`target_endpoint_id` IS NOT NULL)),
  ADD CONSTRAINT `ck_table` CHECK ((`type` IN ('read', 'write')) = (`target_table_id` IS NOT NULL)),
  ADD CONSTRAINT `ck_event` CHECK ((`type` = 'publish') = (`target_event_id` IS NOT NULL));
