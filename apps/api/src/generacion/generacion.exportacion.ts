import { aBloques, type Bloque, type Tramo } from '@zulu/shared';
import { AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, TextRun } from 'docx';
import PDFDocument from 'pdfkit';

export interface DatosExportacion {
  codigo: string;
  titulo: string;
  version: number;
  copropiedad: { nombre: string; nit: string; membrete: string | null; color: string | null; logo: { buffer: Buffer; tipo: 'png' | 'jpg' } | null };
  contenido: string;
  aprobadoPor: string;
  aprobadoEn: string; // texto ya formateado
  firma: { buffer: Buffer; tipo: 'png' | 'jpg'; nombre: string; cargo: string } | null;
}

/** Imagen en data URL (PNG o JPEG) → bytes. Otros formatos se ignoran (no se estampan). */
export function imagenDeDataUrl(data: string | null | undefined): { buffer: Buffer; tipo: 'png' | 'jpg' } | null {
  const m = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(data ?? '');
  if (!m) return null;
  const buffer = Buffer.from(m[2] ?? '', 'base64');
  const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = buffer[0] === 0xff && buffer[1] === 0xd8;
  if (m[1] === 'png' ? !png : !jpg) return null;
  return { buffer, tipo: png ? 'png' : 'jpg' };
}

const pie = (d: DatosExportacion) => `${d.codigo} · versión ${d.version} · aprobado por ${d.aprobadoPor} el ${d.aprobadoEn}`;
const colorHex = (c: string | null) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#14522f');

const ANCHO = 484;
const fuente = (t: Tramo, negrita: boolean) => {
  const b = negrita || t.negrita;
  return b && t.cursiva ? 'Helvetica-BoldOblique' : b ? 'Helvetica-Bold' : t.cursiva ? 'Helvetica-Oblique' : 'Helvetica';
};

/**
 * Una línea con varios formatos. pdfkit no centra ni alinea bien los tramos encadenados, así que en esos casos
 * se calcula el margen; si la línea no cabe en el ancho, queda alineada a la izquierda.
 */
function escribirLinea(doc: PDFKit.PDFDocument, linea: Tramo[], o: { negrita: boolean; tamano: number; alinear: 'left' | 'center' | 'right' | 'justify'; sangria: number; prefijo: string }) {
  const tramos: Tramo[] = o.prefijo ? [{ texto: o.prefijo }, ...linea] : linea;
  doc.fontSize(o.tamano);
  const ancho = ANCHO - o.sangria;
  let x = 64 + o.sangria;
  if (tramos.length <= 1) {
    const t = tramos[0] ?? { texto: ' ' };
    doc.font(fuente(t, o.negrita)).text(t.texto, x, doc.y, { width: ancho, align: o.alinear, underline: !!t.subrayado });
    return;
  }
  if (o.alinear === 'center' || o.alinear === 'right') {
    const largo = tramos.reduce((s, t) => s + doc.font(fuente(t, o.negrita)).widthOfString(t.texto), 0);
    if (largo < ancho) x += o.alinear === 'center' ? (ancho - largo) / 2 : ancho - largo;
  }
  const y = doc.y;
  tramos.forEach((t, i) => {
    doc.font(fuente(t, o.negrita));
    const opciones = { continued: i < tramos.length - 1, underline: !!t.subrayado, width: 64 + ANCHO - x };
    if (i === 0) doc.text(t.texto, x, y, opciones);
    else doc.text(t.texto, opciones);
  });
}

function escribirBloque(doc: PDFKit.PDFDocument, b: Bloque) {
  const alineado = b.alineacion === 'centro' ? 'center' : b.alineacion === 'derecha' ? 'right' : undefined;
  if (b.tipo === 'separador') {
    doc.moveDown(0.3).moveTo(64, doc.y).lineTo(64 + ANCHO, doc.y).strokeColor('#999').lineWidth(0.6).stroke();
    doc.moveDown(0.8);
    return;
  }
  const titulo = b.tipo === 'titulo';
  const subtitulo = b.tipo === 'subtitulo';
  const lista = b.tipo === 'vineta' || b.tipo === 'numerada';
  if (titulo) doc.moveDown(0.4);
  if (subtitulo) doc.moveDown(0.3);
  b.lineas.forEach((linea, i) =>
    escribirLinea(doc, linea, {
      negrita: titulo || subtitulo,
      tamano: titulo ? 15 : subtitulo ? 12 : 11,
      alinear: alineado ?? (titulo ? 'center' : subtitulo ? 'left' : 'justify'),
      sangria: lista ? 14 : 0,
      prefijo: i ? '' : b.tipo === 'vineta' ? '•  ' : b.tipo === 'numerada' ? `${b.numero}.  ` : '',
    }),
  );
  doc.x = 64;
  doc.moveDown(titulo ? 0.6 : subtitulo || lista ? 0.3 : 0.7);
}

export function generarPdf(d: DatosExportacion): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 64, bufferPages: true, info: { Title: d.titulo, Author: d.copropiedad.nombre, Subject: d.codigo } });
    const partes: Buffer[] = [];
    doc.on('data', (b: Buffer) => partes.push(b));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    const color = colorHex(d.copropiedad.color);
    if (d.copropiedad.logo) {
      try { doc.image(d.copropiedad.logo.buffer, 64, 48, { fit: [90, 50] }); } catch { /* logo ilegible: se omite */ }
    }
    doc.fontSize(13).fillColor(color).font('Helvetica-Bold').text(d.copropiedad.nombre, 64, 52, { align: 'right' });
    doc.fontSize(9).fillColor('#444').font('Helvetica').text(`NIT ${d.copropiedad.nit}`, { align: 'right' });
    if (d.copropiedad.membrete) doc.text(d.copropiedad.membrete, { align: 'right' });
    doc.moveTo(64, 112).lineTo(548, 112).strokeColor(color).lineWidth(1.2).stroke();
    doc.y = 128; doc.x = 64;
    doc.fillColor('#111');
    for (const b of aBloques(d.contenido)) escribirBloque(doc, b);
    doc.x = 64;
    if (d.firma) {
      doc.moveDown(1.5);
      if (doc.y > 600) doc.addPage();
      try { doc.image(d.firma.buffer, doc.x, doc.y, { fit: [170, 60] }); doc.y += 64; } catch { doc.moveDown(2); }
      doc.moveTo(64, doc.y).lineTo(244, doc.y).strokeColor('#333').lineWidth(0.6).stroke();
      doc.moveDown(0.2).font('Helvetica-Bold').fontSize(10).text(d.firma.nombre).font('Helvetica').text(d.firma.cargo);
    } else {
      doc.moveDown(1.5).font('Helvetica').fontSize(10).fillColor('#444').text(`${d.aprobadoPor}`);
    }
    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i);
      // El pie va dentro del margen inferior: sin esto pdfkit abre una hoja en blanco para escribirlo.
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(8).fillColor('#666').text(`${pie(d)}  ·  Página ${i + 1} de ${paginas.count}`, 64, 740, { align: 'center', width: 484, lineBreak: false });
    }
    doc.end();
  });
}

function parrafoWord(b: Bloque, lista: number): Paragraph {
  if (b.tipo === 'separador') return new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '999999', space: 1 } }, spacing: { after: 160 } });
  const titulo = b.tipo === 'titulo';
  const subtitulo = b.tipo === 'subtitulo';
  const children = b.lineas.flatMap((linea, i) =>
    linea.map((t, j) => new TextRun({ text: t.texto, bold: titulo || subtitulo || !!t.negrita, italics: !!t.cursiva, ...(t.subrayado ? { underline: {} } : {}), ...(i > 0 && j === 0 ? { break: 1 } : {}) })),
  );
  const alineado = b.alineacion === 'centro' ? AlignmentType.CENTER : b.alineacion === 'derecha' ? AlignmentType.RIGHT : undefined;
  if (titulo) return new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: alineado ?? AlignmentType.CENTER, spacing: { after: 200 }, children });
  if (subtitulo) return new Paragraph({ heading: HeadingLevel.HEADING_2, ...(alineado ? { alignment: alineado } : {}), spacing: { after: 120 }, children });
  if (b.tipo === 'vineta') return new Paragraph({ bullet: { level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 80 }, children });
  if (b.tipo === 'numerada') return new Paragraph({ numbering: { reference: `lista-${lista}`, level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 80 }, children });
  return new Paragraph({ alignment: alineado ?? AlignmentType.JUSTIFIED, spacing: { after: 160 }, children });
}

export async function generarWord(d: DatosExportacion): Promise<Buffer> {
  const hijos: Paragraph[] = [];
  if (d.copropiedad.logo) {
    hijos.push(new Paragraph({ children: [new ImageRun({ type: d.copropiedad.logo.tipo, data: d.copropiedad.logo.buffer, transformation: { width: 90, height: 50 } })] }));
  }
  hijos.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: d.copropiedad.nombre, bold: true, size: 26, color: colorHex(d.copropiedad.color).slice(1) })] }));
  hijos.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `NIT ${d.copropiedad.nit}`, size: 18, color: '444444' })] }));
  if (d.copropiedad.membrete) hijos.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: d.copropiedad.membrete, size: 18, color: '444444' })] }));
  hijos.push(new Paragraph({ text: '' }));
  // Cada lista numerada reinicia su cuenta en el número con el que empieza.
  const listas: number[] = [];
  let anterior: Bloque['tipo'] | undefined;
  for (const b of aBloques(d.contenido)) {
    if (b.tipo === 'numerada' && anterior !== 'numerada') listas.push(b.numero ?? 1);
    hijos.push(parrafoWord(b, listas.length - 1));
    anterior = b.tipo;
  }
  hijos.push(new Paragraph({ text: '' }));
  if (d.firma) {
    hijos.push(new Paragraph({ children: [new ImageRun({ type: d.firma.tipo, data: d.firma.buffer, transformation: { width: 170, height: 60 } })] }));
    hijos.push(new Paragraph({ children: [new TextRun({ text: d.firma.nombre, bold: true })] }));
    hijos.push(new Paragraph({ children: [new TextRun(d.firma.cargo)] }));
  } else hijos.push(new Paragraph({ children: [new TextRun(d.aprobadoPor)] }));
  hijos.push(new Paragraph({ text: '' }));
  hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: pie(d), size: 16, color: '666666' })] }));
  const numbering = {
    config: listas.map((inicio, i) => ({
      reference: `lista-${i}`,
      levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', start: inicio, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }],
    })),
  };
  const documento = new Document({ numbering, creator: d.copropiedad.nombre, title: d.titulo, description: d.codigo, sections: [{ children: hijos }] });
  return Buffer.from(await Packer.toBuffer(documento));
}
