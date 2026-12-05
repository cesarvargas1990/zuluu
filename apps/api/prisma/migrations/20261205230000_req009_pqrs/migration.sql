-- REQ-009 · PQRS

CREATE TYPE "TipoPqrs" AS ENUM ('PETICION', 'QUEJA', 'RECLAMO', 'SUGERENCIA');

CREATE TYPE "EstadoPqrs" AS ENUM ('RADICADA', 'EN_GESTION', 'RESPONDIDA', 'CERRADA', 'ANULADA');

CREATE TYPE "EstadoRespuestaPqrs" AS ENUM ('ENVIADA', 'FALLIDA', 'REGISTRADA');

CREATE TABLE "pqrs_caso" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "tipo" "TipoPqrs" NOT NULL,
    "canal" VARCHAR(20) NOT NULL,
    "asunto" VARCHAR(240) NOT NULL,
    "descripcion" VARCHAR(4000) NOT NULL,
    "solicitante_nombre" VARCHAR(180) NOT NULL,
    "solicitante_correo" VARCHAR(180),
    "solicitante_telefono" VARCHAR(40),
    "unidad_id" UUID,
    "propietario_id" UUID,
    "prioridad" VARCHAR(20) NOT NULL DEFAULT 'MEDIA',
    "estado" "EstadoPqrs" NOT NULL DEFAULT 'RADICADA',
    "fecha_radicacion" DATE NOT NULL,
    "plazo_dias" INTEGER,
    "fecha_vencimiento" DATE,
    "responsable_id" UUID,
    "clave_idempotencia" VARCHAR(80) NOT NULL,
    "codigo_hash" VARCHAR(64) NOT NULL,
    "expediente_digital_id" UUID NOT NULL,
    "evidencia_cierre" VARCHAR(2000),
    "fecha_cierre" DATE,
    "cerrado_por" UUID,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pqrs_caso_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pqrs_asignacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "responsable_id" UUID NOT NULL,
    "inicio" DATE NOT NULL,
    "fin" DATE,
    "motivo" VARCHAR(500),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pqrs_asignacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pqrs_actuacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "descripcion" VARCHAR(4000) NOT NULL,
    "autor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pqrs_actuacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pqrs_respuesta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "caso_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "canal" VARCHAR(20) NOT NULL,
    "contenido" VARCHAR(6000) NOT NULL,
    "estado" "EstadoRespuestaPqrs" NOT NULL,
    "evidencia" VARCHAR(2000),
    "detalle" VARCHAR(500),
    "autor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pqrs_respuesta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pqrs_plazo_config" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "tipo" "TipoPqrs" NOT NULL,
    "dias" INTEGER NOT NULL,
    "dias_habiles" BOOLEAN NOT NULL DEFAULT true,
    "aprobado_por" UUID NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pqrs_plazo_config_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pqrs_festivo" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pqrs_festivo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pqrs_caso_condominio_id_estado_fecha_vencimiento_idx" ON "pqrs_caso"("condominio_id", "estado", "fecha_vencimiento");

CREATE INDEX "pqrs_caso_condominio_id_responsable_id_estado_idx" ON "pqrs_caso"("condominio_id", "responsable_id", "estado");

CREATE UNIQUE INDEX "pqrs_caso_condominio_id_id_key" ON "pqrs_caso"("condominio_id", "id");

CREATE UNIQUE INDEX "pqrs_caso_condominio_id_numero_key" ON "pqrs_caso"("condominio_id", "numero");

CREATE UNIQUE INDEX "pqrs_caso_condominio_id_clave_idempotencia_key" ON "pqrs_caso"("condominio_id", "clave_idempotencia");

CREATE UNIQUE INDEX "pqrs_caso_condominio_id_expediente_digital_id_key" ON "pqrs_caso"("condominio_id", "expediente_digital_id");

CREATE INDEX "pqrs_asignacion_condominio_id_caso_id_fin_idx" ON "pqrs_asignacion"("condominio_id", "caso_id", "fin");

CREATE INDEX "pqrs_actuacion_condominio_id_caso_id_created_at_idx" ON "pqrs_actuacion"("condominio_id", "caso_id", "created_at");

CREATE UNIQUE INDEX "pqrs_respuesta_condominio_id_caso_id_version_key" ON "pqrs_respuesta"("condominio_id", "caso_id", "version");

CREATE INDEX "pqrs_plazo_config_condominio_id_tipo_activo_idx" ON "pqrs_plazo_config"("condominio_id", "tipo", "activo");

CREATE UNIQUE INDEX "pqrs_festivo_condominio_id_fecha_key" ON "pqrs_festivo"("condominio_id", "fecha");

ALTER TABLE "pqrs_caso" ADD CONSTRAINT "pqrs_caso_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_caso" ADD CONSTRAINT "pqrs_caso_condominio_id_unidad_id_fkey" FOREIGN KEY ("condominio_id", "unidad_id") REFERENCES "unidad_privada"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_caso" ADD CONSTRAINT "pqrs_caso_condominio_id_propietario_id_fkey" FOREIGN KEY ("condominio_id", "propietario_id") REFERENCES "propietario"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_caso" ADD CONSTRAINT "pqrs_caso_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "pqrs_caso" ADD CONSTRAINT "pqrs_caso_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_asignacion" ADD CONSTRAINT "pqrs_asignacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_asignacion" ADD CONSTRAINT "pqrs_asignacion_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "pqrs_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_actuacion" ADD CONSTRAINT "pqrs_actuacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_actuacion" ADD CONSTRAINT "pqrs_actuacion_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "pqrs_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_respuesta" ADD CONSTRAINT "pqrs_respuesta_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_respuesta" ADD CONSTRAINT "pqrs_respuesta_condominio_id_caso_id_fkey" FOREIGN KEY ("condominio_id", "caso_id") REFERENCES "pqrs_caso"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_plazo_config" ADD CONSTRAINT "pqrs_plazo_config_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pqrs_festivo" ADD CONSTRAINT "pqrs_festivo_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos del rol de la aplicación. Actuaciones y respuestas: solo inserción; sin DELETE.
GRANT SELECT, INSERT, UPDATE ON "pqrs_caso" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "pqrs_asignacion" TO zulu_app;
GRANT SELECT, INSERT ON "pqrs_actuacion" TO zulu_app;
GRANT SELECT, INSERT ON "pqrs_respuesta" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "pqrs_plazo_config" TO zulu_app;
GRANT SELECT, INSERT ON "pqrs_festivo" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "pqrs_caso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pqrs_caso" FORCE ROW LEVEL SECURITY;
CREATE POLICY pqrs_caso_tenant ON "pqrs_caso"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "pqrs_asignacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pqrs_asignacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY pqrs_asignacion_tenant ON "pqrs_asignacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "pqrs_actuacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pqrs_actuacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY pqrs_actuacion_tenant ON "pqrs_actuacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "pqrs_respuesta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pqrs_respuesta" FORCE ROW LEVEL SECURITY;
CREATE POLICY pqrs_respuesta_tenant ON "pqrs_respuesta"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "pqrs_plazo_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pqrs_plazo_config" FORCE ROW LEVEL SECURITY;
CREATE POLICY pqrs_plazo_config_tenant ON "pqrs_plazo_config"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "pqrs_festivo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pqrs_festivo" FORCE ROW LEVEL SECURITY;
CREATE POLICY pqrs_festivo_tenant ON "pqrs_festivo"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
