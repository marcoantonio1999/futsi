import {
  CATEGORIAS_EGRESO,
  CATEGORIAS_INGRESO,
  TIPOS_MOVIMIENTO,
} from '../constants/movimientos-categorias.js';

const port = process.env.PORT ?? '3000';

const bearer = [{ bearerAuth: [] }];
const idParam = { name: 'id', in: 'path' as const, required: true, schema: { type: 'string' } };
const ok = { '200': { description: 'OK' } };
const created = { '201': { description: 'Creado' } };
const authErr = { '401': { description: 'No autenticado' } };
const forbidden = { '403': { description: 'Sin permisos' } };
const notFound = { '404': { description: 'No encontrado' } };

export const swaggerSpec = {
  openapi: '3.0.0',
  info: {
    title: 'Filial PostgreSQL API',
    version: '1.0.0',
    description: [
      'API REST para gestión de filiales deportivas.',
      '',
      '**Autenticación:** usa `POST /api/v1/auth/login` y el botón **Authorize** con `Bearer <token>`.',
      '',
      '**Rutas duplicadas:** las rutas de catálogo existen también bajo `/api/v1/*`',
      '(ej. `/sedes` = `/api/v1/sedes`).',
    ].join('\n'),
  },
  servers: [{ url: `http://localhost:${port}`, description: 'Servidor local' }],
  tags: [
    { name: 'Health', description: 'Estado del servidor' },
    { name: 'Auth', description: 'Login de usuarios' },
    { name: 'Usuarios', description: 'Consultas de usuarios autenticados (p. ej. coaches)' },
    { name: 'Sedes', description: 'CRUD sedes / filiales' },
    { name: 'Grupos', description: 'CRUD grupos por sede' },
    { name: 'Jugadores', description: 'CRUD jugadores (alumnos)' },
    { name: 'Alumnos', description: 'CRUD alumnos (API v1)' },
    { name: 'Asistencia', description: 'Pase de lista y chequeo (double check) por grupo y fecha' },
    {
      name: 'Horarios de entrenamiento',
      description:
        'Ventanas horarias por sede/grupo. El pase de lista solo puede editarse o desbloquearse durante el horario de entrenamiento.',
    },
    {
      name: 'Temporadas',
      description:
        'Ciclos deportivos globales, asignación coach-grupo y snapshots de alumnos al inicio/cierre de temporada.',
    },
    {
      name: 'Desempeño coaches',
      description:
        'Comparativa de entrenadores: alumnos, variación, retención, ligas/copas y títulos por temporada.',
    },
    {
      name: 'Logros competición',
      description: 'Títulos y podios registrados por coach y temporada (manual o sincronizado desde torneos).',
    },
    { name: 'Movimientos', description: 'Ingresos, egresos, nómina, gastos, aportaciones' },
    { name: 'Descuentos', description: 'Tipos y montos predefinidos de descuentos por sede' },
    {
      name: 'Descuentos torneos',
      description: 'Descuentos predefinidos por clave de ingreso de torneos (TIN, LIG, INT, etc.)',
    },
    { name: 'Inputs', description: 'Parámetros configurables (descripción + valor) para proyecciones' },
    { name: 'Outputs', description: 'Salidas configurables (descripción + valor) para proyecciones' },
    { name: 'Estado de resultados', description: 'Proyección de utilidad esperada a partir de inputs y outputs' },
    {
      name: 'Cursos de verano',
      description:
        'Clases de verano (igual que academia): inscritos, ingresos y gastos. ' +
        'Cada curso define `precioSemanal` y `precioDiario`; al inscribir se elige modalidad SEMANAL o DIARIO. ' +
        'Los movimientos se reflejan automáticamente en los reportes de caja y ventas.',
    },
    { name: 'Egresos corporativos', description: 'Gastos corporativos (OTR, PAP, SER, MAN, etc.)' },
    { name: 'Torneos', description: 'Torneos adultos, equipos, jugadores mayores y cobros' },
    { name: 'Operación', description: 'Operación en cancha (legacy)' },
    { name: 'Pagos', description: 'Registro de pagos (legacy)' },
    { name: 'Dashboard', description: 'Auditoría del dueño — cruce asistencia vs pagos y cuadre de ventas' },
    { name: 'Correos', description: 'Envío de correos electrónicos y notas de pago por email (SMTP)' },
    { name: 'Notas de pago', description: 'Comprobantes de pago/egreso: consulta individual, múltiples y PDF' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'error' },
          message: { type: 'string' },
          errors: { type: 'array', items: { type: 'object' } },
        },
      },
      SuccessResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          message: { type: 'string' },
          results: { type: 'integer' },
          data: {},
        },
      },
      MetodoPago: { type: 'string', enum: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] },
      Rol: { type: 'string', enum: ['ADMIN', 'CONTADOR', 'COORDINADOR', 'ENTRENADOR', 'CAJERO', 'GERENTE_ZONA'] },
      EstatusMatricula: {
        type: 'string',
        enum: ['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA'],
      },
      TipoMiembro: {
        type: 'string',
        enum: ['SOCIO', 'EXTERNO'],
        description: 'Columna S/E de la hoja de registro: socio o externo',
      },
      EstatusInscripcion: {
        type: 'string',
        enum: ['INSCRITO', 'BAJA', 'PERMISO', 'NA'],
        description: 'Columna STATUS: estado de inscripción del alumno (NA = sin dato/no aplica)',
      },
      TipoCompeticion: {
        type: 'string',
        enum: ['LIGA', 'COPA', 'TORNEO'],
        description: 'Clasificación del torneo para reportes de desempeño',
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'admin@filial.com' },
          password: { type: 'string', example: 'Admin123!' },
        },
      },
      MailEstadoResponse: {
        type: 'object',
        properties: {
          configurado: { type: 'boolean' },
          host: { type: 'string', nullable: true },
          port: { type: 'integer', nullable: true },
          secure: { type: 'boolean', nullable: true },
          from: { type: 'string', nullable: true },
          replyTo: { type: 'string', nullable: true },
          requiereAutenticacion: { type: 'boolean' },
        },
      },
      SendEmailRequest: {
        type: 'object',
        required: ['to', 'subject'],
        properties: {
          to: {
            oneOf: [
              { type: 'string', format: 'email' },
              { type: 'array', items: { type: 'string', format: 'email' }, minItems: 1 },
            ],
          },
          cc: {
            oneOf: [
              { type: 'string', format: 'email' },
              { type: 'array', items: { type: 'string', format: 'email' } },
            ],
          },
          subject: { type: 'string', maxLength: 200 },
          text: { type: 'string', maxLength: 10000 },
          html: { type: 'string', maxLength: 50000 },
        },
      },
      SendTestEmailRequest: {
        type: 'object',
        required: ['to'],
        properties: {
          to: { type: 'string', format: 'email' },
        },
      },
      SendNotaPagoEmailRequest: {
        type: 'object',
        required: ['to'],
        properties: {
          to: { type: 'string', format: 'email' },
          cc: {
            oneOf: [
              { type: 'string', format: 'email' },
              { type: 'array', items: { type: 'string', format: 'email' } },
            ],
          },
          mensaje: { type: 'string', maxLength: 2000, description: 'Mensaje opcional en el cuerpo del correo' },
        },
      },
      NotasPagoMultiplesRequest: {
        type: 'object',
        description:
          'Envía al menos uno de: ids, folios o grupoCobroId. Máximo 50 notas. El PDF genera una página por nota.',
        properties: {
          ids: {
            type: 'array',
            items: { type: 'string', format: 'uuid' },
            maxItems: 50,
            description: 'IDs de notas de pago',
          },
          folios: {
            type: 'array',
            items: { type: 'string', example: 'NP-2026-000052' },
            maxItems: 50,
            description: 'Folios de notas (se normalizan a mayúsculas)',
          },
          grupoCobroId: {
            type: 'string',
            format: 'uuid',
            description: 'Incluye todas las notas ligadas a un grupo de cobro (abonos parciales)',
          },
        },
      },
      GenerarClaveRequest: {
        type: 'object',
        properties: {
          longitud: { type: 'integer', minimum: 8, maximum: 64, default: 12 },
          incluirSimbolos: { type: 'boolean', default: true },
        },
      },
      GenerarClaveResponse: {
        type: 'object',
        properties: {
          clave: { type: 'string', example: 'aB3$xK9mP2vL' },
          longitud: { type: 'integer', example: 12 },
          incluirSimbolos: { type: 'boolean', example: true },
        },
      },
      AutorizarClaveCancelacionRequest: {
        type: 'object',
        required: ['clave'],
        properties: {
          clave: {
            type: 'string',
            minLength: 8,
            description: 'Clave generada previamente con POST /admin/claves/generar',
          },
          horasValidez: { type: 'integer', minimum: 1, maximum: 72, default: 8 },
        },
      },
      CancelarPagoRequest: {
        type: 'object',
        required: ['tipo', 'pagoId', 'claveAutorizacion'],
        properties: {
          tipo: { type: 'string', enum: ['ACADEMIA', 'CURSO_VERANO', 'TORNEO', 'EGRESO'] },
          pagoId: {
            type: 'string',
            format: 'uuid',
            description: 'ID del pago o, si tipo=EGRESO, ID del MovimientoFinanciero',
          },
          pagoIds: {
            type: 'array',
            items: { type: 'string', format: 'uuid' },
            description: 'IDs adicionales (egreso/cobro múltiple); se cancelan con una sola clave',
          },
          claveAutorizacion: {
            type: 'string',
            minLength: 8,
            description: 'Clave autorizada por un administrador',
          },
          motivo: { type: 'string', minLength: 3, maxLength: 500 },
        },
      },
      CancelarPagoModuloRequest: {
        type: 'object',
        required: ['claveAutorizacion'],
        properties: {
          claveAutorizacion: {
            type: 'string',
            minLength: 8,
            description: 'Clave autorizada por un administrador',
          },
          motivo: { type: 'string', minLength: 3, maxLength: 500 },
        },
      },
      CancelacionHistorialItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          tipo: { type: 'string', enum: ['ACADEMIA', 'CURSO_VERANO', 'TORNEO'] },
          pagoId: { type: 'string', format: 'uuid' },
          movimientoId: { type: 'string', format: 'uuid', nullable: true },
          notaPagoId: { type: 'string', format: 'uuid', nullable: true },
          monto: { type: 'number' },
          montoDescuento: { type: 'number' },
          motivo: { type: 'string', nullable: true },
          canceladoPor: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string' },
              email: { type: 'string' },
              rol: { type: 'string' },
            },
          },
          autorizadoPor: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string' },
              email: { type: 'string' },
              rol: { type: 'string' },
            },
          },
          canceladoAt: { type: 'string', format: 'date-time' },
        },
      },
      MiPerfilResponse: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          nombre: { type: 'string' },
          rol: { $ref: '#/components/schemas/Rol' },
          sedeId: { type: 'string', format: 'uuid', nullable: true },
          sede: {
            type: 'object',
            nullable: true,
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string' },
            },
          },
          activo: { type: 'boolean' },
          permisosPersonalizados: { type: 'boolean' },
          permisos: { type: 'array', items: { type: 'string' } },
          permisosPorDefectoRol: { type: 'array', items: { type: 'string' } },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      UpdateMiPasswordRequest: {
        type: 'object',
        required: ['passwordActual', 'passwordNuevo', 'passwordNuevoConfirmacion'],
        properties: {
          passwordActual: { type: 'string', example: 'Admin123!' },
          passwordNuevo: { type: 'string', minLength: 8, example: 'NuevaClave456!' },
          passwordNuevoConfirmacion: { type: 'string', minLength: 8, example: 'NuevaClave456!' },
        },
      },
      CreateUsuarioAdminRequest: {
        type: 'object',
        required: ['email', 'nombre', 'password', 'rol'],
        properties: {
          email: { type: 'string', format: 'email' },
          nombre: { type: 'string' },
          password: { type: 'string', minLength: 8 },
          rol: { $ref: '#/components/schemas/Rol' },
          sedeId: { type: 'string', description: 'Obligatorio si rol es COORDINADOR, ENTRENADOR o CAJERO' },
        },
      },
      PermisoCatalogoItem: {
        type: 'object',
        properties: {
          codigo: { type: 'string', example: 'alumnos.ver' },
          modulo: { type: 'string', example: 'Académico' },
          descripcion: { type: 'string', example: 'Ver listado y detalle de alumnos' },
        },
      },
      UsuarioAdminItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          nombre: { type: 'string' },
          rol: { $ref: '#/components/schemas/Rol' },
          sedeId: { type: 'string', format: 'uuid', nullable: true },
          activo: { type: 'boolean' },
          permisosPersonalizados: { type: 'boolean' },
          permisos: { type: 'array', items: { type: 'string' } },
          permisosPorDefectoRol: { type: 'array', items: { type: 'string' } },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      UpdateUsuarioAdminRequest: {
        type: 'object',
        properties: {
          nombre: { type: 'string' },
          rol: { $ref: '#/components/schemas/Rol' },
          sedeId: { type: 'string', format: 'uuid', nullable: true },
          activo: { type: 'boolean' },
        },
      },
      UpdatePermisosUsuarioRequest: {
        type: 'object',
        required: ['usarPermisosRol'],
        properties: {
          usarPermisosRol: {
            type: 'boolean',
            description: 'true = restaurar permisos por defecto del rol',
          },
          permisos: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista completa de permisos cuando usarPermisosRol es false',
          },
        },
      },
      CreateSedeRequest: {
        type: 'object',
        required: ['nombre'],
        properties: {
          nombre: { type: 'string', example: 'Sede CDMX' },
          direccion: { type: 'string' },
          activo: { type: 'boolean', default: true },
        },
      },
      UpdateSedeRequest: {
        type: 'object',
        properties: {
          nombre: { type: 'string' },
          direccion: { type: 'string' },
          activo: { type: 'boolean' },
        },
      },
      SetActivoRequest: {
        type: 'object',
        required: ['activo'],
        properties: {
          activo: { type: 'boolean', example: true, description: 'true = activar, false = inactivar' },
        },
      },
      SetAlumnoActivoRequest: { $ref: '#/components/schemas/SetActivoRequest' },
      CreateGrupoRequest: {
        type: 'object',
        required: ['nombre', 'sedeId'],
        properties: {
          nombre: { type: 'string', example: 'Sub-12 Vespertino' },
          sedeId: { type: 'string', example: 'sede-cdmx' },
          activo: { type: 'boolean', default: true },
        },
      },
      UpdateGrupoRequest: {
        type: 'object',
        properties: {
          nombre: { type: 'string' },
          sedeId: { type: 'string' },
          activo: { type: 'boolean' },
        },
      },
      CreateJugadorRequest: {
        type: 'object',
        required: ['nombre', 'apellido', 'grupoId', 'padreTutor', 'telefono'],
        properties: {
          numero: {
            type: 'integer',
            example: 82,
            description:
              'Número de lista: único dentro de la sede, no entre sedes',
          },
          nombre: { type: 'string' },
          apellido: { type: 'string' },
          fechaNac: { type: 'string', format: 'date', example: '2012-03-15' },
          tipoMiembro: { $ref: '#/components/schemas/TipoMiembro' },
          padreTutor: { type: 'string', example: 'Yuvul Kielmanowicz' },
          padreTutorEmail: { type: 'string', format: 'email', example: 'padre@example.com' },
          padreTutor2: { type: 'string', example: 'Ana López' },
          padreTutor2Telefono: { type: 'string', example: '55 1234 5678' },
          padreTutor2Email: { type: 'string', format: 'email', example: 'madre@example.com' },
          telefono: {
            type: 'string',
            example: '55 7670 9269',
            description: 'Teléfono del padre o tutor 1',
          },
          clasificacionEP: { type: 'string', example: 'E', description: 'Columna E/P de la hoja de registro' },
          fotoUrl: { type: 'string', example: '/uploads/alumnos/uuid.png', description: 'URL o ruta de la foto' },
          grupoId: { type: 'string', example: 'grupo-gdl-sub12' },
          estatusPago: { $ref: '#/components/schemas/EstatusMatricula' },
          estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
        },
      },
      UpdateJugadorRequest: {
        type: 'object',
        properties: {
          numero: { type: 'integer' },
          nombre: { type: 'string' },
          apellido: { type: 'string' },
          fechaNac: { type: 'string', format: 'date' },
          tipoMiembro: { $ref: '#/components/schemas/TipoMiembro' },
          padreTutor: { type: 'string' },
          padreTutorEmail: { type: 'string', format: 'email' },
          padreTutor2: { type: 'string' },
          padreTutor2Telefono: { type: 'string' },
          padreTutor2Email: { type: 'string', format: 'email' },
          telefono: { type: 'string', description: 'Teléfono del padre o tutor 1' },
          clasificacionEP: { type: 'string' },
          fotoUrl: { type: 'string' },
          grupoId: { type: 'string' },
          estatusPago: { $ref: '#/components/schemas/EstatusMatricula' },
          estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
        },
      },
      JugadorConFoto: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          numero: { type: 'integer' },
          numeroCliente: {
            type: 'string',
            example: '48291037',
            description: 'Número de cliente único generado automáticamente al alta (solo lectura)',
          },
          numeroUsuario: {
            type: 'integer',
            example: 42,
            description:
              'Número de usuario de la sede. Se asigna solo al crear el jugador y no se reutiliza.',
          },
          nombre: { type: 'string' },
          apellido: { type: 'string' },
          tipoMiembro: { allOf: [{ $ref: '#/components/schemas/TipoMiembro' }] },
          padreTutor: { type: 'string' },
          padreTutorEmail: { type: 'string', format: 'email' },
          padreTutor2: { type: 'string' },
          padreTutor2Telefono: { type: 'string' },
          padreTutor2Email: { type: 'string', format: 'email' },
          telefono: { type: 'string', description: 'Teléfono del padre o tutor 1' },
          clasificacionEP: { type: 'string' },
          fotoUrl: {
            type: 'string',
            example: '/uploads/alumnos/uuid.jpg',
            description: 'URL pública de la foto (prefijar con el host del API). Campos vacíos/null se omiten en la respuesta.',
          },
          esPrueba: { type: 'boolean', example: false, description: 'Jugador de clase muestra (prueba)' },
          activo: { type: 'boolean', example: true, description: 'Si el jugador está activo' },
          fechaActivacion: {
            type: 'string',
            format: 'date-time',
            description: 'Fecha de la última activación',
          },
          fechaDesactivacion: {
            type: 'string',
            format: 'date-time',
            description: 'Fecha de la última desactivación',
          },
          estatusPago: { $ref: '#/components/schemas/EstatusMatricula' },
          estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
        },
      },
      CreateAlumnoRequest: { $ref: '#/components/schemas/CreateJugadorRequest' },
      UpdateAlumnoRequest: { $ref: '#/components/schemas/UpdateJugadorRequest' },
      DeudorAcademiaItem: {
        type: 'object',
        properties: {
          alumnoId: { type: 'string', format: 'uuid' },
          nombre: { type: 'string', example: 'Diego' },
          apellido: { type: 'string', example: 'Hernández' },
          nombreCompleto: { type: 'string', example: 'Diego Hernández' },
          telefono: { type: 'string', nullable: true },
          activo: { type: 'boolean', example: true, description: 'False si el alumno está inactivo o de baja' },
          estatusPago: { $ref: '#/components/schemas/EstatusMatricula' },
          grupo: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string', example: 'Sub-12 Matutino' },
              sedeId: { type: 'string', format: 'uuid' },
            },
          },
          tarifaMensual: { type: 'number', example: 800 },
          totalAdeudoPendiente: { type: 'number', example: 1600 },
          totalMesesConAdeudo: { type: 'integer', example: 2 },
          mesesAdeudo: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                mes: { type: 'string', example: '2026-05' },
                mesLabel: { type: 'string', example: 'Mayo 2026' },
                montoExigible: { type: 'number', example: 800 },
              },
            },
          },
        },
      },
      DeudoresAcademiaResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          results: { type: 'integer', example: 5 },
          data: {
            type: 'object',
            properties: {
              mesDesde: { type: 'string', example: '2026-01' },
              mesHasta: { type: 'string', example: '2026-06' },
              meses: { type: 'integer', example: 6 },
              sedeId: { type: 'string', format: 'uuid', nullable: true },
              grupoId: { type: 'string', format: 'uuid', nullable: true },
              totalDeudores: { type: 'integer', example: 5 },
              totalAdeudoPendiente: { type: 'number', example: 7200 },
              deudores: {
                type: 'array',
                items: { $ref: '#/components/schemas/DeudorAcademiaItem' },
              },
            },
          },
        },
      },
      UpdateEquipoTorneoRequest: {
        type: 'object',
        properties: {
          torneoId: { type: 'string', format: 'uuid', description: 'Mover el equipo a otro torneo' },
          nombre: { type: 'string', example: 'Tiburones FC' },
          representanteNombre: { type: 'string', example: 'Juan Pérez' },
          representanteTelefono: { type: 'string', example: '9991234567' },
          representanteEmail: { type: 'string', format: 'email' },
          montoTotalPactado: { type: 'number', example: 5000 },
          campeon: { type: 'boolean', example: true },
          posicionFinal: { type: 'integer', nullable: true, example: 1, description: '1 = campeón' },
          activo: { type: 'boolean' },
        },
      },
      ResultadoEquipoTorneoRequest: {
        type: 'object',
        description: 'Registra campeón/posición y opcionalmente sincroniza un logro en la temporada activa.',
        properties: {
          campeon: { type: 'boolean', example: true },
          posicionFinal: { type: 'integer', nullable: true, example: 1 },
          temporadaId: { type: 'string', format: 'uuid' },
          entrenadorId: { type: 'string', format: 'uuid', description: 'Opcional; se infiere del grupo mayoritario de alumnos' },
          grupoId: { type: 'string', format: 'uuid' },
          sincronizarLogro: { type: 'boolean', default: true },
        },
      },
      AsignarJugadorEquipoRequest: {
        type: 'object',
        description: 'Use jugadorMayorId para un jugador existente, o nombre y apellido para crear uno nuevo.',
        properties: {
          jugadorMayorId: { type: 'string', format: 'uuid', description: 'Jugador existente' },
          nombre: { type: 'string', example: 'Carlos' },
          apellido: { type: 'string', example: 'Gómez' },
          telefono: { type: 'string', example: '9990001122' },
          email: { type: 'string', format: 'email' },
          numeroCamiseta: { type: 'integer', example: 10 },
        },
      },
      UpdateJugadorEquipoRequest: {
        type: 'object',
        properties: {
          numeroCamiseta: { type: 'integer', nullable: true, example: 7 },
          activo: { type: 'boolean' },
          nombre: { type: 'string', example: 'Carlos' },
          apellido: { type: 'string', example: 'Gómez' },
          telefono: { type: 'string', nullable: true },
          email: { type: 'string', format: 'email', nullable: true },
        },
      },
      DeudorTorneoItem: {
        type: 'object',
        properties: {
          equipoId: { type: 'string', format: 'uuid' },
          nombreEquipo: { type: 'string', example: 'Tiburones FC' },
          representanteNombre: { type: 'string', example: 'Juan Pérez' },
          representanteTelefono: { type: 'string', nullable: true },
          torneo: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string', example: 'Liga Apertura' },
              tipoPago: { type: 'string', enum: ['SEMANAL', 'TORNEO_COMPLETO'] },
            },
          },
          montoExigible: { type: 'number', example: 3000 },
          montoPagado: { type: 'number', example: 1000 },
          montoAdeudado: { type: 'number', example: 2000 },
        },
      },
      DeudoresTorneoResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          results: { type: 'integer', example: 3 },
          data: {
            type: 'object',
            properties: {
              mesDesde: { type: 'string', example: '2026-01' },
              mesHasta: { type: 'string', example: '2026-06' },
              meses: { type: 'integer', example: 6 },
              torneoId: { type: 'string', format: 'uuid', nullable: true },
              equipoId: { type: 'string', format: 'uuid', nullable: true },
              totalDeudores: { type: 'integer', example: 3 },
              totalAdeudoPendiente: { type: 'number', example: 5000 },
              deudores: {
                type: 'array',
                items: { $ref: '#/components/schemas/DeudorTorneoItem' },
              },
            },
          },
        },
      },
      AsignarAlumnoEquipoRequest: {
        type: 'object',
        required: ['alumnoId'],
        properties: {
          alumnoId: { type: 'string', format: 'uuid', description: 'Alumno de academia existente' },
          numeroCamiseta: { type: 'integer', example: 10 },
        },
      },
      UpdateAlumnoEquipoRequest: {
        type: 'object',
        properties: {
          numeroCamiseta: { type: 'integer', nullable: true, example: 7 },
          activo: { type: 'boolean' },
        },
      },
      JugadorAsistenciaListaItem: {
        type: 'object',
        properties: {
          jugadorId: { type: 'string', format: 'uuid' },
          nombre: { type: 'string', example: 'Diego Hernández' },
          fotoUrl: { type: 'string', nullable: true, example: '/uploads/alumnos/uuid.jpg' },
          estatusPago: { $ref: '#/components/schemas/EstatusMatricula' },
          estado: {
            type: 'string',
            nullable: true,
            enum: ['presente', 'falta'],
            description: 'null si aún no se ha registrado asistencia ese día',
          },
        },
      },
      JugadorAsistenciaItem: {
        type: 'object',
        required: ['jugadorId', 'estado'],
        properties: {
          jugadorId: { type: 'string', example: 'jug-1' },
          estado: { type: 'string', enum: ['presente', 'falta'] },
        },
      },
      PostAsistenciaRequest: {
        type: 'object',
        required: ['grupoId', 'fecha', 'jugadores'],
        properties: {
          grupoId: { type: 'string', example: 'grupo-cdmx-sub10' },
          fecha: { type: 'string', format: 'date', example: '2026-05-30' },
          creadoPor: { type: 'string', example: 'Entrenador Joaquín Díaz' },
          bloqueado: { type: 'boolean', example: true },
          jugadores: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/components/schemas/JugadorAsistenciaItem' },
          },
        },
      },
      UpdateRegistroAsistenciaRequest: {
        type: 'object',
        required: ['asistio'],
        properties: { asistio: { type: 'boolean' } },
      },
      UpdateBloqueoAsistenciaRequest: {
        type: 'object',
        required: ['bloqueado'],
        properties: {
          bloqueado: {
            type: 'boolean',
            description: 'false = desbloquear para editar; true = bloquear/guardar',
          },
        },
      },
      VentanaEdicionAsistencia: {
        type: 'object',
        properties: {
          enHorarioEntrenamiento: { type: 'boolean' },
          editable: { type: 'boolean', description: 'Puede editar registros (en horario y desbloqueado)' },
          puedeDesbloquear: { type: 'boolean' },
          usaHorarioGrupo: { type: 'boolean' },
          mismoDia: { type: 'boolean', description: 'La fecha del pase coincide con hoy (zona CDMX)' },
          fechaClase: { type: 'string', example: '2026-07-10' },
          fechaHoy: { type: 'string', example: '2026-07-10' },
          horaActual: { type: 'string', example: '18:35', description: 'Hora actual en America/Mexico_City' },
          motivo: {
            type: 'string',
            enum: ['ok', 'otro_dia', 'sin_horario', 'fuera_de_horario', 'bloqueada'],
          },
          horarioDelDia: {
            type: 'object',
            nullable: true,
            properties: {
              horaInicio: { type: 'string', example: '18:00' },
              horaFin: { type: 'string', example: '20:00' },
            },
          },
        },
      },
      HorarioEntrenamientoSlot: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          sedeId: { type: 'string', format: 'uuid', nullable: true },
          grupoId: { type: 'string', format: 'uuid', nullable: true },
          diaSemana: {
            type: 'string',
            enum: ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'],
          },
          horaInicio: { type: 'string', example: '18:00' },
          horaFin: { type: 'string', example: '20:00' },
          activo: { type: 'boolean' },
        },
      },
      ActualizarHorariosEntrenamientoRequest: {
        type: 'object',
        required: ['horarios'],
        properties: {
          horarios: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['diaSemana', 'horaInicio', 'horaFin'],
              properties: {
                diaSemana: {
                  type: 'string',
                  enum: ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO', 'DOMINGO'],
                },
                horaInicio: { type: 'string', example: '18:00' },
                horaFin: { type: 'string', example: '20:00' },
              },
            },
          },
        },
      },
      PostChequeoAsistenciaRequest: {
        type: 'object',
        required: ['grupoId', 'fecha', 'jugadores'],
        properties: {
          grupoId: { type: 'string' },
          fecha: { type: 'string', format: 'date' },
          bloqueado: { type: 'boolean', default: true },
          jugadores: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/components/schemas/JugadorAsistenciaItem' },
          },
        },
      },
      ComparacionAsistenciaItem: {
        type: 'object',
        properties: {
          jugadorId: { type: 'string' },
          nombre: { type: 'string' },
          fotoUrl: { type: 'string', nullable: true },
          estadoPaseLista: { type: 'string', nullable: true },
          estadoChequeo: { type: 'string', nullable: true },
          coincide: { type: 'boolean' },
        },
      },
      ComparacionAsistenciaResponse: {
        type: 'object',
        properties: {
          totalJugadores: { type: 'integer' },
          coincidencias: { type: 'integer' },
          tieneDiferencias: { type: 'boolean' },
          diferencias: {
            type: 'array',
            items: { $ref: '#/components/schemas/ComparacionAsistenciaItem' },
          },
        },
      },
      TipoMovimiento: { type: 'string', enum: [...TIPOS_MOVIMIENTO] },
      CategoriaIngreso: { type: 'string', enum: [...CATEGORIAS_INGRESO] },
      CategoriaEgreso: { type: 'string', enum: [...CATEGORIAS_EGRESO] },
      ClaveIngresoItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          clave: { type: 'string', example: 'ACA' },
          categoria: { $ref: '#/components/schemas/CategoriaIngreso' },
          descripcion: { type: 'string', example: 'Mensualidad' },
          activo: { type: 'boolean', example: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateClaveIngresoRequest: {
        type: 'object',
        required: ['clave', 'categoria', 'descripcion'],
        properties: {
          clave: { type: 'string', example: 'ACA' },
          categoria: { $ref: '#/components/schemas/CategoriaIngreso' },
          descripcion: { type: 'string', example: 'Mensualidad' },
          activo: { type: 'boolean', default: true },
        },
      },
      UpdateClaveIngresoRequest: {
        type: 'object',
        properties: {
          clave: { type: 'string' },
          categoria: { $ref: '#/components/schemas/CategoriaIngreso' },
          descripcion: { type: 'string' },
          activo: { type: 'boolean' },
        },
      },
      MontoClaveIngresoItem: {
        type: 'object',
        properties: {
          claveIngreso: { $ref: '#/components/schemas/ClaveIngresoItem' },
          monto: { type: 'number', nullable: true, example: 850 },
          configuradoPor: { type: 'string', format: 'uuid', nullable: true },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      MontosClaveIngresoResponse: {
        type: 'object',
        properties: {
          sedeId: { type: 'string', format: 'uuid' },
          montos: {
            type: 'array',
            items: { $ref: '#/components/schemas/MontoClaveIngresoItem' },
          },
        },
      },
      UpsertMontosClaveIngresoRequest: {
        type: 'object',
        required: ['montos'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio para ADMIN. El coordinador usa su sede asignada.',
          },
          montos: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['claveIngresoId', 'monto'],
              properties: {
                claveIngresoId: { type: 'string', format: 'uuid' },
                monto: { type: 'number', minimum: 0, example: 850 },
              },
            },
          },
        },
      },
      TipoDescuentoItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          codigo: { type: 'string', example: 'HER' },
          descripcion: { type: 'string', example: 'Descuento hermanos' },
          activo: { type: 'boolean', example: true },
          modoDescuento: {
            type: 'string',
            enum: ['MONTO', 'PORCENTAJE'],
            nullable: true,
            example: 'MONTO',
            description: 'Presente cuando se resuelve sede (query sedeId o sede del usuario)',
          },
          monto: {
            type: 'number',
            nullable: true,
            example: 150,
            description: 'Monto predefinido de la sede; null si no está configurado',
          },
          sedeId: {
            type: 'string',
            format: 'uuid',
            nullable: true,
            description: 'Sede usada para resolver el monto predefinido',
          },
        },
      },
      MontoDescuentoItem: {
        type: 'object',
        properties: {
          tipoDescuento: { $ref: '#/components/schemas/TipoDescuentoItem' },
          modoDescuento: {
            type: 'string',
            enum: ['MONTO', 'PORCENTAJE'],
            nullable: true,
            example: 'MONTO',
            description: 'MONTO = valor fijo en pesos; PORCENTAJE = % sobre el cargo',
          },
          monto: {
            type: 'number',
            nullable: true,
            example: 150,
            description: 'Valor fijo ($) o porcentaje (0–100) según modoDescuento',
          },
          configuradoPor: { type: 'string', format: 'uuid', nullable: true },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      MontosDescuentoResponse: {
        type: 'object',
        properties: {
          sedeId: { type: 'string', format: 'uuid' },
          montos: {
            type: 'array',
            items: { $ref: '#/components/schemas/MontoDescuentoItem' },
          },
        },
      },
      UpsertMontosDescuentoRequest: {
        type: 'object',
        required: ['montos'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio para ADMIN/CONTADOR. El coordinador usa su sede asignada.',
          },
          montos: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['tipoDescuentoId', 'monto'],
              properties: {
                tipoDescuentoId: { type: 'string', format: 'uuid' },
                modoDescuento: {
                  type: 'string',
                  enum: ['MONTO', 'PORCENTAJE'],
                  default: 'MONTO',
                },
                monto: {
                  type: 'number',
                  minimum: 0,
                  example: 150,
                  description: 'Monto fijo o porcentaje (máx. 100 si modoDescuento es PORCENTAJE)',
                },
              },
            },
          },
        },
      },
      MontoDescuentoTorneoItem: {
        type: 'object',
        properties: {
          claveIngreso: { $ref: '#/components/schemas/ClaveIngresoItem' },
          modoDescuento: {
            type: 'string',
            enum: ['MONTO', 'PORCENTAJE'],
            nullable: true,
            example: 'MONTO',
            description: 'MONTO = valor fijo en pesos; PORCENTAJE = % sobre el cargo',
          },
          monto: {
            type: 'number',
            nullable: true,
            example: 500,
            description: 'Valor fijo ($) o porcentaje (0–100) según modoDescuento',
          },
          configuradoPor: { type: 'string', format: 'uuid', nullable: true },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      MontosDescuentoTorneoResponse: {
        type: 'object',
        properties: {
          sedeId: { type: 'string', format: 'uuid' },
          montos: {
            type: 'array',
            items: { $ref: '#/components/schemas/MontoDescuentoTorneoItem' },
          },
        },
      },
      UpsertMontosDescuentoTorneoRequest: {
        type: 'object',
        required: ['montos'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio para ADMIN/CONTADOR/GERENTE_ZONA. El coordinador usa su sede asignada.',
          },
          montos: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['claveIngresoId', 'monto'],
              properties: {
                claveIngresoId: { type: 'string', format: 'uuid' },
                modoDescuento: {
                  type: 'string',
                  enum: ['MONTO', 'PORCENTAJE'],
                  default: 'MONTO',
                },
                monto: {
                  type: 'number',
                  minimum: 0,
                  example: 500,
                  description: 'Monto fijo o porcentaje (máx. 100 si modoDescuento es PORCENTAJE)',
                },
              },
            },
          },
        },
      },
      CreateTipoDescuentoRequest: {
        type: 'object',
        required: ['codigo', 'descripcion'],
        properties: {
          codigo: { type: 'string', maxLength: 10, example: 'BECA', description: 'Se guarda en mayúsculas' },
          descripcion: { type: 'string', maxLength: 255, example: 'Beca deportiva' },
        },
      },
      UpdateTipoDescuentoRequest: {
        type: 'object',
        minProperties: 1,
        description: 'Envía al menos un campo. Eliminar usa baja lógica (activo=false).',
        properties: {
          codigo: { type: 'string', maxLength: 10, example: 'BECA' },
          descripcion: { type: 'string', maxLength: 255, example: 'Beca deportiva' },
          activo: { type: 'boolean', example: true },
        },
      },
      CreateClaveDescuentoTorneoRequest: {
        type: 'object',
        required: ['clave', 'descripcion', 'categoria'],
        properties: {
          clave: { type: 'string', maxLength: 10, example: 'TIN', description: 'Se guarda en mayúsculas' },
          descripcion: { type: 'string', maxLength: 255, example: 'Torneo interno' },
          categoria: { type: 'string', example: 'TORNEO', description: 'Debe corresponder a un torneo' },
        },
      },
      UpdateClaveDescuentoTorneoRequest: {
        type: 'object',
        minProperties: 1,
        description: 'Envía al menos un campo. Eliminar usa baja lógica (activo=false).',
        properties: {
          clave: { type: 'string', maxLength: 10, example: 'TIN' },
          descripcion: { type: 'string', maxLength: 255, example: 'Torneo interno' },
          categoria: { type: 'string', example: 'TORNEO' },
          activo: { type: 'boolean', example: true },
        },
      },
      CreatePagoTorneoEquipoRequest: {
        type: 'object',
        required: ['monto', 'fecha'],
        properties: {
          monto: { type: 'number', minimum: 0.01, example: 1500, description: 'Monto pagado (neto)' },
          fecha: { type: 'string', format: 'date', example: '2026-06-21' },
          metodoPago: { type: 'string', enum: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], default: 'EFECTIVO' },
          concepto: { type: 'string', example: 'Inscripción torneo' },
          montoDescuento: { type: 'number', minimum: 0, example: 200, description: 'Descuento aplicado; cubre adeudo y genera movimiento DESCUENTO' },
          motivoDescuento: { type: 'string', example: 'Beca equipo' },
        },
      },
      CreateIngresoTorneoRequest: {
        type: 'object',
        required: ['monto', 'fecha', 'clave'],
        properties: {
          monto: { type: 'number', minimum: 0.01, example: 800 },
          fecha: { type: 'string', format: 'date', example: '2026-06-30' },
          clave: {
            type: 'string',
            maxLength: 10,
            example: 'UNI',
            description: 'Clave de ingreso del catálogo (p. ej. UNI uniformes, REG registros, SAN sanciones, INT). Debe existir y estar activa.',
          },
          concepto: { type: 'string', example: 'Uniformes equipo Sub-15' },
          nombre: { type: 'string', example: 'Juan Pérez (representante)', description: 'Pagador; por defecto el representante del equipo' },
          metodoPago: { type: 'string', enum: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], default: 'EFECTIVO' },
        },
      },
      CursoVerano: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          nombre: { type: 'string', example: 'Curso de verano 2026' },
          sedeId: { type: 'string', format: 'uuid' },
          sedeNombre: { type: 'string', example: 'Canek' },
          precioSemanal: {
            type: 'number',
            example: 1200,
            description: 'Precio por semana de asistencia',
          },
          precioInscripcion: {
            type: 'number',
            example: 500,
            description: 'Precio único de inscripción al curso',
          },
          precioDiario: {
            type: 'number',
            example: 350,
            description: 'Precio por día (mayor que la tarifa semanal proporcional)',
          },
          fechaInicio: { type: 'string', format: 'date', nullable: true },
          fechaFin: { type: 'string', format: 'date', nullable: true },
          inscritos: { type: 'integer', example: 24 },
          inscritosSemanal: { type: 'integer', example: 18, nullable: true },
          inscritosDiario: { type: 'integer', example: 6, nullable: true },
          activo: { type: 'boolean', example: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateCursoVeranoRequest: {
        type: 'object',
        required: ['nombre'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio para roles multi-sede; ignorado para roles con sede fija.',
          },
          nombre: { type: 'string', maxLength: 120, example: 'Curso de verano 2026' },
          precioSemanal: { type: 'number', minimum: 0, default: 0, example: 1200 },
          precioInscripcion: { type: 'number', minimum: 0, default: 0, example: 500 },
          precioDiario: { type: 'number', minimum: 0, default: 0, example: 350 },
          fechaInicio: { type: 'string', format: 'date', example: '2026-07-01' },
          fechaFin: { type: 'string', format: 'date', example: '2026-07-31' },
        },
      },
      UpdateCursoVeranoRequest: {
        type: 'object',
        properties: {
          nombre: { type: 'string', maxLength: 120 },
          precioSemanal: { type: 'number', minimum: 0 },
          precioDiario: { type: 'number', minimum: 0 },
          fechaInicio: { type: 'string', format: 'date' },
          fechaFin: { type: 'string', format: 'date' },
          activo: { type: 'boolean' },
        },
      },
      InscripcionCursoVerano: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          cursoVeranoId: { type: 'string', format: 'uuid' },
          alumnoId: { type: 'string', format: 'uuid', nullable: true },
          esAlumnoAcademia: { type: 'boolean', example: false },
          numero: { type: 'integer', nullable: true, description: 'No. de lista (mismo concepto que Alumno)' },
          numeroCliente: { type: 'string', example: '48392017', description: 'Número de cliente único' },
          nombre: { type: 'string', example: 'Diego' },
          apellido: { type: 'string', example: 'Martínez' },
          fechaNac: { type: 'string', format: 'date', nullable: true },
          tipoMiembro: { type: 'string', enum: ['SOCIO', 'EXTERNO'], nullable: true },
          padreTutor: { type: 'string', nullable: true },
          padreTutorEmail: { type: 'string', format: 'email', nullable: true },
          padreTutor2: { type: 'string', nullable: true },
          padreTutor2Telefono: { type: 'string', nullable: true },
          padreTutor2Email: { type: 'string', format: 'email', nullable: true },
          telefono: {
            type: 'string',
            nullable: true,
            description: 'Teléfono del padre o tutor 1',
          },
          clasificacionEP: { type: 'string', nullable: true },
          fotoUrl: { type: 'string', nullable: true },
          esPrueba: { type: 'boolean', example: false },
          modalidadAsistencia: {
            type: 'string',
            enum: ['SEMANAL', 'DIARIO'],
            example: 'SEMANAL',
            description: 'Modalidad de asistencia y cobro del inscrito',
          },
          modalidadLabel: { type: 'string', example: 'Por semana' },
          precioReferencia: {
            type: 'number',
            nullable: true,
            example: 1200,
            description: 'Precio configurado según la modalidad del inscrito',
          },
          estatusPago: {
            type: 'string',
            enum: ['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA'],
          },
          estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
          kitBienvenidaEntregado: {
            type: 'boolean',
            example: false,
            description: 'Si ya recibió el kit de bienvenida del curso',
          },
          kitBienvenidaLabel: {
            type: 'string',
            enum: ['Entregado', 'Pendiente'],
            example: 'Pendiente',
          },
          activo: { type: 'boolean', example: true },
          fechaActivacion: { type: 'string', format: 'date-time', nullable: true },
          fechaDesactivacion: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateInscripcionCursoRequest: {
        type: 'object',
        description:
          'Indica alumnoId (alumno de academia) o bien nombre y apellido (participante externo). El perfil coincide con Alumno (sin grupoId).',
        properties: {
          alumnoId: { type: 'string', format: 'uuid', description: 'Alumno de academia a inscribir.' },
          nombre: { type: 'string', maxLength: 120 },
          apellido: { type: 'string', maxLength: 120 },
          numero: { type: 'integer', minimum: 1 },
          fechaNac: { type: 'string', format: 'date' },
          tipoMiembro: { type: 'string', enum: ['SOCIO', 'EXTERNO'] },
          padreTutor: { type: 'string' },
          padreTutorEmail: { type: 'string', format: 'email' },
          padreTutor2: { type: 'string' },
          padreTutor2Telefono: { type: 'string' },
          padreTutor2Email: { type: 'string', format: 'email' },
          telefono: { type: 'string', description: 'Teléfono del padre o tutor 1' },
          clasificacionEP: { type: 'string' },
          fotoUrl: { type: 'string' },
          esPrueba: { type: 'boolean' },
          estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
          modalidadAsistencia: {
            type: 'string',
            enum: ['SEMANAL', 'DIARIO'],
            default: 'SEMANAL',
            description: 'SEMANAL = pago por semana; DIARIO = pago por día (tarifa mayor)',
          },
        },
      },
      CopiarAlumnosCursoRequest: {
        type: 'object',
        description:
          'Copia alumnos de academia de la misma sede al curso. Usa `alumnos[]` para selección individual con modalidad por niño, o `alumnoIds` / `grupoId` en bloque. Copia el perfil completo del alumno.',
        properties: {
          alumnos: {
            type: 'array',
            items: {
              type: 'object',
              required: ['alumnoId'],
              properties: {
                alumnoId: { type: 'string', format: 'uuid' },
                modalidadAsistencia: { type: 'string', enum: ['SEMANAL', 'DIARIO'] },
              },
            },
            description: 'Selección individual desde búsqueda (GET .../alumnos-academia/buscar).',
          },
          alumnoIds: {
            type: 'array',
            items: { type: 'string', format: 'uuid' },
            description: 'Lista de alumnos a copiar.',
          },
          grupoId: {
            type: 'string',
            format: 'uuid',
            description: 'Copia todos los alumnos del grupo indicado.',
          },
          modalidadAsistencia: {
            type: 'string',
            enum: ['SEMANAL', 'DIARIO'],
            default: 'SEMANAL',
          },
        },
      },
      UpdateInscripcionCursoRequest: {
        type: 'object',
        properties: {
          nombre: { type: 'string', maxLength: 120 },
          apellido: { type: 'string', maxLength: 120 },
          numero: { type: 'integer', minimum: 1 },
          fechaNac: { type: 'string', format: 'date' },
          tipoMiembro: { type: 'string', enum: ['SOCIO', 'EXTERNO'] },
          padreTutor: { type: 'string' },
          padreTutorEmail: { type: 'string', format: 'email' },
          padreTutor2: { type: 'string' },
          padreTutor2Telefono: { type: 'string' },
          padreTutor2Email: { type: 'string', format: 'email' },
          telefono: { type: 'string', description: 'Teléfono del padre o tutor 1' },
          clasificacionEP: { type: 'string' },
          fotoUrl: { type: 'string' },
          esPrueba: { type: 'boolean' },
          estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
          modalidadAsistencia: { type: 'string', enum: ['SEMANAL', 'DIARIO'] },
          estatusPago: {
            type: 'string',
            enum: ['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA'],
          },
          kitBienvenidaEntregado: {
            type: 'boolean',
            description: 'Marcar si ya recibió el kit de bienvenida',
          },
          activo: { type: 'boolean' },
        },
      },
      CreateIngresoCursoRequest: {
        type: 'object',
        required: ['fecha'],
        properties: {
          monto: {
            type: 'number',
            minimum: 0.01,
            example: 350,
            description: 'Opcional si se envía inscripcionId (usa precio según modalidad)',
          },
          fecha: { type: 'string', format: 'date', example: '2026-07-05' },
          inscripcionId: {
            type: 'string',
            format: 'uuid',
            description: 'Inscrito; si no se envía monto, aplica precioSemanal o precioDiario según modalidad',
          },
          clave: {
            type: 'string',
            maxLength: 10,
            default: 'CUV',
            description: 'Clave de ingreso del catálogo. Por defecto CUV (curso de verano).',
          },
          concepto: { type: 'string', example: 'Inscripción curso de verano' },
          nombre: { type: 'string', description: 'Pagador.' },
          metodoPago: { type: 'string', enum: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], default: 'EFECTIVO' },
        },
      },
      CreateGastoCursoRequest: {
        type: 'object',
        required: ['monto', 'fecha', 'clave'],
        properties: {
          monto: { type: 'number', minimum: 0.01, example: 500 },
          fecha: { type: 'string', format: 'date', example: '2026-07-05' },
          clave: {
            type: 'string',
            maxLength: 10,
            description: 'Clave de egreso del catálogo (debe existir y estar activa).',
          },
          concepto: { type: 'string', example: 'Material curso de verano' },
          nombre: { type: 'string', description: 'Beneficiario / proveedor.' },
          metodoPago: { type: 'string', enum: ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], default: 'EFECTIVO' },
        },
      },
      ModalidadAsistenciaVerano: {
        type: 'string',
        enum: ['SEMANAL', 'DIARIO'],
        description: 'SEMANAL = cuota por semana (`precioSemanal`); DIARIO = cuota por día (`precioDiario`, tarifa mayor)',
      },
      CursoVeranoDetailResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: { $ref: '#/components/schemas/CursoVerano' },
        },
      },
      TipoTorneoCatalogoItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          codigo: { type: 'string', example: 'LIG-COM' },
          descripcion: { type: 'string', example: 'Liga inscripción completa' },
          categoria: {
            type: 'string',
            enum: ['TORNEO', 'SANCION', 'PERMISO', 'REGISTRO'],
            example: 'TORNEO',
          },
          tipoPago: {
            type: 'string',
            enum: ['SEMANAL', 'TORNEO_COMPLETO'],
            nullable: true,
            description: 'Solo aplica cuando categoria es TORNEO',
          },
          activo: { type: 'boolean', example: true },
        },
      },
      MontoTipoTorneoItem: {
        type: 'object',
        properties: {
          tipoTorneo: { $ref: '#/components/schemas/TipoTorneoCatalogoItem' },
          monto: {
            type: 'number',
            nullable: true,
            example: 8500,
            description:
              'Inscripción completa si tipoPago es TORNEO_COMPLETO; monto por partido si es SEMANAL.',
          },
          configuradoPor: { type: 'string', format: 'uuid', nullable: true },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      MontosTipoTorneoResponse: {
        type: 'object',
        properties: {
          sedeId: { type: 'string', format: 'uuid' },
          montos: {
            type: 'array',
            items: { $ref: '#/components/schemas/MontoTipoTorneoItem' },
          },
        },
      },
      UpsertMontosTipoTorneoRequest: {
        type: 'object',
        required: ['montos'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Obligatorio para ADMIN/CONTADOR/GERENTE_ZONA. El coordinador usa su sede.',
          },
          montos: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['tipoTorneoId', 'monto'],
              properties: {
                tipoTorneoId: { type: 'string', format: 'uuid' },
                monto: { type: 'number', minimum: 0, example: 8500 },
              },
            },
          },
        },
      },
      ClaveEgresoItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          clave: { type: 'string', example: 'ADM' },
          categoria: { $ref: '#/components/schemas/CategoriaEgreso' },
          descripcion: { type: 'string', example: 'Nómina Administrativa' },
          activo: { type: 'boolean', example: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateClaveEgresoRequest: {
        type: 'object',
        required: ['clave', 'categoria', 'descripcion'],
        properties: {
          clave: { type: 'string', example: 'ADM' },
          categoria: { $ref: '#/components/schemas/CategoriaEgreso' },
          descripcion: { type: 'string', example: 'Nómina Administrativa' },
          activo: { type: 'boolean', default: true },
        },
      },
      UpdateClaveEgresoRequest: {
        type: 'object',
        properties: {
          clave: { type: 'string' },
          categoria: { $ref: '#/components/schemas/CategoriaEgreso' },
          descripcion: { type: 'string' },
          activo: { type: 'boolean' },
        },
      },
      NivelAlerta: { type: 'string', enum: ['rojo', 'amarillo', 'verde'] },
      TipoAlerta: {
        type: 'string',
        enum: ['ASISTIO_SIN_PAGO', 'DEUDOR_CON_ASISTENCIA', 'AL_CORRIENTE'],
      },
      AlertaAuditoriaItem: {
        type: 'object',
        properties: {
          jugadorId: { type: 'string' },
          jugadorNombre: { type: 'string', example: 'Juan Pérez' },
          grupoId: { type: 'string' },
          grupoNombre: { type: 'string', example: 'Sub-15 Vespertino' },
          sedeId: { type: 'string' },
          sedeNombre: { type: 'string', example: 'Sede Mérida - Canek' },
          estatusPago: { $ref: '#/components/schemas/EstatusMatricula' },
          nivel: { $ref: '#/components/schemas/NivelAlerta' },
          tipo: { $ref: '#/components/schemas/TipoAlerta' },
          mensaje: { type: 'string' },
          asistenciasEnPeriodo: { type: 'integer', example: 3 },
          ultimaAsistencia: { type: 'string', format: 'date' },
          pagoEnPeriodo: { type: 'boolean' },
          ultimoPagoMensualidad: { type: 'string', format: 'date', nullable: true },
          montoUltimoPago: { type: 'number', nullable: true },
        },
      },
      Comentario: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          claseId: { type: 'string', format: 'uuid', description: 'ID del pase de lista de doble revisión (chequeo)' },
          texto: { type: 'string', example: 'Habló con el papá, paga el viernes.' },
          autorId: { type: 'string', format: 'uuid' },
          autorNombre: { type: 'string', example: 'Coordinador Canek' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CrearComentarioRequest: {
        type: 'object',
        required: ['claseId', 'texto'],
        properties: {
          claseId: { type: 'string', format: 'uuid', description: 'ID de la clase de chequeo (doble revisión)' },
          texto: { type: 'string', maxLength: 1000, example: 'Pendiente de pago, contactar tutor.' },
        },
      },
      ActualizarComentarioRequest: {
        type: 'object',
        required: ['texto'],
        properties: {
          texto: { type: 'string', maxLength: 1000, example: 'Ya pagó, regularizado.' },
        },
      },
      Input: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          sedeId: { type: 'string', format: 'uuid' },
          codigo: {
            type: 'string',
            nullable: true,
            description: 'Clave estable de los inputs predefinidos (null en los creados manualmente)',
            example: 'ALUMNOS_ACTIVOS',
          },
          descripcion: { type: 'string', example: 'Alumnos activos' },
          valor: { type: 'number', example: 1500 },
          tipoValor: {
            type: 'string',
            enum: ['CANTIDAD', 'MONETARIO'],
            description: 'CANTIDAD = conteo; MONETARIO = monto en dinero',
          },
          predefinido: {
            type: 'boolean',
            description: 'true si es un input del sistema (no se elimina físicamente, solo se desactiva)',
          },
          activo: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateInputRequest: {
        type: 'object',
        required: ['descripcion'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Sede a la que pertenece (obligatorio para roles multi-sede; ignorado para roles de sede fija)',
          },
          descripcion: { type: 'string', maxLength: 255, example: 'Patrocinios' },
          valor: { type: 'number', minimum: 0, default: 0, example: 25000 },
          tipoValor: {
            type: 'string',
            enum: ['CANTIDAD', 'MONETARIO'],
            default: 'MONETARIO',
            description: 'CANTIDAD = conteo; MONETARIO = monto en dinero',
          },
        },
      },
      UpdateInputRequest: {
        type: 'object',
        description: 'Al menos un campo es requerido.',
        properties: {
          descripcion: { type: 'string', maxLength: 255, example: 'Alumnos activos' },
          valor: { type: 'number', minimum: 0, example: 1800 },
          tipoValor: { type: 'string', enum: ['CANTIDAD', 'MONETARIO'] },
          activo: { type: 'boolean' },
        },
      },
      ReplicarVariablesSedeRequest: {
        type: 'object',
        required: ['sedeOrigenId', 'sedeDestinoIds'],
        properties: {
          sedeOrigenId: {
            type: 'string',
            format: 'uuid',
            description: 'Sede de la cual se copian las variables',
          },
          sedeDestinoIds: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', format: 'uuid' },
            description: 'Sedes destino (puede ser una o varias)',
          },
          soloManuales: {
            type: 'boolean',
            default: true,
            description:
              'Solo inputs, cuando no se envían variableIds: true = variables manuales; false = incluye predefinidos.',
          },
          variableIds: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', format: 'uuid' },
            description:
              'IDs de inputs/outputs concretos a replicar. Si se omite, se replica el conjunto completo según soloManuales (inputs) o todos los activos (outputs).',
          },
        },
      },
      ReplicarVariablesSedeResponse: {
        type: 'object',
        properties: {
          sedeOrigenId: { type: 'string', format: 'uuid' },
          soloManuales: { type: 'boolean', nullable: true },
          variableIds: {
            type: 'array',
            nullable: true,
            items: { type: 'string', format: 'uuid' },
          },
          variablesReplicadas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                descripcion: { type: 'string' },
                predefinido: { type: 'boolean', description: 'Solo en inputs' },
              },
            },
          },
          variablesOrigen: { type: 'integer', example: 5 },
          sedesDestino: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sedeId: { type: 'string', format: 'uuid' },
                creados: { type: 'integer', example: 3 },
                actualizados: { type: 'integer', example: 2 },
              },
            },
          },
          totales: {
            type: 'object',
            properties: {
              creados: { type: 'integer', example: 6 },
              actualizados: { type: 'integer', example: 4 },
            },
          },
        },
      },
      Temporada: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          nombre: { type: 'string', example: '2025-2026' },
          fechaInicio: { type: 'string', format: 'date', example: '2025-08-01' },
          fechaFin: { type: 'string', format: 'date', example: '2026-07-31' },
          activa: { type: 'boolean' },
          asignaciones: { type: 'integer', example: 12 },
          logros: { type: 'integer', example: 3 },
          snapshots: { type: 'integer', example: 840 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateTemporadaRequest: {
        type: 'object',
        required: ['nombre', 'fechaInicio', 'fechaFin'],
        properties: {
          nombre: { type: 'string', example: '2025-2026' },
          fechaInicio: { type: 'string', format: 'date', example: '2025-08-01' },
          fechaFin: { type: 'string', format: 'date', example: '2026-07-31' },
          activa: { type: 'boolean', default: false },
        },
      },
      UpdateTemporadaRequest: {
        type: 'object',
        properties: {
          nombre: { type: 'string' },
          fechaInicio: { type: 'string', format: 'date' },
          fechaFin: { type: 'string', format: 'date' },
          activa: { type: 'boolean', description: 'Solo una temporada puede estar activa' },
        },
      },
      UpsertAsignacionesEntrenadorRequest: {
        type: 'object',
        required: ['asignaciones'],
        properties: {
          asignaciones: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['entrenadorId', 'grupoId'],
              properties: {
                entrenadorId: { type: 'string', format: 'uuid' },
                grupoId: { type: 'string', format: 'uuid' },
              },
            },
          },
        },
      },
      AsignacionEntrenadorItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          temporadaId: { type: 'string', format: 'uuid' },
          entrenador: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string' },
              email: { type: 'string' },
              sedeId: { type: 'string', format: 'uuid', nullable: true },
            },
          },
          grupo: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              nombre: { type: 'string' },
              sedeId: { type: 'string', format: 'uuid' },
              sedeNombre: { type: 'string' },
            },
          },
        },
      },
      SnapshotTemporadaResponse: {
        type: 'object',
        properties: {
          temporadaId: { type: 'string', format: 'uuid' },
          momento: { type: 'string', enum: ['inicio', 'cierre'] },
          totalAlumnos: { type: 'integer', example: 420 },
          inscritos: { type: 'integer', example: 398 },
        },
      },
      LogroCompeticion: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          temporadaId: { type: 'string', format: 'uuid' },
          entrenadorId: { type: 'string', format: 'uuid' },
          entrenadorNombre: { type: 'string' },
          grupoId: { type: 'string', format: 'uuid', nullable: true },
          grupoNombre: { type: 'string', nullable: true },
          torneoId: { type: 'string', format: 'uuid', nullable: true },
          torneoNombre: { type: 'string', nullable: true },
          equipoTorneoId: { type: 'string', format: 'uuid', nullable: true },
          equipoNombre: { type: 'string', nullable: true },
          tipoCompeticion: { $ref: '#/components/schemas/TipoCompeticion' },
          nombre: { type: 'string', example: 'Liga Municipal Sub-13' },
          posicion: { type: 'integer', example: 1 },
          esTitulo: { type: 'boolean', example: true },
          fecha: { type: 'string', format: 'date', nullable: true },
        },
      },
      CreateLogroCompeticionRequest: {
        type: 'object',
        required: ['temporadaId', 'entrenadorId', 'tipoCompeticion', 'nombre'],
        properties: {
          temporadaId: { type: 'string', format: 'uuid' },
          entrenadorId: { type: 'string', format: 'uuid' },
          grupoId: { type: 'string', format: 'uuid' },
          torneoId: { type: 'string', format: 'uuid' },
          equipoTorneoId: { type: 'string', format: 'uuid' },
          tipoCompeticion: { $ref: '#/components/schemas/TipoCompeticion' },
          nombre: { type: 'string', example: 'Copa Filiales 2026' },
          posicion: { type: 'integer', minimum: 1, default: 1 },
          fecha: { type: 'string', format: 'date' },
        },
      },
      UpdateLogroCompeticionRequest: {
        type: 'object',
        properties: {
          entrenadorId: { type: 'string', format: 'uuid' },
          grupoId: { type: 'string', format: 'uuid' },
          torneoId: { type: 'string', format: 'uuid' },
          equipoTorneoId: { type: 'string', format: 'uuid' },
          tipoCompeticion: { $ref: '#/components/schemas/TipoCompeticion' },
          nombre: { type: 'string' },
          posicion: { type: 'integer', minimum: 1 },
          fecha: { type: 'string', format: 'date' },
        },
      },
      DesempenoCoachItem: {
        type: 'object',
        properties: {
          entrenadorId: { type: 'string', format: 'uuid' },
          nombre: { type: 'string', example: 'Carlos Méndez' },
          email: { type: 'string' },
          sedeId: { type: 'string', format: 'uuid', nullable: true },
          grupos: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                nombre: { type: 'string' },
                sedeId: { type: 'string', format: 'uuid' },
                sedeNombre: { type: 'string' },
              },
            },
          },
          alumnosInicio: { type: 'integer', example: 42 },
          alumnosCierre: { type: 'integer', example: 38 },
          variacion: { type: 'integer', example: -4 },
          variacionPct: { type: 'number', nullable: true, example: -9.5 },
          permanenciaPct: { type: 'number', nullable: true, example: 81.0 },
          competiciones: {
            type: 'object',
            properties: {
              ligas: { type: 'integer', example: 2 },
              copas: { type: 'integer', example: 1 },
              torneos: { type: 'integer', example: 0 },
            },
          },
          titulos: { type: 'integer', example: 1 },
          logros: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                nombre: { type: 'string' },
                tipoCompeticion: { $ref: '#/components/schemas/TipoCompeticion' },
                posicion: { type: 'integer' },
                esTitulo: { type: 'boolean' },
              },
            },
          },
        },
      },
      DesempenoCoachesResponse: {
        type: 'object',
        properties: {
          temporada: { $ref: '#/components/schemas/Temporada' },
          snapshots: {
            type: 'object',
            properties: {
              inicio: { type: 'boolean' },
              cierre: { type: 'boolean' },
              nota: { type: 'string', nullable: true },
            },
          },
          totalCoaches: { type: 'integer', example: 5 },
          coaches: {
            type: 'array',
            items: { $ref: '#/components/schemas/DesempenoCoachItem' },
          },
        },
      },
      Output: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          sedeId: { type: 'string', format: 'uuid' },
          descripcion: { type: 'string', example: 'Nómina entrenadores' },
          valor: { type: 'number', example: 45000 },
          tipoValor: {
            type: 'string',
            enum: ['CANTIDAD', 'MONETARIO'],
            description: 'CANTIDAD = conteo; MONETARIO = monto en dinero',
          },
          activo: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateOutputRequest: {
        type: 'object',
        required: ['descripcion'],
        properties: {
          sedeId: {
            type: 'string',
            format: 'uuid',
            description: 'Sede a la que pertenece (obligatorio para roles multi-sede; ignorado para roles de sede fija)',
          },
          descripcion: { type: 'string', maxLength: 255, example: 'Renta de cancha' },
          valor: { type: 'number', minimum: 0, default: 0, example: 12000 },
          tipoValor: {
            type: 'string',
            enum: ['CANTIDAD', 'MONETARIO'],
            default: 'MONETARIO',
            description: 'CANTIDAD = conteo; MONETARIO = monto en dinero',
          },
        },
      },
      UpdateOutputRequest: {
        type: 'object',
        description: 'Al menos un campo es requerido.',
        properties: {
          descripcion: { type: 'string', maxLength: 255, example: 'Nómina entrenadores' },
          valor: { type: 'number', minimum: 0, example: 50000 },
          tipoValor: { type: 'string', enum: ['CANTIDAD', 'MONETARIO'] },
          activo: { type: 'boolean' },
        },
      },
      EstadoResultadosEsperados: {
        type: 'object',
        properties: {
          sedeId: { type: 'string', format: 'uuid' },
          ingresos: {
            type: 'object',
            properties: {
              lineas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    concepto: { type: 'string', example: 'Academia (alumnos)' },
                    cantidad: { type: 'number', nullable: true, example: 120 },
                    ticketPromedio: { type: 'number', nullable: true, example: 800 },
                    total: { type: 'number', example: 96000 },
                  },
                },
              },
              total: { type: 'number', example: 150000 },
            },
          },
          egresos: {
            type: 'object',
            properties: {
              lineas: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    descripcion: { type: 'string', example: 'Nómina entrenadores' },
                    valor: { type: 'number', example: 45000 },
                  },
                },
              },
              total: { type: 'number', example: 90000 },
            },
          },
          utilidadEsperada: { type: 'number', example: 60000 },
          margenUtilidad: {
            type: 'number',
            nullable: true,
            description: 'Margen de utilidad en porcentaje (utilidad / ingresos × 100)',
            example: 40,
          },
          cantidades: {
            type: 'array',
            description:
              'Totales de las cantidades (no monetarias) agrupadas por variable (misma descripción). No se mezclan con el dinero.',
            items: {
              type: 'object',
              properties: {
                variable: { type: 'string', example: 'Balones' },
                total: { type: 'number', example: 30 },
              },
            },
          },
        },
      },
      VentasSeccion: {
        type: 'object',
        properties: {
          transacciones: { type: 'integer', example: 38 },
          ticketPromedio: { type: 'number', example: 1200 },
          ventaReportada: { type: 'number', example: 45600 },
          ventaEsperada: { type: 'number', example: 54000 },
          porcentajeVenta: { type: 'number', nullable: true, example: 84.44 },
          porClave: {
            type: 'object',
            additionalProperties: { type: 'number' },
            example: { ACA: 40000, REG: 5600 },
          },
        },
      },
      PagosDirectosResumen: {
        type: 'object',
        properties: {
          renta: { type: 'number' },
          arbitros: { type: 'number' },
          nomina: { type: 'number' },
          total: { type: 'number' },
          porClave: { type: 'object', additionalProperties: { type: 'number' } },
        },
      },
      EgresosCorporativosResumen: {
        type: 'object',
        properties: {
          total: { type: 'number', description: 'Suma de egresos corporativos (OTR, PAP, SER, MAN, etc.)' },
          transacciones: { type: 'integer' },
          porClave: { type: 'object', additionalProperties: { type: 'number' } },
        },
      },
      PostEgresoCorporativoRequest: {
        type: 'object',
        required: ['clave', 'concepto', 'monto', 'fecha', 'sedeId'],
        properties: {
          clave: {
            type: 'string',
            enum: ['OTR', 'PAP', 'SER', 'MAN', 'MEJ', 'TRA', 'PRE', 'REM', 'TOR', 'DEP'],
            example: 'PAP',
          },
          concepto: { type: 'string', example: 'Papelería y consumibles' },
          monto: { type: 'number', example: 650 },
          fecha: { type: 'string', format: 'date', example: '2026-05-15' },
          sedeId: { type: 'string' },
          metodoPago: { $ref: '#/components/schemas/MetodoPago' },
          recibo: { type: 'string' },
          responsable: { type: 'string' },
          registradoPor: { type: 'string' },
        },
      },
      VentasAdminResponse: {
        type: 'object',
        properties: {
          periodo: {
            type: 'object',
            properties: {
              desde: { type: 'string', format: 'date' },
              hasta: { type: 'string', format: 'date' },
            },
          },
          sedes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sedeId: { type: 'string' },
                sedeNombre: { type: 'string' },
                ninos: { type: 'integer' },
                academia: { $ref: '#/components/schemas/VentasSeccion' },
                torneosPagoCompleto: { $ref: '#/components/schemas/VentasSeccion' },
                torneosPagoSemanal: { $ref: '#/components/schemas/VentasSeccion' },
                otrosIngresos: { $ref: '#/components/schemas/VentasSeccion' },
                resumenFinanciero: {
                  type: 'object',
                  properties: {
                    academiaEsperada: { type: 'number' },
                    torneosEsperados: { type: 'number' },
                    totalEsperado: { type: 'number' },
                    ventasReportadas: { type: 'number' },
                    porcentajeVentaTotal: { type: 'number', nullable: true },
                    pagosDirectos: { $ref: '#/components/schemas/PagosDirectosResumen' },
                    netoDespuesDirectos: { type: 'number' },
                    egresosCorporativos: { $ref: '#/components/schemas/EgresosCorporativosResumen' },
                    netoDespuesCorporativos: {
                      type: 'number',
                      description: 'ventasReportadas − pagosDirectos − egresosCorporativos',
                    },
                  },
                },
              },
            },
          },
          totales: {
            type: 'object',
            properties: {
              ninos: { type: 'integer' },
              academia: { $ref: '#/components/schemas/VentasSeccion' },
              torneosPagoCompleto: { $ref: '#/components/schemas/VentasSeccion' },
              torneosPagoSemanal: { $ref: '#/components/schemas/VentasSeccion' },
              otrosIngresos: { $ref: '#/components/schemas/VentasSeccion' },
              resumenFinanciero: {
                type: 'object',
                properties: {
                  academiaEsperada: { type: 'number' },
                  torneosEsperados: { type: 'number' },
                  totalEsperado: { type: 'number' },
                  ventasReportadas: { type: 'number' },
                  porcentajeVentaTotal: { type: 'number', nullable: true },
                  pagosDirectos: { $ref: '#/components/schemas/PagosDirectosResumen' },
                  netoDespuesDirectos: { type: 'number' },
                  egresosCorporativos: { $ref: '#/components/schemas/EgresosCorporativosResumen' },
                  netoDespuesCorporativos: { type: 'number' },
                },
              },
            },
          },
        },
      },
      VentasPorMetodo: {
        type: 'object',
        properties: {
          efectivo: { type: 'number', example: 193020 },
          transferencias: { type: 'number', example: 158930 },
          tarjetas: { type: 'number', example: 205994 },
          total: { type: 'number', example: 557944 },
        },
      },
      RatioVentasPorMetodo: {
        allOf: [
          { $ref: '#/components/schemas/VentasPorMetodo' },
          {
            type: 'object',
            properties: {
              efectivoPct: { type: 'number', nullable: true, example: 112.5 },
              transferenciasPct: { type: 'number', nullable: true },
              tarjetasPct: { type: 'number', nullable: true },
              totalPct: { type: 'number', nullable: true, example: 105.2 },
            },
          },
        ],
      },
      CuadreEfectivoResponse: {
        type: 'object',
        properties: {
          periodo: {
            type: 'object',
            properties: {
              desde: { type: 'string', format: 'date' },
              hasta: { type: 'string', format: 'date' },
            },
          },
          sedes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sedeId: { type: 'string' },
                sedeNombre: { type: 'string' },
                ventaAcumuladaEsperada: { type: 'number' },
                ventasEstimadas: { $ref: '#/components/schemas/VentasPorMetodo' },
                ventasReportadas: { $ref: '#/components/schemas/VentasPorMetodo' },
                diferenciaEstimadoVsReportado: { $ref: '#/components/schemas/VentasPorMetodo' },
                ratioReportadoSobreEstimado: { $ref: '#/components/schemas/RatioVentasPorMetodo' },
                ventasConciliadas: {
                  description: 'Ingresos marcados como conciliados (reporte del coordinador/contador)',
                  allOf: [{ $ref: '#/components/schemas/VentasPorMetodo' }],
                },
                diferenciaReportadoVsConciliado: { $ref: '#/components/schemas/VentasPorMetodo' },
              },
            },
          },
          totales: {
            type: 'object',
            properties: {
              ventaAcumuladaEsperada: { type: 'number' },
              ventasEstimadas: { $ref: '#/components/schemas/VentasPorMetodo' },
              ventasReportadas: { $ref: '#/components/schemas/VentasPorMetodo' },
              diferenciaEstimadoVsReportado: { $ref: '#/components/schemas/VentasPorMetodo' },
              ratioReportadoSobreEstimado: { $ref: '#/components/schemas/RatioVentasPorMetodo' },
              ventasConciliadas: { $ref: '#/components/schemas/VentasPorMetodo' },
              diferenciaReportadoVsConciliado: { $ref: '#/components/schemas/VentasPorMetodo' },
            },
          },
        },
      },
      GastosUtilidad: {
        type: 'object',
        properties: {
          nominaCoaches: { type: 'number', description: 'Clave COA' },
          nominaAdmin: { type: 'number', description: 'Claves ADM, BON' },
          arbitros: { type: 'number', description: 'Clave ARB' },
          publicidad: { type: 'number', description: 'Clave PUB' },
          corporativo: { type: 'number', description: 'Claves OTR, PAP, SER, MAN, etc.' },
          rentas: { type: 'number', description: 'Claves CAN, INS' },
          totalGastosGenerales: { type: 'number' },
          porClave: { type: 'object', additionalProperties: { type: 'number' } },
        },
      },
      UtilidadEstimadaResponse: {
        type: 'object',
        properties: {
          periodo: {
            type: 'object',
            properties: {
              desde: { type: 'string', format: 'date' },
              hasta: { type: 'string', format: 'date' },
            },
          },
          sedes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sedeId: { type: 'string' },
                sedeNombre: { type: 'string' },
                ventasEsperadas: { type: 'number' },
                ventasReportadas: { type: 'number' },
                gastos: { $ref: '#/components/schemas/GastosUtilidad' },
                utilidadConVentaEsperada: { type: 'number' },
                utilidadConVentaReportada: { type: 'number' },
              },
            },
          },
          totales: {
            type: 'object',
            properties: {
              ventasEsperadas: { type: 'number' },
              ventasReportadas: { type: 'number' },
              gastos: { $ref: '#/components/schemas/GastosUtilidad' },
              utilidadConVentaEsperada: { type: 'number' },
              utilidadConVentaReportada: { type: 'number' },
            },
          },
        },
      },
      CajaFinalResponse: {
        type: 'object',
        properties: {
          fechaConsulta: { type: 'string', format: 'date' },
          mesActual: { type: 'string', example: '2026-06' },
          mesAnterior: { type: 'string', example: '2026-05' },
          cierreMesAnterior: { type: 'string', format: 'date' },
          periodoMesActual: {
            type: 'object',
            properties: {
              desde: { type: 'string', format: 'date' },
              hasta: { type: 'string', format: 'date' },
            },
          },
          sedes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sedeId: { type: 'string' },
                sedeNombre: { type: 'string' },
                cajaMesPasado: { type: 'number', description: 'Saldo al cierre del mes anterior' },
                ventasMesActual: { type: 'number' },
                aportacionesMesActual: { type: 'number' },
                gastosMesActual: { type: 'number' },
                cajaFinal: {
                  type: 'number',
                  description: 'cajaMesPasado + ventas + aportaciones − gastos',
                },
              },
            },
          },
          totales: {
            type: 'object',
            properties: {
              cajaMesPasado: { type: 'number' },
              ventasMesActual: { type: 'number' },
              aportacionesMesActual: { type: 'number' },
              gastosMesActual: { type: 'number' },
              cajaFinal: { type: 'number' },
            },
          },
        },
      },
      PostMovimientoRequest: {
        type: 'object',
        required: ['tipo', 'concepto', 'monto', 'fecha'],
        properties: {
          tipo: { $ref: '#/components/schemas/TipoMovimiento' },
          clave: {
            type: 'string',
            description: 'Clave de ingreso (ACA…) o egreso (ADM…). Ver GET /claves-ingreso o /claves-egreso',
            example: 'ACA',
          },
          categoria: {
            type: 'string',
            description: 'Opcional si se envía clave',
            example: 'MENSUALIDAD',
          },
          concepto: { type: 'string', example: 'Descuento hermanos' },
          monto: { type: 'number', example: 270 },
          fecha: { type: 'string', format: 'date', example: '2026-05-29' },
          sedeId: { type: 'string', example: 'sede-cdmx' },
          grupoId: { type: 'string', example: 'grupo-gdl-sub12' },
          jugadorId: { type: 'string', example: 'jug-22' },
          nombre: { type: 'string', example: 'Coach López' },
          recibo: { type: 'string', example: 'REC-001' },
          responsable: { type: 'string', example: 'Coord. Sofía Reyes' },
          registradoPor: { type: 'string', example: 'Coord. Sofía Reyes' },
          metodoPago: { $ref: '#/components/schemas/MetodoPago' },
        },
      },
      RegistroPagoRequest: {
        type: 'object',
        required: ['alumnoId', 'monto', 'metodoPago', 'concepto'],
        properties: {
          alumnoId: { type: 'string' },
          monto: { type: 'number', minimum: 0, exclusiveMinimum: true },
          metodoPago: { $ref: '#/components/schemas/MetodoPago' },
          concepto: {
            type: 'string',
            enum: ['MENSUALIDAD', 'INSCRIPCION', 'UNIFORME', 'SANCION', 'OTRO'],
          },
          descuentoAplicado: { type: 'boolean', default: false },
          montoDescuento: { type: 'number', minimum: 0, default: 0 },
          motivoDescuento: { type: 'string' },
        },
      },
      GuardarAsistenciaOperacionRequest: {
        type: 'object',
        required: ['claseId', 'asistencias'],
        properties: {
          claseId: { type: 'string' },
          asistencias: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['alumnoId', 'asistio'],
              properties: {
                alumnoId: { type: 'string' },
                asistio: { type: 'boolean' },
              },
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: ok,
      },
    },

    // ── Auth ──
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Iniciar sesión',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } },
        },
        responses: {
          '200': { description: 'Token JWT generado' },
          '401': { description: 'Credenciales inválidas' },
        },
      },
    },

    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Ver perfil del usuario autenticado',
        description: 'Devuelve datos del usuario logueado (solo lectura, excepto contraseña).',
        security: bearer,
        responses: { ...ok, ...authErr },
      },
      patch: {
        tags: ['Auth'],
        summary: 'Actualizar contraseña del usuario autenticado',
        description: 'Solo permite cambiar la contraseña. Requiere la contraseña actual.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateMiPasswordRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          '400': { description: 'Contraseña actual incorrecta o validación fallida' },
        },
      },
    },

    '/api/v1/auth/permisos': {
      get: {
        tags: ['Auth'],
        summary: 'Ver permisos efectivos del usuario autenticado',
        description:
          'Devuelve los permisos asignados al usuario. Con `agrupado=true` incluye el catálogo por módulo marcando cuáles tiene asignados.',
        security: bearer,
        parameters: [
          {
            name: 'agrupado',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Si es true, agrupa por módulo (Sedes, Descuentos, Grupos, etc.)',
          },
        ],
        responses: { ...ok, ...authErr },
      },
    },

    // ── Usuarios (cualquier autenticado) ──
    '/usuarios/coaches': {
      get: {
        tags: ['Usuarios'],
        summary: 'Listar coaches (entrenadores)',
        description:
          'Devuelve usuarios con rol `ENTRENADOR`. Accesible a **cualquier usuario autenticado** (sin permiso especial).\n\nPor defecto solo activos (`activo=true`).',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'uuid' },
            description: 'Filtrar coaches de una sede',
          },
          {
            name: 'activo',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['true', 'false'], default: 'true' },
            description: 'Filtrar por estatus. Default: solo activos.',
          },
        ],
        responses: { ...ok, ...authErr },
      },
    },

    // ── Admin usuarios y permisos ──
    '/admin/claves/generar': {
      post: {
        tags: ['Admin — Usuarios'],
        summary: 'Generar contraseña aleatoria',
        description:
          'Genera una contraseña segura con mayúsculas, minúsculas, números y símbolos opcionales. ' +
          'Útil al crear usuarios nuevos o como base para autorizar cancelaciones.\n\n**Permiso:** `claves.generar` (normalmente solo admin).',
        security: bearer,
        requestBody: {
          required: false,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/GenerarClaveRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          '400': { description: 'Parámetros inválidos' },
        },
      },
    },
    '/admin/claves/autorizar-cancelacion': {
      post: {
        tags: ['Admin — Usuarios'],
        summary: 'Autorizar clave para cancelación de pagos',
        description:
          'Registra una clave generada con `/admin/claves/generar` para permitir una cancelación de pago. ' +
          'La clave es de un solo uso y expira tras las horas indicadas.\n\n**Permiso:** `claves.generar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AutorizarClaveCancelacionRequest' } },
          },
        },
        responses: {
          ...created,
          ...authErr,
          ...forbidden,
          '400': { description: 'Datos inválidos' },
        },
      },
    },
    '/admin/claves/autorizaciones': {
      get: {
        tags: ['Admin — Usuarios'],
        summary: 'Listar claves de autorización',
        description:
          'Por defecto devuelve solo claves **pendientes** (vigentes, sin usar ni revocar). ' +
          'No expone el valor de la clave, solo metadatos.\n\n**Permiso:** `claves.generar`',
        security: bearer,
        parameters: [
          {
            name: 'incluirHistorial',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Si es true incluye usadas, expiradas y revocadas',
          },
          {
            name: 'estado',
            in: 'query',
            schema: { type: 'string', enum: ['PENDIENTE', 'USADA', 'EXPIRADA', 'REVOCADA'] },
            description: 'Filtrar por estado calculado',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/admin/claves/autorizaciones/{id}/revocar': {
      post: {
        tags: ['Admin — Usuarios'],
        summary: 'Revocar clave de autorización pendiente',
        description:
          'Invalida una clave antes de que sea utilizada. No aplica a claves ya usadas o expiradas.\n\n**Permiso:** `claves.generar`',
        security: bearer,
        parameters: [idParam],
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '409': { description: 'La clave ya fue usada, revocada o expiró' },
        },
      },
    },
    '/pagos/cancelaciones': {
      get: {
        tags: ['Movimientos'],
        summary: 'Historial de cancelaciones de pago',
        description:
          'Lista la auditoría de pagos cancelados (academia, curso de verano o torneo), del más reciente al más antiguo.\n\n' +
          '**Filtros:** `tipo`, `pagoId`, `fechaDesde`, `fechaHasta`, `limit` (1–200, default 50).\n\n' +
          '**Permiso:** `pagos.cancelar`',
        security: bearer,
        parameters: [
          {
            name: 'tipo',
            in: 'query',
            schema: { type: 'string', enum: ['ACADEMIA', 'CURSO_VERANO', 'TORNEO'] },
          },
          { name: 'pagoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
        ],
        responses: {
          '200': {
            description: 'Historial de cancelaciones',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    results: { type: 'integer' },
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/CancelacionHistorialItem' },
                    },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/pagos/cancelar': {
      post: {
        tags: ['Movimientos'],
        summary: 'Cancelar un pago con autorización de admin',
        description:
          'Elimina un pago registrado (academia, curso de verano o torneo) o un egreso (MovimientoFinanciero) usando una clave previamente autorizada por un administrador. ' +
          'Revierte el movimiento financiero, la nota de pago/egreso si existe y recalcula adeudos cuando aplica.\n\n' +
          'Para egresos múltiples (NEU) envía `pagoIds` con los IDs de movimiento.\n\n**Permiso:** `pagos.cancelar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CancelarPagoRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '403': { description: 'Clave de autorización inválida, expirada o ya utilizada' },
          '409': { description: 'El pago ya fue cancelado' },
        },
      },
    },
    '/admin/usuarios/permisos/modulos': {
      get: {
        tags: ['Admin — Usuarios'],
        summary: 'Listar módulos del catálogo de permisos',
        description: 'Requiere permiso `usuarios.gestionar`.',
        security: bearer,
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/admin/usuarios/permisos/catalogo': {
      get: {
        tags: ['Admin — Usuarios'],
        summary: 'Catálogo de permisos disponibles',
        description:
          'Requiere permiso `usuarios.gestionar`. Filtro opcional por módulo (Sedes, Descuentos, Grupos, Jugadores, Claves de ingreso, Claves de egreso, etc.).',
        security: bearer,
        parameters: [
          {
            name: 'modulo',
            in: 'query',
            schema: { type: 'string', example: 'Sedes' },
            description: 'Filtrar por módulo del catálogo',
          },
          {
            name: 'agrupado',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Si es true, devuelve permisos agrupados por módulo',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/admin/usuarios': {
      get: {
        tags: ['Admin — Usuarios'],
        summary: 'Listar usuarios con roles y permisos efectivos',
        description: 'Requiere permiso usuarios.gestionar.',
        security: bearer,
        parameters: [
          { name: 'activo', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'rol', in: 'query', schema: { $ref: '#/components/schemas/Rol' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Admin — Usuarios'],
        summary: 'Crear usuario',
        description: 'Requiere permiso usuarios.agregar.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateUsuarioAdminRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '400': { description: 'Datos inválidos' }, '409': { description: 'Email duplicado' } },
      },
    },
    '/admin/usuarios/{id}': {
      get: {
        tags: ['Admin — Usuarios'],
        summary: 'Detalle de usuario con permisos',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
      patch: {
        tags: ['Admin — Usuarios'],
        summary: 'Actualizar datos del usuario (rol, sede, activo)',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateUsuarioAdminRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/admin/usuarios/{id}/permisos': {
      put: {
        tags: ['Admin — Usuarios'],
        summary: 'Asignar permisos personalizados o restaurar los del rol',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdatePermisosUsuarioRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '400': { description: 'Permisos inválidos' } },
      },
    },

    // ── Sedes ──
    '/sedes': {
      get: {
        tags: ['Sedes'],
        summary: 'Listar sedes',
        description: 'Requiere permiso `sedes.ver`.',
        security: bearer,
        parameters: [
          { name: 'activo', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Sedes'],
        summary: 'Crear sede',
        description: 'Requiere permiso `sedes.gestionar`.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateSedeRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden },
      },
    },
    '/sedes/{id}/activo': {
      patch: {
        tags: ['Sedes'],
        summary: 'Activar o inactivar sede',
        description:
          'Actualiza `activo` y guarda `fechaActivacion` (al activar) o `fechaDesactivacion` (al inactivar).',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SetActivoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/sedes/{id}': {
      get: {
        tags: ['Sedes'],
        summary: 'Obtener sede por ID',
        description: 'Requiere permiso `sedes.ver`.',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
      patch: {
        tags: ['Sedes'],
        summary: 'Actualizar sede',
        description: 'Requiere permiso `sedes.gestionar`.',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateSedeRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr },
      },
      delete: {
        tags: ['Sedes'],
        summary: 'Dar de baja sede',
        description: 'Requiere permiso `sedes.gestionar`. Baja lógica: activo = false.',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },

    // ── Grupos ──
    '/grupos': {
      get: {
        tags: ['Grupos'],
        summary: 'Listar grupos',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' }, example: 'sede-cdmx' },
          { name: 'activo', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Grupos'],
        summary: 'Crear grupo',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateGrupoRequest' } },
          },
        },
        responses: { ...created, ...authErr },
      },
    },
    '/grupos/{id}/activo': {
      patch: {
        tags: ['Grupos'],
        summary: 'Activar o inactivar grupo',
        description:
          'Actualiza `activo` y guarda `fechaActivacion` (al activar) o `fechaDesactivacion` (al inactivar).',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SetActivoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/grupos/{id}': {
      get: {
        tags: ['Grupos'],
        summary: 'Obtener grupo por ID',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
      patch: {
        tags: ['Grupos'],
        summary: 'Actualizar grupo',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateGrupoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr },
      },
      delete: {
        tags: ['Grupos'],
        summary: 'Dar de baja grupo',
        description: 'Baja lógica: activo = false',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },

    // ── Jugadores ──
    '/jugadores': {
      get: {
        tags: ['Jugadores'],
        summary: 'Listar jugadores',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', schema: { type: 'string' }, example: 'grupo-gdl-sub12' },
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          {
            name: 'activo',
            in: 'query',
            schema: { type: 'boolean' },
            description: 'Filtrar por activos (`true`) o inactivos (`false`). Sin filtro = todos.',
          },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Jugadores'],
        summary: 'Registrar jugador',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateJugadorRequest' } },
          },
        },
        responses: { ...created, ...authErr },
      },
    },
    '/jugadores/importar-excel': {
      post: {
        tags: ['Jugadores'],
        summary: 'Importar jugadores desde Excel',
        description: 'Alias de `POST /api/v1/alumnos/importar-excel` (misma tabla Alumno).',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['archivo'],
                properties: {
                  archivo: { type: 'string', format: 'binary' },
                  grupoId: { type: 'string', format: 'uuid' },
                },
              },
            },
          },
        },
        responses: { '201': { description: 'OK' }, '400': { description: 'Error' }, ...authErr },
      },
    },
    '/jugadores/prueba': {
      get: {
        tags: ['Jugadores'],
        summary: 'Listar jugadores de clase muestra (prueba)',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', schema: { type: 'string' } },
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Jugadores'],
        summary: 'Registrar jugador de clase muestra (prueba)',
        description: 'Crea un jugador de prueba (esPrueba = true). Tutor y teléfono no son obligatorios. Puede ser dado de baja o eliminado definitivamente.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateJugadorRequest' } },
          },
        },
        responses: { ...created, ...authErr },
      },
    },
    '/jugadores/prueba/{id}/baja': {
      patch: {
        tags: ['Jugadores'],
        summary: 'Dar de baja jugador de prueba',
        description: 'Cambia estatusInscripcion a BAJA. Solo aplica a jugadores de prueba.',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },
    '/jugadores/prueba/{id}': {
      delete: {
        tags: ['Jugadores'],
        summary: 'Eliminar jugador de prueba',
        description: 'Eliminación definitiva. Solo aplica a jugadores de prueba.',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },
    '/jugadores/{id}/activo': {
      patch: {
        tags: ['Jugadores'],
        summary: 'Activar o inactivar jugador',
        description:
          'Actualiza `activo` y guarda `fechaActivacion` (al activar) o `fechaDesactivacion` (al inactivar).',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SetAlumnoActivoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr },
      },
    },
    '/jugadores/{id}': {
      get: {
        tags: ['Jugadores'],
        summary: 'Obtener jugador por ID',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
      patch: {
        tags: ['Jugadores'],
        summary: 'Actualizar jugador',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateJugadorRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr },
      },
      delete: {
        tags: ['Jugadores'],
        summary: 'Dar de baja jugador',
        description: 'Baja lógica: estatus INACTIVO',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },

    // ── Alumnos (API v1) ──
    '/api/v1/alumnos': {
      get: {
        tags: ['Alumnos'],
        summary: 'Listar alumnos',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', schema: { type: 'string' } },
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          {
            name: 'activo',
            in: 'query',
            schema: { type: 'boolean' },
            description: 'Filtrar por activos (`true`) o inactivos (`false`). Sin filtro = todos.',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Alumnos'],
        summary: 'Crear alumno',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateAlumnoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden },
      },
    },
    '/api/v1/alumnos/prueba': {
      get: {
        tags: ['Alumnos'],
        summary: 'Listar alumnos de clase muestra (prueba)',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', schema: { type: 'string' } },
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Alumnos'],
        summary: 'Registrar alumno de clase muestra (prueba)',
        description: 'Crea un alumno de prueba (esPrueba = true). Tutor y teléfono no son obligatorios. Puede ser dado de baja o eliminado definitivamente.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateAlumnoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden },
      },
    },
    '/api/v1/alumnos/prueba/{id}/baja': {
      patch: {
        tags: ['Alumnos'],
        summary: 'Dar de baja alumno de prueba',
        description: 'Cambia estatusInscripcion a BAJA. Solo aplica a alumnos de prueba.',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/api/v1/alumnos/prueba/{id}': {
      delete: {
        tags: ['Alumnos'],
        summary: 'Eliminar alumno de prueba',
        description: 'Eliminación definitiva. Solo aplica a alumnos de prueba.',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/api/v1/alumnos/deudores': {
      get: {
        tags: ['Alumnos'],
        summary: 'Deudores de la academia (por sede o grupo)',
        description: [
          'Devuelve los alumnos con adeudo pendiente, de una **sede completa** o de un **grupo**.',
          '',
          '- Si se envía `grupoId`, lista solo ese grupo.',
          '- Si se envía `sedeId` (roles multi-sede), lista toda la sede. Los roles con sede asignada',
          '  siempre quedan acotados a su propia sede.',
          '- Sin `meses`: **deuda total** desde el alta del alumno hasta `mesHasta` (mes actual por defecto).',
          '- Con `meses` (1–36): acota la ventana a `[mesHasta - (meses-1), mesHasta]`.',
          '- El total incluye mensualidades pendientes y otros conceptos (GrupoCobro academia).',
          '',
          'Incluye alumnos activos e inactivos con adeudo. Cada registro trae `activo` para separarlos. Omite meses justificados.',
          'El alumno permanece DEUDOR hasta saldar la deuda total.',
          '',
          '**Permiso:** `adeudos.ver`',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'grupoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'mesHasta', in: 'query', schema: { type: 'string', example: '2026-06' }, description: 'YYYY-MM' },
          {
            name: 'meses',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 36 },
            description: 'Opcional. Si se omite, historial completo desde el alta.',
          },
        ],
        responses: {
          '200': {
            description: 'Listado de deudores con totales y desglose por mes',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/DeudoresAcademiaResponse' },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/api/v1/alumnos/importar-excel': {
      post: {
        tags: ['Alumnos'],
        summary: 'Importar alumnos desde Excel',
        description: [
          'Carga masiva de jugadores/alumnos desde `.xlsx` o `.xls`. Tamaño máximo: **10 MB**.',
          '',
          '**Campo multipart:** `archivo` (obligatorio).',
          '**Campo opcional:** `grupoId` (UUID). El grupo (categoría) normalmente se elige aquí.',
          '',
          '**Columnas del Excel (según la hoja de registro):**',
          '- `No.` → numero (número de lista, único dentro de la sede)',
          '- `Categoria` / `Grupo` → nombre del grupo; se resuelve al grupoId de la sede. Si la fila no trae grupo, se usa el `grupoId` del formulario',
          '- `Nombre` → nombre completo; se separa en nombre y apellido (o use columnas `Nombre` y `Apellido`)',
          '- `S/E` → tipo de miembro (S = socio, E = externo)',
          '- `Padre o Tutor` → padreTutor',
          '- `Teléfono` / `Teléfono Padre o Tutor` → telefono (padre/tutor 1)',
          '- `Correo Padre o Tutor` / `Email Padre o Tutor` → padreTutorEmail',
          '- `Padre o Tutor 2` → padreTutor2',
          '- `Teléfono Padre o Tutor 2` → padreTutor2Telefono',
          '- `Correo Padre o Tutor 2` → padreTutor2Email',
          '- `E/P` → clasificacionEP',
          '- `STATUS` → estatus de inscripción (INS = inscrito, BAJA, PERMISO; vacío = NA)',
          '- `fechaNac` (opcional: YYYY-MM-DD o DD/MM/YYYY; la hoja puede no incluirla)',
          '- `estatusPago` (opcional: AL_CORRIENTE, DEUDOR, INACTIVO, PAUSA_AUTORIZADA; vacío = DEUDOR)',
          '',
          'Se omiten **duplicados**: alumnos que ya existen en el grupo (mismo nombre y apellido) o repetidos dentro del archivo. La respuesta incluye `duplicados` con la cantidad omitida.',
          '',
          '**Fotos:** se extraen las imágenes incrustadas en la hoja y se asocian al alumno según la fila en que están ancladas. Si un alumno ya existe pero no tiene foto, al reimportar se le agrega solo la foto. La respuesta incluye `fotosAgregadas`.',
          '',
          '**Auth:** ADMIN, COORDINADOR o ENTRENADOR (solo su sede).',
        ].join('\n'),
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['archivo'],
                properties: {
                  archivo: { type: 'string', format: 'binary', description: 'Archivo Excel (máx. 10 MB)' },
                  grupoId: { type: 'string', format: 'uuid', description: 'Grupo por defecto' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Importación parcial o total exitosa' },
          '400': { description: 'Archivo inválido o sin filas insertadas' },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/api/v1/alumnos/{id}/activo': {
      patch: {
        tags: ['Alumnos'],
        summary: 'Activar o inactivar alumno',
        description:
          'Actualiza `activo` y guarda `fechaActivacion` (al activar) o `fechaDesactivacion` (al inactivar).',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SetAlumnoActivoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/api/v1/alumnos/{id}': {
      get: {
        tags: ['Alumnos'],
        summary: 'Obtener alumno por ID',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
      patch: {
        tags: ['Alumnos'],
        summary: 'Actualizar alumno',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateAlumnoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr },
      },
      delete: {
        tags: ['Alumnos'],
        summary: 'Dar de baja alumno',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },
    '/api/v1/alumnos/{id}/foto': {
      post: {
        tags: ['Alumnos'],
        summary: 'Subir o reemplazar foto del alumno',
        description: 'Multipart: campo `foto` (JPG, PNG, WEBP o GIF, máx. 2 MB).',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['foto'],
                properties: {
                  foto: { type: 'string', format: 'binary' },
                },
              },
            },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '400': { description: 'Imagen inválida' } },
      },
      delete: {
        tags: ['Alumnos'],
        summary: 'Eliminar foto del alumno',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/jugadores/{id}/foto': {
      post: {
        tags: ['Jugadores'],
        summary: 'Subir o reemplazar foto del jugador',
        description: 'Alias de alumnos. Multipart: campo `foto`.',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['foto'],
                properties: {
                  foto: { type: 'string', format: 'binary' },
                },
              },
            },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
      delete: {
        tags: ['Jugadores'],
        summary: 'Eliminar foto del jugador',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },

    // ── Asistencia ──
    '/asistencia': {
      get: {
        tags: ['Asistencia'],
        summary: 'Consultar pase de lista por grupo y fecha',
        description:
          'Pase de lista original (`tipoPase: PASE_LISTA`). Incluye jugadores con fotoUrl, estado del día y `ventana` (si puede editarse/desbloquearse según el horario de entrenamiento).',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'fecha', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Asistencia'],
        summary: 'Registrar o actualizar pase de lista',
        description:
          'Crea el pase si no existe. Si ya hay uno **desbloqueado** para el mismo grupo y fecha, ' +
          'actualiza los estados y el bloqueo (flujo desbloquear → editar → guardar). ' +
          'Si está bloqueado, responde 403.\n\n' +
          'Solo permitido durante el horario de entrenamiento (mismo día, zona America/Mexico_City).',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/PostAsistenciaRequest' } },
          },
        },
        responses: {
          ...created,
          ...ok,
          ...authErr,
          '403': { description: 'Pase bloqueado o fuera de horario' },
        },
      },
    },
    '/asistencia/historial': {
      get: {
        tags: ['Asistencia'],
        summary: 'Historial mensual de asistencia por grupo',
        description: [
          'Devuelve todas las sesiones de pase de lista del grupo en el mes indicado.',
          'Cada sesión incluye fecha, estado de bloqueo y lista de jugadores con su estado',
          '(`presente` o `falta`).',
          '',
          '**Auth:** ADMIN, COORDINADOR o ENTRENADOR (solo grupos de su sede).',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', required: true, schema: { type: 'string' } },
          {
            name: 'mes',
            in: 'query',
            required: true,
            schema: { type: 'string', pattern: '^\\d{4}-\\d{2}$', example: '2026-03' },
            description: 'Mes calendario en formato YYYY-MM',
          },
        ],
        responses: {
          '200': {
            description: 'Lista de sesiones del mes',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    results: { type: 'integer' },
                    data: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string' },
                          fecha: { type: 'string', format: 'date' },
                          bloqueado: { type: 'boolean' },
                          jugadores: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                jugadorId: { type: 'string' },
                                estado: {
                                  type: 'string',
                                  enum: ['presente', 'falta'],
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          '404': { description: 'Grupo no encontrado' },
        },
      },
    },
    '/asistencia/chequeo/resumen-mensual': {
      get: {
        tags: ['Asistencia'],
        summary: 'Resumen mensual de chequeos de asistencia',
        description:
          'Total de pases de lista en modo chequeo (double check) por mes, con responsable y conteo de diferencias vs pase original.',
        security: bearer,
        parameters: [
          {
            name: 'mes',
            in: 'query',
            required: true,
            schema: { type: 'string', pattern: '^\\d{4}-\\d{2}$', example: '2026-06' },
          },
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'grupoId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/asistencia/chequeo': {
      get: {
        tags: ['Asistencia'],
        summary: 'Consultar chequeo de asistencia (double check)',
        description:
          'Devuelve el pase de lista original y el chequeo (si existe) para comparación lado a lado. Requiere pase de lista previo.',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'fecha', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, '404': { description: 'Sin pase de lista' } },
      },
      post: {
        tags: ['Asistencia'],
        summary: 'Registrar chequeo de asistencia',
        description:
          'Guarda el double check del día. La respuesta incluye `comparacion` con las diferencias respecto al pase de lista de la misma sede, grupo y fecha.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/PostChequeoAsistenciaRequest' },
            },
          },
        },
        responses: {
          ...created,
          ...authErr,
          ...forbidden,
          '400': { description: 'No existe pase de lista previo' },
          '409': { description: 'Ya existe chequeo para esa fecha' },
        },
      },
    },
    '/asistencia/{claseId}': {
      get: {
        tags: ['Asistencia'],
        summary: 'Obtener sesión de asistencia por ID de clase',
        security: bearer,
        parameters: [
          { name: 'claseId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { ...ok, ...notFound, ...authErr },
      },
      delete: {
        tags: ['Asistencia'],
        summary: 'Eliminar sesión de asistencia',
        description:
          'Solo durante el horario de entrenamiento y si la sesión no está bloqueada (o desbloqueada previamente).',
        security: bearer,
        parameters: [
          { name: 'claseId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { ...ok, ...forbidden, ...notFound, ...authErr },
      },
    },
    '/asistencia/{claseId}/bloqueo': {
      patch: {
        tags: ['Asistencia'],
        summary: 'Bloquear o desbloquear el pase de lista',
        description:
          'Desbloquear (`bloqueado: false`) solo es posible el **mismo día** del pase y durante el horario de entrenamiento del grupo (o sede si el grupo no tiene override). ' +
          'La respuesta de error indica la hora actual y el rango permitido. ' +
          'Fuera de ese horario el pase queda congelado con lo guardado.\n\n**Permiso:** `asistencia.gestionar`',
        security: bearer,
        parameters: [
          { name: 'claseId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateBloqueoAsistenciaRequest' },
            },
          },
        },
        responses: { ...ok, ...forbidden, ...notFound, ...authErr },
      },
    },
    '/asistencia/{claseId}/registros/{registroId}': {
      patch: {
        tags: ['Asistencia'],
        summary: 'Actualizar registro individual de asistencia',
        description: 'Solo durante el horario de entrenamiento y con el pase desbloqueado.',
        security: bearer,
        parameters: [
          { name: 'claseId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'registroId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateRegistroAsistenciaRequest' },
            },
          },
        },
        responses: { ...ok, ...forbidden, ...notFound, ...authErr },
      },
    },

    // ── Horarios de entrenamiento ──
    '/horarios-entrenamiento': {
      get: {
        tags: ['Horarios de entrenamiento'],
        summary: 'Consultar horarios de una sede o grupo',
        description: 'Indica `sedeId` o `grupoId` (uno solo). **Permiso:** `horarios-entrenamiento.ver`',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'grupoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/horarios-entrenamiento/sede/{sedeId}': {
      put: {
        tags: ['Horarios de entrenamiento'],
        summary: 'Actualizar horarios de entrenamiento de una sede',
        description:
          'Reemplaza todos los horarios de la sede. Al crear un grupo nuevo se copian estos horarios.\n\n**Permiso:** `horarios-entrenamiento.gestionar`',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ActualizarHorariosEntrenamientoRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/horarios-entrenamiento/grupo/{grupoId}': {
      put: {
        tags: ['Horarios de entrenamiento'],
        summary: 'Actualizar horarios de entrenamiento de un grupo',
        description:
          'Reemplaza los horarios propios del grupo (override sobre la sede).\n\n**Permiso:** `horarios-entrenamiento.gestionar`',
        security: bearer,
        parameters: [
          { name: 'grupoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ActualizarHorariosEntrenamientoRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },

    // ── Temporadas ──
    '/temporadas': {
      get: {
        tags: ['Temporadas'],
        summary: 'Listar temporadas',
        description: '**Permiso:** `temporadas.ver` o `desempeno-coaches.ver`',
        security: bearer,
        parameters: [
          { name: 'activa', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Temporadas'],
        summary: 'Crear temporada',
        description:
          'Ciclo deportivo global. Si `activa: true`, desactiva las demás.\n\n**Permiso:** `temporadas.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateTemporadaRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '409': { description: 'Nombre duplicado' } },
      },
    },
    '/temporadas/activa': {
      get: {
        tags: ['Temporadas'],
        summary: 'Obtener temporada activa',
        description: '**Permiso:** `temporadas.ver` o `desempeno-coaches.ver`',
        security: bearer,
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/temporadas/{id}': {
      get: {
        tags: ['Temporadas'],
        summary: 'Detalle de temporada',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      patch: {
        tags: ['Temporadas'],
        summary: 'Actualizar temporada',
        description: 'Activar una temporada desactiva las demás.\n\n**Permiso:** `temporadas.gestionar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateTemporadaRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/temporadas/{id}/asignaciones': {
      get: {
        tags: ['Temporadas'],
        summary: 'Listar asignaciones coach-grupo',
        description:
          'Un coach puede tener varios grupos; cada grupo un solo coach por temporada.\n\n**Permiso:** `temporadas.ver`',
        security: bearer,
        parameters: [
          idParam,
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      put: {
        tags: ['Temporadas'],
        summary: 'Reemplazar asignaciones coach-grupo',
        description: 'Reemplaza todas las asignaciones de la temporada.\n\n**Permiso:** `temporadas.gestionar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpsertAsignacionesEntrenadorRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/temporadas/{id}/snapshot/{momento}': {
      post: {
        tags: ['Temporadas'],
        summary: 'Generar snapshot de alumnos (inicio o cierre)',
        description:
          'Captura el estado de alumnos en los grupos asignados. `momento`: `inicio` o `cierre`. ' +
          'Necesario para calcular retención en el reporte de desempeño.\n\n**Permiso:** `temporadas.gestionar`',
        security: bearer,
        parameters: [
          idParam,
          {
            name: 'momento',
            in: 'path',
            required: true,
            schema: { type: 'string', enum: ['inicio', 'cierre'] },
          },
        ],
        responses: {
          ...created,
          ...authErr,
          ...forbidden,
          ...notFound,
          '400': { description: 'Sin grupos asignados' },
        },
      },
    },

    // ── Desempeño coaches ──
    '/desempeno-coaches': {
      get: {
        tags: ['Desempeño coaches'],
        summary: 'Comparar desempeño de entrenadores',
        description: [
          'Métricas por coach: alumnos inicio/cierre, variación, retención, ligas/copas/torneos y títulos.',
          '',
          'Query: `temporadaId` (opcional, usa la activa), `sedeId`, `entrenadorId`.',
          '',
          '**Permiso:** `desempeno-coaches.ver`',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'temporadaId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'entrenadorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    results: { type: 'integer' },
                    data: { $ref: '#/components/schemas/DesempenoCoachesResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          '400': { description: 'Sin temporada activa' },
        },
      },
    },
    '/desempeno-coaches/{entrenadorId}': {
      get: {
        tags: ['Desempeño coaches'],
        summary: 'Detalle de desempeño de un entrenador',
        security: bearer,
        parameters: [
          {
            name: 'entrenadorId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
          { name: 'temporadaId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },

    // ── Logros competición ──
    '/logros-competicion': {
      get: {
        tags: ['Logros competición'],
        summary: 'Listar logros por temporada',
        description: '**Permiso:** `logros-competicion.ver` o `desempeno-coaches.ver`',
        security: bearer,
        parameters: [
          { name: 'temporadaId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'entrenadorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Logros competición'],
        summary: 'Registrar logro manual',
        description: '**Permiso:** `logros-competicion.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateLogroCompeticionRequest' },
            },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '400': { description: 'Datos inválidos' } },
      },
    },
    '/logros-competicion/{id}': {
      patch: {
        tags: ['Logros competición'],
        summary: 'Actualizar logro',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateLogroCompeticionRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      delete: {
        tags: ['Logros competición'],
        summary: 'Eliminar logro',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },

    // ── Inputs ──
    '/inputs': {
      get: {
        tags: ['Inputs'],
        summary: 'Listar inputs configurables',
        description:
          'Devuelve los inputs de una sede (descripción + valor). Incluye los predefinidos (Alumnos activos, Ticket promedio, Torneo completo, etc.) y los agregados manualmente.\n\n**Permiso:** `inputs.ver`',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a consultar (obligatorio para roles multi-sede)',
          },
          {
            name: 'incluirInactivos',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Si es true incluye también los inputs desactivados',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Inputs'],
        summary: 'Crear input',
        description: '**Permiso:** `inputs.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateInputRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '400': { description: 'Datos inválidos' } },
      },
    },
    '/inputs/replicar': {
      post: {
        tags: ['Inputs'],
        summary: 'Replicar inputs a otras sedes',
        description:
          'Copia inputs activos de una sede origen hacia una o más sedes destino. ' +
          'Indica `variableIds` para elegir cuáles replicar, o omítelo para replicar el conjunto según `soloManuales`. ' +
          'Variables manuales se emparejan por descripción; predefinidos por código.\n\n**Permiso:** `inputs.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ReplicarVariablesSedeRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Resultado de la replicación',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/ReplicarVariablesSedeResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
    },
    '/inputs/{id}': {
      get: {
        tags: ['Inputs'],
        summary: 'Obtener un input',
        description: '**Permiso:** `inputs.ver`',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
      patch: {
        tags: ['Inputs'],
        summary: 'Actualizar input (descripción, valor y/o activo)',
        description: '**Permiso:** `inputs.gestionar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateInputRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '400': { description: 'Datos inválidos' } },
      },
      delete: {
        tags: ['Inputs'],
        summary: 'Eliminar input',
        description:
          'Los inputs predefinidos no se borran físicamente: se desactivan (activo = false). Los creados manualmente se eliminan.\n\n**Permiso:** `inputs.gestionar`',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },

    // ── Outputs ──
    '/outputs': {
      get: {
        tags: ['Outputs'],
        summary: 'Listar outputs configurables',
        description:
          'Devuelve los outputs de una sede (descripción + valor).\n\n**Permiso:** `outputs.ver`',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a consultar (obligatorio para roles multi-sede)',
          },
          {
            name: 'incluirInactivos',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Si es true incluye también los outputs desactivados',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Outputs'],
        summary: 'Crear output',
        description: '**Permiso:** `outputs.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateOutputRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '400': { description: 'Datos inválidos' } },
      },
    },
    '/outputs/replicar': {
      post: {
        tags: ['Outputs'],
        summary: 'Replicar outputs a otras sedes',
        description:
          'Copia outputs activos de una sede origen hacia una o más sedes destino. ' +
          'Indica `variableIds` para elegir cuáles replicar, o omítelo para replicar todos los activos. ' +
          'Si ya existe la misma descripción en destino, actualiza valor y tipo.\n\n**Permiso:** `outputs.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ReplicarVariablesSedeRequest' },
            },
          },
        },
        responses: {
          '200': {
            description: 'Resultado de la replicación',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/ReplicarVariablesSedeResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
    },
    '/outputs/{id}': {
      get: {
        tags: ['Outputs'],
        summary: 'Obtener un output',
        description: '**Permiso:** `outputs.ver`',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
      patch: {
        tags: ['Outputs'],
        summary: 'Actualizar output (descripción, valor y/o activo)',
        description: '**Permiso:** `outputs.gestionar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateOutputRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '400': { description: 'Datos inválidos' } },
      },
      delete: {
        tags: ['Outputs'],
        summary: 'Eliminar output',
        description: '**Permiso:** `outputs.gestionar`',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },

    // ── Estado de resultados esperados ──
    '/estado-resultados-esperados': {
      get: {
        tags: ['Estado de resultados'],
        summary: 'Estado de resultados esperados',
        description:
          'Proyecta la utilidad esperada combinando los inputs (ingresos) con los outputs (egresos).\n\n' +
          'Solo se cuantifican en dinero los valores MONETARIOS. ' +
          'Ingresos: pares cantidad × ticket promedio de los inputs predefinidos (academia, torneo completo, torneo pago semanal) más los inputs monetarios agregados manualmente. ' +
          'Egresos: suma de los outputs monetarios.\n\n' +
          'Las CANTIDADES no se mezclan con el dinero: se agrupan y suman aparte (en `cantidades`), solo entre cantidades de la misma variable.\n\n' +
          'El cálculo es por sede.\n\n' +
          '**Permisos (ambos):** `inputs.ver` y `outputs.ver`',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a proyectar (obligatorio para roles multi-sede)',
          },
        ],
        responses: {
          '200': {
            description: 'Proyección calculada',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/EstadoResultadosEsperados' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },

    // ── Cursos de verano ──
    '/cursos-verano/estado-resultados-esperados': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Estado de resultados esperado semanal del curso',
        description:
          'Proyección semanal con inputs/outputs del curso (pares inscritos × ticket). Query: `cursoVeranoId` o `sedeId`, opcional `semana` (YYYY-Www).',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'cursoVeranoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'semana', in: 'query', schema: { type: 'string', example: '2026-W27' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/resumen-financiero': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Resumen financiero real (movimientos y pagos)',
        description: 'Filtros: `sedeId`, `cursoVeranoId`, `semana`, `desde`, `hasta`.',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'cursoVeranoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'semana', in: 'query', schema: { type: 'string', example: '2026-W27' } },
          { name: 'desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'hasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/cursos-verano': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Listar cursos de verano',
        description: '**Permiso:** `cursos-verano.ver`',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Filtra por sede (obligatorio para roles multi-sede si se quiere acotar).',
          },
          {
            name: 'incluirInactivos',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Incluye cursos dados de baja.',
          },
        ],
        responses: {
          '200': {
            description: 'Listado de cursos',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { type: 'array', items: { $ref: '#/components/schemas/CursoVerano' } },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
      post: {
        tags: ['Cursos de verano'],
        summary: 'Crear curso de verano',
        description: '**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateCursoVeranoRequest' },
            },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Obtener curso de verano',
        description:
          'Incluye precios por modalidad e inscritos desglosados (`inscritosSemanal`, `inscritosDiario`).\n\n**Permiso:** `cursos-verano.ver`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': {
            description: 'Detalle del curso',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CursoVeranoDetailResponse' },
              },
            },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
      patch: {
        tags: ['Cursos de verano'],
        summary: 'Actualizar curso de verano',
        description: '**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateCursoVeranoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      delete: {
        tags: ['Cursos de verano'],
        summary: 'Dar de baja un curso de verano (baja lógica)',
        description: '**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/inscripciones': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Listar inscritos del curso',
        description:
          'Incluye resumen por modalidad (semanal/diario). Filtros: `q` (nombre), `estatusPago`, `modalidadAsistencia`. **Permiso:** `cursos-verano.ver`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          {
            name: 'incluirInactivos',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
          },
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Buscar por nombre del inscrito' },
          {
            name: 'estatusPago',
            in: 'query',
            schema: { type: 'string', enum: ['AL_CORRIENTE', 'DEUDOR', 'INACTIVO', 'PAUSA_AUTORIZADA'] },
          },
          {
            name: 'kitBienvenidaEntregado',
            in: 'query',
            schema: { type: 'string', enum: ['true', 'false'] },
            description: 'Filtrar por kit de bienvenida entregado o pendiente',
          },
          {
            name: 'modalidadAsistencia',
            in: 'query',
            schema: { type: 'string', enum: ['SEMANAL', 'DIARIO'] },
            description: 'Filtra solo inscritos por semana o por día',
          },
        ],
        responses: {
          '200': {
            description: 'Inscritos y resumen por modalidad',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        resumen: {
                          type: 'object',
                          properties: {
                            total: { type: 'integer', example: 24 },
                            semanal: { type: 'integer', example: 18 },
                            diario: { type: 'integer', example: 6 },
                            precioSemanal: { type: 'number', example: 1200 },
                            precioDiario: { type: 'number', example: 350 },
                            kitBienvenida: {
                              type: 'object',
                              properties: {
                                entregados: { type: 'integer', example: 18 },
                                pendientes: { type: 'integer', example: 6 },
                              },
                            },
                          },
                        },
                        inscripciones: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/InscripcionCursoVerano' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
      post: {
        tags: ['Cursos de verano'],
        summary: 'Inscribir participante (alumno de academia o externo)',
        description: '**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateInscripcionCursoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/inscripciones/copiar': {
      post: {
        tags: ['Cursos de verano'],
        summary: 'Copiar alumnos de academia al curso',
        description:
          'Copia alumnos de academia al curso evitando duplicados. Permite **multisede**: el alumno puede ser de otra sede distinta al curso (según permisos del usuario). ' +
          'Busca con GET .../alumnos-academia/buscar y envía `alumnos: [{ alumnoId, modalidadAsistencia? }]`, o usa `alumnoIds` / `grupoId`.\n\n**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CopiarAlumnosCursoRequest' } },
          },
        },
        responses: {
          '201': {
            description: 'Resultado de la copia',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        copiados: { type: 'integer', example: 12 },
                        omitidosYaInscritos: { type: 'integer', example: 3 },
                        totalCandidatos: { type: 'integer', example: 15 },
                      },
                    },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
    },
    '/cursos-verano/{id}/inscripciones/{inscripcionId}/alta-academia': {
      post: {
        tags: ['Cursos de verano'],
        summary: 'Pasar inscrito de curso de verano a academia',
        description:
          'Crea un alumno de academia con el perfil completo de la inscripción (mismos campos que Alumno) ' +
          'o vincula un `alumnoId` existente. Reutiliza `numeroCliente` de la inscripción al crear. ' +
          'Enlaza la inscripción y, por defecto, las notas de pago CV sin alumno.\n\n' +
          '**Permisos:** `cursos-verano.inscripciones.gestionar` + `alumnos.gestionar`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          {
            name: 'inscripcionId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  grupoId: {
                    type: 'string',
                    format: 'uuid',
                    description: 'Obligatorio al crear alumno nuevo',
                  },
                  alumnoId: {
                    type: 'string',
                    format: 'uuid',
                    description: 'Si se envía, vincula este alumno en lugar de crear uno',
                  },
                  numero: { type: 'integer', description: 'Número de lista (único dentro de la sede)' },
                  nombre: { type: 'string' },
                  apellido: { type: 'string' },
                  fechaNac: { type: 'string', format: 'date' },
                  tipoMiembro: { type: 'string', enum: ['SOCIO', 'EXTERNO'] },
                  telefono: { type: 'string', description: 'Teléfono padre/tutor 1' },
                  padreTutor: { type: 'string' },
                  padreTutorEmail: { type: 'string', format: 'email' },
                  padreTutor2: { type: 'string' },
                  padreTutor2Telefono: { type: 'string' },
                  padreTutor2Email: { type: 'string', format: 'email' },
                  clasificacionEP: { type: 'string' },
                  fotoUrl: { type: 'string' },
                  esPrueba: { type: 'boolean' },
                  estatusInscripcion: { $ref: '#/components/schemas/EstatusInscripcion' },
                  vincularNotas: {
                    type: 'boolean',
                    default: true,
                    description: 'Enlaza notas CV sin alumnoId al nuevo/vinculado alumno',
                  },
                },
              },
            },
          },
        },
        responses: {
          ...created,
          ...authErr,
          ...forbidden,
          ...notFound,
          '409': { description: 'La inscripción ya tiene alumno, o el alumno ya está en el curso' },
        },
      },
    },
    '/cursos-verano/{id}/inscripciones/{inscripcionId}': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Obtener un inscrito (para editar)',
        description:
          'Devuelve el perfil completo del inscrito (mismos campos que Alumno) más adeudos.\n\n' +
          '**Permiso:** `cursos-verano.inscripciones.ver`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'inscripcionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
      patch: {
        tags: ['Cursos de verano'],
        summary: 'Editar inscrito de curso de verano',
        description:
          'Actualiza el perfil del inscrito (nombre, tutores, teléfono, modalidad, estatus, kit, activo, etc.).\n\n' +
          '**Permiso:** `cursos-verano.inscripciones.gestionar`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'inscripcionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateInscripcionCursoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      delete: {
        tags: ['Cursos de verano'],
        summary: 'Eliminar un inscrito del curso',
        description: '**Permiso:** `cursos-verano.inscripciones.gestionar`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'inscripcionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/ingresos': {
      post: {
        tags: ['Cursos de verano'],
        summary: 'Registrar ingreso del curso',
        description:
          'Registra un ingreso (cuota u otro) como movimiento financiero ligado al curso. ' +
          'Se refleja automáticamente en los reportes de caja y ventas.\n\n**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateIngresoCursoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/gastos': {
      post: {
        tags: ['Cursos de verano'],
        summary: 'Registrar gasto del curso',
        description:
          'Registra un egreso como movimiento financiero ligado al curso. ' +
          'Se refleja automáticamente en los reportes de caja y ventas.\n\n**Permiso:** `cursos-verano.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateGastoCursoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/movimientos': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Historial de ingresos y gastos del curso',
        description: '**Permiso:** `cursos-verano.ver`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          {
            name: 'tipo',
            in: 'query',
            schema: { type: 'string', enum: ['INGRESO', 'EGRESO'] },
          },
          { name: 'desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'hasta', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'semana', in: 'query', schema: { type: 'string', example: '2026-W27' } },
          { name: 'clave', in: 'query', schema: { type: 'string' } },
          { name: 'metodoPago', in: 'query', schema: { type: 'string' } },
          { name: 'inscripcionId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'q', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          '200': {
            description: 'Movimientos y totales del curso',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        totalIngresos: { type: 'number', example: 36000 },
                        totalEgresos: { type: 'number', example: 8000 },
                        neto: { type: 'number', example: 28000 },
                        cantidad: { type: 'integer', example: 30 },
                        movimientos: { type: 'array', items: { type: 'object' } },
                      },
                    },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
    },
    '/cursos-verano/{id}/alumnos-academia/buscar': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Buscar alumnos de academia para copiar al curso',
        description: 'Autocompletado con flag `yaInscritoEnCurso`.',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'Filtra por sede (multisede: opcional, busca en todas)' },
          { name: 'grupoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/pagos': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Listar pagos del curso',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'inscripcionId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'concepto', in: 'query', schema: { type: 'string', enum: ['INSCRIPCION', 'SEMANAL', 'DIARIO', 'OTRO'] } },
          { name: 'semana', in: 'query', schema: { type: 'string', example: '2026-W27' } },
          { name: 'q', in: 'query', schema: { type: 'string' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      post: {
        tags: ['Cursos de verano'],
        summary: 'Registrar pago (parcial, cuotas o adelantado)',
        description:
          'Pagos parciales hasta cubrir inscripción o cuota. `cantidad` para semanas/días adelantados. Respuesta incluye `adeudos` con lo que falta.',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['inscripcionId', 'concepto'],
                properties: {
                  inscripcionId: { type: 'string', format: 'uuid' },
                  concepto: { type: 'string', enum: ['INSCRIPCION', 'SEMANAL', 'DIARIO', 'OTRO'] },
                  monto: { type: 'number', description: 'Opcional; parcial o total. Default: falta pendiente.' },
                  cantidad: { type: 'integer', minimum: 1, description: 'Semanas o días a cubrir (adelantado)' },
                  semana: { type: 'string', example: '2026-W27' },
                  fechaInicio: { type: 'string', format: 'date', description: 'Primer día (modalidad DIARIO)' },
                  tipoDescuentoId: { type: 'string', format: 'uuid' },
                  montoDescuento: { type: 'number' },
                  motivoDescuento: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/pagos/{pagoId}/cancelar': {
      post: {
        tags: ['Cursos de verano'],
        summary: 'Cancelar pago del curso de verano',
        description:
          'Cancela un pago con clave de autorización de admin. Recalcula adeudos y estatus del inscrito.\n\n**Permiso:** `pagos.cancelar`',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'pagoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CancelarPagoModuloRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '403': { description: 'Clave inválida o expirada' },
          '409': { description: 'Pago ya cancelado' },
        },
      },
    },
    '/cursos-verano/{id}/inscripciones/{inscripcionId}/adeudos': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Adeudos del inscrito (inscripción + cuota actual)',
        description: 'Muestra precio, pagado, falta por cubrir y semanas/días adelantados.',
        security: bearer,
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'inscripcionId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'semana', in: 'query', schema: { type: 'string', example: '2026-W27' } },
          { name: 'fecha', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/inputs': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Listar inputs del curso',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      post: {
        tags: ['Cursos de verano'],
        summary: 'Crear input manual del curso',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/outputs': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Listar outputs del curso',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      post: {
        tags: ['Cursos de verano'],
        summary: 'Crear output del curso',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/cursos-verano/{id}/descuentos': {
      get: {
        tags: ['Cursos de verano'],
        summary: 'Descuentos predefinidos del curso',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      put: {
        tags: ['Cursos de verano'],
        summary: 'Configurar descuentos del curso',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },

    // ── Descuentos ──
    '/descuentos/tipos': {
      get: {
        tags: ['Descuentos'],
        summary: 'Listar tipos de descuento activos (con monto predefinido por sede)',
        description: [
          'Devuelve el catálogo de tipos activos.',
          'Si el usuario tiene sede fija, o se envía `?sedeId=`, cada tipo incluye `monto` y `modoDescuento` configurados para esa sede.',
          '',
          '**Permiso:** `descuentos.ver`',
        ].join('\n'),
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'uuid' },
            description: 'Obligatorio para ADMIN/CONTADOR si se quiere el monto predefinido. Coordinador usa su sede.',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Descuentos'],
        summary: 'Crear tipo de descuento de academia',
        description: '**Permiso:** `descuentos.configurar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateTipoDescuentoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '409': { description: 'Clave duplicada' } },
      },
    },
    '/descuentos/tipos/{id}': {
      patch: {
        tags: ['Descuentos'],
        summary: 'Actualizar tipo de descuento de academia',
        description: '**Permiso:** `descuentos.configurar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateTipoDescuentoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '409': { description: 'Clave duplicada' } },
      },
      delete: {
        tags: ['Descuentos'],
        summary: 'Eliminar tipo de descuento de academia',
        description: 'Baja lógica: activo = false.\n\n**Permiso:** `descuentos.configurar`',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden },
      },
    },
    '/descuentos/montos': {
      get: {
        tags: ['Descuentos'],
        summary: 'Listar montos predefinidos de descuentos por sede',
        description:
          'Devuelve todos los tipos de descuento activos con modo (MONTO o PORCENTAJE) y valor configurado por sede.',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a consultar (obligatorio para ADMIN/CONTADOR/GERENTE_ZONA)',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      put: {
        tags: ['Descuentos'],
        summary: 'Configurar montos predefinidos de descuentos',
        description: 'ADMIN, COORDINADOR y GERENTE_ZONA. Upsert por sede y tipo de descuento.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpsertMontosDescuentoRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },

    // ── Descuentos torneos ──
    '/descuentos-torneos/claves': {
      get: {
        tags: ['Descuentos torneos'],
        summary: 'Listar claves de ingreso de torneos activas',
        description:
          'Claves activas de torneos (TIN, LIG, INT, etc.). Equivalente a `/api/v1/descuentos-torneos/claves`.\n\n**Permiso:** `descuentos.ver`',
        security: bearer,
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Descuentos torneos'],
        summary: 'Crear clave de descuento de torneo',
        description: '**Permiso:** `descuentos.configurar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateClaveDescuentoTorneoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '400': { description: 'Categoría inválida' }, '409': { description: 'Clave duplicada' } },
      },
    },
    '/descuentos-torneos/claves/{id}': {
      patch: {
        tags: ['Descuentos torneos'],
        summary: 'Actualizar clave de descuento de torneo',
        description: '**Permiso:** `descuentos.configurar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateClaveDescuentoTorneoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '400': { description: 'Categoría inválida' }, '409': { description: 'Clave duplicada' } },
      },
      delete: {
        tags: ['Descuentos torneos'],
        summary: 'Eliminar clave de descuento de torneo',
        description: 'Baja lógica: activo = false.\n\n**Permiso:** `descuentos.configurar`',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr, ...forbidden, '400': { description: 'No corresponde a torneo' } },
      },
    },
    '/descuentos-torneos/montos': {
      get: {
        tags: ['Descuentos torneos'],
        summary: 'Listar descuentos predefinidos por clave de ingreso de torneos y sede',
        description:
          'Descuentos configurados por sede (MONTO o PORCENTAJE). Equivalente a `/api/v1/descuentos-torneos/montos`.\n\n**Permiso:** `descuentos.ver`',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a consultar (obligatorio para ADMIN/CONTADOR/GERENTE_ZONA)',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      put: {
        tags: ['Descuentos torneos'],
        summary: 'Configurar descuentos predefinidos por clave de ingreso de torneos',
        description:
          'Configurar/actualizar descuentos. Upsert por sede y clave de ingreso. Equivalente a `/api/v1/descuentos-torneos/montos`.\n\n**Permiso:** `descuentos.configurar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpsertMontosDescuentoTorneoRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },

    // ── Claves de ingreso ──
    '/claves-ingreso/montos': {
      get: {
        tags: ['Claves de ingreso'],
        summary: 'Listar montos predefinidos por clave de ingreso',
        description:
          'Devuelve todas las claves activas con el monto configurado para la sede. ADMIN y CONTADOR deben enviar sedeId; el coordinador consulta su sede.',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a consultar (obligatorio para ADMIN/CONTADOR)',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      put: {
        tags: ['Claves de ingreso'],
        summary: 'Configurar montos predefinidos por clave de ingreso',
        description: 'Solo ADMIN y COORDINADOR. Upsert por sede y clave de ingreso.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpsertMontosClaveIngresoRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/claves-ingreso': {
      get: {
        tags: ['Claves de ingreso'],
        summary: 'Listar claves de ingreso',
        security: bearer,
        parameters: [
          { name: 'activo', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Claves de ingreso'],
        summary: 'Crear clave de ingreso (solo ADMIN)',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateClaveIngresoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '409': { description: 'Clave duplicada' } },
      },
    },
    '/claves-ingreso/{id}': {
      get: {
        tags: ['Claves de ingreso'],
        summary: 'Obtener clave de ingreso por ID',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
      patch: {
        tags: ['Claves de ingreso'],
        summary: 'Actualizar clave de ingreso (solo ADMIN)',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateClaveIngresoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, '409': { description: 'Clave duplicada' } },
      },
      delete: {
        tags: ['Claves de ingreso'],
        summary: 'Dar de baja clave de ingreso (solo ADMIN)',
        description: 'Baja lógica: activo = false',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },

    // ── Claves de egreso ──
    '/claves-egreso': {
      get: {
        tags: ['Claves de egreso'],
        summary: 'Listar claves de egreso',
        security: bearer,
        parameters: [
          { name: 'activo', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Claves de egreso'],
        summary: 'Crear clave de egreso (solo ADMIN)',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateClaveEgresoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '409': { description: 'Clave duplicada' } },
      },
    },
    '/claves-egreso/{id}': {
      get: {
        tags: ['Claves de egreso'],
        summary: 'Obtener clave de egreso por ID',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
      patch: {
        tags: ['Claves de egreso'],
        summary: 'Actualizar clave de egreso (solo ADMIN)',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateClaveEgresoRequest' } },
          },
        },
        responses: { ...ok, ...notFound, ...authErr, '409': { description: 'Clave duplicada' } },
      },
      delete: {
        tags: ['Claves de egreso'],
        summary: 'Dar de baja clave de egreso (solo ADMIN)',
        description: 'Baja lógica: activo = false',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...notFound, ...authErr },
      },
    },

    // ── Movimientos ──
    '/movimientos/categorias': {
      get: {
        tags: ['Movimientos'],
        summary: 'Catálogo de tipos y categorías financieras',
        security: bearer,
        responses: {
          '200': {
            description: 'tipos, categoriasIngreso, categoriasEgreso, clavesIngreso, clavesEgreso, metodosPago',
          },
          ...authErr,
        },
      },
    },
    '/movimientos': {
      get: {
        tags: ['Movimientos'],
        summary: 'Listar movimientos financieros',
        security: bearer,
        parameters: [
          { name: 'jugadorId', in: 'query', schema: { type: 'string' }, example: 'jug-21' },
          { name: 'grupoId', in: 'query', schema: { type: 'string' }, example: 'grupo-gdl-sub12' },
          { name: 'sedeId', in: 'query', schema: { type: 'string' }, example: 'sede-cdmx' },
          { name: 'tipo', in: 'query', schema: { $ref: '#/components/schemas/TipoMovimiento' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr },
      },
      post: {
        tags: ['Movimientos'],
        summary: 'Registrar movimiento (ingreso, egreso, nómina, gasto, etc.)',
        description: [
          '**Ejemplos de tipo:**',
          '- `descuento` / `pago` / `mensualidad` → requiere jugadorId + grupoId',
          '- `nomina` / `gasto` / `egreso` / `aportacion` / `retiro` → requiere sedeId',
        ].join('\n'),
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/PostMovimientoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...notFound },
      },
    },
    '/movimientos/pagos/{pagoId}/cancelar': {
      post: {
        tags: ['Movimientos'],
        summary: 'Cancelar pago de academia',
        description:
          'Cancela un pago de academia (tabla Pago) con clave de autorización de admin. Elimina nota y movimiento vinculados.\n\n**Permiso:** `pagos.cancelar`',
        security: bearer,
        parameters: [
          { name: 'pagoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CancelarPagoModuloRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '403': { description: 'Clave inválida o expirada' },
          '409': { description: 'Pago ya cancelado' },
        },
      },
    },
    '/movimientos/{movimientoId}/cancelar': {
      post: {
        tags: ['Movimientos'],
        summary: 'Cancelar egreso',
        description:
          'Cancela un egreso (gasto, nómina o retiro) con clave de autorización de admin. ' +
          'Elimina la nota de egreso y el movimiento. No aplica a movimientos vinculados a un pago de ingreso.\n\n**Permiso:** `pagos.cancelar`',
        security: bearer,
        parameters: [
          {
            name: 'movimientoId',
            in: 'path',
            required: true,
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CancelarPagoModuloRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '403': { description: 'Clave inválida o expirada' },
          '409': { description: 'Egreso ya cancelado' },
        },
      },
    },

    // ── Egresos corporativos ──
    '/egresos-corporativos/claves': {
      get: {
        tags: ['Egresos corporativos'],
        summary: 'Claves permitidas para egresos corporativos',
        security: bearer,
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/egresos-corporativos/resumen': {
      get: {
        tags: ['Egresos corporativos'],
        summary: 'Resumen de egresos corporativos por sede',
        description: 'Misma agrupación usada en `GET /dashboard/ventas/resumen` (egresosCorporativos).',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/egresos-corporativos': {
      get: {
        tags: ['Egresos corporativos'],
        summary: 'Listar egresos corporativos',
        description: [
          'Movimientos de egreso con claves OTR, PAP, SER, MAN, MEJ, TRA, PRE, REM, TOR, DEP.',
          '**Auth:** ADMIN, CONTADOR o COORDINADOR (este último solo su sede).',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Egresos corporativos'],
        summary: 'Registrar egreso corporativo',
        description: '**Auth:** ADMIN, CONTADOR o COORDINADOR (solo en su sede asignada).',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/PostEgresoCorporativoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, '400': { description: 'Clave no corporativa' } },
      },
    },

    // ── Torneos ──
    '/torneos/tipos': {
      get: {
        tags: ['Torneos'],
        summary: 'Listar tipos de torneo y cargos activos',
        description:
          'Catálogo de plantillas: ligas/copas (TORNEO), sanciones, permisos y registros. Filtro opcional por categoria.',
        security: bearer,
        parameters: [
          {
            name: 'categoria',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['TORNEO', 'SANCION', 'PERMISO', 'REGISTRO'],
            },
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/torneos/montos': {
      get: {
        tags: ['Torneos'],
        summary: 'Listar montos predefinidos por tipo y sede',
        description:
          'Devuelve tipos activos con monto configurado. Ligas: inscripción o cobro por partido. Sanciones, permisos y registros: monto fijo por sede.',
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            schema: { type: 'string', format: 'uuid' },
            description: 'Sede a consultar (obligatorio para ADMIN/CONTADOR/GERENTE_ZONA)',
          },
          {
            name: 'categoria',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['TORNEO', 'SANCION', 'PERMISO', 'REGISTRO'],
            },
            description: 'Filtrar por categoría (ej. SANCION para solo sanciones)',
          },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      put: {
        tags: ['Torneos'],
        summary: 'Configurar montos predefinidos por tipo de torneo',
        description: 'ADMIN, COORDINADOR y GERENTE_ZONA. Upsert por sede y tipo de torneo.',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpsertMontosTipoTorneoRequest' },
            },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/torneos/buscar': {
      get: {
        tags: ['Torneos'],
        summary: 'Autocompletado de equipos y jugadores',
        description: [
          'Busca por nombre de equipo, representante, liga/torneo o jugador.',
          'Ejemplo con `q=Ale`:',
          '- Alemania, Liga Española, Representante: Luis Martínez',
          '- Alejandro González, Equipo Los Tornados, Liga Inglesa',
          '',
          'Al seleccionar un resultado use `GET /torneos/equipos/{equipoId}/hoja`.',
          '**Auth:** ADMIN, CONTADOR, COORDINADOR o ENTRENADOR.',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', example: 'Ale' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 15 } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/torneos/deudores': {
      get: {
        tags: ['Torneos'],
        summary: 'Deudores de torneos (todos, por torneo o por equipo)',
        description: [
          'Devuelve los equipos con adeudo pendiente.',
          '',
          '- Sin filtros: **todos los torneos** accesibles.',
          '- `torneoId`: solo los equipos de ese torneo.',
          '- `equipoId`: solo ese equipo.',
          '- `mesHasta` (YYYY-MM, por defecto el mes actual) y `meses` (1–6, por defecto 6) definen la',
          '  ventana `[mesHasta - (meses-1), mesHasta]`, **máximo 6 meses**.',
          '',
          'Cálculo dentro de la ventana: **SEMANAL** = partidos jugados − pagos; **TORNEO_COMPLETO** =',
          'monto pactado (o inscripción) − pagos.',
          '',
          '**Permiso:** `torneos.ver`',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'torneoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'equipoId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'mesHasta', in: 'query', schema: { type: 'string', example: '2026-06' }, description: 'YYYY-MM' },
          { name: 'meses', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 6, default: 6 } },
        ],
        responses: {
          '200': {
            description: 'Listado de equipos deudores con totales',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/DeudoresTorneoResponse' },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/torneos/equipos/{equipoId}/hoja': {
      get: {
        tags: ['Torneos'],
        summary: 'Ficha del equipo con resumen financiero',
        description: [
          'Incluye nombre del equipo, representante, tipo de pago y adeudo.',
          '- **TORNEO_COMPLETO:** monto total, pagos realizados y monto adeudado.',
          '- **SEMANAL:** monto de partidos jugados, pagos y monto adeudado.',
        ].join('\n'),
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}/pagos': {
      post: {
        tags: ['Torneos'],
        summary: 'Registrar pago de un equipo de torneo',
        description: [
          'Registra un pago del equipo. Genera además un MovimientoFinanciero (INGRESO) en la sede del torneo para reflejarse en caja/ventas, clasificado por tipo de pago (TORNEO_COMPLETO→TIN, SEMANAL→LIG).',
          'Si se envía `montoDescuento`, se registra también un movimiento DESCUENTO y el descuento cubre adeudo igual que un pago.',
          '',
          '**Permiso:** `torneos.gestionar`',
        ].join('\n'),
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreatePagoTorneoEquipoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/torneos/equipos/{equipoId}/pagos/{pagoId}/cancelar': {
      post: {
        tags: ['Torneos'],
        summary: 'Cancelar pago de equipo de torneo',
        description:
          'Cancela un pago del equipo con clave de autorización de admin. Elimina el ingreso y el descuento asociado si aplica. Devuelve el resumen financiero actualizado.\n\n**Permiso:** `pagos.cancelar`',
        security: bearer,
        parameters: [
          { name: 'equipoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'pagoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CancelarPagoModuloRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '403': { description: 'Clave inválida o expirada' },
          '409': { description: 'Pago ya cancelado' },
        },
      },
    },
    '/torneos/ingresos': {
      get: {
        tags: ['Torneos'],
        summary: 'Historial de otros ingresos de torneo',
        description: [
          'Lista los ingresos de torneo distintos a la mensualidad/cuota (los registrados vía `/torneos/equipos/{equipoId}/ingresos`).',
          'Filtrable por `equipoId` o `torneoId` y por rango de fechas. Para roles de sede fija se limita a su sede.',
          '',
          '**Permiso:** `torneos.ver`',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'equipoId', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'Filtrar por equipo' },
          { name: 'torneoId', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'Filtrar por torneo' },
          { name: 'desde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'hasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}/ingresos': {
      post: {
        tags: ['Torneos'],
        summary: 'Registrar ingreso de torneo distinto a la mensualidad',
        description: [
          'Registra un ingreso del equipo distinto a la cuota/mensualidad (inscripción, uniformes, registros, sanciones, eventos, etc.).',
          'A diferencia de `/pagos`, NO crea un PagoTorneoEquipo ni reduce el adeudo del equipo: solo genera un MovimientoFinanciero (INGRESO) en la sede del torneo, clasificado por la `clave` de ingreso indicada (UNI, REG, SAN, INT, etc.).',
          '',
          '**Permiso:** `torneos.gestionar`',
        ].join('\n'),
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateIngresoTorneoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/torneos/equipos/{equipoId}/resultado': {
      patch: {
        tags: ['Torneos', 'Logros competición'],
        summary: 'Registrar resultado del equipo (campeón / posición)',
        description: [
          'Actualiza `campeon` y `posicionFinal` del equipo. Con `sincronizarLogro: true` crea o actualiza',
          'un logro en la temporada activa (o la indicada en `temporadaId`).',
          '',
          '**Permiso:** `torneos.gestionar` o `logros-competicion.gestionar`',
        ].join('\n'),
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ResultadoEquipoTorneoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/torneos/equipos/{equipoId}/activo': {
      patch: {
        tags: ['Torneos'],
        summary: 'Activar o inactivar equipo de torneo',
        description:
          'Actualiza `activo` y guarda `fechaActivacion` / `fechaDesactivacion`. Al inactivar también desactiva membresías de jugadores y alumnos.\n\n**Permiso:** `torneos.gestionar`',
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SetActivoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}': {
      get: {
        tags: ['Torneos'],
        summary: 'Detalle de equipo con jugadores mayores y de academia',
        description: 'Devuelve el equipo, su torneo y ambos tipos de integrantes (jugadores mayores y alumnos de academia).\n\n**Permiso:** `torneos.ver`',
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      patch: {
        tags: ['Torneos'],
        summary: 'Actualizar equipo de torneo',
        description: 'Actualiza datos del equipo (nombre, representante, monto pactado, campeon, posicionFinal, activo). Puede mover el equipo a otro torneo con `torneoId`.\n\n**Permiso:** `torneos.gestionar`',
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateEquipoTorneoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      delete: {
        tags: ['Torneos'],
        summary: 'Eliminar equipo de torneo',
        description: 'Baja lógica del equipo (preserva historial financiero) y desactiva las membresías de jugadores mayores y de academia.\n\n**Permiso:** `torneos.gestionar`',
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}/jugadores': {
      get: {
        tags: ['Torneos'],
        summary: 'Listar jugadores de un equipo',
        description: 'Jugadores activos relacionados al equipo.\n\n**Permiso:** `torneos.ver`',
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      post: {
        tags: ['Torneos'],
        summary: 'Agregar/relacionar jugador a un equipo',
        description: [
          'Relaciona un jugador a un equipo. Puede usar un jugador existente (`jugadorMayorId`)',
          'o crear uno nuevo enviando `nombre` y `apellido`. Si ya existe la relación, la reactiva.',
          '',
          '**Permiso:** `torneos.gestionar`',
        ].join('\n'),
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AsignarJugadorEquipoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}/jugadores/{jugadorMayorId}': {
      patch: {
        tags: ['Torneos'],
        summary: 'Actualizar jugador dentro de un equipo',
        description: [
          'Actualiza la relación (número de camiseta, activo) y/o los datos del jugador',
          '(nombre, apellido, teléfono, email).',
          '',
          '**Permiso:** `torneos.gestionar`',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'jugadorMayorId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateJugadorEquipoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      delete: {
        tags: ['Torneos'],
        summary: 'Quitar jugador de un equipo',
        description: 'Elimina la relación jugador-equipo (no borra al jugador del catálogo).\n\n**Permiso:** `torneos.gestionar`',
        security: bearer,
        parameters: [
          { name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'jugadorMayorId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}/alumnos': {
      get: {
        tags: ['Torneos'],
        summary: 'Listar alumnos de academia de un equipo',
        description: 'Alumnos (jugadores de academia) activos relacionados al equipo.\n\n**Permiso:** `torneos.ver`',
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      post: {
        tags: ['Torneos'],
        summary: 'Relacionar alumno de academia a un equipo',
        description: [
          'Relaciona un alumno existente (de academia) a un equipo de torneo.',
          'Si ya existe la relación, la reactiva.',
          '',
          '**Permiso:** `torneos.gestionar`',
        ].join('\n'),
        security: bearer,
        parameters: [{ name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/AsignarAlumnoEquipoRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/equipos/{equipoId}/alumnos/{alumnoId}': {
      patch: {
        tags: ['Torneos'],
        summary: 'Actualizar alumno dentro de un equipo',
        description: 'Actualiza la relación (número de camiseta, activo).\n\n**Permiso:** `torneos.gestionar`',
        security: bearer,
        parameters: [
          { name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'alumnoId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateAlumnoEquipoRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      delete: {
        tags: ['Torneos'],
        summary: 'Quitar alumno de un equipo',
        description: 'Elimina la relación alumno-equipo (no borra al alumno).\n\n**Permiso:** `torneos.gestionar`',
        security: bearer,
        parameters: [
          { name: 'equipoId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'alumnoId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos': {
      get: {
        tags: ['Torneos'],
        summary: 'Listar torneos',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          { name: 'activo', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Torneos'],
        summary: 'Crear torneo',
        security: bearer,
        responses: { ...created, ...authErr, ...forbidden },
      },
    },
    '/torneos/{id}': {
      get: {
        tags: ['Torneos'],
        summary: 'Detalle de torneo con equipos',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
      patch: {
        tags: ['Torneos'],
        summary: 'Actualizar torneo',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/{id}/equipos': {
      post: {
        tags: ['Torneos'],
        summary: 'Registrar equipo en torneo',
        security: bearer,
        parameters: [idParam],
        responses: { ...created, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/torneos/jugadores-mayores': {
      get: {
        tags: ['Torneos'],
        summary: 'Listar jugadores mayores',
        security: bearer,
        parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden },
      },
      post: {
        tags: ['Torneos'],
        summary: 'Crear jugador mayor',
        security: bearer,
        responses: { ...created, ...authErr, ...forbidden },
      },
    },

    // ── Dashboard (Auditoría del dueño) ──
    '/dashboard/ventas/resumen': {
      get: {
        tags: ['Dashboard'],
        summary: 'Cuadre de ventas por sede (administrador)',
        description: [
          'Reporte tipo hoja «Cuadrar efectivo y ventas esperadas».',
          '',
          'Por cada sede devuelve:',
          '- **Academia** (claves ACA, CUI, CUV, REG, UNI): niños activos, ticket promedio, venta reportada/esperada',
          '- **Torneos pago completo** (TIN, INT) y **pago semanal** (LIG)',
          '- **Otros ingresos** (claves restantes)',
          '- **Pagos directos** de egreso: renta (CAN, INS), árbitros (ARB), nómina (ADM, COA, BON)',
          '- **Egresos corporativos**: OTR, PAP, SER, MAN, MEJ, TRA, PRE, REM, TOR, DEP',
          '- **Neto después de corporativos** = ventas − pagos directos − egresos corporativos',
          '',
          'Sin `fechaDesde`/`fechaHasta` usa el mes calendario actual.',
          '**Auth:** JWT (rol ADMIN o CONTADOR).',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' }, description: 'Filtrar una sede' },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          '200': {
            description: 'Resumen de ventas por sede + totales consolidados',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/VentasAdminResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/dashboard/ventas/cuadre-efectivo': {
      get: {
        tags: ['Dashboard'],
        summary: 'Cuadre de efectivo — estimado vs reportado por método de pago',
        description: [
          'Reporte tipo hoja «Cuadrar efectivo y ventas esperadas» (sección inferior).',
          '',
          'Por cada sede devuelve ventas desglosadas en **efectivo**, **transferencias** y **tarjetas**:',
          '- Ventas estimadas (proyección repartida según mezcla reportada)',
          '- Ventas reportadas (movimientos + pagos del periodo)',
          '- Diferencia estimado − reportado',
          '- Ratio reportado / estimado (%)',
          '- Ventas conciliadas (movimientos con `conciliado: true`)',
          '- Diferencia reportado − conciliado',
          '',
          '**Auth:** JWT (rol ADMIN o CONTADOR).',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          '200': {
            description: 'Cuadre de efectivo por sede + totales',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/CuadreEfectivoResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/dashboard/ventas/utilidad-estimada': {
      get: {
        tags: ['Dashboard'],
        summary: 'Utilidad estimada por sede',
        description: [
          'Reporte tipo hoja «Utilidad estimada».',
          '',
          'Por cada sede calcula:',
          '- Ventas esperadas y reportadas',
          '- Gastos: nómina coaches (COA), nómina admin (ADM/BON), árbitros (ARB), publicidad (PUB), corporativo (OTR…), rentas (CAN/INS)',
          '- **Utilidad con venta esperada** = ventasEsperadas − totalGastosGenerales',
          '- **Utilidad con venta reportada** = ventasReportadas − totalGastosGenerales',
          '',
          '**Auth:** JWT (rol ADMIN o CONTADOR).',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          '200': {
            description: 'Utilidad estimada por sede + totales',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/UtilidadEstimadaResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/dashboard/caja/final': {
      get: {
        tags: ['Dashboard'],
        summary: 'Caja final al día en curso',
        description: [
          'Calcula el saldo de caja hasta la fecha indicada (por defecto hoy):',
          '',
          '**cajaFinal = cajaMesPasado + ventasMesActual + aportacionesMesActual − gastosMesActual**',
          '',
          '- **cajaMesPasado:** saldo acumulado al cierre del mes anterior (ventas + aportaciones − gastos históricos)',
          '- **ventasMesActual:** ingresos del mes en curso hasta el día (movimientos INGRESO + pagos legacy)',
          '- **aportacionesMesActual:** movimientos tipo APORTACION del mes hasta el día',
          '- **gastosMesActual:** egresos del mes hasta el día (EGRESO, GASTO, NOMINA, RETIRO)',
          '',
          '**Auth:** JWT (permiso `caja.ver`).',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' }, description: 'Filtrar una sede' },
          {
            name: 'fecha',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Fecha de corte (default: hoy)',
          },
        ],
        responses: {
          '200': {
            description: 'Caja final por sede y totales consolidados',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { $ref: '#/components/schemas/CajaFinalResponse' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/dashboard/caja/corte-diario': {
      get: {
        tags: ['Dashboard'],
        summary: 'Corte diario de cobros (academia / curso de verano)',
        description: [
          'Lista los cobros y egresos de un día en una sede, con totales por método de pago.',
          '',
          '- **origen=ACADEMIA:** pagos y egresos de academia',
          '- **origen=CURSO_VERANO:** pagos y egresos de curso de verano',
          '- **origen=TODOS:** ambos (sin torneos)',
          '',
          'Respuesta incluye `totales` (ingresos), `totalesEgresos` y `neto` (ingresos − egresos).',
          '',
          '**Auth:** JWT (permiso `caja.ver`, `movimientos.ver` o `cursos-verano.movimientos.ver`).',
        ].join('\n'),
        security: bearer,
        parameters: [
          {
            name: 'sedeId',
            in: 'query',
            required: true,
            schema: { type: 'string' },
            description: 'Sede del corte',
          },
          {
            name: 'fecha',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Día único del corte (default: hoy). Ignorado si se envía fechaDesde/fechaHasta.',
          },
          {
            name: 'fechaDesde',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Inicio del rango (inclusive)',
          },
          {
            name: 'fechaHasta',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Fin del rango (inclusive)',
          },
          {
            name: 'origen',
            in: 'query',
            schema: { type: 'string', enum: ['ACADEMIA', 'CURSO_VERANO', 'TODOS'], default: 'TODOS' },
          },
        ],
        responses: {
          '200': {
            description: 'Totales por método y listado de cobros del día',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: { type: 'object' },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/dashboard/auditoria/cruce-asistencia-pagos': {
      get: {
        tags: ['Dashboard'],
        summary: 'Reporte de alertas — cruce asistencia vs pagos',
        description: [
          'Dashboard del dueño (auditoría). Cruza asistencias registradas con pagos de mensualidad.',
          '',
          '**Niveles visuales:**',
          '- `rojo`: asistió en el periodo y no pagó mensualidad',
          '- `amarillo`: asistió sin pago pero figura como al corriente (inconsistencia)',
          '- `verde`: asistió y tiene mensualidad en el periodo',
          '',
          '**Auth:** JWT vía `POST /api/v1/auth/login` (rol ADMIN o CONTADOR).',
          'En el frontend Next.js puedes usar NextAuth apuntando a este login.',
        ].join('\n'),
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string' } },
          { name: 'grupoId', in: 'query', schema: { type: 'string' } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
          {
            name: 'nivel',
            in: 'query',
            schema: { type: 'string', enum: ['rojo', 'amarillo', 'verde', 'todos'], default: 'rojo' },
          },
          { name: 'estatusPago', in: 'query', schema: { $ref: '#/components/schemas/EstatusMatricula' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
        ],
        responses: {
          '200': {
            description: 'Resumen + tabla paginada de alertas',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        resumen: {
                          type: 'object',
                          properties: {
                            periodo: {
                              type: 'object',
                              properties: {
                                desde: { type: 'string', format: 'date' },
                                hasta: { type: 'string', format: 'date' },
                              },
                            },
                            totalJugadoresConAsistencia: { type: 'integer' },
                            alertasRojas: { type: 'integer' },
                            alertasAmarillas: { type: 'integer' },
                            alertasVerdes: { type: 'integer' },
                            totalFiltrado: { type: 'integer' },
                          },
                        },
                        paginacion: {
                          type: 'object',
                          properties: {
                            page: { type: 'integer' },
                            limit: { type: 'integer' },
                            totalPaginas: { type: 'integer' },
                          },
                        },
                        alertas: {
                          type: 'array',
                          items: { $ref: '#/components/schemas/AlertaAuditoriaItem' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          ...authErr,
          ...forbidden,
        },
      },
    },
    '/asistencia/chequeo/comentarios': {
      post: {
        tags: ['Asistencia'],
        summary: 'Agregar comentario al pase de lista de doble revisión',
        description: 'Crea un comentario asociado a una clase de chequeo (doble revisión).\n\n**Permiso:** `asistencia.chequeo.gestionar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CrearComentarioRequest' } },
          },
        },
        responses: { ...created, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
    },
    '/asistencia/chequeo/comentarios/{id}': {
      patch: {
        tags: ['Asistencia'],
        summary: 'Editar comentario del chequeo',
        description: 'Solo el autor (o un rol con acceso multi-sede) puede editarlo.\n\n**Permiso:** `asistencia.chequeo.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ActualizarComentarioRequest' } },
          },
        },
        responses: { ...ok, ...authErr, ...forbidden, ...notFound, '400': { description: 'Datos inválidos' } },
      },
      delete: {
        tags: ['Asistencia'],
        summary: 'Eliminar comentario del chequeo',
        description: 'Solo el autor (o un rol con acceso multi-sede) puede eliminarlo.\n\n**Permiso:** `asistencia.chequeo.gestionar`',
        security: bearer,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },

    // ── Operación (legacy) ──
    '/api/v1/operacion/alumnos/{grupoId}': {
      get: {
        tags: ['Operación'],
        summary: 'Listar alumnos activos por grupo (cancha)',
        parameters: [
          { name: 'grupoId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { ...ok, ...notFound },
      },
    },
    '/api/v1/operacion/asistencia': {
      post: {
        tags: ['Operación'],
        summary: 'Guardar asistencia inmutable (legacy)',
        description: 'Bloquea la clase permanentemente',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/GuardarAsistenciaOperacionRequest' },
            },
          },
        },
        responses: { ...created, ...forbidden },
      },
    },

    // ── Pagos (legacy) ──
    '/api/v1/pagos': {
      post: {
        tags: ['Pagos'],
        summary: 'Registrar pago de jugador (legacy)',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/RegistroPagoRequest' } },
          },
        },
        responses: { ...created, ...notFound },
      },
    },

    // ── Correos ──
    '/correos/estado': {
      get: {
        tags: ['Correos'],
        summary: 'Estado de configuración SMTP',
        description: 'Indica si el servidor SMTP está configurado (sin exponer credenciales).\n\n**Permiso:** `correos.ver`',
        security: bearer,
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/correos/verificar': {
      post: {
        tags: ['Correos'],
        summary: 'Verificar conexión SMTP',
        description: 'Prueba la conexión con el servidor de correo.\n\n**Permiso:** `correos.enviar`',
        security: bearer,
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          '503': { description: 'SMTP no configurado o conexión fallida' },
        },
      },
    },
    '/correos/prueba': {
      post: {
        tags: ['Correos'],
        summary: 'Enviar correo de prueba',
        description: 'Envía un correo de prueba al destinatario indicado.\n\n**Permiso:** `correos.enviar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SendTestEmailRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          '400': { description: 'Datos inválidos' },
          '503': { description: 'SMTP no configurado' },
        },
      },
    },
    '/correos/enviar': {
      post: {
        tags: ['Correos'],
        summary: 'Enviar correo',
        description: 'Envía un correo genérico con asunto y cuerpo en texto o HTML.\n\n**Permiso:** `correos.enviar`',
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SendEmailRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          '400': { description: 'Datos inválidos' },
          '503': { description: 'SMTP no configurado' },
        },
      },
    },
    '/correos/notas-pago/{id}/enviar': {
      post: {
        tags: ['Correos'],
        summary: 'Enviar nota de pago por correo',
        description:
          'Genera el PDF de la nota y lo envía como adjunto. El cuerpo incluye resumen del pago y descuento si aplica.\n\n**Permiso:** `correos.enviar`',
        security: bearer,
        parameters: [idParam],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/SendNotaPagoEmailRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '400': { description: 'Datos inválidos' },
          '503': { description: 'SMTP no configurado' },
        },
      },
    },

    // ── Notas de pago (múltiples) ──
    '/notas-pago/multiples': {
      post: {
        tags: ['Notas de pago'],
        summary: 'Obtener varias notas de pago',
        description: [
          'Devuelve el detalle de varias notas en un solo request.',
          'Puedes combinar `ids`, `folios` y/o `grupoCobroId`.',
          '',
          '**Permisos:** `movimientos.ver` o `cursos-verano.pagos.ver` (u otros de notas).',
        ].join('\n'),
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/NotasPagoMultiplesRequest' } },
          },
        },
        responses: {
          ...ok,
          ...authErr,
          ...forbidden,
          ...notFound,
          '400': { description: 'Datos inválidos o más de 50 notas' },
        },
      },
    },
    '/notas-pago/multiples/pdf': {
      post: {
        tags: ['Notas de pago'],
        summary: 'PDF de varias notas (una página por nota)',
        description: [
          'Genera un PDF con **una página por cada nota**.',
          'Para un solo comprobante consolidado usa `POST /notas-pago/unificar/pdf`.',
          'Mismos criterios: `ids`, `folios`, `grupoCobroId`.',
          'Query `?inline=true` abre en navegador.',
        ].join('\n'),
        security: bearer,
        parameters: [
          {
            name: 'inline',
            in: 'query',
            required: false,
            schema: { type: 'boolean', default: false },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/NotasPagoMultiplesRequest' } },
          },
        },
        responses: {
          '200': {
            description: 'PDF multipágina',
            content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
          '400': { description: 'Datos inválidos o más de 50 notas' },
        },
      },
    },
    '/notas-pago/unificar': {
      post: {
        tags: ['Notas de pago'],
        summary: 'Unificar y guardar varias notas',
        description: [
          'Consolida varias notas en **un comprobante unificado persistido** (folio `NPU-…` / `NEU-…`).',
          'Queda enlazado a cada nota individual: en el historial de movimientos/pagos verás `notaPago.notaUnificada`.',
          'Si el mismo conjunto ya existe, reutiliza la unificada.',
          'Todas deben ser de la misma sede y del mismo tipo (solo pagos o solo egresos).',
        ].join('\n'),
        security: bearer,
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/NotasPagoMultiplesRequest' } },
          },
        },
        responses: {
          ...created,
          ...authErr,
          ...forbidden,
          ...notFound,
          '400': { description: 'Notas de distinta sede/tipo o datos inválidos' },
          '409': { description: 'Notas ya ligadas a otra unificada distinta' },
        },
      },
    },
    '/notas-pago/unificar/pdf': {
      post: {
        tags: ['Notas de pago'],
        summary: 'Unificar, guardar y generar PDF',
        description: [
          'Igual que `POST /notas-pago/unificar`, pero responde con el PDF unificado.',
          'Para reabrir después: `GET /notas-pago/unificadas/{id}/pdf`.',
        ].join('\n'),
        security: bearer,
        parameters: [
          {
            name: 'inline',
            in: 'query',
            required: false,
            schema: { type: 'boolean', default: false },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/NotasPagoMultiplesRequest' } },
          },
        },
        responses: {
          '200': {
            description: 'PDF unificado',
            content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
          '400': { description: 'Notas de distinta sede/tipo o datos inválidos' },
          '409': { description: 'Notas ya ligadas a otra unificada distinta' },
        },
      },
    },
    '/notas-pago/unificadas': {
      get: {
        tags: ['Notas de pago'],
        summary: 'Listar notas unificadas guardadas',
        description: 'Historial de comprobantes unificados persistidos.\n\n**Permisos:** mismos que notas de pago.',
        security: bearer,
        parameters: [
          { name: 'sedeId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'tipoComprobante', in: 'query', schema: { type: 'string', enum: ['PAGO', 'EGRESO'] } },
          { name: 'origen', in: 'query', schema: { type: 'string', enum: ['ACADEMIA', 'CURSO_VERANO'] } },
          { name: 'fechaDesde', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'fechaHasta', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { ...ok, ...authErr, ...forbidden },
      },
    },
    '/notas-pago/unificadas/{id}': {
      get: {
        tags: ['Notas de pago'],
        summary: 'Detalle de nota unificada',
        security: bearer,
        parameters: [idParam],
        responses: { ...ok, ...authErr, ...forbidden, ...notFound },
      },
    },
    '/notas-pago/unificadas/{id}/pdf': {
      get: {
        tags: ['Notas de pago'],
        summary: 'Reabrir PDF de nota unificada',
        description: 'Regenera el PDF desde el registro persistido (mismo desglose y totales).',
        security: bearer,
        parameters: [
          idParam,
          {
            name: 'inline',
            in: 'query',
            required: false,
            schema: { type: 'boolean', default: false },
          },
        ],
        responses: {
          '200': {
            description: 'PDF unificado',
            content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } },
          },
          ...authErr,
          ...forbidden,
          ...notFound,
        },
      },
    },
  },
};
