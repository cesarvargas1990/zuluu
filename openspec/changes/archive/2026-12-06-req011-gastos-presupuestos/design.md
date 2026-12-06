# Diseño · REQ-011

**Modelo (Prisma, RLS `condominio_id`):** `presupuesto` (vigencia única por copropiedad; BORRADOR→APROBADO→CERRADO), `presupuesto_rubro` (código único, `padre_id`, `inicial` Decimal), `presupuesto_modificacion` (ADICION/REDUCCION/TRASLADO, estado), `gasto_nivel` (matriz: orden, monto desde, rubro opcional, rol), `gasto_solicitud` (`GAS-0001`, estado, niveles requeridos en JSON, `expediente_digital_id` área 02), `gasto_autorizacion` (solo inserción), `gasto_movimiento` (solo inserción: COMPROMISO, EJECUCION, REVERSO_EJECUCION, LIBERACION).

**Saldos:** `vigente = inicial + Σ modificaciones aprobadas`; `pendiente = Σ COMPROMISO − Σ EJECUCION + Σ REVERSO − Σ LIBERACION`; `ejecutado = Σ EJECUCION − Σ REVERSO`; `disponible = vigente − pendiente − ejecutado`. Cálculo en `gastos.reglas.ts` con `Prisma.Decimal`; consolidado de padres sumando hojas.

**Concurrencia:** `SELECT … FOR UPDATE` sobre las filas de rubro (orden por id) antes de leer saldos y escribir compromisos/modificaciones, dentro de `withTenant`.

**Reglas compartidas:** `packages/shared/src/gastos.ts` (estados, transiciones, niveles requeridos, alertas). **API:** `apps/api/src/gastos/` bajo `/gastos`. **Web:** `/gastos` (pestañas Tablero, Presupuesto, Solicitudes, Modificaciones, Niveles), `/gastos/solicitudes/:id`.

**Integraciones:** proveedor (REQ-010 `proveedor`), contrato (REQ-010, debe estar VIGENTE), soportes REQ-006 (expediente digital área 02). Sin pagos.
