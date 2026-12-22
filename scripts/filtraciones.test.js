'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { leerPatrones, reglas } = require('./filtraciones.js');

// Los valores se arman por partes para que este archivo no se detecte a sí mismo.
const tarjeta = ['4111', '1111', '1111', '1111'];
const patrones = leerPatrones('\uFEFF# comentario\r\n\r\nPersona Inventada\r\n0000\r\n');

test('lista privada: palabra completa y dígitos aislados', () => {
  assert.deepEqual(reglas('hola PERSONA INVENTADA.', patrones), ['lista privada']);
  assert.deepEqual(reglas('tarjeta x0000', patrones), ['lista privada']);
  assert.deepEqual(reglas('Persona Inventadas 10000', patrones), []);
});

test('Luhn y marcas de tiempo', () => {
  for (const sep of ['', ' ', '-']) assert.equal(reglas(tarjeta.join(sep), []).length, 1);
  assert.equal(reglas('4111' + '111111111112', []).length, 0); // no pasa Luhn
  assert.equal(reglas('1700000' + '000009', []).length, 0); // pasa Luhn, pero es una marca de tiempo
});

test('Luhn: tarjeta sola, entre comillas, tras =, agrupada y con otro grupo delante', () => {
  const n = tarjeta.join('');
  const n19 = ['4111', '1111', '1111', '1112', '001'];
  for (const texto of [
    n,
    `"${n}"`,
    `n=${n}`,
    tarjeta.join(' '),
    tarjeta.join('-'),
    tarjeta.join('\u00A0'),
    n19.join(' '),
    `2026 ${tarjeta.join(' ')}`,
  ]) {
    assert.equal(reglas(texto, []).length, 1, JSON.stringify(texto));
  }
});

test('Luhn: tarjeta agrupada seguida de un CVV de 3 dígitos', () => {
  for (const sep of [' ', '-']) {
    for (const cvv of ['123', '987']) {
      const texto = `${tarjeta.join(sep)}${sep}${cvv}`;
      assert.equal(reglas(texto, []).length, 1, texto);
    }
  }
});

test('prefijos de claves', () => {
  assert.equal(reglas('ghp_' + 'a1B2'.repeat(9), []).length, 1);
  assert.equal(reglas('task-de-ejemplo', []).length, 0);
});

// ---- Pruebas de punta a punta: el script completo sobre un repo temporal inventado. ----

// Sin variables GIT_*: dentro de un hook, GIT_DIR apuntaría al repo real.
const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|CI$)/i.test(k)));
const NOMBRE = 'Jos\u00e9 Inventado';
const CARPETA_SCRIPTS = __dirname;

function repo(t) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'filtraciones-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const dir = path.join(raiz, 'repo');
  const lista = path.join(raiz, 'patrones.txt');
  const vacio = path.join(raiz, 'gitconfig');
  fs.writeFileSync(lista, `${NOMBRE}\n`);
  fs.writeFileSync(vacio, '');
  const env = { ...limpio, CONTROLALO_PATRONES: lista, GIT_CONFIG_GLOBAL: vacio, GIT_CONFIG_NOSYSTEM: '1' };
  const escribir = (archivo, texto) => {
    fs.mkdirSync(path.dirname(path.join(dir, archivo)), { recursive: true });
    fs.writeFileSync(path.join(dir, archivo), texto);
  };
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@example.com', ...args], { cwd: dir, env, stdio: 'pipe' });
  const commit = () => {
    git('add', '-A', '--', '.', ':!scripts/filtraciones.js', ':!scripts/verificar-filtraciones.sh', ':!app', ':!falso', ':!bin');
    git('commit', '-qm', 'prueba', '--allow-empty');
  };
  const correr = (mas = {}, comando = process.execPath, args = [path.join(CARPETA_SCRIPTS, 'filtraciones.js')]) => {
    const r = spawnSync(comando, args, { cwd: dir, env: { ...env, ...mas }, encoding: 'utf8' });
    return { codigo: r.status, salida: r.stdout + r.stderr };
  };
  escribir('app/dist/index.html', '<p>hola</p>\n');
  git('init', '-q');
  commit();
  return { dir, lista, escribir, git, commit, correr };
}

const numero = tarjeta.join('');
const clave = 'ghp_' + 'a1B2'.repeat(9);

test('repo limpio pasa', (t) => {
  assert.equal(repo(t).correr().codigo, 0);
});

test('nombres de archivo: se detectan y salen tapados', (t) => {
  const r = repo(t);
  for (const nombre of [numero, clave, NOMBRE.normalize('NFD')]) r.escribir(`datos/${nombre}.txt`, 'x\n');
  r.commit();
  const { codigo, salida } = r.correr();
  assert.equal(codigo, 1);
  assert.match(salida, /datos\/\*\*\* \(nombre del archivo\)/);
  for (const valor of [numero, clave, 'Inventado']) assert.ok(!salida.includes(valor), `salió en claro: ${valor.slice(0, 4)}`);
});

test('historial: algo añadido y retirado se detecta', (t) => {
  const r = repo(t);
  r.escribir('nota.txt', `${NOMBRE}\n`);
  r.commit();
  r.git('rm', '-q', 'nota.txt');
  r.commit();
  const { codigo, salida } = r.correr();
  assert.equal(codigo, 1);
  assert.match(salida, /commit [0-9a-f]{8} nota\.txt {2}\[lista privada\]/);
});

test('build web: acentos escapados por el minificador', (t) => {
  for (const escape of ['\\xe9', '\\u00e9', '\\u00E9']) {
    const r = repo(t);
    r.escribir('app/dist/a.js', `var n="Jos${escape} Inventado";\n`);
    const { codigo, salida } = r.correr();
    assert.equal(codigo, 1, escape);
    assert.match(salida, /app\/dist\/a\.js:1 {2}\[lista privada\]/);
  }
});

test('build web: patrón pegado a un salto o tabulación escapados', (t) => {
  for (const escape of ['\\n', '\\r', '\\t']) {
    const r = repo(t);
    r.escribir('app/dist/a.js', `var n="hola${escape}${NOMBRE}";\n`);
    assert.equal(r.correr().codigo, 1, escape);
  }
});

test('la línea original también se revisa: una ruta de Windows no pierde su primera letra', (t) => {
  const r = repo(t);
  fs.writeFileSync(r.lista, 'nombreinventado\n');
  r.escribir('nota.txt', 'C:\\Users\\nombreinventado\n');
  r.commit();
  assert.equal(r.correr().codigo, 1);
});

test('permitidas: el hash silencia el hallazgo, pero el resto de cada línea se revisa', (t) => {
  const r = repo(t);
  r.escribir('pago.txt', `${numero}\n`);
  r.commit();
  const hash = r.correr().salida.match(/pago\.txt:1 .* ([0-9a-f]{64})/)[1];
  r.escribir('scripts/filtraciones-permitidas.txt', `pago.txt ${hash}\n`);
  r.commit();
  assert.equal(r.correr().codigo, 0);

  r.escribir('scripts/filtraciones-permitidas.txt', `pago.txt ${hash}\n${NOMBRE} ${'0'.repeat(64)}\n`);
  const { codigo, salida } = r.correr();
  assert.equal(codigo, 1);
  assert.match(salida, /filtraciones-permitidas\.txt:2 {2}\[lista privada\]/);
});

test('build web: un hash en el nombre de un chunk no es una tarjeta', (t) => {
  const r = repo(t);
  r.escribir(`app/dist/assets/_layout-9x${numero}z7q2.js`, 'console.log(1);\n');
  r.escribir(`app/dist/assets/entry-${numero}x9k2.js`, 'console.log(2);\n');
  r.escribir(`app/dist/assets/entry-x9kz${numero}.js`, 'console.log(3);\n');
  assert.equal(r.correr().codigo, 0);
});

test('build web: un hash hexadecimal largo en JS minificado no es una tarjeta', (t) => {
  const r = repo(t);
  r.escribir('app/dist/a.js', `var h="9c8b7a6f5e4d${numero}ab12cd34ef56";\n`);
  assert.equal(r.correr().codigo, 0);
});

test('build web: una tarjeta real entre comillas sí se detecta', (t) => {
  for (const texto of [`var n="${numero}";`, `var n="${tarjeta.join(' ')}";`]) {
    const r = repo(t);
    r.escribir('app/dist/a.js', `${texto}\n`);
    assert.equal(r.correr().codigo, 1, texto);
  }
});

test('build web: una tarjeta agrupada pegada a letras sí se detecta', (t) => {
  for (const texto of [`id${tarjeta.join(' ')}`, `${tarjeta.join(' ')}a`]) {
    const r = repo(t);
    r.escribir('app/dist/a.js', `${texto}\n`);
    assert.equal(r.correr().codigo, 1, texto);
  }
});

test('decimales: solo se ignoran en el build web', (t) => {
  const r = repo(t);
  r.escribir('app/dist/a.js', `t<.${numero}\n`);
  assert.equal(r.correr().codigo, 0);
  r.escribir('nota.txt', `t<.${numero}\n`);
  r.commit();
  assert.equal(r.correr().codigo, 1);
});

test('CI=true omite solo la lista privada', (t) => {
  const r = repo(t);
  fs.rmSync(r.lista);
  assert.equal(r.correr().codigo, 1);
  assert.equal(r.correr({ CI: 'true' }).codigo, 0);
  r.escribir('pago.txt', `${numero}\n`);
  r.commit();
  assert.equal(r.correr({ CI: 'true' }).codigo, 1);
});

function correrSh(r) {
  for (const f of ['filtraciones.js', 'verificar-filtraciones.sh']) {
    r.escribir(`scripts/${f}`, fs.readFileSync(path.join(CARPETA_SCRIPTS, f), 'utf8'));
  }
  // Build web simulado: un npx falso que solo crea dist/.
  r.escribir('app/node_modules/.keep', '');
  r.escribir('bin/npx', '#!/usr/bin/env bash\nmkdir -p dist && echo ok > dist/index.html\n');
  fs.chmodSync(path.join(r.dir, 'bin/npx'), 0o755);
  const PATH = `${path.join(r.dir, 'bin')}${path.delimiter}${process.env.PATH}`;
  return r.correr({ PATH }, 'bash', ['scripts/verificar-filtraciones.sh']);
}

test('verificar-filtraciones.sh: un repo limpio recorre todo el script y pasa', (t) => {
  const { codigo, salida } = correrSh(repo(t));
  assert.equal(codigo, 0, salida);
  assert.match(salida, /Sin filtraciones\./);
});

test('verificar-filtraciones.sh: gitleaks no muestra el nombre del archivo', (t) => {
  const r = repo(t);
  const secreto = 'ghp_' + randomBytes(48).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 36);
  r.escribir(`${NOMBRE}.js`, `const token = "${secreto}";\n`);
  r.commit();
  const { codigo, salida } = correrSh(r);
  assert.notEqual(codigo, 0);
  assert.match(salida, /RuleID: +github-pat/);
  assert.match(salida, /Commit: +[0-9a-f]{40}/);
  assert.ok(!salida.includes('Inventado') && !salida.includes(secreto));
});
