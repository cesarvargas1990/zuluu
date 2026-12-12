import { aBloques } from '@zulu/shared';
import { AlignmentType, Document, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from 'docx';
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
    for (const b of aBloques(d.contenido)) {
      if (b.tipo === 'titulo') doc.moveDown(0.4).font('Helvetica-Bold').fontSize(15).text(b.texto, { align: 'center' }).moveDown(0.6);
      else if (b.tipo === 'subtitulo') doc.moveDown(0.3).font('Helvetica-Bold').fontSize(12).text(b.texto).moveDown(0.3);
      else if (b.tipo === 'vineta') doc.font('Helvetica').fontSize(11).text(`•  ${b.texto}`, { indent: 14, align: 'justify' }).moveDown(0.3);
      else doc.font('Helvetica').fontSize(11).text(b.texto, { align: 'justify' }).moveDown(0.7);
    }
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
      doc.font('Helvetica').fontSize(8).fillColor('#666').text(`${pie(d)}  ·  Página ${i + 1} de ${paginas.count}`, 64, 740, { align: 'center', width: 484, lineBreak: false });
    }
    doc.end();
  });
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
  for (const b of aBloques(d.contenido)) {
    if (b.tipo === 'titulo') hijos.push(new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: b.texto, bold: true })] }));
    else if (b.tipo === 'subtitulo') hijos.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { after: 120 }, children: [new TextRun({ text: b.texto, bold: true })] }));
    else if (b.tipo === 'vineta') hijos.push(new Paragraph({ bullet: { level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 80 }, children: [new TextRun(b.texto)] }));
    else hijos.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 160 }, children: [new TextRun(b.texto)] }));
  }
  hijos.push(new Paragraph({ text: '' }));
  if (d.firma) {
    hijos.push(new Paragraph({ children: [new ImageRun({ type: d.firma.tipo, data: d.firma.buffer, transformation: { width: 170, height: 60 } })] }));
    hijos.push(new Paragraph({ children: [new TextRun({ text: d.firma.nombre, bold: true })] }));
    hijos.push(new Paragraph({ children: [new TextRun(d.firma.cargo)] }));
  } else hijos.push(new Paragraph({ children: [new TextRun(d.aprobadoPor)] }));
  hijos.push(new Paragraph({ text: '' }));
  hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: pie(d), size: 16, color: '666666' })] }));
  const documento = new Document({ creator: d.copropiedad.nombre, title: d.titulo, description: d.codigo, sections: [{ children: hijos }] });
  return Buffer.from(await Packer.toBuffer(documento));
}
