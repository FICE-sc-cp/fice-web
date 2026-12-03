-- AlterTable
ALTER TABLE "BonusAdmin" ADD COLUMN     "departmentSlug" VARCHAR(20);

-- CreateTable
CREATE TABLE "BonusScore" (
    "applicationId" UUID NOT NULL,
    "part" VARCHAR(40) NOT NULL,
    "points" INTEGER NOT NULL,
    "setBy" VARCHAR(120) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BonusScore_pkey" PRIMARY KEY ("applicationId","part")
);

-- AddForeignKey
ALTER TABLE "BonusScore" ADD CONSTRAINT "BonusScore_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "BonusApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
