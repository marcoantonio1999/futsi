import db from '../config/database.js';
import { sincronizarEstatusAdeudoAlumno } from './adeudos-sync.service.js';
import { promoverAlumnoPruebaSiPagosFrecuentes } from './alumno-prueba-promocion.service.js';
import { crearNotaDesdePagoAcademia, serializarNotaPago } from './nota-pago.service.js';
import { conciliadoDesdeMetodo } from '../utils/metodo-pago.js';
import {
  formatFechaHoraCdmx,
  isoLocalCdmx,
  normalizarFechaPagoRegistro,
} from '../utils/zona-horaria.js';

interface RegistrarPagoInput {
  alumnoId: string;
  monto: number;
  metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
  concepto: 'MENSUALIDAD' | 'INSCRIPCION' | 'UNIFORME' | 'SANCION' | 'OTRO';
  descuentoAplicado: boolean;
  montoDescuento: number;
  motivoDescuento?: string | undefined;
  fecha?: Date | undefined;
  registradoPor: string;
}

export class PagoService {
  async registrarPagoOperativo(input: RegistrarPagoInput) {
    const alumno = await db.alumno.findUnique({
      where: { id: input.alumnoId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        padreTutor: true,
        grupo: { select: { sedeId: true } },
      },
    });

    if (!alumno) {
      const error: any = new Error('El alumno al que intentas asignar el cobro no existe.');
      error.status = 404;
      throw error;
    }

    const fechaPago = normalizarFechaPagoRegistro(input.fecha);

    const resultado = await db.$transaction(async (tx) => {
      const nuevoPago = await tx.pago.create({
        data: {
          alumnoId: input.alumnoId,
          monto: input.monto,
          metodoPago: input.metodoPago,
          concepto: input.concepto,
          descuentoAplicado: input.descuentoAplicado,
          montoDescuento: input.montoDescuento,
          motivoDescuento: input.motivoDescuento || null,
          registradoPor: input.registradoPor,
          fechaPago,
          conciliado: conciliadoDesdeMetodo(input.metodoPago),
        },
      });

      const nota = await crearNotaDesdePagoAcademia(
        tx,
        nuevoPago,
        alumno,
        alumno.grupo.sedeId,
        input.registradoPor
      );

      return { pago: nuevoPago, nota };
    });

    if (input.concepto === 'MENSUALIDAD') {
      await sincronizarEstatusAdeudoAlumno(input.alumnoId);
    }
    await promoverAlumnoPruebaSiPagosFrecuentes(input.alumnoId);

    const nota = serializarNotaPago(resultado.nota);
    return {
      ...resultado.pago,
      fechaPago: isoLocalCdmx(resultado.pago.fechaPago),
      fechaPagoTexto: formatFechaHoraCdmx(resultado.pago.fechaPago),
      folio: nota.folio,
      notaPago: nota,
    };
  }
}
