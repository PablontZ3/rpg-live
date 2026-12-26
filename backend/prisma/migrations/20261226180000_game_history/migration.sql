-- AlterTable
ALTER TABLE "combats" ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "summary" TEXT;

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "recipientId" TEXT;

-- CreateTable
CREATE TABLE "combat_log_entries" (
    "id" SERIAL NOT NULL,
    "combatId" TEXT NOT NULL,
    "entry" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "combat_log_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dice_rolls" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rolledBy" TEXT NOT NULL,
    "targetUserId" TEXT,
    "targetName" TEXT,
    "expression" TEXT NOT NULL,
    "sides" INTEGER NOT NULL,
    "result" INTEGER NOT NULL,
    "visibility" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dice_rolls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "combat_log_entries_combatId_id_idx" ON "combat_log_entries"("combatId", "id");

-- CreateIndex
CREATE INDEX "dice_rolls_campaignId_createdAt_idx" ON "dice_rolls"("campaignId", "createdAt");

-- AddForeignKey
ALTER TABLE "combat_log_entries" ADD CONSTRAINT "combat_log_entries_combatId_fkey" FOREIGN KEY ("combatId") REFERENCES "combats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dice_rolls" ADD CONSTRAINT "dice_rolls_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
