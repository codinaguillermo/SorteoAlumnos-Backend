import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Selecciona y extrae aleatoriamente un alumno de un arreglo de candidatos disponibles.
 * Quien la llama: ejecutarSorteo() dentro de sorteo.controller.js en cada iteración del bucle interno.
 * Retorna: el objeto alumno sorteado, o null si el arreglo está vacío.
 */
function seleccionarAlumnoAleatorio(candidatos) {
  if (!Array.isArray(candidatos) || candidatos.length === 0) {
    return null;
  }

  const indiceAleatorio = Math.floor(Math.random() * candidatos.length);
  const [elegido] = candidatos.splice(indiceAleatorio, 1);

  return elegido;
}

/**
 * Obtiene el estado actual de alumnos (elegibles, descartados, ya asignados) y aulas/cursos.
 * Quien la llama: obtenerEstado() en sorteo.controller.js para exponer el resumen en /api/sorteo/estado.
 * Retorna: un objeto con los contadores de alumnos, total de sillas y listado de cursos.
 */
async function obtenerResumenEstado() {
  const cursos = await prisma.curso.findMany({
    orderBy: { id: 'asc' },
  });

  const alumnosElegibles = await prisma.alumno.count({
    where: {
      sinAula: true,
      descartado: false,
    },
  });

  const alumnosDescartados = await prisma.alumno.count({
    where: {
      descartado: true,
    },
  });

  const totalAsignaciones = await prisma.asignacionCursoAlumno.count();

  const totalSillas = cursos.reduce(
    (acumulado, curso) => acumulado + Number(curso.cantidadSillas || 0),
    0
  );

  return {
    totalCursos: cursos.length,
    totalSillas,
    alumnosElegibles,
    alumnosDescartados,
    totalAsignaciones,
    cursos,
  };
}

/**
 * Controlador HTTP que devuelve el estado general del sorteo y los cursos cargados.
 * Quien la llama: router GET /api/sorteo/estado en src/routes/sorteo.routes.js.
 * Retorna: respuesta JSON con estado 200 y los datos del resumen, o estado 500 ante un error.
 */
export async function obtenerEstado(req, res) {
  try {
    const estado = await obtenerResumenEstado();
    return res.status(200).json({
      ok: true,
      data: estado,
    });
  } catch (error) {
    console.error('Error al obtener estado del sorteo:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error interno al consultar el estado del sorteo.',
    });
  }
}

/**
 * Controlador HTTP que ejecuta el sorteo aleatorio por aula usando un bucle anidado:
 * bucle externo por cada curso/aula (mirando cantidadSillas) y bucle interno sorteando
 * alumnos sin aula y no descartados, guardando en AsignacionCursoAlumno y actualizando sinAula.
 * Quien la llama: router POST /api/sorteo/generar en src/routes/sorteo.routes.js.
 * Retorna: respuesta JSON con el detalle de lo asignado por aula, o error si ya hay asignaciones previas.
 */
export async function generarSorteo(req, res) {
  try {
    const asignacionesExistentes = await prisma.asignacionCursoAlumno.count();
    if (asignacionesExistentes > 0) {
      return res.status(409).json({
        ok: false,
        mensaje:
          'Ya existen asignaciones generadas. Debe limpiar las asignaciones antes de ejecutar un nuevo sorteo.',
      });
    }

    const aulas = await prisma.curso.findMany({
      orderBy: { id: 'asc' },
    });

    if (aulas.length === 0) {
      return res.status(400).json({
        ok: false,
        mensaje: 'No hay aulas/cursos cargados en la tabla curso.',
      });
    }

    const candidatosDisponibles = await prisma.alumno.findMany({
      where: {
        sinAula: true,
        descartado: false,
      },
      orderBy: { id: 'asc' },
    });

    if (candidatosDisponibles.length === 0) {
      return res.status(400).json({
        ok: false,
        mensaje:
          'No hay alumnos elegibles (sinAula = 1 y descartado = 0) para realizar el sorteo.',
      });
    }

    const resultadoPorAula = [];

    await prisma.$transaction(async (tx) => {
      // Bucle externo: recorre cada aula/curso obtenida de la tabla curso
      for (const aula of aulas) {
        const capacidadSillas = Number(aula.cantidadSillas);
        const asignadosEnAula = [];

        // Bucle interno: repite el sorteo hasta completar las sillas del aula o agotar candidatos
        for (let silla = 0; silla < capacidadSillas; silla++) {
          if (candidatosDisponibles.length === 0) {
            break;
          }

          const alumnoSorteado = seleccionarAlumnoAleatorio(candidatosDisponibles);
          if (!alumnoSorteado) {
            break;
          }

          await tx.asignacionCursoAlumno.create({
            data: {
              idAlumno: alumnoSorteado.id,
              idCurso: aula.id,
            },
          });

          await tx.alumno.update({
            where: { id: alumnoSorteado.id },
            data: { sinAula: false },
          });

          asignadosEnAula.push(alumnoSorteado);
        }

        resultadoPorAula.push({
          idCurso: aula.id,
          nombreAula: aula.nombreAula,
          cantidadSillas: capacidadSillas,
          cantidadAsignados: asignadosEnAula.length,
          alumnos: asignadosEnAula,
        });
      }
    });

    const totalSorteados = resultadoPorAula.reduce(
      (suma, item) => suma + item.cantidadAsignados,
      0
    );

    return res.status(200).json({
      ok: true,
      mensaje: `Sorteo completado. Se asignaron ${totalSorteados} alumnos en ${resultadoPorAula.length} aulas.`,
      data: {
        totalSorteados,
        aulas: resultadoPorAula,
      },
    });
  } catch (error) {
    console.error('Error al generar sorteo:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error interno al ejecutar el sorteo.',
    });
  }
}

/**
 * Controlador HTTP que limpia todas las asignaciones de AsignacionCursoAlumno
 * y restaura sinAula = true en los alumnos que no estén descartados.
 * Quien la llama: router DELETE /api/sorteo/limpiar en src/routes/sorteo.routes.js.
 * Retorna: respuesta JSON confirmando la limpieza y la cantidad de registros afectados.
 */
export async function limpiarAsignaciones(req, res) {
  try {
    const resultadoLimpieza = await prisma.$transaction(async (tx) => {
      const borrados = await tx.asignacionCursoAlumno.deleteMany({});

      const alumnosRestaurados = await tx.alumno.updateMany({
        where: {
          descartado: false,
        },
        data: {
          sinAula: true,
        },
      });

      return {
        asignacionesEliminadas: borrados.count,
        alumnosRestaurados: alumnosRestaurados.count,
      };
    });

    return res.status(200).json({
      ok: true,
      mensaje: 'Asignaciones limpiadas y alumnos elegibles restaurados a sinAula = true.',
      data: resultadoLimpieza,
    });
  } catch (error) {
    console.error('Error al limpiar asignaciones:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error interno al limpiar las asignaciones.',
    });
  }
}

/**
 * Controlador HTTP que consulta la tabla AsignacionCursoAlumno junto con alumno y curso,
 * devolviendo los alumnos asignados agrupados por cada aula/curso.
 * Quien la llama: router GET /api/sorteo/resultados en src/routes/sorteo.routes.js.
 * Retorna: respuesta JSON con los listados por aula listos para mostrar o imprimir en PDF.
 */
export async function obtenerResultados(req, res) {
  try {
    const cursos = await prisma.curso.findMany({
      orderBy: { id: 'asc' },
    });

    const asignaciones = await prisma.asignacionCursoAlumno.findMany({
      orderBy: { id: 'asc' },
    });

    const alumnos = await prisma.alumno.findMany({
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
    });

    const mapaAlumnos = new Map(alumnos.map((a) => [a.id, a]));

    const gruposPorAula = cursos.map((curso) => {
      const alumnosDelCurso = asignaciones
        .filter((asig) => asig.idCurso === curso.id)
        .map((asig) => mapaAlumnos.get(asig.idAlumno))
        .filter(Boolean);

      return {
        idCurso: curso.id,
        nombreAula: curso.nombreAula,
        cantidadSillas: curso.cantidadSillas,
        cantidadAsignados: alumnosDelCurso.length,
        alumnos: alumnosDelCurso,
      };
    });

    return res.status(200).json({
      ok: true,
      data: {
        totalAsignaciones: asignaciones.length,
        aulas: gruposPorAula,
      },
    });
  } catch (error) {
    console.error('Error al obtener resultados del sorteo:', error);
    return res.status(500).json({
      ok: false,
      mensaje: 'Error interno al consultar los resultados.',
    });
  }
}