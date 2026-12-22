// Búsqueda de filtraciones (PRD 10.6). Lo llama verificar-filtraciones.sh.
// Nunca imprime el patrón ni la línea: solo ubicación, regla y hash de la línea.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const PERMITIDAS = 'scripts/filtraciones-permitidas.txt';
const BLOQUEO = /(^|\/)(package-lock\.json|packages\.lock\.json)$/;

const PREFIJOS = new RegExp(
  '(?<![A-Za-z0-9])(?:' +
    [
      '(?:AKIA|ASIA)[0-9A-Z]{16}',
      'gh[pousr]_[A-Za-z0-9]{36}',
      'github_pat_[A-Za-z0-9_]{40}',
      'sk-[A-Za-z0-9_-]{32}',
      '(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20}',
      'AIza[0-9A-Za-z_-]{35}',
      'ya29\\.[0-9A-Za-z_-]{30}',
      'GOCSPX-[0-9A-Za-z_-]{24}',
      'xox[baprs]-[0-9A-Za-z-]{20}',
      'eyJ[A-Za-z0-9_-]{10,}\\.eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10}',
      'AccountKey=[A-Za-z0-9+/]{60}',
      '-----BEGIN [A-Z ]*PRIVATE KEY-----',
    ].join('|') +
    ')',
);

// 13 a 19 dígitos seguidos, o escritos en grupos como en una tarjeta:
// 4-4-4-(4, 4-3 o 1 a 7) y 4-6-5, con el mismo separador (espacio, espacio duro o guion).
const AGRUPADOS =
  '\\d{4}([ \\u00A0-])\\d{4}\\2\\d{4}\\2(?:\\d{4}(?:\\2\\d{3})?|\\d{1,7})' +
  '|\\d{4}([ \\u00A0-])\\d{6}\\3\\d{5}';
const SEGUIDOS = '\\d{13,19}';
// Un lookahead prueba en cada posición sin consumir, para ver también un número
// agrupado después de otro grupo de dígitos ("2026 4111 ...").
const crearNumeros = (cuerpo, izquierda, derecha, antes = '') =>
  new RegExp(`(?=${antes}${izquierda}((?:${cuerpo}))${derecha})`, 'g');
const NUMEROS = crearNumeros(`${AGRUPADOS}|${SEGUIDOS}`, '(?<!\\d)', '(?!\\d)');
// En el build web además se ignora la parte decimal (".36363..." del código minificado),
// no "No.4111...", y una tira continua pegada a letras (hash hexadecimal o base36 de un chunk).
// Las agrupadas con separadores sí se detectan aunque toquen letras.
const NUMEROS_DIST = crearNumeros(
  `(?<!\\d)(?:${AGRUPADOS})(?!\\d)|(?<![A-Za-z0-9])${SEGUIDOS}(?![A-Za-z0-9])`,
  '',
  '',
  '(?<!(?<![A-Za-z])\\.)',
);

function luhn(numero) {
  let suma = 0;
  for (let i = 0; i < numero.length; i++) {
    let d = Number(numero[numero.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    suma += d;
  }
  return suma % 10 === 0;
}

function hayTarjeta(linea, numeros) {
  for (const [, texto] of linea.matchAll(numeros)) {
    const n = texto.replace(/[ \u00A0-]/g, '');
    // 13 dígitos que empiezan en 1 = marca de tiempo en milisegundos; solo ceros = relleno.
    if (n.length < 13 || n.length > 19 || /^1\d{12}$/.test(n) || /^0+$/.test(n)) continue;
    if (luhn(n) || (/\D\d{3}$/.test(texto) && luhn(n.slice(0, 16)))) return true;
  }
  return false;
}

// Palabra completa sin distinguir mayúsculas; un patrón de solo dígitos solo
// exige que no haya otros dígitos pegados.
function compilar(patron) {
  const borde = /^\d+$/.test(patron) ? '\\d' : '[\\p{L}\\p{N}]';
  const literal = patron.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<!${borde})${literal}(?!${borde})`, 'iu');
}

function leerPatrones(texto) {
  return texto
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map(compilar);
}

// El minificador escribe los acentos como \xNN o \uNNNN, y los saltos como \n.
const decodificar = (linea) =>
  linea.replace(/\\x([0-9a-fA-F]{2})|\\u([0-9a-fA-F]{4})/g, (_, x, u) => String.fromCharCode(parseInt(x ?? u, 16))).replace(/\\[nrt]/g, ' ');

function reglas(linea, patrones, numeros = NUMEROS) {
  const halladas = [];
  // Original y decodificada: en "C:\Users\nombre", decodificar se comería la "n".
  const textos = [linea, decodificar(linea)].map((t) => t.normalize('NFC'));
  if (textos.some((t) => patrones.some((p) => p.test(t)))) halladas.push('lista privada');
  if (textos.some((t) => hayTarjeta(t, numeros))) halladas.push('número de tarjeta (Luhn)');
  if (textos.some((t) => PREFIJOS.test(t))) halladas.push('clave con prefijo conocido');
  return halladas;
}

// La ruta también puede contener un valor: se tapa entero cada tramo que dispare una regla.
function tapar(ruta, patrones) {
  const tapada = ruta
    .normalize('NFC')
    .split('/')
    .map((tramo) => (reglas(tramo, patrones).length ? '***' : tramo))
    .join('/');
  return reglas(tapada, patrones).length ? '***' : tapada;
}

const hash = (linea) => createHash('sha256').update(linea).digest('hex');

function main() {
  const git = (...args) =>
    // shortcut: el historial entero en memoria; pasar a streaming si supera 1 GB.
    execFileSync('git', ['-c', 'core.quotepath=false', ...args], { encoding: 'utf8', maxBuffer: 2 ** 30 });

  let patrones = [];
  if (process.env.CI === 'true') {
    console.log('CI=true: se omite la lista privada.');
  } else {
    const lista = process.env.CONTROLALO_PATRONES || path.join(os.homedir(), '.controlalo', 'patrones.txt');
    if (!fs.existsSync(lista)) {
      console.error('ERROR: no existe la lista privada (ver docs/patrones.example.txt).');
      process.exit(1);
    }
    patrones = leerPatrones(fs.readFileSync(lista, 'utf8'));
    if (patrones.length === 0) {
      console.error('ERROR: la lista privada no tiene ningún patrón.');
      process.exit(1);
    }
  }

  const permitidas = new Set(
    fs.existsSync(PERMITIDAS) ? fs.readFileSync(PERMITIDAS, 'utf8').split(/\r?\n/).map((l) => l.trim()) : [],
  );
  const hallazgos = new Map();
  const revisar = (archivo, linea, donde) => {
    // En las permitidas el hash final no se revisa (sus dígitos darían falsas alarmas); el resto sí.
    const texto = archivo === PERMITIDAS ? linea.replace(/ [0-9a-f]{64}$/, '') : linea;
    for (const regla of reglas(texto, patrones, archivo.startsWith('app/dist/') ? NUMEROS_DIST : NUMEROS)) {
      const clave = `${archivo} ${hash(linea)}`;
      if (permitidas.has(clave)) continue;
      const visible = tapar(archivo, patrones);
      const id = `${clave} ${regla}`;
      if (!hallazgos.has(id)) hallazgos.set(id, `  ${donde(visible)}  [${regla}]  ${hash(linea)}`);
    }
  };
  const revisarArchivo = (archivo, ruta) => {
    revisar(archivo, archivo, (v) => `${v} (nombre del archivo)`);
    if (BLOQUEO.test(archivo) || !fs.statSync(ruta, { throwIfNoEntry: false })?.isFile()) return;
    const datos = fs.readFileSync(ruta);
    if (datos.includes(0)) return; // binario
    datos.toString('utf8').split(/\r?\n/).forEach((l, i) => revisar(archivo, l, (v) => `${v}:${i + 1}`));
  };

  // 1. Archivos versionados.
  for (const f of git('ls-files', '-z').split('\0').filter(Boolean)) revisarArchivo(f, f);

  // 2. Historial: mensajes, nombres y líneas añadidas. No se mira el autor.
  let commit = '';
  let archivo = '';
  let enMensaje = false;
  let enCabecera = false;
  const log = git('log', '--all', '-m', '-p', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv', '--format=%x01%H%n%B%x02');
  for (const linea of log.split('\n').map((l) => l.replace(/\r$/, ''))) {
    if (linea.startsWith('\x01')) {
      commit = linea.slice(1, 9);
      enMensaje = true;
    } else if (enMensaje) {
      if (linea === '\x02') enMensaje = false;
      else revisar('(mensaje)', linea, () => `commit ${commit} (mensaje)`);
    } else if (linea.startsWith('diff --git ')) {
      archivo = linea.slice(linea.lastIndexOf(' b/') + 3);
      enCabecera = true;
      revisar(archivo, archivo, (v) => `commit ${commit} ${v} (nombre del archivo)`);
    } else if (linea.startsWith('@@')) {
      enCabecera = false;
    } else if (!enCabecera && linea.startsWith('+') && !BLOQUEO.test(archivo)) {
      revisar(archivo, linea.slice(1), (v) => `commit ${commit} ${v}`);
    }
  }

  // 3. Build web.
  const dist = 'app/dist';
  if (!fs.existsSync(dist)) {
    console.error('ERROR: no existe el build web (app/dist).');
    process.exit(1);
  }
  for (const f of fs.readdirSync(dist, { recursive: true })) {
    const ruta = path.join(dist, f);
    revisarArchivo(ruta.replaceAll('\\', '/'), ruta);
  }

  if (hallazgos.size > 0) {
    console.error(`FILTRACIONES: ${hallazgos.size} hallazgo(s). Formato: ubicación [regla] hash-de-la-línea`);
    for (const h of hallazgos.values()) console.error(h);
    console.error(`Si es una falsa alarma revisada, añade "<archivo> <hash>" a ${PERMITIDAS}.`);
    process.exit(1);
  }
  console.log('Sin filtraciones.');
}

if (require.main === module) main();
module.exports = { leerPatrones, reglas };
