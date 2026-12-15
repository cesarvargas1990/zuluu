// Entrada: líneas "ruta|sha256". Argumento: carpeta raíz. Descifra (AES-256-GCM) y compara la huella.
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const raiz = process.argv[1];
const clave = Buffer.from(process.env.DOCUMENTOS_ENC_KEY || '', 'base64');
let malos = 0;
for (const linea of fs.readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
  const [ruta, huella] = linea.split('|');
  try {
    let d = fs.readFileSync(path.join(raiz, ruta));
    if (d.subarray(0, 5).toString() === 'ZENC1') {
      const x = crypto.createDecipheriv('aes-256-gcm', clave, d.subarray(5, 17));
      x.setAuthTag(d.subarray(17, 33));
      d = Buffer.concat([x.update(d.subarray(33)), x.final()]);
    }
    if (crypto.createHash('sha256').update(d).digest('hex') !== huella) throw new Error();
  } catch {
    malos++;
    console.error('Documento ausente o alterado: ' + ruta);
  }
}
process.exit(malos ? 1 : 0);
