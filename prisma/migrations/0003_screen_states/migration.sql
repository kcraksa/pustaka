-- Screenshot tambahan per kondisi halaman.
CREATE TABLE `screen_states` (
  `id` INTEGER NOT NULL AUTO_INCREMENT,
  `screen_id` INTEGER NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `note` VARCHAR(1000) NULL,
  `image_key` VARCHAR(100) NOT NULL,
  `width` INTEGER NOT NULL,
  `height` INTEGER NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `screen_states_screen_id_name_key`(`screen_id`, `name`),
  PRIMARY KEY (`id`),
  CONSTRAINT `screen_states_screen_id_fkey` FOREIGN KEY (`screen_id`) REFERENCES `screens`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
