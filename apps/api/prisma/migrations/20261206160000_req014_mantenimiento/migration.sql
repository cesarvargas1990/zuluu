CREATE TYPE "EstadoOrdenMantenimiento" AS ENUM ('PROGRAMADA', 'EN_EJECUCION', 'EN_REVISION', 'CERRADA', 'CANCELADA');

CREATE TABLE "mant_activo" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "codigo" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "categoria" VARCHAR(30) NOT NULL,
    "ubicacion" VARCHAR(240),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mant_activo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mant_plan" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "activo_id" UUID NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "actividades" VARCHAR(2000),
    "frecuencia" VARCHAR(20) NOT NULL,
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "prioridad" VARCHAR(20) NOT NULL,
    "inicio" DATE NOT NULL,
    "fin" DATE,
    "responsable_id" UUID NOT NULL,
    "supervisor_id" UUID,
    "proveedor_id" UUID,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mant_plan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mant_orden" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "activo_id" UUID NOT NULL,
    "plan_id" UUID,
    "fecha_plan" DATE,
    "tipo" VARCHAR(20) NOT NULL,
    "prioridad" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "alcance" VARCHAR(4000),
    "responsable_id" UUID NOT NULL,
    "supervisor_id" UUID,
    "proveedor_id" UUID,
    "contrato_id" UUID,
    "gasto_solicitud_id" UUID,
    "inicio" DATE NOT NULL,
    "plazo_original" DATE NOT NULL,
    "plazo" DATE NOT NULL,
    "estado" "EstadoOrdenMantenimiento" NOT NULL DEFAULT 'PROGRAMADA',
    "avance" INTEGER NOT NULL DEFAULT 0,
    "diagnostico" VARCHAR(4000),
    "trabajo_realizado" VARCHAR(4000),
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "costo_estimado" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "excepcion_cierre" VARCHAR(1000),
    "cerrado_en" DATE,
    "expediente_digital_id" UUID NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mant_orden_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mant_costo" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "orden_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "descripcion" VARCHAR(240) NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mant_costo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mant_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "orden_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "accion" VARCHAR(40) NOT NULL,
    "anterior" JSONB,
    "nuevo" JSONB,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mant_evento_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mant_revision" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "orden_id" UUID NOT NULL,
    "supervisor_id" UUID NOT NULL,
    "decision" VARCHAR(20) NOT NULL,
    "observacion" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mant_revision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mant_alerta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "orden_id" UUID NOT NULL,
    "destinatario_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "fecha_prevista" DATE NOT NULL,
    "estado" "EstadoAlertaTarea" NOT NULL DEFAULT 'PENDIENTE',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "enviada_en" TIMESTAMPTZ(3),
    "detalle" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mant_alerta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mant_activo_condominio_id_id_key" ON "mant_activo"("condominio_id", "id");

CREATE UNIQUE INDEX "mant_activo_condominio_id_codigo_key" ON "mant_activo"("condominio_id", "codigo");

CREATE UNIQUE INDEX "mant_plan_condominio_id_id_key" ON "mant_plan"("condominio_id", "id");

CREATE INDEX "mant_orden_condominio_id_estado_plazo_idx" ON "mant_orden"("condominio_id", "estado", "plazo");

CREATE INDEX "mant_orden_condominio_id_activo_id_idx" ON "mant_orden"("condominio_id", "activo_id");

CREATE UNIQUE INDEX "mant_orden_condominio_id_id_key" ON "mant_orden"("condominio_id", "id");

CREATE UNIQUE INDEX "mant_orden_condominio_id_codigo_key" ON "mant_orden"("condominio_id", "codigo");

CREATE UNIQUE INDEX "mant_orden_plan_id_fecha_plan_key" ON "mant_orden"("plan_id", "fecha_plan");

CREATE UNIQUE INDEX "mant_orden_condominio_id_expediente_digital_id_key" ON "mant_orden"("condominio_id", "expediente_digital_id");

CREATE INDEX "mant_costo_condominio_id_orden_id_idx" ON "mant_costo"("condominio_id", "orden_id");

CREATE INDEX "mant_evento_condominio_id_orden_id_idx" ON "mant_evento"("condominio_id", "orden_id");

CREATE INDEX "mant_revision_condominio_id_orden_id_idx" ON "mant_revision"("condominio_id", "orden_id");

CREATE UNIQUE INDEX "mant_alerta_condominio_id_orden_id_tipo_destinatario_id_key" ON "mant_alerta"("condominio_id", "orden_id", "tipo", "destinatario_id");

ALTER TABLE "mant_activo" ADD CONSTRAINT "mant_activo_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_plan" ADD CONSTRAINT "mant_plan_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_plan" ADD CONSTRAINT "mant_plan_condominio_id_activo_id_fkey" FOREIGN KEY ("condominio_id", "activo_id") REFERENCES "mant_activo"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_plan" ADD CONSTRAINT "mant_plan_condominio_id_proveedor_id_fkey" FOREIGN KEY ("condominio_id", "proveedor_id") REFERENCES "proveedor"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_activo_id_fkey" FOREIGN KEY ("condominio_id", "activo_id") REFERENCES "mant_activo"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_plan_id_fkey" FOREIGN KEY ("condominio_id", "plan_id") REFERENCES "mant_plan"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_proveedor_id_fkey" FOREIGN KEY ("condominio_id", "proveedor_id") REFERENCES "proveedor"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_gasto_solicitud_id_fkey" FOREIGN KEY ("condominio_id", "gasto_solicitud_id") REFERENCES "gasto_solicitud"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_orden" ADD CONSTRAINT "mant_orden_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_costo" ADD CONSTRAINT "mant_costo_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_costo" ADD CONSTRAINT "mant_costo_condominio_id_orden_id_fkey" FOREIGN KEY ("condominio_id", "orden_id") REFERENCES "mant_orden"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_evento" ADD CONSTRAINT "mant_evento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_evento" ADD CONSTRAINT "mant_evento_condominio_id_orden_id_fkey" FOREIGN KEY ("condominio_id", "orden_id") REFERENCES "mant_orden"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_revision" ADD CONSTRAINT "mant_revision_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_revision" ADD CONSTRAINT "mant_revision_condominio_id_orden_id_fkey" FOREIGN KEY ("condominio_id", "orden_id") REFERENCES "mant_orden"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_alerta" ADD CONSTRAINT "mant_alerta_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "mant_alerta" ADD CONSTRAINT "mant_alerta_condominio_id_orden_id_fkey" FOREIGN KEY ("condominio_id", "orden_id") REFERENCES "mant_orden"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos. Sin DELETE; costos, eventos y revisiones son de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "mant_activo" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "mant_plan" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "mant_orden" TO zulu_app;
GRANT SELECT, INSERT ON "mant_costo" TO zulu_app;
GRANT SELECT, INSERT ON "mant_evento" TO zulu_app;
GRANT SELECT, INSERT ON "mant_revision" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "mant_alerta" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "mant_activo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_activo" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_activo_tenant ON "mant_activo"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "mant_plan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_plan" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_plan_tenant ON "mant_plan"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "mant_orden" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_orden" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_orden_tenant ON "mant_orden"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "mant_costo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_costo" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_costo_tenant ON "mant_costo"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "mant_evento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_evento" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_evento_tenant ON "mant_evento"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "mant_revision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_revision" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_revision_tenant ON "mant_revision"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "mant_alerta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mant_alerta" FORCE ROW LEVEL SECURITY;
CREATE POLICY mant_alerta_tenant ON "mant_alerta"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
