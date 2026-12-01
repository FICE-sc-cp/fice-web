-- CreateEnum
CREATE TYPE "BonusStatus" AS ENUM ('NEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BonusDeanStatus" AS ENUM ('PENDING', 'ENTERED', 'PROBLEM');

-- CreateTable
CREATE TABLE "BonusApplication" (
    "id" UUID NOT NULL,
    "fullName" VARCHAR(150) NOT NULL,
    "group" VARCHAR(20) NOT NULL,
    "telegramTag" VARCHAR(50),
    "requested" INTEGER,
    "reason" TEXT NOT NULL,
    "files" JSONB NOT NULL DEFAULT '[]',
    "status" "BonusStatus" NOT NULL DEFAULT 'NEW',
    "points" INTEGER,
    "note" VARCHAR(1000),
    "deanStatus" "BonusDeanStatus" NOT NULL DEFAULT 'PENDING',
    "addedBy" VARCHAR(120),
    "reviewedBy" VARCHAR(120),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BonusApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BonusApplication_status_idx" ON "BonusApplication"("status");

