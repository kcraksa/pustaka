-- Penanda untuk menemukan elemen di halaman yang tidak punya data-testid.
ALTER TABLE `markers`
  ADD COLUMN `match_text` VARCHAR(200) NULL,
  ADD COLUMN `match_name` VARCHAR(200) NULL;
