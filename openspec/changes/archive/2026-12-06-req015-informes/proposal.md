# Propuesta · REQ-015 Informes
Fuente: `REQ-015_ZULU_Informes_TodoTask.docx` + maqueta (`~/Documents/zuluu/REQ-015_ZULU_Mockup_Informes/`).

## Intención
Consolidar información confiable por período para administración, consejo y asamblea: informes administrativos, financieros y operativos con indicadores verificables contra los módulos de origen, versiones, revisión/aprobación, publicación a destinatarios y exportación PDF/Excel.

## Alcance (15.01–15.07)
- **15.01 Informes administrativos:** PQRS, contratos, jurídico, tareas y documentos por período, con observaciones y estado de cada fuente.
- **15.02 Informes financieros:** ingresos (recaudo verificado vs causación), cartera al corte, gastos ejecutados y ejecución presupuestal; saldos calculados, nunca guardados en el informe.
- **15.03 Informes operativos:** mantenimiento y tareas con filtros por activo y responsable; cumplimiento y costos sin inventar porcentajes con denominador cero.
- **15.04 Generación y personalización:** seleccionar período, secciones, filtros y comentarios; vista previa sin persistir; borradores versionados (`INF-0001`).
- **15.05 Exportación y publicación:** PDF y Excel con fecha de corte; envío a revisión, aprobación, publicación a destinatarios y programación periódica idempotente (sin cron).
- **15.06 Integraciones e indicadores:** consulta de fuentes con fecha y estado (`DISPONIBLE` | `SIN_DATOS` | `NO_DISPONIBLE`); comparativo con período equivalente documentado en `periodoEquivalente`.
- **15.07 Permisos y auditoría:** segregación por tipo de informe, bitácora append-only, exportaciones registradas y consultas financieras sensibles auditadas.

## Decisiones (implementadas; validar matriz con ZULU)
- **Permisos por tipo:** administrativo → área **01** (Tareas); financiero → área **02** (Finanzas); operativo → área **05** (Infraestructura). El servicio valida `leer` / `crear` / `editar` / `exportar` en el área correspondiente; las rutas del controlador no usan `@RequierePermiso` global porque el tipo lo define el cuerpo o el registro.
- **Revisión y aprobación:** `aprobar` en el área del tipo y **revisor ≠ autor** («No tiene permiso para aprobar»). Publicar y archivar exigen `aprobar`; el autor puede enviar a revisión y editar su borrador.
- **Destinatarios:** usuarios con membresía activa en la copropiedad; una versión **publicada** la consultan sin permiso de área, pero **no exportan** («No tiene permiso para exportar»).
- **Versiones:** estados `BORRADOR` → `EN_REVISION` → `APROBADO` → `PUBLICADO` → `ARCHIVADO`; devolución exige motivo. Una versión publicada es **inmutable** (trigger `informe_version_inmutable`); correcciones crean versión n+1 en borrador. Al publicar una nueva versión, la publicada anterior pasa a `ARCHIVADO`.
- **Contenido:** instantánea JSON en `informe_version.contenido` al generar/editar; los módulos de origen siguen siendo la fuente oficial (RN-02). El informe declara `incompleto` si alguna fuente no está `DISPONIBLE`.
- **Comparativo:** `periodoEquivalente` (mes calendario completo → mes anterior; otro rango → mismo largo inmediatamente anterior); `variacion` devuelve `null` sin base o con denominador cero — no se sustituye por cero (RN-05).
- **Programación:** `POST /informes/programaciones/ejecutar` (requiere área **09** `aprobar`, sin cron); idempotente por `(programacion_id, periodo_inicio)`; informes generados quedan en `BORRADOR`.
- **Indicadores RN-03:** ejecución presupuestal = ejecutado / vigente × 100; cumplimiento = a tiempo / con vencimiento en el período × 100; denominador cero → `null` con nota «No aplica».

## Fuera de alcance (esta entrega)
Contabilidad externa / fuentes contables no modeladas, formatos institucionales PDF personalizados, cron automático, gráficos interactivos en API, acceso público sin sesión.

## Dependencias
REQ-003/004 (recaudos, cartera), REQ-006 (documentos), REQ-008 (jurídico), REQ-009 (PQRS), REQ-010 (contratos), REQ-011 (gastos/presupuesto), REQ-012 (tareas), REQ-014 (mantenimiento).

## Riesgos y reversión
Migración `20261206180000_req015_informes` solo agrega tablas y políticas RLS. Reversión: redeploy anterior; tablas quedan sin uso. Pendiente validar con ZULU: catálogo definitivo de indicadores, política de conservación y destinatarios institucionales.