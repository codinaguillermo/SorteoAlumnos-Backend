import express from 'express';
import cors from 'cors';
import sorteoRoutes from './routes/sorteo.routes.js';

/**
 * Crea y configura la aplicación Express del backend.
 * Quien la llama: src/server.js al iniciar el servicio HTTP.
 * Retorna: la instancia configurada de Express (app).
 */
function crearApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use('/api/sorteo', sorteoRoutes);

  return app;
}

const app = crearApp();

export default app;