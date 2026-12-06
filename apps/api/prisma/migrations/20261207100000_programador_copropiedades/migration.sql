-- Enumeración mínima para el scheduler; no expone datos de usuarios ni de negocio.
CREATE OR REPLACE FUNCTION app_programador_copropiedades()
RETURNS TABLE (id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(current_setting('app.programador', true), '') <> 'true' THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT c.id
    FROM condominio c
    WHERE EXISTS (
      SELECT 1 FROM membresia m JOIN usuario u ON u.id = m.usuario_id
      WHERE m.condominio_id = c.id AND m.activo AND u.activo
    )
    ORDER BY c.id;
END
$$;
REVOKE ALL ON FUNCTION app_programador_copropiedades() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_programador_copropiedades() TO zulu_app;
