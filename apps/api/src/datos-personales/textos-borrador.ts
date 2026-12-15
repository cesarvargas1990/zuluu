/**
 * Textos de partida (Ley 1581 de 2012 y Decreto 1074 de 2015). Son un BORRADOR: ZULU y su asesoría
 * jurídica deben completarlos y aprobarlos antes de usarlos.
 */
export function textosBorrador(razonSocial: string, nit: string) {
  return {
    politica: `POLÍTICA DE TRATAMIENTO DE DATOS PERSONALES (BORRADOR PENDIENTE DE APROBACIÓN)

1. Responsable del tratamiento: ${razonSocial}, NIT ${nit}. Dirección: [completar]. Correo para ejercer derechos: [completar]. Teléfono: [completar].
2. Encargado: ZULU Servicios Integrales S.A.S., que administra la información por cuenta del responsable.
3. Marco legal: Ley 1581 de 2012, Decreto 1074 de 2015 y Ley 675 de 2001.
4. Datos tratados: identificación y contacto de propietarios, residentes, arrendatarios, proveedores y visitantes; información de la unidad privada, pagos, cartera, solicitudes y documentos de la administración.
5. Finalidades: administrar la copropiedad; liquidar y cobrar expensas; atender PQRS; gestionar reservas, visitantes, contratos y procesos legales; enviar comunicaciones; cumplir obligaciones legales y contables.
6. Derechos del titular: conocer, actualizar y rectificar sus datos; pedir prueba de la autorización; ser informado del uso; presentar quejas ante la Superintendencia de Industria y Comercio; revocar la autorización o pedir la supresión cuando no exista un deber legal o contractual de conservarlos; acceder gratuitamente a sus datos.
7. Procedimiento: las consultas se responden en máximo 10 días hábiles (prorrogables 5) y los reclamos en máximo 15 días hábiles (prorrogables 8), por el correo indicado en el numeral 1.
8. Datos sensibles y de menores: no se solicitan salvo necesidad; su entrega es facultativa y requiere autorización expresa.
9. Seguridad: control de acceso por roles, verificación en dos pasos, cifrado, registro de auditoría y copias de respaldo.
10. Conservación: durante la relación con la copropiedad y los plazos legales, contables y de prescripción aplicables [completar plazos].
11. Vigencia: desde [fecha de aprobación]. Los cambios sustanciales se informarán a los titulares antes de aplicarse.`,
    autorizacion: `AUTORIZACIÓN PARA EL TRATAMIENTO DE DATOS PERSONALES (BORRADOR PENDIENTE DE APROBACIÓN)

Autorizo de manera previa, expresa e informada a ${razonSocial}, NIT ${nit}, y a ZULU Servicios Integrales S.A.S. como encargado, para recolectar, almacenar, usar y suprimir mis datos personales con las finalidades descritas en la Política de Tratamiento de Datos, que declaro conocer. Sé que puedo conocer, actualizar, rectificar y pedir la supresión de mis datos, y revocar esta autorización, en [correo de contacto].

Nombre: ______________________  Documento: ______________  Unidad: ________
Firma: _______________________  Fecha: __________________`,
  };
}
