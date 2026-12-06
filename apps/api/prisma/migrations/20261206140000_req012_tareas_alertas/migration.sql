-- REQ-012 · Tareas y alertas

CREATE TYPE "EstadoTarea" AS ENUM ('PENDIENTE', 'EN_CURSO', 'BLOQUEADA', 'EN_REVISION', 'FINALIZADA', 'CANCELADA');

CREATE TYPE "EstadoAlertaTarea" AS ENUM ('PENDIENTE', 'ENVIADA', 'FALLIDA');

CREATE TABLE "tarea" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "descripcion" VARCHAR(4000),
    "categoria" VARCHAR(30) NOT NULL,
    "origen" VARCHAR(30) NOT NULL DEFAULT 'MANUAL',
    "referencia" VARCHAR(120),
    "prioridad" VARCHAR(20) NOT NULL,
    "responsable_id" UUID NOT NULL,
    "supervisor_id" UUID,
    "inicio" DATE NOT NULL,
    "vencimiento_original" DATE NOT NULL,
    "vencimiento" DATE NOT NULL,
    "estado" "EstadoTarea" NOT NULL DEFAULT 'PENDIENTE',
    "avance" INTEGER NOT NULL DEFAULT 0,
    "requiere_evidencia" BOOLEAN NOT NULL DEFAULT false,
    "requiere_validacion" BOOLEAN NOT NULL DEFAULT false,
    "cerrado_en" DATE,
    "serie_id" UUID,
    "fecha_serie" DATE,
    "expediente_digital_id" UUID NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tarea_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tarea_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "tarea_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "accion" VARCHAR(40) NOT NULL,
    "anterior" JSONB,
    "nuevo" JSONB,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_evento_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tarea_alerta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "tarea_id" UUID NOT NULL,
    "destinatario_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "fecha_prevista" DATE NOT NULL,
    "estado" "EstadoAlertaTarea" NOT NULL DEFAULT 'PENDIENTE',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "enviada_en" TIMESTAMPTZ(3),
    "detalle" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_alerta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tarea_serie" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "descripcion" VARCHAR(4000),
    "categoria" VARCHAR(30) NOT NULL,
    "prioridad" VARCHAR(20) NOT NULL,
    "frecuencia" VARCHAR(20) NOT NULL,
    "inicio" DATE NOT NULL,
    "fin" DATE,
    "responsable_id" UUID NOT NULL,
    "supervisor_id" UUID,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tarea_serie_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "tarea_config" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "umbral_semaforo" INTEGER NOT NULL DEFAULT 3,
    "dias_escalamiento" INTEGER NOT NULL DEFAULT 1,
    "requiere_validacion" BOOLEAN NOT NULL DEFAULT false,
    "requiere_evidencia" BOOLEAN NOT NULL DEFAULT false,
    "actualizado_por" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tarea_config_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tarea_condominio_id_estado_vencimiento_idx" ON "tarea"("condominio_id", "estado", "vencimiento");

CREATE INDEX "tarea_condominio_id_responsable_id_idx" ON "tarea"("condominio_id", "responsable_id");

CREATE UNIQUE INDEX "tarea_condominio_id_id_key" ON "tarea"("condominio_id", "id");

CREATE UNIQUE INDEX "tarea_condominio_id_codigo_key" ON "tarea"("condominio_id", "codigo");

CREATE UNIQUE INDEX "tarea_condominio_id_origen_referencia_key" ON "tarea"("condominio_id", "origen", "referencia");

CREATE UNIQUE INDEX "tarea_serie_id_fecha_serie_key" ON "tarea"("serie_id", "fecha_serie");

CREATE UNIQUE INDEX "tarea_condominio_id_expediente_digital_id_key" ON "tarea"("condominio_id", "expediente_digital_id");

CREATE INDEX "tarea_evento_condominio_id_tarea_id_idx" ON "tarea_evento"("condominio_id", "tarea_id");

CREATE INDEX "tarea_alerta_condominio_id_estado_idx" ON "tarea_alerta"("condominio_id", "estado");

CREATE UNIQUE INDEX "tarea_alerta_condominio_id_tarea_id_tipo_destinatario_id_key" ON "tarea_alerta"("condominio_id", "tarea_id", "tipo", "destinatario_id");

CREATE UNIQUE INDEX "tarea_serie_condominio_id_id_key" ON "tarea_serie"("condominio_id", "id");

CREATE UNIQUE INDEX "tarea_config_condominio_id_key" ON "tarea_config"("condominio_id");

ALTER TABLE "tarea" ADD CONSTRAINT "tarea_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea" ADD CONSTRAINT "tarea_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea" ADD CONSTRAINT "tarea_condominio_id_serie_id_fkey" FOREIGN KEY ("condominio_id", "serie_id") REFERENCES "tarea_serie"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea_evento" ADD CONSTRAINT "tarea_evento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea_evento" ADD CONSTRAINT "tarea_evento_condominio_id_tarea_id_fkey" FOREIGN KEY ("condominio_id", "tarea_id") REFERENCES "tarea"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea_alerta" ADD CONSTRAINT "tarea_alerta_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea_alerta" ADD CONSTRAINT "tarea_alerta_condominio_id_tarea_id_fkey" FOREIGN KEY ("condominio_id", "tarea_id") REFERENCES "tarea"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea_serie" ADD CONSTRAINT "tarea_serie_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tarea_config" ADD CONSTRAINT "tarea_config_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos. Sin DELETE; el historial de tareas es de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "tarea" TO zulu_app;
GRANT SELECT, INSERT ON "tarea_evento" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "tarea_alerta" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "tarea_serie" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "tarea_config" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "tarea" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tarea" FORCE ROW LEVEL SECURITY;
CREATE POLICY tarea_tenant ON "tarea"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "tarea_evento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tarea_evento" FORCE ROW LEVEL SECURITY;
CREATE POLICY tarea_evento_tenant ON "tarea_evento"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "tarea_alerta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tarea_alerta" FORCE ROW LEVEL SECURITY;
CREATE POLICY tarea_alerta_tenant ON "tarea_alerta"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "tarea_serie" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tarea_serie" FORCE ROW LEVEL SECURITY;
CREATE POLICY tarea_serie_tenant ON "tarea_serie"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "tarea_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tarea_config" FORCE ROW LEVEL SECURITY;
CREATE POLICY tarea_config_tenant ON "tarea_config"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
