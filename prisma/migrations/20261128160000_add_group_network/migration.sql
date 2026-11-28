-- Network of a group's instances, chosen by admins
ALTER TABLE "Group" ADD COLUMN "network" TEXT NOT NULL DEFAULT 'wired';
