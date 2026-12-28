import { randomInt } from 'node:crypto';

const MINUSCULAS = 'abcdefghijkmnopqrstuvwxyz';
const MAYUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITOS = '23456789';
const SIMBOLOS = '!@#$%&*?';

export type GenerarClaveOpciones = {
  longitud?: number;
  incluirSimbolos?: boolean;
};

function mezclarCaracteres(chars: string[]): string[] {
  const resultado = [...chars];
  for (let i = resultado.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const actual = resultado[i];
    const intercambio = resultado[j];
    if (actual !== undefined && intercambio !== undefined) {
      resultado[i] = intercambio;
      resultado[j] = actual;
    }
  }
  return resultado;
}

function elegirCaracter(conjunto: string): string {
  const char = conjunto[randomInt(conjunto.length)];
  if (!char) throw new Error('Conjunto de caracteres vacío.');
  return char;
}

export function generarClaveAleatoria(opciones: GenerarClaveOpciones = {}): string {
  const longitud = opciones.longitud ?? 12;
  const incluirSimbolos = opciones.incluirSimbolos ?? true;

  if (longitud < 8) {
    throw new Error('La longitud mínima de la clave es 8 caracteres.');
  }

  const obligatorios = [
    elegirCaracter(MINUSCULAS),
    elegirCaracter(MAYUSCULAS),
    elegirCaracter(DIGITOS),
  ];

  if (incluirSimbolos) {
    obligatorios.push(elegirCaracter(SIMBOLOS));
  }

  let conjunto = MINUSCULAS + MAYUSCULAS + DIGITOS;
  if (incluirSimbolos) conjunto += SIMBOLOS;

  const restantes = longitud - obligatorios.length;
  const caracteres = [...obligatorios];
  for (let i = 0; i < restantes; i++) {
    caracteres.push(elegirCaracter(conjunto));
  }

  return mezclarCaracteres(caracteres).join('');
}
