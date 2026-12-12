-- CreateTable
CREATE TABLE "tes_cuenta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "banco" VARCHAR(120),
    "tipo" VARCHAR(20) NOT NULL,
    "ultimos_digitos" VARCHAR(4),
    "saldo_inicial" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "fecha_saldo_inicial" DATE NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tes_cuenta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_extracto" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "cuenta_id" UUID NOT NULL,
    "periodo" VARCHAR(7) NOT NULL,
    "nombre_archivo" VARCHAR(200) NOT NULL,
    "archivo_hash" VARCHAR(64) NOT NULL,
    "saldo_inicial" DECIMAL(18,2) NOT NULL,
    "saldo_final" DECIMAL(18,2) NOT NULL,
    "filas_leidas" INTEGER NOT NULL,
    "filas_importadas" INTEGER NOT NULL,
    "filas_duplicadas" INTEGER NOT NULL,
    "filas_con_error" INTEGER NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tes_extracto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_movimiento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "cuenta_id" UUID NOT NULL,
    "extracto_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" VARCHAR(300) NOT NULL,
    "referencia" VARCHAR(80),
    "valor" DECIMAL(18,2) NOT NULL,
    "huella" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tes_movimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_vinculo" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "movimiento_id" UUID NOT NULL,
    "tipo_origen" VARCHAR(20) NOT NULL,
    "origen_id" UUID,
    "valor" DECIMAL(18,2) NOT NULL,
    "nota" VARCHAR(500),
    "automatico" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deshecho_por" UUID,
    "deshecho_en" TIMESTAMPTZ(3),
    "motivo_deshecho" VARCHAR(500),

    CONSTRAINT "tes_vinculo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_partida" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "cuenta_id" UUID NOT NULL,
    "movimiento_id" UUID,
    "tipo" VARCHAR(40) NOT NULL,
    "descripcion" VARCHAR(500) NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "fecha" DATE NOT NULL,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'ABIERTA',
    "resolucion" VARCHAR(1000),
    "resuelto_por" UUID,
    "resuelto_en" TIMESTAMPTZ(3),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tes_partida_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_transferencia" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "cuenta_origen_id" UUID NOT NULL,
    "cuenta_destino_id" UUID NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "fecha" DATE NOT NULL,
    "referencia" VARCHAR(80),
    "motivo" VARCHAR(500),
    "clave_idempotencia" VARCHAR(80),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tes_transferencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_conciliacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "cuenta_id" UUID NOT NULL,
    "periodo" VARCHAR(7) NOT NULL,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'BORRADOR',
    "saldo_banco" DECIMAL(18,2),
    "saldo_libros" DECIMAL(18,2),
    "preparado_por" UUID,
    "preparado_en" TIMESTAMPTZ(3),
    "aprobado_por" UUID,
    "aprobado_en" TIMESTAMPTZ(3),
    "cerrado_por" UUID,
    "cerrado_en" TIMESTAMPTZ(3),
    "motivo_devolucion" VARCHAR(1000),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tes_conciliacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tes_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "conciliacion_id" UUID NOT NULL,
    "accion" VARCHAR(30) NOT NULL,
    "actor_id" UUID NOT NULL,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tes_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tes_cuenta_condominio_id_id_key" ON "tes_cuenta"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_cuenta_condominio_id_codigo_key" ON "tes_cuenta"("condominio_id", "codigo");

-- CreateIndex
CREATE INDEX "tes_extracto_condominio_id_cuenta_id_periodo_idx" ON "tes_extracto"("condominio_id", "cuenta_id", "periodo");

-- CreateIndex
CREATE UNIQUE INDEX "tes_extracto_condominio_id_id_key" ON "tes_extracto"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_extracto_condominio_id_cuenta_id_archivo_hash_key" ON "tes_extracto"("condominio_id", "cuenta_id", "archivo_hash");

-- CreateIndex
CREATE INDEX "tes_movimiento_condominio_id_cuenta_id_fecha_idx" ON "tes_movimiento"("condominio_id", "cuenta_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "tes_movimiento_condominio_id_id_key" ON "tes_movimiento"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_movimiento_condominio_id_cuenta_id_huella_key" ON "tes_movimiento"("condominio_id", "cuenta_id", "huella");

-- CreateIndex
CREATE INDEX "tes_vinculo_condominio_id_movimiento_id_activo_idx" ON "tes_vinculo"("condominio_id", "movimiento_id", "activo");

-- CreateIndex
CREATE INDEX "tes_vinculo_condominio_id_tipo_origen_origen_id_idx" ON "tes_vinculo"("condominio_id", "tipo_origen", "origen_id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_vinculo_condominio_id_id_key" ON "tes_vinculo"("condominio_id", "id");

-- CreateIndex
CREATE INDEX "tes_partida_condominio_id_cuenta_id_estado_idx" ON "tes_partida"("condominio_id", "cuenta_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "tes_partida_condominio_id_id_key" ON "tes_partida"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_partida_condominio_id_consecutivo_key" ON "tes_partida"("condominio_id", "consecutivo");

-- CreateIndex
CREATE INDEX "tes_transferencia_condominio_id_fecha_idx" ON "tes_transferencia"("condominio_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "tes_transferencia_condominio_id_id_key" ON "tes_transferencia"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_transferencia_condominio_id_clave_idempotencia_key" ON "tes_transferencia"("condominio_id", "clave_idempotencia");

-- CreateIndex
CREATE UNIQUE INDEX "tes_conciliacion_condominio_id_id_key" ON "tes_conciliacion"("condominio_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tes_conciliacion_condominio_id_cuenta_id_periodo_key" ON "tes_conciliacion"("condominio_id", "cuenta_id", "periodo");

-- CreateIndex
CREATE INDEX "tes_evento_condominio_id_conciliacion_id_idx" ON "tes_evento"("condominio_id", "conciliacion_id");

-- AddForeignKey
ALTER TABLE "tes_cuenta" ADD CONSTRAINT "tes_cuenta_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_extracto" ADD CONSTRAINT "tes_extracto_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_extracto" ADD CONSTRAINT "tes_extracto_condominio_id_cuenta_id_fkey" FOREIGN KEY ("condominio_id", "cuenta_id") REFERENCES "tes_cuenta"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_movimiento" ADD CONSTRAINT "tes_movimiento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_movimiento" ADD CONSTRAINT "tes_movimiento_condominio_id_cuenta_id_fkey" FOREIGN KEY ("condominio_id", "cuenta_id") REFERENCES "tes_cuenta"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_movimiento" ADD CONSTRAINT "tes_movimiento_condominio_id_extracto_id_fkey" FOREIGN KEY ("condominio_id", "extracto_id") REFERENCES "tes_extracto"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_vinculo" ADD CONSTRAINT "tes_vinculo_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_vinculo" ADD CONSTRAINT "tes_vinculo_condominio_id_movimiento_id_fkey" FOREIGN KEY ("condominio_id", "movimiento_id") REFERENCES "tes_movimiento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_partida" ADD CONSTRAINT "tes_partida_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_partida" ADD CONSTRAINT "tes_partida_condominio_id_movimiento_id_fkey" FOREIGN KEY ("condominio_id", "movimiento_id") REFERENCES "tes_movimiento"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_transferencia" ADD CONSTRAINT "tes_transferencia_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_transferencia" ADD CONSTRAINT "tes_transferencia_condominio_id_cuenta_origen_id_fkey" FOREIGN KEY ("condominio_id", "cuenta_origen_id") REFERENCES "tes_cuenta"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_transferencia" ADD CONSTRAINT "tes_transferencia_condominio_id_cuenta_destino_id_fkey" FOREIGN KEY ("condominio_id", "cuenta_destino_id") REFERENCES "tes_cuenta"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_conciliacion" ADD CONSTRAINT "tes_conciliacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_conciliacion" ADD CONSTRAINT "tes_conciliacion_condominio_id_cuenta_id_fkey" FOREIGN KEY ("condominio_id", "cuenta_id") REFERENCES "tes_cuenta"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_evento" ADD CONSTRAINT "tes_evento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tes_evento" ADD CONSTRAINT "tes_evento_condominio_id_conciliacion_id_fkey" FOREIGN KEY ("condominio_id", "conciliacion_id") REFERENCES "tes_conciliacion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Valores válidos.
ALTER TABLE "tes_cuenta" ADD CONSTRAINT "tes_cuenta_tipo_chk" CHECK ("tipo" IN ('CORRIENTE', 'AHORROS', 'CAJA'));
ALTER TABLE "tes_extracto" ADD CONSTRAINT "tes_extracto_periodo_chk" CHECK ("periodo" ~ '^\d{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "tes_conciliacion" ADD CONSTRAINT "tes_conciliacion_periodo_chk" CHECK ("periodo" ~ '^\d{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "tes_conciliacion" ADD CONSTRAINT "tes_conciliacion_estado_chk" CHECK ("estado" IN ('BORRADOR', 'EN_REVISION', 'APROBADA', 'CERRADA'));
ALTER TABLE "tes_vinculo" ADD CONSTRAINT "tes_vinculo_origen_chk" CHECK ("tipo_origen" IN ('RECAUDO', 'GASTO', 'TRANSFERENCIA', 'MANUAL'));
ALTER TABLE "tes_partida" ADD CONSTRAINT "tes_partida_estado_chk" CHECK ("estado" IN ('ABIERTA', 'RESUELTA'));
ALTER TABLE "tes_partida" ADD CONSTRAINT "tes_partida_tipo_chk" CHECK ("tipo" IN ('DIFERENCIA', 'DEPOSITO_NO_IDENTIFICADO', 'MOVIMIENTO_SIN_CONCILIAR', 'OTRA'));
ALTER TABLE "tes_transferencia" ADD CONSTRAINT "tes_transferencia_cuentas_chk" CHECK ("cuenta_origen_id" <> "cuenta_destino_id" AND "valor" > 0);
ALTER TABLE "tes_movimiento" ADD CONSTRAINT "tes_movimiento_valor_chk" CHECK ("valor" <> 0);

-- El rol de aplicación nunca borra. Movimientos, eventos y extractos son de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "tes_cuenta" TO zulu_app;
GRANT SELECT, INSERT ON "tes_extracto" TO zulu_app;
GRANT SELECT, INSERT ON "tes_movimiento" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "tes_vinculo" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "tes_partida" TO zulu_app;
GRANT SELECT, INSERT ON "tes_transferencia" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "tes_conciliacion" TO zulu_app;
GRANT SELECT, INSERT ON "tes_evento" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tes_cuenta','tes_extracto','tes_movimiento','tes_vinculo','tes_partida','tes_transferencia','tes_conciliacion','tes_evento'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (condominio_id = app_condominio_id()) WITH CHECK (condominio_id = app_condominio_id())', t || '_tenant', t);
  END LOOP;
END $$;

-- Un período cerrado queda bloqueado: no admite movimientos nuevos ni transferencias con fecha dentro de él.
CREATE OR REPLACE FUNCTION tes_periodo_cerrado_bloquear() RETURNS trigger AS $$
DECLARE v_periodo text;
BEGIN
  v_periodo := to_char(NEW.fecha, 'YYYY-MM');
  IF TG_TABLE_NAME = 'tes_movimiento' THEN
    IF EXISTS (SELECT 1 FROM tes_conciliacion c WHERE c.condominio_id = NEW.condominio_id AND c.cuenta_id = NEW.cuenta_id AND c.periodo = v_periodo AND c.estado = 'CERRADA') THEN
      RAISE EXCEPTION 'Período cerrado' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM tes_conciliacion c WHERE c.condominio_id = NEW.condominio_id AND c.cuenta_id IN (NEW.cuenta_origen_id, NEW.cuenta_destino_id) AND c.periodo = v_periodo AND c.estado = 'CERRADA') THEN
      RAISE EXCEPTION 'Período cerrado' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER tes_movimiento_periodo BEFORE INSERT ON "tes_movimiento" FOR EACH ROW EXECUTE FUNCTION tes_periodo_cerrado_bloquear();
CREATE TRIGGER tes_transferencia_periodo BEFORE INSERT ON "tes_transferencia" FOR EACH ROW EXECUTE FUNCTION tes_periodo_cerrado_bloquear();
