/** Textos legales de protección de datos (Ley 1581): variables admitidas y plantillas base. */
import { CATALOGO_VARIABLES, extraerVariables, marcasPendientes, renderizar } from './generacion-documentos';

/** Solo datos de la copropiedad y fechas: un texto legal general no nombra personas. */
export const VARIABLES_DATOS = CATALOGO_VARIABLES.filter(
  (v) => v.modulo === 'COPROPIEDAD' || v.clave === 'general.fecha_hoy' || v.clave === 'general.ciudad_fecha',
);

export const variablesNoAdmitidas = (texto: string): string[] => {
  const admitidas = new Set(VARIABLES_DATOS.map((v) => v.clave));
  return extraerVariables(texto).filter((c) => !admitidas.has(c));
};

/** Texto tal como se publica: variables resueltas; lo que falte queda marcado, nunca se inventa. */
export const resolverTextoDatos = (texto: string, valores: Readonly<Record<string, string | null>>) =>
  renderizar(texto, valores).texto;

/** Lo que impide aprobar: datos sin valor y espacios «[completar…]» de la plantilla. */
export const pendientesTextoDatos = (textoResuelto: string): string[] => [
  ...new Set([
    ...marcasPendientes(textoResuelto),
    ...[...textoResuelto.matchAll(/\[(completar[^\]]*|correo de contacto|fecha de aprobación)\]/gi)].map((m) => m[1] ?? ''),
  ]),
];

/** Borradores de partida: ZULU y su asesoría jurídica deben completarlos y aprobarlos. */
export const PLANTILLA_POLITICA = `# Política de tratamiento de datos personales

[centro]{{copropiedad.nombre}} · NIT {{copropiedad.nit}}

## 1. Responsable del tratamiento

{{copropiedad.nombre}}, NIT {{copropiedad.nit}}. Dirección: {{copropiedad.direccion}}, {{copropiedad.ciudad}}. Correo para ejercer derechos: {{copropiedad.correo}}. Teléfono: {{copropiedad.telefono}}.

## 2. Encargado

ZULU Servicios Integrales S.A.S., que administra la información por cuenta del responsable.

## 3. Marco legal

Ley 1581 de 2012, Decreto 1074 de 2015 y Ley 675 de 2001.

## 4. Datos tratados

Identificación y contacto de propietarios, residentes, arrendatarios, proveedores y visitantes; información de la unidad privada, pagos, cartera, solicitudes y documentos de la administración.

## 5. Finalidades

- Administrar la copropiedad.
- Liquidar y cobrar expensas.
- Atender PQRS.
- Gestionar reservas, visitantes, contratos y procesos legales.
- Enviar comunicaciones.
- Cumplir obligaciones legales y contables.

## 6. Derechos del titular

Conocer, actualizar y rectificar sus datos; pedir prueba de la autorización; ser informado del uso; presentar quejas ante la Superintendencia de Industria y Comercio; revocar la autorización o pedir la supresión cuando no exista un deber legal o contractual de conservarlos; acceder gratuitamente a sus datos.

## 7. Procedimiento

Las consultas se responden en máximo 10 días hábiles (prorrogables 5) y los reclamos en máximo 15 días hábiles (prorrogables 8), por el correo indicado en el numeral 1.

## 8. Datos sensibles y de menores

No se solicitan salvo necesidad; su entrega es facultativa y requiere autorización expresa.

## 9. Seguridad

Control de acceso por roles, verificación en dos pasos, cifrado, registro de auditoría y copias de respaldo.

## 10. Conservación

Durante la relación con la copropiedad y los plazos legales, contables y de prescripción aplicables [completar plazos].

## 11. Vigencia

Desde [fecha de aprobación]. Los cambios sustanciales se informarán a los titulares antes de aplicarse.`;

export const PLANTILLA_AUTORIZACION = `# Autorización para el tratamiento de datos personales

Autorizo de manera previa, expresa e informada a {{copropiedad.nombre}}, NIT {{copropiedad.nit}}, y a ZULU Servicios Integrales S.A.S. como encargado, para recolectar, almacenar, usar y suprimir mis datos personales con las finalidades descritas en la Política de Tratamiento de Datos, que declaro conocer. Sé que puedo conocer, actualizar, rectificar y pedir la supresión de mis datos, y revocar esta autorización, escribiendo a {{copropiedad.correo}}.

Nombre: ______________________  Documento: ______________  Unidad: ________
Firma: _______________________  Fecha: __________________`;
