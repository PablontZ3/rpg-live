import * as fs from 'fs';
import * as path from 'path';

/**
 * Script para limpiar el archivo de logs de errores
 * Útil después de revisar errores para no volver a leerlos
 */

const logsDir = path.join(__dirname, '..', 'logs');
const errorLogPath = path.join(logsDir, 'errors.log');
const backendLogPath = path.join(logsDir, '..', 'backend.log');

async function clearLogs() {
  console.log('🧹 Limpiando logs...\n');

  try {
    // Limpiar errors.log
    if (fs.existsSync(errorLogPath)) {
      const stats = fs.statSync(errorLogPath);
      const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
      fs.writeFileSync(errorLogPath, '');
      console.log(`✅ logs/errors.log limpiado (${sizeMB} MB liberados)`);
    } else {
      console.log('⚠️  logs/errors.log no existe');
    }

    // Limpiar backend.log si existe
    if (fs.existsSync(backendLogPath)) {
      const stats = fs.statSync(backendLogPath);
      const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
      fs.writeFileSync(backendLogPath, '');
      console.log(`✅ backend.log limpiado (${sizeMB} MB liberados)`);
    }

    console.log('\n✨ Logs limpios y listos para nuevos registros\n');

  } catch (error) {
    console.error('❌ Error al limpiar logs:', error);
    throw error;
  }
}

clearLogs();
