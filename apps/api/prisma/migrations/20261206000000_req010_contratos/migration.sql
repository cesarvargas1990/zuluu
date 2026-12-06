-- REQ-010 · Contratos de proveedores

CREATE TYPE "EstadoContrato" AS ENUM ('BORRADOR', 'VIGENTE', 'SUSPENDIDO', 'TERMINADO', 'ARCHIVADO');

CREATE TYPE "EstadoOcurrenciaContrato" AS ENUM ('PENDIENTE', 'EVIDENCIADA', 'CUMPLIDA');

CREATE TABLE "proveedor" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "nombre" VARCHAR(180) NOT NULL,
    "nit" VARCHAR(40) NOT NULL,
    "correo" VARCHAR(180),
    "telefono" VARCHAR(40),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proveedor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "numero" VARCHAR(60) NOT NULL,
    "proveedor_id" UUID NOT NULL,
    "objeto" VARCHAR(1000) NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "moneda" VARCHAR(3) NOT NULL DEFAULT 'COP',
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "fecha_preaviso" DATE,
    "estado" "EstadoContrato" NOT NULL DEFAULT 'BORRADOR',
    "supervisor_id" UUID,
    "condiciones_pago" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "anticipaciones" INTEGER[],
    "expediente_digital_id" UUID NOT NULL,
    "expediente_juridico_id" UUID,
    "acta_cierre" VARCHAR(2000),
    "excepcion_cierre" VARCHAR(1000),
    "fecha_cierre" DATE,
    "cerrado_por" UUID,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contrato_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato_version" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "contrato_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "valor" DECIMAL(18,2) NOT NULL,
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "fecha_preaviso" DATE,
    "condiciones_pago" VARCHAR(1000),
    "novedad_id" UUID,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_version_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato_obligacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "contrato_id" UUID NOT NULL,
    "parte" VARCHAR(20) NOT NULL,
    "descripcion" VARCHAR(1000) NOT NULL,
    "frecuencia" VARCHAR(20) NOT NULL,
    "responsable_id" UUID,
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_obligacion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato_ocurrencia" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "obligacion_id" UUID NOT NULL,
    "fecha_limite" DATE NOT NULL,
    "estado" "EstadoOcurrenciaContrato" NOT NULL DEFAULT 'PENDIENTE',
    "evidencia" VARCHAR(2000),
    "evidenciada_por" UUID,
    "evidenciada_en" TIMESTAMPTZ(3),
    "aprobado_por" UUID,
    "aprobado_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_ocurrencia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato_garantia" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "contrato_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "numero" VARCHAR(80) NOT NULL,
    "entidad" VARCHAR(180),
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "revisada" BOOLEAN NOT NULL DEFAULT false,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_garantia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato_novedad" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "contrato_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "fecha" DATE NOT NULL,
    "motivo" VARCHAR(2000) NOT NULL,
    "estado_aprobacion" VARCHAR(20) NOT NULL DEFAULT 'NO_APLICA',
    "cambios" JSONB,
    "version_resultante" INTEGER,
    "autor_id" UUID NOT NULL,
    "aprobado_por" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contrato_novedad_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contrato_alerta" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "contrato_id" UUID NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "referencia_id" VARCHAR(80) NOT NULL,
    "dias_antes" INTEGER NOT NULL,
    "fecha_programada" DATE NOT NULL,
    "destinatario_id" UUID,
    "canal" VARCHAR(20) NOT NULL DEFAULT 'CORREO',
    "estado" VARCHAR(20) NOT NULL,
    "detalle" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contrato_alerta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "proveedor_condominio_id_id_key" ON "proveedor"("condominio_id", "id");

CREATE UNIQUE INDEX "proveedor_condominio_id_nit_key" ON "proveedor"("condominio_id", "nit");

CREATE INDEX "contrato_condominio_id_estado_fecha_fin_idx" ON "contrato"("condominio_id", "estado", "fecha_fin");

CREATE INDEX "contrato_condominio_id_proveedor_id_idx" ON "contrato"("condominio_id", "proveedor_id");

CREATE UNIQUE INDEX "contrato_condominio_id_id_key" ON "contrato"("condominio_id", "id");

CREATE UNIQUE INDEX "contrato_condominio_id_numero_key" ON "contrato"("condominio_id", "numero");

CREATE UNIQUE INDEX "contrato_condominio_id_expediente_digital_id_key" ON "contrato"("condominio_id", "expediente_digital_id");

CREATE UNIQUE INDEX "contrato_version_condominio_id_contrato_id_version_key" ON "contrato_version"("condominio_id", "contrato_id", "version");

CREATE INDEX "contrato_obligacion_condominio_id_contrato_id_idx" ON "contrato_obligacion"("condominio_id", "contrato_id");

CREATE UNIQUE INDEX "contrato_obligacion_condominio_id_id_key" ON "contrato_obligacion"("condominio_id", "id");

CREATE INDEX "contrato_ocurrencia_condominio_id_estado_fecha_limite_idx" ON "contrato_ocurrencia"("condominio_id", "estado", "fecha_limite");

CREATE UNIQUE INDEX "contrato_ocurrencia_condominio_id_id_key" ON "contrato_ocurrencia"("condominio_id", "id");

CREATE UNIQUE INDEX "contrato_ocurrencia_condominio_id_obligacion_id_fecha_limit_key" ON "contrato_ocurrencia"("condominio_id", "obligacion_id", "fecha_limite");

CREATE INDEX "contrato_garantia_condominio_id_contrato_id_idx" ON "contrato_garantia"("condominio_id", "contrato_id");

CREATE INDEX "contrato_garantia_condominio_id_fecha_fin_idx" ON "contrato_garantia"("condominio_id", "fecha_fin");

CREATE UNIQUE INDEX "contrato_garantia_condominio_id_id_key" ON "contrato_garantia"("condominio_id", "id");

CREATE INDEX "contrato_novedad_condominio_id_contrato_id_created_at_idx" ON "contrato_novedad"("condominio_id", "contrato_id", "created_at");

CREATE UNIQUE INDEX "contrato_novedad_condominio_id_id_key" ON "contrato_novedad"("condominio_id", "id");

CREATE INDEX "contrato_alerta_condominio_id_estado_idx" ON "contrato_alerta"("condominio_id", "estado");

CREATE UNIQUE INDEX "contrato_alerta_condominio_id_contrato_id_tipo_referencia_i_key" ON "contrato_alerta"("condominio_id", "contrato_id", "tipo", "referencia_id", "dias_antes");

ALTER TABLE "proveedor" ADD CONSTRAINT "proveedor_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato" ADD CONSTRAINT "contrato_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato" ADD CONSTRAINT "contrato_condominio_id_proveedor_id_fkey" FOREIGN KEY ("condominio_id", "proveedor_id") REFERENCES "proveedor"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato" ADD CONSTRAINT "contrato_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "contrato" ADD CONSTRAINT "contrato_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato" ADD CONSTRAINT "contrato_condominio_id_expediente_juridico_id_fkey" FOREIGN KEY ("condominio_id", "expediente_juridico_id") REFERENCES "expediente_juridico"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_version" ADD CONSTRAINT "contrato_version_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_version" ADD CONSTRAINT "contrato_version_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_obligacion" ADD CONSTRAINT "contrato_obligacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_obligacion" ADD CONSTRAINT "contrato_obligacion_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_ocurrencia" ADD CONSTRAINT "contrato_ocurrencia_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_ocurrencia" ADD CONSTRAINT "contrato_ocurrencia_condominio_id_obligacion_id_fkey" FOREIGN KEY ("condominio_id", "obligacion_id") REFERENCES "contrato_obligacion"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_garantia" ADD CONSTRAINT "contrato_garantia_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_garantia" ADD CONSTRAINT "contrato_garantia_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_novedad" ADD CONSTRAINT "contrato_novedad_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_novedad" ADD CONSTRAINT "contrato_novedad_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_alerta" ADD CONSTRAINT "contrato_alerta_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "contrato_alerta" ADD CONSTRAINT "contrato_alerta_condominio_id_contrato_id_fkey" FOREIGN KEY ("condominio_id", "contrato_id") REFERENCES "contrato"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos del rol de la aplicación. Sin DELETE: nada se borra; versiones solo inserción.
GRANT SELECT, INSERT, UPDATE ON "proveedor" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "contrato" TO zulu_app;
GRANT SELECT, INSERT ON "contrato_version" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "contrato_obligacion" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "contrato_ocurrencia" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "contrato_garantia" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "contrato_novedad" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "contrato_alerta" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "proveedor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "proveedor" FORCE ROW LEVEL SECURITY;
CREATE POLICY proveedor_tenant ON "proveedor"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_tenant ON "contrato"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato_version" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato_version" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_version_tenant ON "contrato_version"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato_obligacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato_obligacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_obligacion_tenant ON "contrato_obligacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato_ocurrencia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato_ocurrencia" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_ocurrencia_tenant ON "contrato_ocurrencia"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato_garantia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato_garantia" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_garantia_tenant ON "contrato_garantia"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato_novedad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato_novedad" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_novedad_tenant ON "contrato_novedad"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "contrato_alerta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contrato_alerta" FORCE ROW LEVEL SECURITY;
CREATE POLICY contrato_alerta_tenant ON "contrato_alerta"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
