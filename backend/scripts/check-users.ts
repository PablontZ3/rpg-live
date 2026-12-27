import './load-env';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkUsers() {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        createdAt: true,
      },
    });

    console.log('\n👥 Usuarios en la base de datos:\n');

    if (users.length === 0) {
      console.log('✅ Base de datos limpia - 0 usuarios\n');
    } else {
      console.log(`⚠️  Encontrados ${users.length} usuarios:\n`);
      users.forEach((user, i) => {
        console.log(`${i + 1}. ${user.email ?? '(sin correo)'}`);
        console.log(`   Nombre: ${user.displayName}`);
        console.log(`   Role: ${user.role}`);
        console.log(`   Creado: ${user.createdAt.toLocaleString()}`);
        console.log('');
      });
    }

  } catch (error) {
    console.error('❌ Error al consultar usuarios:', error);
  } finally {
    await prisma.$disconnect();
  }
}

checkUsers();
