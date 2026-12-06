-- REQ-011 · Gastos y presupuestos

CREATE TYPE "EstadoPresupuesto" AS ENUM ('BORRADOR', 'APROBADO', 'CERRADO');

CREATE TYPE "EstadoSolicitudGasto" AS ENUM ('BORRADOR', 'PENDIENTE', 'APROBADO', 'RECHAZADO', 'PARCIALMENTE_EJECUTADO', 'EJECUTADO', 'CANCELADO');

CREATE TYPE "TipoModificacionPresupuesto" AS ENUM ('ADICION', 'REDUCCION', 'TRASLADO');

CREATE TYPE "EstadoModificacionPresupuesto" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA');

CREATE TYPE "TipoMovimientoGasto" AS ENUM ('COMPROMISO', 'EJECUCION', 'REVERSO_EJECUCION', 'LIBERACION');

CREATE TYPE "DecisionGasto" AS ENUM ('APROBADO', 'RECHAZADO');

CREATE TABLE "presupuesto" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "vigencia" INTEGER NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "estado" "EstadoPresupuesto" NOT NULL DEFAULT 'BORRADOR',
    "aprobado_por" UUID,
    "aprobado_en" TIMESTAMPTZ(3),
    "cerrado_por" UUID,
    "cerrado_en" TIMESTAMPTZ(3),
    "tratamiento_cierre" VARCHAR(30),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "presupuesto_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "presupuesto_rubro" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "presupuesto_id" UUID NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "padre_id" UUID,
    "inicial" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "presupuesto_rubro_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "presupuesto_modificacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "presupuesto_id" UUID NOT NULL,
    "tipo" "TipoModificacionPresupuesto" NOT NULL,
    "rubro_origen_id" UUID,
    "rubro_destino_id" UUID,
    "importe" DECIMAL(18,2) NOT NULL,
    "motivo" VARCHAR(1000) NOT NULL,
    "estado" "EstadoModificacionPresupuesto" NOT NULL DEFAULT 'PENDIENTE',
    "solicitado_por" UUID NOT NULL,
    "decidido_por" UUID,
    "decidido_en" TIMESTAMPTZ(3),
    "motivo_decision" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "presupuesto_modificacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gasto_nivel" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "monto_desde" DECIMAL(18,2) NOT NULL,
    "rubro_id" UUID,
    "rol" VARCHAR(40) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gasto_nivel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gasto_solicitud" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "presupuesto_id" UUID NOT NULL,
    "rubro_id" UUID NOT NULL,
    "concepto" VARCHAR(500) NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "fecha" DATE NOT NULL,
    "estado" "EstadoSolicitudGasto" NOT NULL DEFAULT 'BORRADOR',
    "proveedor_id" UUID,
    "contrato_id" UUID,
    "solicitante_id" UUID NOT NULL,
    "responsable_id" UUID NOT NULL,
    "niveles" JSONB,
    "motivo_decision" VARCHAR(1000),
    "expediente_digital_id" UUID NOT NULL,
    "clave_idempotencia" VARCHAR(80),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "gasto_solicitud_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gasto_autorizacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "solicitud_id" UUID NOT NULL,
    "nivel_orden" INTEGER NOT NULL,
    "rol_requerido" VARCHAR(40),
    "actor_id" UUID NOT NULL,
    "decision" "DecisionGasto" NOT NULL,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gasto_autorizacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gasto_movimiento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "presupuesto_id" UUID NOT NULL,
    "rubro_id" UUID NOT NULL,
    "solicitud_id" UUID NOT NULL,
    "tipo" "TipoMovimientoGasto" NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "fecha" DATE NOT NULL,
    "referencia" VARCHAR(120),
    "motivo" VARCHAR(1000),
    "reversa_de_id" UUID,
    "clave_idempotencia" VARCHAR(80),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gasto_movimiento_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "presupuesto_condominio_id_id_key" ON "presupuesto"("condominio_id", "id");

CREATE UNIQUE INDEX "presupuesto_condominio_id_vigencia_key" ON "presupuesto"("condominio_id", "vigencia");

CREATE INDEX "presupuesto_rubro_condominio_id_presupuesto_id_idx" ON "presupuesto_rubro"("condominio_id", "presupuesto_id");

CREATE UNIQUE INDEX "presupuesto_rubro_condominio_id_id_key" ON "presupuesto_rubro"("condominio_id", "id");

CREATE UNIQUE INDEX "presupuesto_rubro_presupuesto_id_codigo_key" ON "presupuesto_rubro"("presupuesto_id", "codigo");

CREATE INDEX "presupuesto_modificacion_condominio_id_presupuesto_id_estad_idx" ON "presupuesto_modificacion"("condominio_id", "presupuesto_id", "estado");

CREATE UNIQUE INDEX "presupuesto_modificacion_condominio_id_id_key" ON "presupuesto_modificacion"("condominio_id", "id");

CREATE INDEX "gasto_nivel_condominio_id_activo_idx" ON "gasto_nivel"("condominio_id", "activo");

CREATE UNIQUE INDEX "gasto_nivel_condominio_id_id_key" ON "gasto_nivel"("condominio_id", "id");

CREATE INDEX "gasto_solicitud_condominio_id_presupuesto_id_estado_idx" ON "gasto_solicitud"("condominio_id", "presupuesto_id", "estado");

CREATE UNIQUE INDEX "gasto_solicitud_condominio_id_id_key" ON "gasto_solicitud"("condominio_id", "id");

CREATE UNIQUE INDEX "gasto_solicitud_condominio_id_codigo_key" ON "gasto_solicitud"("condominio_id", "codigo");

CREATE UNIQUE INDEX "gasto_solicitud_condominio_id_clave_idempotencia_key" ON "gasto_solicitud"("condominio_id", "clave_idempotencia");

CREATE UNIQUE INDEX "gasto_solicitud_condominio_id_expediente_digital_id_key" ON "gasto_solicitud"("condominio_id", "expediente_digital_id");

CREATE INDEX "gasto_autorizacion_condominio_id_solicitud_id_idx" ON "gasto_autorizacion"("condominio_id", "solicitud_id");

CREATE UNIQUE INDEX "gasto_movimiento_reversa_de_id_key" ON "gasto_movimiento"("reversa_de_id");

CREATE INDEX "gasto_movimiento_condominio_id_rubro_id_idx" ON "gasto_movimiento"("condominio_id", "rubro_id");

CREATE INDEX "gasto_movimiento_condominio_id_solicitud_id_idx" ON "gasto_movimiento"("condominio_id", "solicitud_id");

CREATE UNIQUE INDEX "gasto_movimiento_condominio_id_id_key" ON "gasto_movimiento"("condominio_id", "id");

CREATE UNIQUE INDEX "gasto_movimiento_condominio_id_clave_idempotencia_key" ON "gasto_movimiento"("condominio_id", "clave_idempotencia");

ALTER TABLE "presupuesto" ADD CONSTRAINT "presupuesto_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_rubro" ADD CONSTRAINT "presupuesto_rubro_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_rubro" ADD CONSTRAINT "presupuesto_rubro_condominio_id_presupuesto_id_fkey" FOREIGN KEY ("condominio_id", "presupuesto_id") REFERENCES "presupuesto"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_rubro" ADD CONSTRAINT "presupuesto_rubro_condominio_id_padre_id_fkey" FOREIGN KEY ("condominio_id", "padre_id") REFERENCES "presupuesto_rubro"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_modificacion" ADD CONSTRAINT "presupuesto_modificacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_modificacion" ADD CONSTRAINT "presupuesto_modificacion_condominio_id_presupuesto_id_fkey" FOREIGN KEY ("condominio_id", "presupuesto_id") REFERENCES "presupuesto"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_modificacion" ADD CONSTRAINT "presupuesto_modificacion_condominio_id_rubro_origen_id_fkey" FOREIGN KEY ("condominio_id", "rubro_origen_id") REFERENCES "presupuesto_rubro"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "presupuesto_modificacion" ADD CONSTRAINT "presupuesto_modificacion_condominio_id_rubro_destino_id_fkey" FOREIGN KEY ("condominio_id", "rubro_destino_id") REFERENCES "presupuesto_rubro"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_nivel" ADD CONSTRAINT "gasto_nivel_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_nivel" ADD CONSTRAINT "gasto_nivel_condominio_id_rubro_id_fkey" FOREIGN KEY ("condominio_id", "rubro_id") REFERENCES "presupuesto_rubro"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_solicitud" ADD CONSTRAINT "gasto_solicitud_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_solicitud" ADD CONSTRAINT "gasto_solicitud_condominio_id_presupuesto_id_fkey" FOREIGN KEY ("condominio_id", "presupuesto_id") REFERENCES "presupuesto"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_solicitud" ADD CONSTRAINT "gasto_solicitud_condominio_id_rubro_id_fkey" FOREIGN KEY ("condominio_id", "rubro_id") REFERENCES "presupuesto_rubro"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_solicitud" ADD CONSTRAINT "gasto_solicitud_condominio_id_proveedor_id_fkey" FOREIGN KEY ("condominio_id", "proveedor_id") REFERENCES "proveedor"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_solicitud" ADD CONSTRAINT "gasto_solicitud_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_solicitud" ADD CONSTRAINT "gasto_solicitud_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_autorizacion" ADD CONSTRAINT "gasto_autorizacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_autorizacion" ADD CONSTRAINT "gasto_autorizacion_condominio_id_solicitud_id_fkey" FOREIGN KEY ("condominio_id", "solicitud_id") REFERENCES "gasto_solicitud"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_movimiento" ADD CONSTRAINT "gasto_movimiento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_movimiento" ADD CONSTRAINT "gasto_movimiento_condominio_id_presupuesto_id_fkey" FOREIGN KEY ("condominio_id", "presupuesto_id") REFERENCES "presupuesto"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_movimiento" ADD CONSTRAINT "gasto_movimiento_condominio_id_rubro_id_fkey" FOREIGN KEY ("condominio_id", "rubro_id") REFERENCES "presupuesto_rubro"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gasto_movimiento" ADD CONSTRAINT "gasto_movimiento_condominio_id_solicitud_id_fkey" FOREIGN KEY ("condominio_id", "solicitud_id") REFERENCES "gasto_solicitud"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos del rol de la aplicación. Sin DELETE; autorizaciones y movimientos son de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "presupuesto" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "presupuesto_rubro" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "presupuesto_modificacion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "gasto_nivel" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "gasto_solicitud" TO zulu_app;
GRANT SELECT, INSERT ON "gasto_autorizacion" TO zulu_app;
GRANT SELECT, INSERT ON "gasto_movimiento" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "presupuesto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "presupuesto" FORCE ROW LEVEL SECURITY;
CREATE POLICY presupuesto_tenant ON "presupuesto"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "presupuesto_rubro" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "presupuesto_rubro" FORCE ROW LEVEL SECURITY;
CREATE POLICY presupuesto_rubro_tenant ON "presupuesto_rubro"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "presupuesto_modificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "presupuesto_modificacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY presupuesto_modificacion_tenant ON "presupuesto_modificacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "gasto_nivel" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gasto_nivel" FORCE ROW LEVEL SECURITY;
CREATE POLICY gasto_nivel_tenant ON "gasto_nivel"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "gasto_solicitud" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gasto_solicitud" FORCE ROW LEVEL SECURITY;
CREATE POLICY gasto_solicitud_tenant ON "gasto_solicitud"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "gasto_autorizacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gasto_autorizacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY gasto_autorizacion_tenant ON "gasto_autorizacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "gasto_movimiento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gasto_movimiento" FORCE ROW LEVEL SECURITY;
CREATE POLICY gasto_movimiento_tenant ON "gasto_movimiento"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
