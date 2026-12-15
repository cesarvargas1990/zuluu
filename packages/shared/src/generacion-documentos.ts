/**
 * REQ-019 · Reglas puras de generación de documentos: catálogo de variables por módulo, render con datos pendientes
 * (nunca se inventa un valor), diferencia entre versiones, estados y modelos de plantilla.
 */
import type { AreaCodigo } from './areas';

export const TIPOS_DOCUMENTO = ['COMUNICADO', 'CIRCULAR', 'CERTIFICACION', 'CARTA', 'RESPUESTA_PQRS', 'REQUERIMIENTO_PAGO', 'NOTIFICACION_JURIDICA'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];
export const ETIQUETA_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  COMUNICADO: 'Comunicado', CIRCULAR: 'Circular', CERTIFICACION: 'Certificación', CARTA: 'Carta',
  RESPUESTA_PQRS: 'Respuesta a PQRS', REQUERIMIENTO_PAGO: 'Requerimiento de pago', NOTIFICACION_JURIDICA: 'Notificación jurídica',
};
/** Área de permisos que gobierna cada tipo (quien aprueba lo hace con `aprobar` en esa área). */
export const AREA_TIPO_DOCUMENTO: Record<TipoDocumento, AreaCodigo> = {
  COMUNICADO: '01', CIRCULAR: '01', CERTIFICACION: '01', CARTA: '01', RESPUESTA_PQRS: '08', REQUERIMIENTO_PAGO: '02', NOTIFICACION_JURIDICA: '04',
};

export const ESTADOS_DOCUMENTO = ['BORRADOR', 'EN_REVISION', 'APROBADO', 'ANULADO'] as const;
export type EstadoDocumento = (typeof ESTADOS_DOCUMENTO)[number];
export type AccionDocumento = 'enviar' | 'aprobar' | 'devolver' | 'anular';
const TRANSICIONES_DOC: Record<AccionDocumento, { desde: readonly EstadoDocumento[]; hasta: EstadoDocumento }> = {
  enviar: { desde: ['BORRADOR'], hasta: 'EN_REVISION' },
  aprobar: { desde: ['EN_REVISION'], hasta: 'APROBADO' },
  devolver: { desde: ['EN_REVISION'], hasta: 'BORRADOR' },
  anular: { desde: ['BORRADOR', 'EN_REVISION', 'APROBADO'], hasta: 'ANULADO' },
};
/** Estado resultante o null si la transición no es válida. */
export const transicionDocumento = (estado: EstadoDocumento, accion: AccionDocumento): EstadoDocumento | null =>
  TRANSICIONES_DOC[accion].desde.includes(estado) ? TRANSICIONES_DOC[accion].hasta : null;

export type ModuloVariable = 'COPROPIEDAD' | 'GENERAL' | 'PROPIETARIO' | 'UNIDAD' | 'CARTERA' | 'PQRS' | 'JURIDICO' | 'PROVEEDOR' | 'CONTRATO';
export const ETIQUETA_MODULO_VARIABLE: Record<ModuloVariable, string> = {
  COPROPIEDAD: 'Copropiedad', GENERAL: 'General', PROPIETARIO: 'Propietario', UNIDAD: 'Unidad privada', CARTERA: 'Cartera',
  PQRS: 'PQRS', JURIDICO: 'Jurídico', PROVEEDOR: 'Proveedor', CONTRATO: 'Contrato',
};
/** Contexto que debe elegirse al generar para que la variable tenga valor. */
export type ContextoDocumento = 'unidad' | 'propietario' | 'pqrsCaso' | 'expedienteJuridico' | 'proveedor' | 'contrato';

export interface VariableDef { clave: string; etiqueta: string; modulo: ModuloVariable; area: AreaCodigo | null; requiere: ContextoDocumento | null; ejemplo: string; sensible?: boolean }
const v = (clave: string, etiqueta: string, modulo: ModuloVariable, area: AreaCodigo | null, requiere: ContextoDocumento | null, ejemplo: string, sensible = false): VariableDef => ({ clave, etiqueta, modulo, area, requiere, ejemplo, sensible });
export const CATALOGO_VARIABLES: readonly VariableDef[] = [
  v('copropiedad.nombre', 'Nombre de la copropiedad', 'COPROPIEDAD', null, null, 'Conjunto Demo (datos ficticios)'),
  v('copropiedad.nit', 'NIT', 'COPROPIEDAD', null, null, '900.000.000-0'),
  v('copropiedad.direccion', 'Dirección', 'COPROPIEDAD', null, null, 'Km 3 vía Demo'),
  v('copropiedad.ciudad', 'Ciudad', 'COPROPIEDAD', null, null, 'Cali'),
  v('copropiedad.representante', 'Representante legal', 'COPROPIEDAD', null, null, 'Ana Ejemplo'),
  v('copropiedad.telefono', 'Teléfono', 'COPROPIEDAD', null, null, '3000000000'),
  v('copropiedad.correo', 'Correo de contacto', 'COPROPIEDAD', null, null, 'admin@demo.test'),
  v('general.fecha_hoy', 'Fecha de hoy', 'GENERAL', null, null, '11 de diciembre de 2026'),
  v('general.ciudad_fecha', 'Ciudad y fecha', 'GENERAL', null, null, 'Cali, 11 de diciembre de 2026'),
  v('general.autor', 'Quien elabora el documento', 'GENERAL', null, null, 'Persona Demo'),
  v('propietario.nombre', 'Nombre del propietario', 'PROPIETARIO', '01', 'propietario', 'María Ejemplo'),
  v('propietario.documento_tipo', 'Tipo de documento', 'PROPIETARIO', '01', 'propietario', 'CC'),
  v('propietario.documento', 'Número de documento (enmascarado)', 'PROPIETARIO', '01', 'propietario', '****4567', true),
  v('propietario.correo', 'Correo del propietario', 'PROPIETARIO', '01', 'propietario', 'propietario@demo.test', true),
  v('propietario.direccion', 'Dirección del propietario', 'PROPIETARIO', '01', 'propietario', 'Calle 1 # 2-3', true),
  v('unidad.codigo', 'Unidad (código)', 'UNIDAD', '01', 'unidad', 'V-12'),
  v('unidad.coeficiente', 'Coeficiente de copropiedad', 'UNIDAD', '01', 'unidad', '0,8125'),
  v('unidad.cuota_mensual', 'Cuota mensual de administración', 'UNIDAD', '01', 'unidad', '$450.000'),
  v('unidad.matricula', 'Matrícula inmobiliaria', 'UNIDAD', '01', 'unidad', '370-000000'),
  v('cartera.saldo_total', 'Saldo total de cartera', 'CARTERA', '02', 'unidad', '$1.350.000'),
  v('cartera.saldo_vencido', 'Saldo vencido', 'CARTERA', '02', 'unidad', '$900.000'),
  v('cartera.obligaciones_vencidas', 'Número de obligaciones vencidas', 'CARTERA', '02', 'unidad', '2'),
  v('cartera.mora_maxima_dias', 'Días de mora máxima', 'CARTERA', '02', 'unidad', '75'),
  v('cartera.fecha_corte', 'Fecha de corte', 'CARTERA', '02', 'unidad', '11 de diciembre de 2026'),
  v('cartera.detalle', 'Detalle de obligaciones vencidas', 'CARTERA', '02', 'unidad', '- OBL-00001 · Cuota de administración 2026-09 · vence 05/10/2026 · $450.000'),
  v('pqrs.radicado', 'Radicado de la PQRS', 'PQRS', '08', 'pqrsCaso', 'PQRS-0012'),
  v('pqrs.tipo', 'Tipo de solicitud', 'PQRS', '08', 'pqrsCaso', 'Petición'),
  v('pqrs.asunto', 'Asunto', 'PQRS', '08', 'pqrsCaso', 'Solicitud de certificación'),
  v('pqrs.fecha_radicacion', 'Fecha de radicación', 'PQRS', '08', 'pqrsCaso', '2 de diciembre de 2026'),
  v('pqrs.fecha_vencimiento', 'Fecha límite de respuesta', 'PQRS', '08', 'pqrsCaso', '16 de diciembre de 2026'),
  v('pqrs.solicitante', 'Nombre del solicitante', 'PQRS', '08', 'pqrsCaso', 'María Ejemplo', true),
  v('juridico.expediente', 'Expediente jurídico', 'JURIDICO', '04', 'expedienteJuridico', 'JUR-0003'),
  v('juridico.asunto', 'Asunto del expediente', 'JURIDICO', '04', 'expedienteJuridico', 'Cobro de cuotas'),
  v('juridico.estado', 'Estado del expediente', 'JURIDICO', '04', 'expedienteJuridico', 'En trámite'),
  v('juridico.autoridad', 'Autoridad', 'JURIDICO', '04', 'expedienteJuridico', 'Juzgado Demo'),
  v('juridico.radicado', 'Radicado judicial', 'JURIDICO', '04', 'expedienteJuridico', '2026-00000'),
  v('juridico.fecha_apertura', 'Fecha de apertura', 'JURIDICO', '04', 'expedienteJuridico', '3 de noviembre de 2026'),
  v('proveedor.nombre', 'Nombre del proveedor', 'PROVEEDOR', '03', 'proveedor', 'Proveedor Demo S.A.S.'),
  v('proveedor.nit', 'NIT del proveedor', 'PROVEEDOR', '03', 'proveedor', '900.111.222-3'),
  v('proveedor.correo', 'Correo del proveedor', 'PROVEEDOR', '03', 'proveedor', 'proveedor@demo.test'),
  v('contrato.numero', 'Número del contrato', 'CONTRATO', '03', 'contrato', 'CT-2026-05'),
  v('contrato.objeto', 'Objeto del contrato', 'CONTRATO', '03', 'contrato', 'Servicio de aseo'),
  v('contrato.valor', 'Valor del contrato', 'CONTRATO', '03', 'contrato', '$12.000.000'),
  v('contrato.fecha_inicio', 'Inicio del contrato', 'CONTRATO', '03', 'contrato', '1 de enero de 2026'),
  v('contrato.fecha_fin', 'Fin del contrato', 'CONTRATO', '03', 'contrato', '31 de diciembre de 2026'),
];
export const VARIABLES_POR_CLAVE: ReadonlyMap<string, VariableDef> = new Map(CATALOGO_VARIABLES.map((x) => [x.clave, x]));

const RE_VARIABLE = /\{\{\s*([a-z_]+\.[a-z0-9_]+)\s*\}\}/gi;
export const RE_MARCA_PENDIENTE = /\[PENDIENTE: ([^\]]+)\]/g;
export const esManual = (clave: string) => clave.toLowerCase().startsWith('manual.');
export const etiquetaManual = (clave: string) => clave.slice('manual.'.length).replace(/_/g, ' ');

/** Claves de variables usadas en un texto, sin repetir y en orden de aparición. */
export function extraerVariables(texto: string): string[] {
  const vistas = new Set<string>();
  for (const m of texto.matchAll(RE_VARIABLE)) vistas.add((m[1] ?? '').toLowerCase());
  return [...vistas];
}
/** Variables que no están en el catálogo ni son manuales (una plantilla con alguna no se publica). */
export const variablesDesconocidas = (texto: string) => extraerVariables(texto).filter((c) => !VARIABLES_POR_CLAVE.has(c) && !esManual(c));
/** Contextos que hay que elegir al generar según las variables de la plantilla. */
export function contextosRequeridos(texto: string): ContextoDocumento[] {
  const s = new Set<ContextoDocumento>();
  for (const c of extraerVariables(texto)) { const r = VARIABLES_POR_CLAVE.get(c)?.requiere; if (r) s.add(r); }
  return [...s];
}

export interface Pendiente { clave: string; etiqueta: string; motivo?: string }
/**
 * Sustituye `{{variable}}` por su valor. Un valor ausente NUNCA se inventa: queda `[PENDIENTE: etiqueta]` y se informa
 * (RN-02). `valores[clave] === undefined` ⇒ sin dato; una cadena vacía también cuenta como sin dato.
 */
export function renderizar(texto: string, valores: Readonly<Record<string, string | null | undefined>>, motivos: Readonly<Record<string, string>> = {}): { texto: string; pendientes: Pendiente[] } {
  const pendientes = new Map<string, Pendiente>();
  const salida = texto.replace(RE_VARIABLE, (_m, c: string) => {
    const clave = c.toLowerCase();
    const valor = valores[clave];
    if (valor !== undefined && valor !== null && String(valor).trim() !== '') return String(valor);
    const etiqueta = esManual(clave) ? etiquetaManual(clave) : (VARIABLES_POR_CLAVE.get(clave)?.etiqueta ?? clave);
    pendientes.set(clave, { clave, etiqueta, ...(motivos[clave] ? { motivo: motivos[clave] } : {}) });
    return `[PENDIENTE: ${etiqueta}]`;
  });
  return { texto: salida, pendientes: [...pendientes.values()] };
}
/** Marcas `[PENDIENTE: …]` que siguen en el texto (el editor las reemplaza al verificar el dato). */
export const marcasPendientes = (texto: string): string[] => [...texto.matchAll(RE_MARCA_PENDIENTE)].map((m) => m[1] ?? '');

/** Trozo de una línea con su formato. */
export interface Tramo { texto: string; negrita?: true; cursiva?: true; subrayado?: true }
export type Alineacion = 'centro' | 'derecha';
export interface Bloque {
  tipo: 'titulo' | 'subtitulo' | 'parrafo' | 'vineta' | 'numerada' | 'separador';
  /** Texto sin marcas; las líneas de un párrafo van separadas por salto. */
  texto: string;
  lineas: Tramo[][];
  alineacion?: Alineacion;
  numero?: number;
}

const RE_MARCA_FORMATO = /\[(\/?)([biu])\]/g;
const CAMPO_FORMATO = { b: 'negrita', i: 'cursiva', u: 'subrayado' } as const;

/** Separa `[b]`, `[i]` y `[u]` de una línea; el formato abierto sigue en la línea siguiente del mismo bloque. */
function tramos(linea: string, activos: Set<'b' | 'i' | 'u'>): Tramo[] {
  const r: Tramo[] = [];
  let desde = 0;
  const agregar = (texto: string) => {
    if (!texto) return;
    const t: Tramo = { texto };
    for (const m of activos) t[CAMPO_FORMATO[m]] = true;
    r.push(t);
  };
  for (const m of linea.matchAll(RE_MARCA_FORMATO)) {
    agregar(linea.slice(desde, m.index));
    const marca = m[2] as 'b' | 'i' | 'u';
    if (m[1]) activos.delete(marca); else activos.add(marca);
    desde = m.index + m[0].length;
  }
  agregar(linea.slice(desde));
  return r;
}

/**
 * Texto con marcas sencillas → bloques. `# Título`, `## Subtítulo`, `- viñeta`, `1. numerada`, `---` separador,
 * `[centro]`/`[derecha]` al inicio y `[b]`, `[i]`, `[u]` dentro del texto. Las líneas contiguas forman un párrafo
 * y conservan el salto de línea.
 */
export function aBloques(texto: string): Bloque[] {
  const bloques: Bloque[] = [];
  let parrafo: string[] = [];
  let alineado: Alineacion | undefined;
  const crear = (tipo: Bloque['tipo'], crudas: string[], alineacion?: Alineacion, numero?: number) => {
    const activos = new Set<'b' | 'i' | 'u'>();
    const lineas = crudas.map((l) => tramos(l, activos));
    bloques.push({ tipo, lineas, texto: lineas.map((l) => l.map((t) => t.texto).join('')).join('\n'), ...(alineacion ? { alineacion } : {}), ...(numero !== undefined ? { numero } : {}) });
  };
  const cerrar = () => { if (parrafo.length) crear('parrafo', parrafo, alineado); parrafo = []; alineado = undefined; };
  const separarAlineacion = (l: string): [Alineacion | undefined, string] => {
    const m = /^\[(centro|derecha)\]\s*/.exec(l);
    return m ? [m[1] as Alineacion, l.slice(m[0].length)] : [undefined, l];
  };
  for (const cruda of texto.replace(/\r\n/g, '\n').split('\n')) {
    const l = cruda.trim();
    if (!l) { cerrar(); continue; }
    const numerada = /^(\d{1,2})\. (.*)$/.exec(l);
    if (l === '---') { cerrar(); crear('separador', []); }
    else if (l.startsWith('## ') || l.startsWith('# ')) {
      cerrar();
      const [al, resto] = separarAlineacion(l.replace(/^##? /, '').trim());
      crear(l.startsWith('## ') ? 'subtitulo' : 'titulo', [resto], al);
    } else if (/^[-•] /.test(l)) { cerrar(); crear('vineta', [l.slice(2).trim()]); }
    else if (numerada) { cerrar(); crear('numerada', [numerada[2]!.trim()], undefined, Number(numerada[1])); }
    else {
      const [al, resto] = separarAlineacion(l);
      if (al && al !== alineado) { cerrar(); alineado = al; }
      parrafo.push(resto);
    }
  }
  cerrar();
  return bloques;
}

export type LineaDiff = { tipo: 'igual' | 'agregada' | 'eliminada'; texto: string };
/** Diferencia por líneas (LCS) entre dos versiones. */
export function diferenciaLineas(antes: string, despues: string): LineaDiff[] {
  const a = antes.split('\n'), b = despues.split('\n');
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const r: LineaDiff[] = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { r.push({ tipo: 'igual', texto: a[i]! }); i++; j++; }
    else if (t[i + 1]![j]! >= t[i]![j + 1]!) r.push({ tipo: 'eliminada', texto: a[i++]! });
    else r.push({ tipo: 'agregada', texto: b[j++]! });
  }
  while (i < a.length) r.push({ tipo: 'eliminada', texto: a[i++]! });
  while (j < b.length) r.push({ tipo: 'agregada', texto: b[j++]! });
  return r;
}

export const codigoDocumento = (consecutivo: number) => `DOC-${String(consecutivo).padStart(4, '0')}`;

export interface ModeloPlantilla { codigo: string; nombre: string; tipo: TipoDocumento; descripcion: string; asunto: string; contenido: string }
const PIE = '\n\nAtentamente,\n\n{{general.autor}}\n{{copropiedad.nombre}}';
/** Modelos genéricos y editables. No contienen afirmaciones jurídicas: lo que no está en el sistema queda pendiente. */
export const MODELOS_PLANTILLA: readonly ModeloPlantilla[] = [
  {
    codigo: 'MOD-COMUNICADO', nombre: 'Comunicado general', tipo: 'COMUNICADO', descripcion: 'Aviso general a la comunidad.', asunto: '{{manual.asunto}}',
    contenido: `# COMUNICADO\n\n{{general.ciudad_fecha}}\n\nA los propietarios y residentes de {{copropiedad.nombre}}:\n\n{{manual.mensaje}}\n\nPara mayor información puede comunicarse con la administración al {{copropiedad.telefono}} o al correo {{copropiedad.correo}}.${PIE}`,
  },
  {
    codigo: 'MOD-CIRCULAR', nombre: 'Circular informativa', tipo: 'CIRCULAR', descripcion: 'Circular con asunto, contenido y fecha límite o acción solicitada.', asunto: 'Circular: {{manual.asunto}}',
    contenido: `# CIRCULAR\n\n{{general.ciudad_fecha}}\n\nPara: propietarios y residentes de {{copropiedad.nombre}}\nAsunto: {{manual.asunto}}\n\n{{manual.contenido}}\n\nAcción solicitada: {{manual.accion_solicitada}}${PIE}`,
  },
  {
    codigo: 'MOD-CERTIFICACION-SALDO', nombre: 'Certificación de estado de cuenta', tipo: 'CERTIFICACION', descripcion: 'Certifica el saldo de cartera de una unidad a una fecha de corte (requiere elegir la unidad y el propietario).', asunto: 'Certificación de estado de cuenta - {{unidad.codigo}}',
    contenido: `# CERTIFICACIÓN\n\n{{general.ciudad_fecha}}\n\nLa administración de {{copropiedad.nombre}}, NIT {{copropiedad.nit}}, certifica que a la fecha de corte {{cartera.fecha_corte}} la unidad {{unidad.codigo}}, de propiedad de {{propietario.nombre}} ({{propietario.documento_tipo}} {{propietario.documento}}), presenta:\n\n- Saldo total de cartera: {{cartera.saldo_total}}\n- Saldo vencido: {{cartera.saldo_vencido}}\n\nEsta certificación se expide a solicitud del interesado para {{manual.destino}}.${PIE}`,
  },
  {
    codigo: 'MOD-CARTA', nombre: 'Carta a propietario', tipo: 'CARTA', descripcion: 'Carta personal dirigida a un propietario.', asunto: '{{manual.asunto}}',
    contenido: `{{general.ciudad_fecha}}\n\nSeñor(a)\n{{propietario.nombre}}\nUnidad {{unidad.codigo}}\n{{copropiedad.nombre}}\n\nAsunto: {{manual.asunto}}\n\nCordial saludo:\n\n{{manual.mensaje}}${PIE}`,
  },
  {
    codigo: 'MOD-RESPUESTA-PQRS', nombre: 'Respuesta a PQRS', tipo: 'RESPUESTA_PQRS', descripcion: 'Respuesta a una petición, queja, reclamo o sugerencia radicada (requiere elegir la PQRS).', asunto: 'Respuesta a su solicitud {{pqrs.radicado}}',
    contenido: `{{general.ciudad_fecha}}\n\nSeñor(a)\n{{pqrs.solicitante}}\n\nAsunto: Respuesta a su solicitud {{pqrs.radicado}} - {{pqrs.asunto}}\n\nEn atención a su {{pqrs.tipo}} radicada el {{pqrs.fecha_radicacion}}, le informamos:\n\n{{manual.respuesta}}\n\nFecha límite de respuesta registrada: {{pqrs.fecha_vencimiento}}.${PIE}`,
  },
  {
    codigo: 'MOD-REQUERIMIENTO-PAGO', nombre: 'Requerimiento de pago', tipo: 'REQUERIMIENTO_PAGO', descripcion: 'Requerimiento por obligaciones vencidas de una unidad (requiere elegir unidad y propietario). No cita normas: agréguelas con su asesor jurídico.', asunto: 'Requerimiento de pago - unidad {{unidad.codigo}}',
    contenido: `{{general.ciudad_fecha}}\n\nSeñor(a)\n{{propietario.nombre}}\nUnidad {{unidad.codigo}}\n\nAsunto: Requerimiento de pago de obligaciones vencidas\n\nCordial saludo:\n\nSegún los registros de la administración, a la fecha de corte {{cartera.fecha_corte}} la unidad {{unidad.codigo}} registra {{cartera.obligaciones_vencidas}} obligación(es) vencida(s) por un saldo vencido de {{cartera.saldo_vencido}} y una mora máxima de {{cartera.mora_maxima_dias}} días:\n\n{{cartera.detalle}}\n\nLo invitamos a realizar el pago o a comunicarse con la administración para acordar su regularización antes del {{manual.fecha_limite}}.${PIE}`,
  },
  {
    codigo: 'MOD-NOTIFICACION-JURIDICA', nombre: 'Notificación jurídica', tipo: 'NOTIFICACION_JURIDICA', descripcion: 'Notificación asociada a un expediente jurídico. Debe revisarla el asesor jurídico antes de aprobarse.', asunto: 'Notificación - expediente {{juridico.expediente}}',
    contenido: `{{general.ciudad_fecha}}\n\nSeñor(a)\n{{propietario.nombre}}\n\nAsunto: Notificación del expediente {{juridico.expediente}} - {{juridico.asunto}}\n\nPor medio de la presente se le notifica lo siguiente respecto del expediente {{juridico.expediente}} (radicado {{juridico.radicado}}, abierto el {{juridico.fecha_apertura}}):\n\n{{manual.contenido_notificacion}}${PIE}`,
  },
];
