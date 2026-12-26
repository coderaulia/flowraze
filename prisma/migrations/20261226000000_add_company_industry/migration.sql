-- The column was added to schema.prisma without a migration, so it may already exist where `db push` was used.
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "industry" TEXT;
