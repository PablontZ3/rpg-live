import './load-env';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Script de limpieza que MANTIENE las cuentas de usuario
 * pero elimina todos los datos de juego (personajes, campañas, combates)
 */
async function resetGameData() {
  console.log('🗑️  Limpiando datos de juego (manteniendo usuarios)...\n');

  try {
    console.log('1️⃣  Eliminando participantes de combate...');
    const combatParticipants = await prisma.combatParticipant.deleteMany({});
    console.log(`   ✅ ${combatParticipants.count} participantes eliminados`);

    console.log('2️⃣  Eliminando combates...');
    const combats = await prisma.combat.deleteMany({});
    console.log(`   ✅ ${combats.count} combates eliminados`);

    console.log('3️⃣  Eliminando efectos de estado...');
    const statusEffects = await prisma.statusEffectInstance.deleteMany({});
    console.log(`   ✅ ${statusEffects.count} efectos eliminados`);

    console.log('4️⃣  Eliminando instancias de enemigos...');
    const enemies = await prisma.enemyInstance.deleteMany({});
    console.log(`   ✅ ${enemies.count} enemigos eliminados`);

    console.log('5️⃣  Eliminando instancias de NPCs...');
    const npcs = await prisma.npcInstance.deleteMany({});
    console.log(`   ✅ ${npcs.count} NPCs eliminados`);

    console.log('6️⃣  Eliminando eventos del juego...');
    const events = await prisma.gameEvent.deleteMany({});
    console.log(`   ✅ ${events.count} eventos eliminados`);

    console.log('7️⃣  Eliminando misiones...');
    const quests = await prisma.quest.deleteMany({});
    console.log(`   ✅ ${quests.count} misiones eliminadas`);

    console.log('8️⃣  Eliminando mensajes de chat...');
    const messages = await prisma.chatMessage.deleteMany({});
    console.log(`   ✅ ${messages.count} mensajes eliminados`);

    console.log('9️⃣  Eliminando miembros de campañas...');
    const members = await prisma.campaignMember.deleteMany({});
    console.log(`   ✅ ${members.count} miembros eliminados`);

    console.log('🔟 Eliminando habilidades de personajes...');
    const skills = await prisma.characterSkill.deleteMany({});
    console.log(`   ✅ ${skills.count} habilidades eliminadas`);

    console.log('1️⃣1️⃣ Eliminando inventarios...');
    const inventory = await prisma.inventoryItem.deleteMany({});
    console.log(`   ✅ ${inventory.count} items eliminados`);

    console.log('1️⃣2️⃣ Eliminando personajes...');
    const characters = await prisma.character.deleteMany({});
    console.log(`   ✅ ${characters.count} personajes eliminados`);

    console.log('1️⃣3️⃣ Eliminando campañas...');
    await prisma.savedEncounter.deleteMany({});
    await prisma.deed.deleteMany({}); // en el mundo público sobreviven a su campaña
    await prisma.campaignPlace.deleteMany({}); // igual
    await prisma.branch.deleteMany({});
    const campaigns = await prisma.campaign.deleteMany({});
    console.log(`   ✅ ${campaigns.count} campañas eliminadas`);

    // Contar usuarios existentes (NO se eliminan)
    const userCount = await prisma.user.count();

    console.log('\n✅ ¡Datos de juego eliminados exitosamente!\n');
    console.log('📊 Resumen:');
    console.log(`   ✓ ${userCount} usuarios MANTENIDOS (no eliminados)`);
    console.log(`   - ${characters.count} personajes eliminados`);
    console.log(`   - ${campaigns.count} campañas eliminadas`);
    console.log(`   - ${combats.count} combates eliminados`);
    console.log(`   - ${combatParticipants.count} participantes de combate eliminados`);
    console.log(`   - ${inventory.count} items de inventario eliminados`);
    console.log(`   - ${skills.count} habilidades eliminadas`);
    console.log(`   - ${messages.count} mensajes de chat eliminados`);
    console.log(`   - ${events.count} eventos del juego eliminados`);
    console.log(`   - ${quests.count} misiones eliminadas`);
    console.log('\n🎮 Las cuentas de usuario se mantienen intactas.');
    console.log('   Los usuarios pueden crear nuevos personajes y campañas.\n');

  } catch (error) {
    console.error('❌ Error al limpiar datos:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

const args = process.argv.slice(2);
// Sin los dos guiones sueltos, npm 10 se queda la opción y la deja en el entorno; npm 12 da error
if (args.includes('--confirm') || process.env.npm_config_confirm === 'true') {
  resetGameData();
} else {
  console.log('⚠️  ADVERTENCIA: Este script eliminará todos los personajes, campañas y combates.\n');
  console.log('✅ Las cuentas de usuario se MANTENDRÁN.\n');
  console.log('Para confirmar, ejecuta:');
  console.log('   npm run reset-game -- --confirm\n');
  console.log('O directamente:');
  console.log('   npx ts-node scripts/reset-database-keep-users.ts --confirm\n');
  process.exit(0);
}
