import 'dotenv/config';
import app from './app.js';

/**
 * Inicia el servidor HTTP de Express y escucha en el puerto configurado.
 * Quien la llama: se ejecuta directamente al arrancar el proceso Node.js en src/server.js.
 * Retorna: la instancia del servidor HTTP creado por app.listen().
 */
function iniciarServidor() {
  const puerto = Number(process.env.PORT) || 3001;

  const servidor = app.listen(puerto, () => {
    console.log(`Servidor backend escuchando en http://localhost:${puerto}`);
  });

  return servidor;
}

iniciarServidor();