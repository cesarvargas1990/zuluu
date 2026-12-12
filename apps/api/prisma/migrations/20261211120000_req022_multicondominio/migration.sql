-- REQ-022: perfil, identidad visual y estado de cada copropiedad (nunca se borra: se inactiva).
ALTER TABLE "condominio"
  ADD COLUMN "estado" TEXT NOT NULL DEFAULT 'ACTIVO',
  ADD COLUMN "direccion" TEXT,
  ADD COLUMN "ciudad" TEXT,
  ADD COLUMN "representante_legal" TEXT,
  ADD COLUMN "telefono" TEXT,
  ADD COLUMN "correo_contacto" TEXT,
  ADD COLUMN "color_primario" TEXT,
  ADD COLUMN "logo_data" TEXT,
  ADD COLUMN "membrete" TEXT,
  ADD COLUMN "inactivado_en" TIMESTAMPTZ(3),
  ADD COLUMN "inactivado_motivo" TEXT,
  ADD CONSTRAINT "condominio_estado_chk" CHECK ("estado" IN ('ACTIVO', 'INACTIVO'));

DROP FUNCTION IF EXISTS app_condominios();
CREATE FUNCTION app_condominios()
RETURNS TABLE (id uuid, razon_social text, nit text, created_at timestamptz, grupo_id uuid, grupo_nombre text,
               estado text, direccion text, ciudad text, representante_legal text, telefono text, correo_contacto text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS
$$
BEGIN
  PERFORM app_exigir_superadmin();
  RETURN QUERY
    SELECT c.id, c.razon_social, c.nit, c.created_at::timestamptz, c.grupo_id, g.nombre::text,
           c.estado, c.direccion, c.ciudad, c.representante_legal, c.telefono, c.correo_contacto
    FROM condominio c LEFT JOIN condominio_grupo g ON g.id = c.grupo_id
    ORDER BY c.razon_social;
END
$$;
REVOKE ALL ON FUNCTION app_condominios() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_condominios() TO zulu_app;

DROP FUNCTION IF EXISTS app_membresias_de_usuario(uuid);
CREATE FUNCTION app_membresias_de_usuario(p_usuario uuid)
RETURNS TABLE (membresia_id uuid, condominio_id uuid, razon_social text, rol "Rol", grupo_id uuid, grupo_nombre text,
               estado text, logo_data text, color_primario text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$
  SELECT m.id, m.condominio_id, c.razon_social, m.rol, c.grupo_id, g.nombre::text,
         c.estado, c.logo_data, c.color_primario
  FROM membresia m
  JOIN condominio c ON c.id = m.condominio_id
  LEFT JOIN condominio_grupo g ON g.id = c.grupo_id
  WHERE m.usuario_id = p_usuario AND m.activo
$$;
REVOKE ALL ON FUNCTION app_membresias_de_usuario(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_membresias_de_usuario(uuid) TO zulu_app;
