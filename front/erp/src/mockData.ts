/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Sede, Grupo, Jugador, RegistroAsistencia } from './types';

export const MOCK_SEDES: Sede[] = [
  {
    id: 'sede-cdmx',
    nombre: 'Real Betis CDMX - Satélite',
    ciudad: 'Estado de México / CDMX',
    direccion: 'Av. de las Fuentes 220, Lomas de Satélite, Naucalpan de Juárez'
  },
  {
    id: 'sede-gdl',
    nombre: 'Real Betis Guadalajara - Zapopan',
    ciudad: 'Guadalajara, Jalisco',
    direccion: 'Av. Patria 1201, Villa Universitaria, Zapopan'
  },
  {
    id: 'sede-mty',
    nombre: 'Real Betis Monterrey - San Pedro',
    ciudad: 'Monterrey, Nuevo León',
    direccion: 'Calzada San Pedro 401, Fuentes del Valle, San Pedro Garza García'
  }
];

export const MOCK_GRUPOS: Grupo[] = [
  // CDMX
  {
    id: 'grupo-cdmx-sub10',
    nombre: 'Sub-10 Verdiblancos',
    sedeId: 'sede-cdmx',
    categoria: 'Sub-10 (Infantil A)',
    horario: 'Lu, Mi, Vi - 16:00 a 17:30'
  },
  {
    id: 'grupo-cdmx-sub14',
    nombre: 'Sub-14 Heliópolis',
    sedeId: 'sede-cdmx',
    categoria: 'Sub-14 (Juvenil B)',
    horario: 'Lu, Mi, Vi - 17:30 a 19:30'
  },
  {
    id: 'grupo-cdmx-femenil',
    nombre: 'Femenil Juvenil',
    sedeId: 'sede-cdmx',
    categoria: 'Sub-16 Femenil',
    horario: 'Ma, Ju - 16:30 a 18:30'
  },
  // GDL
  {
    id: 'grupo-gdl-sub12',
    nombre: 'Sub-12 Guardado',
    sedeId: 'sede-gdl',
    categoria: 'Sub-12 (Infantil B)',
    horario: 'Ma, Ju, Sa - 16:00 a 17:30'
  },
  {
    id: 'grupo-gdl-sub16',
    nombre: 'Sub-16 Benito Villamarín',
    sedeId: 'sede-gdl',
    categoria: 'Sub-16 (Juvenil A)',
    horario: 'Ma, Ju, Sa - 17:30 a 19:30'
  },
  // MTY
  {
    id: 'grupo-mty-sub11',
    nombre: 'Sub-11 Lainez',
    sedeId: 'sede-mty',
    categoria: 'Sub-11 (Infantil A)',
    horario: 'Lu, Mi, Vi - 16:00 a 17:30'
  },
  {
    id: 'grupo-mty-sub15',
    nombre: 'Sub-15 Monterrey Betis',
    sedeId: 'sede-mty',
    categoria: 'Sub-15 (Juvenil B)',
    horario: 'Lu, Mi, Vi - 17:30 a 19:30'
  }
];

export const MOCK_JUGADORES: Jugador[] = [
  // CDMX Sub-10
  { id: 'jug-1', nombre: 'Andrés Guardado Jr.', numero: 18, posicion: 'Medio', grupoId: 'grupo-cdmx-sub10' },
  { id: 'jug-2', nombre: 'Diego Lainez Leyva', numero: 14, posicion: 'Delantero', grupoId: 'grupo-cdmx-sub10', estatusPago: 'DEUDOR' },
  { id: 'jug-3', nombre: 'Santi Giménez Flores', numero: 9, posicion: 'Delantero', grupoId: 'grupo-cdmx-sub10', estatusPago: 'AL_CORRIENTE' },
  { id: 'jug-4', nombre: 'Guillermo Ochoa Memo', numero: 1, posicion: 'Portero', grupoId: 'grupo-cdmx-sub10' },
  { id: 'jug-5', nombre: 'Johan Vásquez Ruiz', numero: 4, posicion: 'Defensa', grupoId: 'grupo-cdmx-sub10' },
  { id: 'jug-6', nombre: 'Luis Chávez Magallón', numero: 24, posicion: 'Medio', grupoId: 'grupo-cdmx-sub10' },
  { id: 'jug-7', nombre: 'César Montes Castro', numero: 3, posicion: 'Defensa', grupoId: 'grupo-cdmx-sub10' },
  { id: 'jug-8', nombre: 'Orbelín Pineda Alvarado', numero: 17, posicion: 'Medio', grupoId: 'grupo-cdmx-sub10' },

  // CDMX Sub-14
  { id: 'jug-9', nombre: 'Mateo Ortiz Gutiérrez', numero: 10, posicion: 'Medio', grupoId: 'grupo-cdmx-sub14' },
  { id: 'jug-10', nombre: 'Yael Padilla Sandoval', numero: 11, posicion: 'Delantero', grupoId: 'grupo-cdmx-sub14' },
  { id: 'jug-11', nombre: 'Emilio Lara Contreras', numero: 2, posicion: 'Defensa', grupoId: 'grupo-cdmx-sub14' },
  { id: 'jug-12', nombre: 'Fidel Ambriz González', numero: 6, posicion: 'Medio', grupoId: 'grupo-cdmx-sub14' },
  { id: 'jug-13', nombre: 'Jesús Orozco Chiquete', numero: 5, posicion: 'Defensa', grupoId: 'grupo-cdmx-sub14' },
  { id: 'jug-14', nombre: 'Rodrigo Huescas Hurtado', numero: 8, posicion: 'Delantero', grupoId: 'grupo-cdmx-sub14' },
  { id: 'jug-15', nombre: 'Alex Padilla Pérez', numero: 12, posicion: 'Portero', grupoId: 'grupo-cdmx-sub14' },

  // CDMX Femenil
  { id: 'jug-16', nombre: 'Alison González Esquivel', numero: 10, posicion: 'Delantero', grupoId: 'grupo-cdmx-femenil' },
  { id: 'jug-17', nombre: 'Natalia Mauleón Piñón', numero: 8, posicion: 'Medio', grupoId: 'grupo-cdmx-femenil' },
  { id: 'jug-18', nombre: 'Celeste Espino Mendoza', numero: 1, posicion: 'Portero', grupoId: 'grupo-cdmx-femenil' },
  { id: 'jug-19', nombre: 'Jana Gutiérrez Campos', numero: 2, posicion: 'Defensa', grupoId: 'grupo-cdmx-femenil' },
  { id: 'jug-20', nombre: 'Alice Soto Gallegos', numero: 19, posicion: 'Medio', grupoId: 'grupo-cdmx-femenil' },

  // GDL Sub-12
  { id: 'jug-21', nombre: 'Mateo González', numero: 5, posicion: 'Defensa', grupoId: 'grupo-gdl-sub12' },
  { id: 'jug-22', nombre: 'Alan Pulido Jr.', numero: 9, posicion: 'Delantero', grupoId: 'grupo-gdl-sub12', estatusPago: 'DEUDOR' },
  { id: 'jug-23', nombre: 'Pavel Pérez', numero: 11, posicion: 'Medio', grupoId: 'grupo-gdl-sub12' },
  { id: 'jug-24', nombre: 'Jesús Angulo', numero: 19, posicion: 'Defensa', grupoId: 'grupo-gdl-sub12' },
  { id: 'jug-25', nombre: 'Óscar Whalley Jr.', numero: 1, posicion: 'Portero', grupoId: 'grupo-gdl-sub12' },

  // GDL Sub-16
  { id: 'jug-26', nombre: 'José Juan Macías Kid', numero: 9, posicion: 'Delantero', grupoId: 'grupo-gdl-sub16' },
  { id: 'jug-27', nombre: 'Luis Puente', numero: 19, posicion: 'Delantero', grupoId: 'grupo-gdl-sub16' },
  { id: 'jug-28', nombre: 'Gael García', numero: 20, posicion: 'Medio', grupoId: 'grupo-gdl-sub16' },
  { id: 'jug-29', nombre: 'Mateo Chávez', numero: 17, posicion: 'Defensa', grupoId: 'grupo-gdl-sub16' },
  { id: 'jug-30', nombre: 'Raúl Rangel Jr.', numero: 1, posicion: 'Portero', grupoId: 'grupo-gdl-sub16' },

  // MTY Sub-11
  { id: 'jug-31', nombre: 'Rodrigo Aguirre Jr.', numero: 29, posicion: 'Delantero', grupoId: 'grupo-mty-sub11' },
  { id: 'jug-32', nombre: 'Jordi Cortizo Kid', numero: 19, posicion: 'Medio', grupoId: 'grupo-mty-sub11' },
  { id: 'jug-33', nombre: 'Víctor Guzmán', numero: 4, posicion: 'Defensa', grupoId: 'grupo-mty-sub11' },
  { id: 'jug-34', nombre: 'Sebastian Vegas', numero: 20, posicion: 'Defensa', grupoId: 'grupo-mty-sub11' },
  { id: 'jug-35', nombre: 'Esteban Andrada', numero: 1, posicion: 'Portero', grupoId: 'grupo-mty-sub11' },

  // MTY Sub-15
  { id: 'jug-36', nombre: 'Alfonso González', numero: 21, posicion: 'Medio', grupoId: 'grupo-mty-sub15' },
  { id: 'jug-37', nombre: 'Ali Ávila', numero: 9, posicion: 'Delantero', grupoId: 'grupo-mty-sub15' },
  { id: 'jug-38', nombre: 'César Bustos', numero: 34, posicion: 'Defensa', grupoId: 'grupo-mty-sub15' },
  { id: 'jug-39', nombre: 'Joaquín Moreno', numero: 18, posicion: 'Medio', grupoId: 'grupo-mty-sub15' },
  { id: 'jug-40', nombre: 'César Ramos', numero: 22, posicion: 'Portero', grupoId: 'grupo-mty-sub15' }
];

export const INITIAL_REGISTROS: RegistroAsistencia[] = [
  {
    id: 'asist-1',
    grupoId: 'grupo-cdmx-sub10',
    fecha: '2026-05-28',
    creadoPor: 'Entrenador Joaquín Díaz',
    creadoEn: '2026-05-28T16:05:00.000Z',
    jugadores: [
      { jugadorId: 'jug-1', estado: 'presente' },
      { jugadorId: 'jug-2', estado: 'presente' },
      { jugadorId: 'jug-3', estado: 'ausente', notas: 'Tráfico en Periférico' },
      { jugadorId: 'jug-4', estado: 'presente' },
      { jugadorId: 'jug-5', estado: 'ausente', notas: 'Enfermo' },
      { jugadorId: 'jug-6', estado: 'presente' },
      { jugadorId: 'jug-7', estado: 'presente', notas: 'Cita en embajada' },
      { jugadorId: 'jug-8', estado: 'presente' }
    ],
    bloqueado: true,
    bloqueadoPor: 'Entrenador Joaquín Díaz',
    bloqueadoEn: '2026-05-28T16:15:33.000Z'
  },
  {
    id: 'asist-jun-02',
    grupoId: 'grupo-cdmx-sub10',
    fecha: '2026-06-02',
    creadoPor: 'Entrenador Joaquín Díaz',
    creadoEn: '2026-06-02T16:10:00.000Z',
    jugadores: [
      { jugadorId: 'jug-1', estado: 'presente' },
      { jugadorId: 'jug-2', estado: 'presente' },
      { jugadorId: 'jug-3', estado: 'ausente' },
      { jugadorId: 'jug-4', estado: 'presente' },
      { jugadorId: 'jug-5', estado: 'presente' },
      { jugadorId: 'jug-6', estado: 'presente' },
      { jugadorId: 'jug-7', estado: 'presente' },
      { jugadorId: 'jug-8', estado: 'presente' }
    ],
    bloqueado: true,
    bloqueadoPor: 'Entrenador Joaquín Díaz',
    bloqueadoEn: '2026-06-02T16:20:00.000Z'
  },
  {
    id: 'asist-jun-04',
    grupoId: 'grupo-cdmx-sub10',
    fecha: '2026-06-04',
    creadoPor: 'Entrenador Joaquín Díaz',
    creadoEn: '2026-06-04T16:08:00.000Z',
    jugadores: [
      { jugadorId: 'jug-1', estado: 'presente' },
      { jugadorId: 'jug-2', estado: 'ausente' },
      { jugadorId: 'jug-3', estado: 'presente' },
      { jugadorId: 'jug-4', estado: 'presente' },
      { jugadorId: 'jug-5', estado: 'presente' },
      { jugadorId: 'jug-6', estado: 'ausente' },
      { jugadorId: 'jug-7', estado: 'presente' },
      { jugadorId: 'jug-8', estado: 'presente' }
    ],
    bloqueado: true,
    bloqueadoPor: 'Entrenador Joaquín Díaz',
    bloqueadoEn: '2026-06-04T16:18:00.000Z'
  }
];
