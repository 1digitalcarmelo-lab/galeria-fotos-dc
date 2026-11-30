// Pruebas de sesión con Supabase simulado; no usan cuentas ni datos reales.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
const require = process.env.DC_TEST_TOOLS_PATH
  ? createRequire(join(resolve(process.env.DC_TEST_TOOLS_PATH), 'package.json'))
  : createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require('jsdom');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(Boolean).join('\n');
const mock = readFileSync(new URL('./mock-supabase.js', import.meta.url), 'utf8');
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise(r => setTimeout(r, 10));
  }
  throw Error('No apareció el estado esperado');
}
function boot(t, { authenticated = false } = {}) {
  const vc = new VirtualConsole();
  const dom = new JSDOM(html, { url: 'https://galeria.example.invalid/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  t.after(() => dom.window.close());
  const w = dom.window;
  w.scrollTo = () => {};
  w.localStorage.setItem('__galmock', JSON.stringify({ users: [{ id: 'owner', email: 'owner@example.invalid', password: 'clave123' }], access: { owner: 'product_full' }, tables: {
    galeria_estudios: [{ user_id: 'owner', slug: 'estudio-prueba', datos: { studio: 'Estudio Prueba', schools: [] } }], galeria_publicas: [], galeria_pedidos: [],
  } }));
  if (authenticated) w.sessionStorage.setItem('__galmock_s', JSON.stringify({ user: { id: 'owner', email: 'owner@example.invalid' } }));
  w.eval(mock);
  const calls = [];
  const original = w.__GAL_TEST_CLIENT__.auth.signOut;
  w.__GAL_TEST_CLIENT__.auth.signOut = async options => { calls.push(options); return original(options); };
  w.eval(code);
  return { w, doc: w.document, client: w.__GAL_TEST_CLIENT__, calls };
}
test('ingreso tiene favicon DC, campos asociados y caminos de cuenta separados', async t => {
  const f = boot(t); await until(() => !f.doc.querySelector('#login').classList.contains('hide'));
  assert.equal(f.doc.querySelector('link[rel="icon"]').getAttribute('href'), '/assets/dc-coin.png');
  assert.equal(f.doc.querySelector('#loginForm').noValidate, false);
  assert.equal(f.doc.querySelector('#lRegister').textContent, 'Crear mi cuenta en la Suite');
  assert.equal(f.doc.querySelector('#lRegister').target, '');
  assert.equal(f.doc.querySelector('#toLogin').textContent, 'Cerrar sesión');
});
test('mostrar contraseña conserva el texto y alterna su estado accesible', async t => {
  const { doc } = boot(t); const input = doc.querySelector('#lp'), toggle = doc.querySelector('#togglePassword');
  input.value = 'prueba-local'; toggle.click();
  assert.equal(input.type, 'text'); assert.equal(input.value, 'prueba-local');
  assert.equal(toggle.getAttribute('aria-pressed'), 'true');
  toggle.click(); assert.equal(input.type, 'password'); assert.equal(toggle.getAttribute('aria-label'), 'Mostrar contraseña');
});
test('error de red en el ingreso conserva los campos y habilita reintentar', async t => {
  const f = boot(t);
  f.client.auth.signInWithPassword = async () => { throw Error('offline'); };
  f.doc.querySelector('#lu').value = 'owner@example.invalid'; f.doc.querySelector('#lp').value = 'clave123';
  f.doc.querySelector('#loginForm').dispatchEvent(new f.w.Event('submit', { cancelable: true }));
  await until(() => /conexión/.test(f.doc.querySelector('#loginErr').textContent));
  assert.equal(f.doc.querySelector('#loginBtn').disabled, false);
  assert.equal(f.doc.querySelector('#lp').value, 'clave123');
});
test('cuenta autorizada entra y el cierre afecta solo su sesión actual', async t => {
  const f = boot(t, { authenticated: true });
  await until(() => !f.doc.querySelector('#panel').classList.contains('hide'));
  f.doc.querySelector('#toLogin').click(); await until(() => f.calls.length === 1);
  assert.equal(f.calls[0].scope, 'local');
  assert.equal((await f.client.auth.getSession()).data.session, null);
});
test('fallo al salir conserva el panel y permite volver a intentarlo', async t => {
  const f = boot(t, { authenticated: true }); await until(() => !f.doc.querySelector('#panel').classList.contains('hide'));
  f.client.auth.signOut = async () => ({ error: { message: 'offline' } });
  f.doc.querySelector('#toLogin').click();
  await until(() => /No pudimos cerrar/.test(f.doc.querySelector('#toast').textContent));
  assert.equal(f.doc.querySelector('#toLogin').disabled, false);
  assert.equal(f.doc.querySelector('#panel').classList.contains('hide'), false);
  assert.ok((await f.client.auth.getSession()).data.session);
});
test('el cierre no descarta cambios pendientes cuando falla su guardado', async t => {
  const f = boot(t, { authenticated: true }); await until(() => !f.doc.querySelector('#panel').classList.contains('hide'));
  f.client.from = () => ({ update: () => ({ eq: async () => ({ error: { code: '42501', message: 'permission denied' } }) }) });
  f.doc.querySelector('#nsName').value = 'Página sin guardar'; f.doc.querySelector('#nsAdd').click();
  f.doc.querySelector('#toLogin').click();
  await until(() => /cambios sin guardar/.test(f.doc.querySelector('#toast').textContent));
  assert.equal(f.calls.length, 0); assert.ok((await f.client.auth.getSession()).data.session);
});
