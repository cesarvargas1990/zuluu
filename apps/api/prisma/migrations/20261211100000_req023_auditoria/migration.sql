-- AlterTable
ALTER TABLE "auditoria" ADD COLUMN     "criticidad" VARCHAR(20),
ADD COLUMN     "hash" VARCHAR(64),
ADD COLUMN     "hash_previo" VARCHAR(64),
ADD COLUMN     "modulo" VARCHAR(30),
ADD COLUMN     "seq" BIGINT,
ADD COLUMN     "tipo_operacion" VARCHAR(30);

-- CreateTable
CREATE TABLE "auditoria_alerta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "clave" VARCHAR(200) NOT NULL,
    "regla" VARCHAR(40) NOT NULL,
    "criticidad" VARCHAR(20) NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'ABIERTA',
    "descripcion" VARCHAR(500) NOT NULL,
    "actor_id" UUID,
    "evento_ids" JSONB NOT NULL DEFAULT '[]',
    "atendida_por" UUID,
    "atendida_en" TIMESTAMPTZ(3),
    "nota" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_alerta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria_regla" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "regla" VARCHAR(40) NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "criticidad" VARCHAR(20) NOT NULL,
    "umbral" INTEGER NOT NULL,
    "ventana_minutos" INTEGER NOT NULL,
    "actualizado_por" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auditoria_regla_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria_verificacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "verificados" INTEGER NOT NULL,
    "primer_roto_id" BIGINT,
    "detalle" VARCHAR(300),
    "ultimo_seq" BIGINT,
    "ultimo_hash" VARCHAR(64),
    "verificado_por" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_verificacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria_retencion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "meses" INTEGER NOT NULL,
    "actualizado_por" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "auditoria_retencion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auditoria_alerta_condominio_id_estado_created_at_idx" ON "auditoria_alerta"("condominio_id", "estado", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "auditoria_alerta_condominio_id_clave_key" ON "auditoria_alerta"("condominio_id", "clave");

-- CreateIndex
CREATE UNIQUE INDEX "auditoria_regla_condominio_id_regla_key" ON "auditoria_regla"("condominio_id", "regla");

-- CreateIndex
CREATE INDEX "auditoria_verificacion_condominio_id_created_at_idx" ON "auditoria_verificacion"("condominio_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "auditoria_retencion_condominio_id_key" ON "auditoria_retencion"("condominio_id");

-- CreateIndex
CREATE INDEX "auditoria_condominio_id_modulo_created_at_idx" ON "auditoria"("condominio_id", "modulo", "created_at");

-- CreateIndex
CREATE INDEX "auditoria_condominio_id_criticidad_created_at_idx" ON "auditoria"("condominio_id", "criticidad", "created_at");

-- CreateIndex
CREATE INDEX "auditoria_condominio_id_objeto_tipo_objeto_id_idx" ON "auditoria"("condominio_id", "objeto_tipo", "objeto_id");

-- CreateIndex
CREATE INDEX "auditoria_condominio_id_actor_id_created_at_idx" ON "auditoria"("condominio_id", "actor_id", "created_at");

-- AddForeignKey
ALTER TABLE "auditoria_alerta" ADD CONSTRAINT "auditoria_alerta_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria_regla" ADD CONSTRAINT "auditoria_regla_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria_verificacion" ADD CONSTRAINT "auditoria_verificacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria_retencion" ADD CONSTRAINT "auditoria_retencion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- REQ-023 · Auditoría: huella encadenada, inmutabilidad y RLS
-- ============================================================

-- Huella SHA-256 canónica de un registro. La usan el trigger de inserción, el relleno histórico y la
-- verificación de integridad (misma función = mismos resultados). `jsonb::text` es determinista.
CREATE FUNCTION auditoria_calcular_hash(
  p_previo text, p_seq bigint, p_condominio uuid, p_actor uuid, p_accion text, p_objeto_tipo text,
  p_objeto_id text, p_ip text, p_creado timestamptz, p_antes jsonb, p_despues jsonb,
  p_modulo text, p_tipo text, p_criticidad text
) RETURNS text LANGUAGE sql IMMUTABLE AS
$$
  SELECT encode(sha256(convert_to(concat_ws(chr(31),
    coalesce(p_previo, ''), coalesce(p_seq::text, ''), coalesce(p_condominio::text, ''),
    coalesce(p_actor::text, ''), coalesce(p_accion, ''), coalesce(p_objeto_tipo, ''),
    coalesce(p_objeto_id, ''), coalesce(p_ip, ''),
    floor(extract(epoch FROM p_creado) * 1000)::bigint::text,
    coalesce(p_antes::text, ''), coalesce(p_despues::text, ''),
    coalesce(p_modulo, ''), coalesce(p_tipo, ''), coalesce(p_criticidad, '')
  ), 'UTF8')), 'hex')
$$;

-- Clasificación aproximada SOLO para rellenar el histórico previo a REQ-023 (la regla vigente es
-- `clasificarEvento` en packages/shared). Se elimina al final de esta migración.
CREATE FUNCTION auditoria_modulo_prefijo(p text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$
  SELECT CASE p
    WHEN 'auth' THEN 'AUTENTICACION'
    WHEN 'autorizacion' THEN 'SEGURIDAD' WHEN 'permiso' THEN 'SEGURIDAD' WHEN 'membresia' THEN 'SEGURIDAD'
    WHEN 'acceso_excepcional' THEN 'SEGURIDAD'
    WHEN 'usuario' THEN 'ADMINISTRACION' WHEN 'condominio' THEN 'ADMINISTRACION' WHEN 'grupo' THEN 'ADMINISTRACION'
    WHEN 'parametros' THEN 'ADMINISTRACION' WHEN 'programador' THEN 'ADMINISTRACION'
    WHEN 'propietario' THEN 'PROPIETARIOS' WHEN 'propietarios' THEN 'PROPIETARIOS' WHEN 'unidad' THEN 'PROPIETARIOS'
    WHEN 'titularidad' THEN 'PROPIETARIOS'
    WHEN 'recaudo' THEN 'RECAUDOS' WHEN 'recaudos' THEN 'RECAUDOS'
    WHEN 'cartera' THEN 'CARTERA' WHEN 'obligacion' THEN 'CARTERA' WHEN 'compromiso' THEN 'CARTERA' WHEN 'gestion' THEN 'CARTERA'
    WHEN 'cobro' THEN 'CUENTAS_COBRO' WHEN 'cuenta' THEN 'CUENTAS_COBRO' WHEN 'periodo' THEN 'CUENTAS_COBRO' WHEN 'envio' THEN 'CUENTAS_COBRO'
    WHEN 'gasto' THEN 'GASTOS' WHEN 'presupuesto' THEN 'GASTOS'
    WHEN 'contrato' THEN 'CONTRATOS' WHEN 'contratos' THEN 'CONTRATOS' WHEN 'proveedor' THEN 'CONTRATOS'
    WHEN 'juridico' THEN 'JURIDICO' WHEN 'abogado' THEN 'JURIDICO' WHEN 'asignacion' THEN 'JURIDICO'
    WHEN 'actuacion' THEN 'JURIDICO' WHEN 'expediente' THEN 'JURIDICO'
    WHEN 'pqrs' THEN 'PQRS'
    WHEN 'mantenimiento' THEN 'MANTENIMIENTO' WHEN 'mant' THEN 'MANTENIMIENTO'
    WHEN 'ambiental' THEN 'AMBIENTAL' WHEN 'proceso' THEN 'AMBIENTAL'
    WHEN 'documentos' THEN 'DOCUMENTOS' WHEN 'documento' THEN 'DOCUMENTOS'
    WHEN 'tarea' THEN 'TAREAS' WHEN 'tareas' THEN 'TAREAS'
    WHEN 'informe' THEN 'INFORMES' WHEN 'informes' THEN 'INFORMES'
    WHEN 'reserva' THEN 'RESERVAS' WHEN 'reservas' THEN 'RESERVAS' WHEN 'res' THEN 'RESERVAS'
    WHEN 'reglamento' THEN 'REGLAMENTO' WHEN 'reg' THEN 'REGLAMENTO'
    WHEN 'auditoria' THEN 'AUDITORIA'
    ELSE NULL END
$$;

CREATE FUNCTION auditoria_tipo_legado(a text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$
  SELECT CASE
    WHEN a ~ '^auth\.(login_fallido|login_bloqueado|mfa_fallido)$' THEN 'ACCESO_FALLIDO'
    WHEN a ~ '^auth\.(login_exitoso|logout|mfa_verificado)$' THEN 'ACCESO'
    WHEN a ~ '^auth\.' THEN 'SEGURIDAD'
    WHEN a ~ '^(autorizacion\.denegado|acceso_excepcional\.vencido)$' THEN 'ACCESO_NO_AUTORIZADO'
    WHEN a = 'acceso_excepcional.usado' THEN 'CONSULTA'
    WHEN a ~ '^(permiso|membresia|acceso_excepcional|parametros)\.' THEN 'SEGURIDAD'
    WHEN a ~ '^usuario\.(creado|desactivado|reactivado|mfa_politica_cambiada)$' THEN 'SEGURIDAD'
    WHEN a ~ '^documentos\.acceso\.' THEN 'SEGURIDAD'
    WHEN a ~ '(export|reporte)' THEN 'EXPORTACION'
    WHEN a ~ '(consultad|descargad|busqueda|comparadas)' THEN 'CONSULTA'
    WHEN a ~ '(anulad|cancelad|reversad|descartad)' THEN 'ANULACION'
    WHEN a ~ '(desactivad|eliminad|revocad|liberad)' THEN 'ELIMINACION'
    WHEN a ~ '(aprobad|verificad|rechazad|revisad|confirmad|validad)' THEN 'APROBACION'
    WHEN a ~ '(cread|registrad|radicad|cargad|generad|importad|emitid|enviad|identificad|relacionad)' THEN 'CREACION'
    WHEN a ~ '(actualizad|modificad|cambiad|configurad|asignad|cerrad|terminad|archivad|activad|renombrad|compartid|solicitad|observad)' THEN 'MODIFICACION'
    ELSE 'OTRO' END
$$;

DO $$
DECLARE
  r record;
  v_cond uuid := NULL;
  v_primero boolean := true;
  v_seq bigint := 0;
  v_prev text := repeat('0', 64);
  v_modulo text; v_tipo text; v_crit text; v_hash text;
BEGIN
  -- Histórico: se numera y encadena por copropiedad (y los eventos globales como una cadena aparte).
  -- Su «génesis» es el momento de esta migración: la huella certifica el contenido desde aquí, no antes.
  FOR r IN SELECT * FROM auditoria ORDER BY condominio_id NULLS FIRST, id LOOP
    IF v_primero OR r.condominio_id IS DISTINCT FROM v_cond THEN
      v_primero := false; v_cond := r.condominio_id; v_seq := 0; v_prev := repeat('0', 64);
    END IF;
    v_seq := v_seq + 1;
    v_modulo := coalesce(auditoria_modulo_prefijo(split_part(r.accion, '.', 1)),
                         auditoria_modulo_prefijo(split_part(r.objeto_tipo, '_', 1)), 'OTRO');
    v_tipo := auditoria_tipo_legado(r.accion);
    v_crit := CASE
      WHEN r.accion IN ('auth.reuso_renovacion', 'parametros.mfa_global_cambiado', 'usuario.mfa_politica_cambiada') THEN 'CRITICO'
      WHEN r.accion IN ('auth.login_bloqueado', 'acceso_excepcional.usado') THEN 'ALTO'
      WHEN v_modulo IN ('RECAUDOS', 'CARTERA', 'CUENTAS_COBRO', 'GASTOS') AND v_tipo = 'ANULACION' THEN 'CRITICO'
      WHEN v_modulo IN ('RECAUDOS', 'CARTERA', 'CUENTAS_COBRO', 'GASTOS') AND v_tipo IN ('MODIFICACION', 'APROBACION', 'EXPORTACION') THEN 'ALTO'
      WHEN v_tipo = 'EXPORTACION' AND v_modulo IN ('JURIDICO', 'PROPIETARIOS') THEN 'ALTO'
      ELSE CASE v_tipo
        WHEN 'ACCESO_FALLIDO' THEN 'MEDIO' WHEN 'ACCESO_NO_AUTORIZADO' THEN 'ALTO' WHEN 'CREACION' THEN 'BAJO'
        WHEN 'MODIFICACION' THEN 'MEDIO' WHEN 'ELIMINACION' THEN 'ALTO' WHEN 'ANULACION' THEN 'ALTO'
        WHEN 'APROBACION' THEN 'MEDIO' WHEN 'EXPORTACION' THEN 'MEDIO' WHEN 'SEGURIDAD' THEN 'ALTO'
        ELSE 'INFORMATIVO' END
    END;
    v_hash := auditoria_calcular_hash(v_prev, v_seq, r.condominio_id, r.actor_id, r.accion, r.objeto_tipo,
      r.objeto_id, r.ip, r.created_at, r.antes, r.despues, v_modulo, v_tipo, v_crit);
    UPDATE auditoria SET modulo = v_modulo, tipo_operacion = v_tipo, criticidad = v_crit,
      seq = v_seq, hash_previo = v_prev, hash = v_hash WHERE id = r.id;
    v_prev := v_hash;
  END LOOP;
END $$;

DROP FUNCTION auditoria_tipo_legado(text);
DROP FUNCTION auditoria_modulo_prefijo(text);

CREATE UNIQUE INDEX "auditoria_condominio_seq_key" ON "auditoria"("condominio_id", "seq") WHERE "condominio_id" IS NOT NULL;
CREATE UNIQUE INDEX "auditoria_global_seq_key" ON "auditoria"("seq") WHERE "condominio_id" IS NULL;

-- Encadenado: numera y calcula la huella al insertar. El candado asesor por copropiedad se mantiene hasta
-- el commit, de modo que la numeración coincide con el orden de confirmación. SECURITY DEFINER para leer la
-- última fila aunque el rol de aplicación (RLS) no la vea (eventos globales).
CREATE FUNCTION auditoria_encadenar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path = public, pg_temp AS
$$
DECLARE
  v_seq bigint;
  v_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('zulu.auditoria:' || coalesce(NEW.condominio_id::text, 'global'), 0));
  IF NEW.condominio_id IS NULL THEN
    SELECT seq, hash INTO v_seq, v_hash FROM auditoria WHERE condominio_id IS NULL ORDER BY seq DESC LIMIT 1;
  ELSE
    SELECT seq, hash INTO v_seq, v_hash FROM auditoria WHERE condominio_id = NEW.condominio_id ORDER BY seq DESC LIMIT 1;
  END IF;
  NEW.seq := coalesce(v_seq, 0) + 1;
  NEW.hash_previo := coalesce(v_hash, repeat('0', 64));
  NEW.modulo := coalesce(NEW.modulo, 'OTRO');
  NEW.tipo_operacion := coalesce(NEW.tipo_operacion, 'OTRO');
  NEW.criticidad := coalesce(NEW.criticidad, 'INFORMATIVO');
  NEW.hash := auditoria_calcular_hash(NEW.hash_previo, NEW.seq, NEW.condominio_id, NEW.actor_id, NEW.accion,
    NEW.objeto_tipo, NEW.objeto_id, NEW.ip, NEW.created_at, NEW.antes, NEW.despues,
    NEW.modulo, NEW.tipo_operacion, NEW.criticidad);
  RETURN NEW;
END
$$;

CREATE TRIGGER auditoria_encadenar BEFORE INSERT ON "auditoria"
  FOR EACH ROW EXECUTE FUNCTION auditoria_encadenar();

-- Inmutabilidad: ni UPDATE, ni DELETE, ni TRUNCATE, tampoco para el propietario de la tabla ni con
-- session_replication_role = replica (ENABLE ALWAYS). Solo quien administra el esquema puede desactivar
-- el trigger con DDL (queda fuera del alcance de la aplicación).
CREATE FUNCTION auditoria_inmutable() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  RAISE EXCEPTION 'La bitácora de auditoría es de solo inserción: no admite % (tabla %).', TG_OP, TG_TABLE_NAME
    USING ERRCODE = '55000';
END
$$;

CREATE TRIGGER auditoria_sin_modificar BEFORE UPDATE OR DELETE ON "auditoria"
  FOR EACH ROW EXECUTE FUNCTION auditoria_inmutable();
CREATE TRIGGER auditoria_sin_truncar BEFORE TRUNCATE ON "auditoria"
  FOR EACH STATEMENT EXECUTE FUNCTION auditoria_inmutable();
ALTER TABLE "auditoria" ENABLE ALWAYS TRIGGER auditoria_encadenar;
ALTER TABLE "auditoria" ENABLE ALWAYS TRIGGER auditoria_sin_modificar;
ALTER TABLE "auditoria" ENABLE ALWAYS TRIGGER auditoria_sin_truncar;

-- Lectura: además de los eventos de la copropiedad, los eventos globales de autenticación (inicio y cierre
-- de sesión, intentos fallidos) de usuarios que pertenecen a ella.
DROP POLICY auditoria_select ON "auditoria";
CREATE POLICY auditoria_select ON "auditoria" FOR SELECT
  USING (
    "condominio_id" = app_condominio_id()
    OR ("condominio_id" IS NULL AND "accion" LIKE 'auth.%' AND "actor_id" IN (
      SELECT "usuario_id" FROM "membresia" WHERE "condominio_id" = app_condominio_id()))
  );

-- Alertas: solo cambia la atención (estado, quién, cuándo y nota) y solo una vez; nunca se borran.
CREATE FUNCTION auditoria_alerta_guardia() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Las alertas de auditoría no se eliminan.' USING ERRCODE = '55000';
  END IF;
  IF OLD.estado <> 'ABIERTA' THEN
    RAISE EXCEPTION 'La alerta ya fue atendida y no admite más cambios.' USING ERRCODE = '55000';
  END IF;
  IF (NEW.id, NEW.condominio_id, NEW.clave, NEW.regla, NEW.criticidad, NEW.descripcion, NEW.actor_id, NEW.evento_ids, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.condominio_id, OLD.clave, OLD.regla, OLD.criticidad, OLD.descripcion, OLD.actor_id, OLD.evento_ids, OLD.created_at) THEN
    RAISE EXCEPTION 'De una alerta de auditoría solo puede cambiar su atención.' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER auditoria_alerta_guardia BEFORE UPDATE OR DELETE ON "auditoria_alerta"
  FOR EACH ROW EXECUTE FUNCTION auditoria_alerta_guardia();

CREATE TRIGGER auditoria_verificacion_inmutable BEFORE UPDATE OR DELETE ON "auditoria_verificacion"
  FOR EACH ROW EXECUTE FUNCTION auditoria_inmutable();

-- Privilegios mínimos.
GRANT SELECT, INSERT, UPDATE ON "auditoria_alerta" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "auditoria_regla" TO zulu_app;
GRANT SELECT, INSERT ON "auditoria_verificacion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "auditoria_retencion" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "auditoria_alerta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auditoria_alerta" FORCE ROW LEVEL SECURITY;
CREATE POLICY auditoria_alerta_tenant ON "auditoria_alerta"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "auditoria_regla" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auditoria_regla" FORCE ROW LEVEL SECURITY;
CREATE POLICY auditoria_regla_tenant ON "auditoria_regla"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "auditoria_verificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auditoria_verificacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY auditoria_verificacion_tenant ON "auditoria_verificacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "auditoria_retencion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auditoria_retencion" FORCE ROW LEVEL SECURITY;
CREATE POLICY auditoria_retencion_tenant ON "auditoria_retencion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
