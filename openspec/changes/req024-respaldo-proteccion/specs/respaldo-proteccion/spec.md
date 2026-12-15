# Respaldo y protección de datos

## Requisito: respaldo cifrado y verificado
El sistema MUST cifrar cada respaldo con clave pública y MUST NOT requerir la privada en el servidor.
- Dado un servidor con la clave pública, cuando corre el respaldo, entonces quedan base, documentos y configuración cifrados, con SHA-256, y se registra la ejecución.
- Dado un fallo, entonces se registra FALLIDO y no queda un respaldo parcial.

## Requisito: retención
- Dados respaldos de muchos días, cuando se rota, entonces quedan 7 diarios, 4 semanales y 12 mensuales, y nunca se borra el más reciente.

## Requisito: restauración aislada
- Dado un respaldo y la clave privada, cuando se prueba, entonces se restaura en un contenedor desechable, se mide el tiempo y no se toca producción.
- Aislamiento: dada una copropiedad, la extracción MUST contener solo sus filas.

## Requisito: panel y alertas
- Solo el superadmin MUST ver y configurar respaldos; una solicitud manual queda pendiente hasta que la tarea programada la atiende.
- Dado que no hay respaldo exitoso dentro del RPO, o el último falló, o queda poco disco, entonces se avisa por correo una vez al día.

## Requisito: datos personales
- Autorizaciones y solicitudes MUST aislarse por copropiedad (RLS) y auditarse; no se borran.
- Dada una consulta, la fecha límite es 10 días hábiles (prorrogable 5); un reclamo, 15 (prorrogable 8). Los festivos no se descuentan.
- Dada una copropiedad B, cuando consulta, entonces no ve ni modifica registros de A.
