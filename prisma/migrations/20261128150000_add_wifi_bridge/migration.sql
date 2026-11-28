-- Optional Wi-Fi bridge and per-instance network choice
ALTER TABLE "Settings" ADD COLUMN "wifiBridge" TEXT;

ALTER TABLE "Instance" ADD COLUMN "network" TEXT NOT NULL DEFAULT 'wired';
