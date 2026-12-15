// Se ejecuta dentro del contenedor de la API: usa su SMTP. Argumentos: destinatario asunto adjunto.
const nodemailer = require('nodemailer');
const [para, asunto, nombre] = process.argv.slice(1);
const partes = [];
process.stdin.on('data', (d) => partes.push(d));
process.stdin.on('end', async () => {
  const puerto = Number(process.env.SMTP_PORT || 1025);
  const usuario = process.env.SMTP_USER;
  const seguro = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : puerto === 465;
  const transporte = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: puerto,
    secure: seguro,
    requireTLS: !seguro && !!usuario,
    auth: usuario ? { user: usuario, pass: process.env.SMTP_PASS } : undefined,
  });
  try {
    await transporte.sendMail({
      from: process.env.MAIL_FROM,
      to: para,
      subject: asunto,
      text: 'Copia cifrada generada por el servidor de ZULU ADMIN. Solo se abre con la clave privada y su frase de paso.',
      attachments: [{ filename: nombre, content: Buffer.concat(partes) }],
    });
  } catch (e) {
    console.error('No se pudo enviar el correo:', e.message);
    process.exit(1);
  }
});
