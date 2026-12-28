import 'dotenv/config';
import app from './app.js';
import db from './config/database.js';
import { assertSecureRuntimeConfig } from './config/security.js';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST?.trim() || '127.0.0.1';

async function bootstrap() {
  try {
    assertSecureRuntimeConfig();

    await db.$connect();
    console.log('📡 [PostgreSQL]: Conexión exitosa a la base de datos de la filial.');

    app.listen(PORT, HOST, () => {
      console.log(`[Server]: Servidor operativo en ${HOST}:${PORT}`);
    });
  } catch (error) {
    console.error('No se pudo iniciar el servidor:', error);
    process.exit(1);
  }
}

bootstrap();