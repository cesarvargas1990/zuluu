CREATE TABLE "res_zona" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "descripcion" VARCHAR(1000),
    "capacidad" INTEGER NOT NULL,
    "hora_apertura" VARCHAR(5) NOT NULL,
    "hora_cierre" VARCHAR(5) NOT NULL,
    "duracion_min_min" INTEGER NOT NULL,
    "duracion_max_min" INTEGER NOT NULL,
    "anticipacion_min_dias" INTEGER NOT NULL,
    "anticipacion_max_dias" INTEGER NOT NULL,
    "tarifa" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "deposito" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "reglas" VARCHAR(4000),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "res_zona_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "res_reserva" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "consecutivo" INTEGER NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "zona_id" UUID NOT NULL,
    "unidad_id" UUID,
    "propietario_id" UUID,
    "solicitante" VARCHAR(180) NOT NULL,
    "solicitante_correo" VARCHAR(254),
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fin" TIMESTAMPTZ(3) NOT NULL,
    "asistentes" INTEGER NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    "motivo_decision" VARCHAR(1000),
    "acepto_condiciones" BOOLEAN NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "propuesta_inicio" TIMESTAMPTZ(3),
    "propuesta_fin" TIMESTAMPTZ(3),
    "propuesta_motivo" VARCHAR(1000),
    "clave_idempotencia" VARCHAR(80) NOT NULL,
    "expediente_digital_id" UUID NOT NULL,
    "decidido_por" UUID,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "res_reserva_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "res_bloqueo" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "zona_id" UUID NOT NULL,
    "inicio" TIMESTAMPTZ(3) NOT NULL,
    "fin" TIMESTAMPTZ(3) NOT NULL,
    "motivo" VARCHAR(1000) NOT NULL,
    "origen" VARCHAR(20) NOT NULL,
    "orden_id" UUID,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_por" UUID NOT NULL,
    "liberado_por" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "res_bloqueo_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "res_pago" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reserva_id" UUID NOT NULL,
    "concepto" VARCHAR(20) NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "referencia" VARCHAR(120),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    "soporte" VARCHAR(240),
    "validado_por" UUID,
    "validado_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "res_pago_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "res_evento" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reserva_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "accion" VARCHAR(40) NOT NULL,
    "anterior" JSONB,
    "nuevo" JSONB,
    "motivo" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "res_evento_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "res_novedad" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reserva_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "descripcion" VARCHAR(2000) NOT NULL,
    "creado_por" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "res_novedad_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "res_notificacion" (
    "id" UUID NOT NULL,
    "condominio_id" UUID NOT NULL,
    "reserva_id" UUID NOT NULL,
    "evento" VARCHAR(30) NOT NULL,
    "destinatario" VARCHAR(254),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "detalle" VARCHAR(500),
    "enviada_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "res_notificacion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "res_zona_condominio_id_id_key" ON "res_zona"("condominio_id", "id");

CREATE UNIQUE INDEX "res_zona_condominio_id_nombre_key" ON "res_zona"("condominio_id", "nombre");

CREATE INDEX "res_reserva_condominio_id_zona_id_inicio_idx" ON "res_reserva"("condominio_id", "zona_id", "inicio");

CREATE INDEX "res_reserva_condominio_id_estado_idx" ON "res_reserva"("condominio_id", "estado");

CREATE UNIQUE INDEX "res_reserva_condominio_id_id_key" ON "res_reserva"("condominio_id", "id");

CREATE UNIQUE INDEX "res_reserva_condominio_id_codigo_key" ON "res_reserva"("condominio_id", "codigo");

CREATE UNIQUE INDEX "res_reserva_condominio_id_clave_idempotencia_key" ON "res_reserva"("condominio_id", "clave_idempotencia");

CREATE UNIQUE INDEX "res_reserva_condominio_id_expediente_digital_id_key" ON "res_reserva"("condominio_id", "expediente_digital_id");

CREATE INDEX "res_bloqueo_condominio_id_zona_id_inicio_idx" ON "res_bloqueo"("condominio_id", "zona_id", "inicio");

CREATE UNIQUE INDEX "res_bloqueo_condominio_id_id_key" ON "res_bloqueo"("condominio_id", "id");

CREATE UNIQUE INDEX "res_pago_condominio_id_id_key" ON "res_pago"("condominio_id", "id");

CREATE UNIQUE INDEX "res_pago_reserva_id_concepto_key" ON "res_pago"("reserva_id", "concepto");

CREATE INDEX "res_evento_condominio_id_reserva_id_idx" ON "res_evento"("condominio_id", "reserva_id");

CREATE INDEX "res_novedad_condominio_id_reserva_id_idx" ON "res_novedad"("condominio_id", "reserva_id");

CREATE UNIQUE INDEX "res_notificacion_reserva_id_evento_key" ON "res_notificacion"("reserva_id", "evento");

ALTER TABLE "res_zona" ADD CONSTRAINT "res_zona_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_reserva" ADD CONSTRAINT "res_reserva_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_reserva" ADD CONSTRAINT "res_reserva_condominio_id_zona_id_fkey" FOREIGN KEY ("condominio_id", "zona_id") REFERENCES "res_zona"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_reserva" ADD CONSTRAINT "res_reserva_condominio_id_unidad_id_fkey" FOREIGN KEY ("condominio_id", "unidad_id") REFERENCES "unidad_privada"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_reserva" ADD CONSTRAINT "res_reserva_condominio_id_propietario_id_fkey" FOREIGN KEY ("condominio_id", "propietario_id") REFERENCES "propietario"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_reserva" ADD CONSTRAINT "res_reserva_condominio_id_expediente_digital_id_fkey" FOREIGN KEY ("condominio_id", "expediente_digital_id") REFERENCES "expediente_digital"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_bloqueo" ADD CONSTRAINT "res_bloqueo_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_bloqueo" ADD CONSTRAINT "res_bloqueo_condominio_id_zona_id_fkey" FOREIGN KEY ("condominio_id", "zona_id") REFERENCES "res_zona"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_bloqueo" ADD CONSTRAINT "res_bloqueo_condominio_id_orden_id_fkey" FOREIGN KEY ("condominio_id", "orden_id") REFERENCES "mant_orden"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_pago" ADD CONSTRAINT "res_pago_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_pago" ADD CONSTRAINT "res_pago_condominio_id_reserva_id_fkey" FOREIGN KEY ("condominio_id", "reserva_id") REFERENCES "res_reserva"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_evento" ADD CONSTRAINT "res_evento_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_evento" ADD CONSTRAINT "res_evento_condominio_id_reserva_id_fkey" FOREIGN KEY ("condominio_id", "reserva_id") REFERENCES "res_reserva"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_novedad" ADD CONSTRAINT "res_novedad_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_novedad" ADD CONSTRAINT "res_novedad_condominio_id_reserva_id_fkey" FOREIGN KEY ("condominio_id", "reserva_id") REFERENCES "res_reserva"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_notificacion" ADD CONSTRAINT "res_notificacion_condominio_id_fkey" FOREIGN KEY ("condominio_id") REFERENCES "condominio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "res_notificacion" ADD CONSTRAINT "res_notificacion_condominio_id_reserva_id_fkey" FOREIGN KEY ("condominio_id", "reserva_id") REFERENCES "res_reserva"("condominio_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilegios mínimos. Sin DELETE; eventos y novedades son de solo inserción.
GRANT SELECT, INSERT, UPDATE ON "res_zona" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "res_reserva" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "res_bloqueo" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "res_pago" TO zulu_app;
GRANT SELECT, INSERT ON "res_evento" TO zulu_app;
GRANT SELECT, INSERT ON "res_novedad" TO zulu_app;
GRANT SELECT, INSERT, UPDATE ON "res_notificacion" TO zulu_app;

-- Aislamiento por copropiedad (RLS forzada).
ALTER TABLE "res_zona" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_zona" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_zona_tenant ON "res_zona"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "res_reserva" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_reserva" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_reserva_tenant ON "res_reserva"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "res_bloqueo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_bloqueo" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_bloqueo_tenant ON "res_bloqueo"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "res_pago" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_pago" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_pago_tenant ON "res_pago"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "res_evento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_evento" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_evento_tenant ON "res_evento"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "res_novedad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_novedad" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_novedad_tenant ON "res_novedad"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
ALTER TABLE "res_notificacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "res_notificacion" FORCE ROW LEVEL SECURITY;
CREATE POLICY res_notificacion_tenant ON "res_notificacion"
  USING ("condominio_id" = app_condominio_id())
  WITH CHECK ("condominio_id" = app_condominio_id());
