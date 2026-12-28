import path from 'node:path';
import JSZip from 'jszip';

export type ImagenExcel = { buffer: Buffer; ext: string };
type ImagenAncla = { row: number; col: number; buffer: Buffer; ext: string };

/** Normaliza un Target de rels relativo a un directorio base dentro del zip. */
function resolverTarget(baseDir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const stack: string[] = [];
  for (const parte of `${baseDir}${target}`.split('/')) {
    if (parte === '..') stack.pop();
    else if (parte === '.' || parte === '') continue;
    else stack.push(parte);
  }
  return stack.join('/');
}

/** Lee todas las anclas de imágenes del `.xlsx` con su fila y columna (0-based). */
async function extraerAnclasImagenes(buffer: Buffer): Promise<ImagenAncla[]> {
  const anclas: ImagenAncla[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return anclas;
  }

  const drawingPaths = Object.keys(zip.files).filter((p) =>
    /^xl\/drawings\/drawing\d+\.xml$/.test(p)
  );

  for (const drawingPath of drawingPaths) {
    const drawingFile = zip.file(drawingPath);
    if (!drawingFile) continue;
    const xml = await drawingFile.async('string');

    const relsPath = drawingPath.replace(
      /drawings\/(drawing\d+\.xml)$/,
      'drawings/_rels/$1.rels'
    );
    const relsFile = zip.file(relsPath);
    if (!relsFile) continue;
    const relsXml = await relsFile.async('string');

    // rId -> ruta del archivo de imagen dentro del zip
    const relMap = new Map<string, string>();
    const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/?>/g;
    let rm: RegExpExecArray | null;
    while ((rm = relRe.exec(relsXml))) {
      const id = rm[1];
      const target = rm[2];
      if (id && target) relMap.set(id, resolverTarget('xl/drawings/', target));
    }

    // Cada ancla: fila + columna de origen + rId de la imagen
    const anchorRe = /<xdr:(twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/xdr:\1>/g;
    let am: RegExpExecArray | null;
    while ((am = anchorRe.exec(xml))) {
      const block = am[0];
      const fromM = block.match(/<xdr:from>([\s\S]*?)<\/xdr:from>/);
      const embedM = block.match(/r:embed="([^"]+)"/);
      if (!fromM?.[1] || !embedM?.[1]) continue;

      const rowM = fromM[1].match(/<xdr:row>(\d+)<\/xdr:row>/);
      const colM = fromM[1].match(/<xdr:col>(\d+)<\/xdr:col>/);
      if (!rowM?.[1] || !colM?.[1]) continue;

      const mediaPath = relMap.get(embedM[1]);
      if (mediaPath === undefined) continue;

      const mediaFile = zip.file(mediaPath);
      if (!mediaFile) continue;

      const imgBuffer = await mediaFile.async('nodebuffer');
      const ext = path.extname(mediaPath).toLowerCase() || '.png';
      anclas.push({ row: Number(rowM[1]), col: Number(colM[1]), buffer: imgBuffer, ext });
    }
  }

  return anclas;
}

/**
 * Extrae las imágenes incrustadas en un `.xlsx` y las devuelve indexadas por la
 * fila (0-based, absoluta de la hoja) en la que están ancladas.
 *
 * SheetJS no expone las imágenes, así que se lee el zip directamente:
 * `xl/drawings/drawingN.xml` (anclas → fila/columna + rId) + sus `_rels` (rId → media).
 *
 * @param fotoCol  Si se indica la columna de la "foto", se priorizan las imágenes
 *                 ancladas en esa columna (con tolerancia de ±1). Si no hay coincidencias,
 *                 se usan todas las imágenes como respaldo.
 */
export async function extraerImagenesPorFila(
  buffer: Buffer,
  fotoCol?: number
): Promise<Map<number, ImagenExcel>> {
  const anclas = await extraerAnclasImagenes(buffer);
  const porFila = new Map<number, ImagenExcel>();
  if (anclas.length === 0) return porFila;

  let relevantes = anclas;
  if (fotoCol !== undefined) {
    const enColumna = anclas.filter((a) => Math.abs(a.col - fotoCol) <= 1);
    if (enColumna.length > 0) relevantes = enColumna;
  }

  for (const ancla of relevantes) {
    // Si dos imágenes caen en la misma fila, conservamos la primera.
    if (!porFila.has(ancla.row)) {
      porFila.set(ancla.row, { buffer: ancla.buffer, ext: ancla.ext });
    }
  }

  return porFila;
}
