/** «Condominio · Villa»: el condominio siempre se muestra junto al nombre de la copropiedad. */
export const nombreCompleto = (c: { grupoNombre?: string | null; razonSocial: string }) =>
  c.grupoNombre ? `${c.grupoNombre} · ${c.razonSocial}` : c.razonSocial;
