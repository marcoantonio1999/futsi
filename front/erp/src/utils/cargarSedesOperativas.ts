/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ApiService } from '../api';
import type { Sede, User } from '../types';
import { sedesOperativasForUser } from './roles';

/** Sedes activas para los selectores operativos. */
export async function cargarSedesOperativas(user: User): Promise<Sede[]> {
  const list = await ApiService.getSedes();
  return sedesOperativasForUser(user, list);
}
