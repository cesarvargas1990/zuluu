-- REQ-008 · Gestión jurídica

CREATE TYPE "TipoAbogado" AS ENUM ('INTERNO', 'EXTERNO');

CREATE TYPE "TipoExpedienteJuridico" AS ENUM ('COBRO', 'CONVIVENCIA', 'CONTRACTUAL', 'ADMINISTRATIVO', 'OTRO');

CREATE TYPE "EstadoExpedienteJuridico" AS ENUM ('ABIERTO', 'EN_GESTION', 'SUSPENDIDO', 'CERRADO', 'ARCHIVADO');

CREATE TYPE "TipoActuacionJuridica" AS ENUM ('ACTUACION', 'DEMANDA', 'NOTIFICACION', 'AUDIENCIA', 'COMUNICACION', 'ACUERDO_PAGO', 'RADICADO', 'CAMBIO_ESTADO', 'ASIGNACION', 'OTRO');

CREATE TYPE "EstadoObligacionJuridica" AS ENUM ('ABIERTA', 'EN_CURSO', 'CUMPLIDA', 'CANCELADA');

CREATE TABLE "abogado" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "identificacion" VARCHAR(40) NOT NULL,
    "tarjeta_profesional" VARCHAR(40),
    "tipo" "TipoAbogado" NOT NULL,
    "correo" VARCHAR(180),
    "telefono" VARCHAR(40),
    "usuario_id" UUID,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "abogado_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "expediente_juridico" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "tipo" "TipoExpedienteJuridico" NOT NULL,
    "asunto" VARCHAR(240) NOT NULL,
    "descripcion" VARCHAR(4000),
    "prioridad" VARCHAR(20) NOT NULL DEFAULT 'MEDIA',
    "estado" "EstadoExpedienteJuridico" NOT NULL DEFAULT 'ABIERTO',
    "unidad_id" UUID,
    "propietario_id" UUID,
    "partes" VARCHAR(2000),
    "origen" VARCHAR(300),
    "autoridad" VARCHAR(160),
    "radicado" VARCHAR(120),
    "responsable_id" UUID,
    "obligacion_cartera_id" UUID,
    "expediente_digital_id" UUID NOT NULL,
    "fecha_apertura" DATE NOT NULL,
    "resultado_cierre" VARCHAR(2000),
    "fecha_cierre" DATE,
    "cerrado_por" UUID,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expediente_juridico_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "asignacion_abogado" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "expediente_id" UUID NOT NULL,
    "abogado_id" UUID NOT NULL,
    "inicio" DATE NOT NULL,
    "fin" DATE,
    "motivo" VARCHAR(500),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asignacion_abogado_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "actuacion_juridica" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "expediente_id" UUID NOT NULL,
    "tipo" "TipoActuacionJuridica" NOT NULL,
    "fecha" DATE NOT NULL,
    "descripcion" VARCHAR(4000) NOT NULL,
    "radicado" VARCHAR(120),
    "autor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "actuacion_juridica_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "obligacion_juridica" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "expediente_id" UUID NOT NULL,
    "titulo" VARCHAR(240) NOT NULL,
    "descripcion" VARCHAR(2000),
    "responsable_id" UUID,
    "responsable" VARCHAR(180),
    "fecha_limite" DATE,
    "confirmada" BOOLEAN NOT NULL DEFAULT false,
    "prioridad" VARCHAR(20) NOT NULL DEFAULT 'MEDIA',
    "estado" "EstadoObligacionJuridica" NOT NULL DEFAULT 'ABIERTA',
    "evidencia_cumplimiento" VARCHAR(2000),
    "cumplida_en" TIMESTAMPTZ(3),
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "obligacion_juridica_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "abogado_condominio_id_activo_idx" ON "abogado"("condominio_id", "activo");

CREATE UNIQUE INDEX "abogado_condominio_id_id_key" ON "abogado"("condominio_id", "id");

CREATE UNIQUE INDEX "abogado_condominio_id_identificacion_key" ON "abogado"("condominio_id", "identificacion");

CREATE UNIQUE INDEX "abogado_condominio_id_usuario_id_key" ON "abogado"("condominio_id", "usuario_id");

CREATE INDEX "expediente_juridico_condominio_id_estado_prioridad_idx" ON "expediente_juridico"("condominio_id", "estado", "prioridad");

CREATE INDEX "expediente_juridico_condominio_id_tipo_idx" ON "expediente_juridico"("condominio_id", "tipo");

CREATE UNIQUE INDEX "expediente_juridico_condominio_id_id_key" ON "expediente_juridico"("condominio_id", "id");

CREATE UNIQUE INDEX "expediente_juridico_condominio_id_numero_key" ON "expediente_juridico"("condominio_id", "numero");

CREATE UNIQUE INDEX "expediente_juridico_condominio_id_expediente_digital_id_key" ON "expediente_juridico"("condominio_id", "expediente_digital_id");

CREATE INDEX "asignacion_abogado_condominio_id_expediente_id_fin_idx" ON "asignacion_abogado"("condominio_id", "expediente_id", "fin");

CREATE INDEX "asignacion_abogado_condominio_id_abogado_id_fin_idx" ON "asignacion_abogado"("condominio_id", "abogado_id", "fin");

CREATE INDEX "actuacion_juridica_condominio_id_expediente_id_fecha_idx" ON "actuacion_juridica"("condominio_id", "expediente_id", "fecha");

CREATE INDEX "obligacion_juridica_condominio_id_expediente_id_estado_idx" ON "obligacion_juridica"("condominio_id", "expediente_id", "estado");

CREATE INDEX "obligacion_juridica_condominio_id_estado_fecha_limite_idx" ON "obligacion_juridica"("condominio_id", "estado", "fecha_limite");

ALTER TABLE "abogado" ADD CONSTRAINT "abogado_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "abogado" ADD CONSTRAINT "abogado_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "expediente_juridico" ADD CONSTRAINT "expediente_juridico_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expediente_juridico" ADD CONSTRAINT "expediente_juridico_condominio_id_unidad_id_fkey" FOREIGN KEY ("condominio_id", "unidad_id") REFERENCES "unidad_privada"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expediente_juridico" ADD CONSTRAINT "expediente_juridico_condominio_id_propietario_id_fkey" FOREIGN KEY ("condominio_id", "propietario_id") REFERENCES "propietario"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expediente_juridico" ADD CONSTRAINT "expediente_juridico_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "expediente_juridico" ADD CONSTRAINT "expediente_juridico_condominio_id_obligacion_cartera_id_fkey" FOREIGN KEY ("condominio_id", "obligacion_cartera_id") REFERENCES "obligacion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expediente_juridico" ADD CONSTRAINT "expediente_juridico_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "asignacion_abogado" ADD CONSTRAINT "asignacion_abogado_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "asignacion_abogado" ADD CONSTRAINT "asignacion_abogado_condominio_id_expediente_id_fkey" FOREIGN KEY ("condominio_id", "expediente_id") REFERENCES "expediente_juridico"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "asignacion_abogado" ADD CONSTRAINT "asignacion_abogado_condominio_id_abogado_id_fkey" FOREIGN KEY ("condominio_id", "abogado_id") REFERENCES "abogado"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "actuacion_juridica" ADD CONSTRAINT "actuacion_juridica_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "actuacion_juridica" ADD CONSTRAINT "actuacion_juridica_condominio_id_expediente_id_fkey" FOREIGN KEY ("condominio_id", "expediente_id") REFERENCES "expediente_juridico"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "obligacion_juridica" ADD CONSTRAINT "obligacion_juridica_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "obligacion_juridica" ADD CONSTRAINT "obligacion_juridica_condominio_id_expediente_id_fkey" FOREIGN KEY ("condominio_id", "expediente_id") REFERENCES "expediente_juridico"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "obligacion_juridica" ADD CONSTRAINT "obligacion_juridica_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Privilegios mínimos del rol de la aplicación.
-- Actuaciones: solo inserción (RN-03). Sin DELETE en ninguna tabla.
GRANT SELECT, INSERT, UPDATE ON "abogado" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "expediente_juridico" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "asignacion_abogado" TO zulu_app;
GRANT SELECT, INSERT ON "actuacion_juridica" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "obligacion_juridica" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "abogado" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "abogado" FORCE ROW LEVEL SECURITY;
CREATE POLICY abogado_tenant ON "abogado"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "expediente_juridico" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expediente_juridico" FORCE ROW LEVEL SECURITY;
CREATE POLICY expediente_juridico_tenant ON "expediente_juridico"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "asignacion_abogado" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "asignacion_abogado" FORCE ROW LEVEL SECURITY;
CREATE POLICY asignacion_abogado_tenant ON "asignacion_abogado"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "actuacion_juridica" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "actuacion_juridica" FORCE ROW LEVEL SECURITY;
CREATE POLICY actuacion_juridica_tenant ON "actuacion_juridica"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "obligacion_juridica" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "obligacion_juridica" FORCE ROW LEVEL SECURITY;
CREATE POLICY obligacion_juridica_tenant ON "obligacion_juridica"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
