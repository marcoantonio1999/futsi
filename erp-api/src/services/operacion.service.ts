import db from '../config/database.js';

export class OperacionService {
  
  /**
   * Obtiene la lista de alumnos activos filtrada por el grupo de la filial
   */
  async listarAlumnosPorGrupo(grupoId: string) {
    const grupoExiste = await db.grupo.findFirst({
      where: { id: grupoId, activo: true }
    });

    if (!grupoExiste) {
      const error: any = new Error('El grupo seleccionado no existe o está inactivo.');
      error.status = 404;
      throw error;
    }

    return await db.alumno.findMany({
      where: { grupoId, estatusPago: { not: 'INACTIVO' } },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        fotoUrl: true,
        estatusPago: true,
        fechaNac: true,
      },
      orderBy: { apellido: 'asc' },
    });
  }

  /**
   * Guarda el pase de lista inmutable y bloquea la edición futura de la clase
   */
  async guardarAsistenciaClase(claseId: string, asistencias: { alumnoId: string, asistio: boolean }[], usuarioId: string) {
    // 1. Verificar si la clase existe y si ya fue bloqueada (candado contra fraudes)
    const clase = await db.clase.findUnique({ where: { id: claseId } });

    if (!clase) {
      const error: any = new Error('La clase especificada no existe.');
      error.status = 404;
      throw error;
    }

    if (clase.bloqueada) {
      const error: any = new Error('Esta asistencia ya fue congelada y no puede ser modificada.');
      error.status = 403; // Forbidden
      throw error;
    }

    // 2. Transacción atómica en Postgres
    return await db.$transaction(async (tx: any) => {
      
      // Registrar la bitácora macro de quién tomó asistencia
      await tx.asistencia.create({
        data: {
          claseId: claseId,
          creadoPor: usuarioId
        }
      });

      // Insertar cada registro individual de asistencia
      const registrosPromesas = asistencias.map((item) =>
        tx.registroAsistencia.create({
          data: {
            claseId,
            alumnoId: item.alumnoId,
            asistio: item.asistio,
          },
        })
      );
      await Promise.all(registrosPromesas);

      // Bloquear la clase para evitar alteraciones del coordinador en ventanilla/cancha
      const claseActualizada = await tx.clase.update({
        where: { id: claseId },
        data: { bloqueada: true },
        select: { id: true, fecha: true, bloqueada: true }
      });

      return claseActualizada;
    });
  }
}