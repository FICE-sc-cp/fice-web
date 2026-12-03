-- AlterTable
ALTER TABLE "BonusApplication" ADD COLUMN     "roles" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "BonusAdmin" (
    "telegramTag" VARCHAR(50) NOT NULL,
    "telegramId" BIGINT,
    "addedBy" VARCHAR(120) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BonusAdmin_pkey" PRIMARY KEY ("telegramTag")
);
