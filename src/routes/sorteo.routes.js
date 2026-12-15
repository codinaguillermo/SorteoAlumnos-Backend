import { Router } from 'express';
import {
  obtenerEstado,
  generarSorteo,
  limpiarAsignaciones,
  obtenerResultados,
} from '../controllers/sorteo.controller.js';

/**
 * Crea y configura el router de Express para las operaciones del sorteo.
 * Quien la llama: src/app.js al montar el prefijo '/api/sorteo'.
 * Retorna: la instancia del Router con las rutas registradas.
 */
function crearRouterSorteo() {
  const router = Router();

  router.get('/estado', obtenerEstado);
  router.post('/generar', generarSorteo);
  router.delete('/limpiar', limpiarAsignaciones);
  router.get('/resultados', obtenerResultados);

  return router;
}

const router = crearRouterSorteo();

export default router;