/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { miscService } from './miscService';
import { catalogosFinancierosService } from './catalogosFinancierosService';
import { adminService } from './adminService';
import { egresosService } from './egresosService';
import { torneosService } from './torneosService';
import { cursoVeranoService } from './cursoVeranoService';
import { ventasService } from './ventasService';
import { authService } from './authService';
import { catalogosAcademiaService } from './catalogosAcademiaService';
import { asistenciaService } from './asistenciaService';
import { pagosAcademiaService } from './pagosAcademiaService';
import { notasPagoService } from './notasPagoService';
import { portalService } from './portalService';
import { deudaCobroService } from './deudaCobroService';
import { rentaCanchaService } from './rentaCanchaService';

/** Fachada pública: mismos métodos que el ApiService monolítico (preserva `this`). */
export const ApiService = {
  ...miscService,
  ...catalogosFinancierosService,
  ...adminService,
  ...egresosService,
  ...torneosService,
  ...cursoVeranoService,
  ...ventasService,
  ...authService,
  ...catalogosAcademiaService,
  ...asistenciaService,
  ...pagosAcademiaService,
  ...notasPagoService,
  ...portalService,
  ...deudaCobroService,
  ...rentaCanchaService,
};
