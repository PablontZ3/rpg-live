-- AlterTable
ALTER TABLE "status_effect_instances" ADD COLUMN     "npcInstanceId" TEXT;

-- AddForeignKey
ALTER TABLE "status_effect_instances" ADD CONSTRAINT "status_effect_instances_npcInstanceId_fkey" FOREIGN KEY ("npcInstanceId") REFERENCES "npc_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;

