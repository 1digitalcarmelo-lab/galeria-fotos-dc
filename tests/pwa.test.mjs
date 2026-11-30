import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
const require = process.env.DC_TEST_TOOLS_PATH
  ? createRequire(join(resolve(process.env.DC_TEST_TOOLS_PATH), 'package.json'))
  : createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const root = new URL('../', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
const pwa = readFileSync(new URL('js/pwa.js', root), 'utf8');
const sw = readFileSync(new URL('sw.js', root), 'utf8');
test('manifest abre el panel y los iconos PNG tienen sus medidas reales', () => {
  const m = JSON.parse(readFileSync(new URL('manifest.webmanifest', root)));
  assert.equal(m.start_url, '/'); assert.equal(m.id, '/'); assert.equal(m.display, 'standalone');
  for (const icon of m.icons) {
    const png = readFileSync(new URL(icon.src.slice(1), root));
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
  }
});
test('la portada social es la original azul y dorada; la imagen de familias se conserva', () => {
  assert.match(html, /property="og:image" content="https:\/\/galeria.digitalcarmelo.com\/og-digital-carmelo.jpg"/);
  assert.match(html, /name="twitter:image" content="https:\/\/galeria.digitalcarmelo.com\/og-digital-carmelo.jpg"/);
  assert.deepEqual(readFileSync(new URL('og-digital-carmelo.jpg', root)), readFileSync(new URL('og.jpg', root)));
  assert.ok(readFileSync(new URL('og-galeria.jpg', root)).length > 0);
});
function worker() {
  const handlers = {}, calls = { fetch: [], stored: [], deleted: [] };
  let offline = false;
  vm.runInNewContext(sw, {
    self: { location: { origin: 'https://galeria.example.invalid' }, addEventListener: (name, handler) => handlers[name] = handler,
      skipWaiting: async () => {}, clients: { claim: async () => {} } }, URL, Response,
    fetch: async (...args) => { calls.fetch.push(args); if (offline) throw Error('offline'); return new Response('online'); },
    caches: {
      open: async () => ({ addAll: async values => calls.stored.push(...values) }),
      keys: async () => ['galeria-dc-install-old', 'galeria-dc-install-v1', 'otra-app'],
      delete: async name => calls.deleted.push(name), match: async () => undefined,
    },
  });
  return { handlers, calls, goOffline: () => offline = true };
}
test('instalación almacena solo manifest e iconos y borra solo versiones propias', async () => {
  const f = worker(); let promise;
  f.handlers.install({ waitUntil: p => promise = p }); await promise;
  assert.equal(f.calls.stored.length, 4);
  assert.ok(f.calls.stored.every(url => /manifest.webmanifest$|^\/icons\/.+\.png$/.test(url)));
  f.handlers.activate({ waitUntil: p => promise = p }); await promise;
  assert.deepEqual(f.calls.deleted, ['galeria-dc-install-old']);
});
test('sin conexión muestra aviso en vez de servir una copia del panel o de una familia', async () => {
  const f = worker(); f.goOffline();
  for (const path of ['/', '/estudio/album']) {
    let promise;
    f.handlers.fetch({ request: { url: 'https://galeria.example.invalid' + path, method: 'GET', mode: 'navigate' }, respondWith: p => promise = p });
    const response = await promise;
    assert.equal(response.status, 503); assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.match(await response.text(), /Necesitás internet/);
    assert.equal(f.calls.fetch.at(-1)[1].cache, 'no-store');
  }
});
test('el service worker no intercepta datos, fotos, scripts de la app ni peticiones autenticadas', () => {
  const f = worker();
  for (const [url, method, auth] of [
    ['https://rkkulnehklzqqmffvaqz.supabase.co/rest/v1/galeria_estudios', 'GET', false],
    ['https://galeria.example.invalid/private/photo.jpg', 'GET', false],
    ['https://galeria.example.invalid/js/pwa.js', 'GET', false],
    ['https://galeria.example.invalid/manifest.webmanifest?token=private', 'GET', false],
    ['https://galeria.example.invalid/icons/icon-192.png', 'GET', true],
    ['https://galeria.example.invalid/', 'POST', false],
  ]) {
    let intercepted = false;
    f.handlers.fetch({ request: { url, method, mode: 'cors', headers: { has: () => auth } }, respondWith: () => intercepted = true });
    assert.equal(intercepted, false, url);
  }
});
function page(t, { path = '/', installed = false } = {}) {
  const dom = new JSDOM(html, { url: 'https://galeria.example.invalid' + path, runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const w = dom.window, registrations = [];
  w.matchMedia = () => ({ matches: installed, addEventListener() {} });
  Object.defineProperty(w, 'isSecureContext', { value: true });
  Object.defineProperty(w.navigator, 'serviceWorker', { value: { register: async (...args) => registrations.push(args) } });
  const dialog = w.document.querySelector('#installHelp');
  dialog.showModal = () => dialog.open = true; dialog.close = () => dialog.open = false;
  w.eval(pwa);
  return { w, dialog, registrations, buttons: [...w.document.querySelectorAll('[data-install]')] };
}
test('instalación visible en el panel y ayuda honesta cuando no hay prompt disponible', t => {
  const f = page(t); assert.equal(f.buttons[0].hidden, false); assert.equal(f.registrations[0][0], '/sw.js');
  f.buttons[0].click(); assert.equal(f.dialog.open, true);
  f.dialog.querySelector('[data-install-close]').click(); assert.equal(f.dialog.open, false);
});
test('la instalación pide confirmación nativa y se oculta al completarse', async t => {
  const f = page(t); let prompts = 0;
  const event = new f.w.Event('beforeinstallprompt', { cancelable: true });
  event.prompt = async () => prompts++; event.userChoice = Promise.resolve({ outcome: 'accepted' });
  f.w.dispatchEvent(event); assert.equal(event.defaultPrevented, true);
  f.buttons[0].click(); await new Promise(r => setTimeout(r, 0));
  assert.equal(prompts, 1); assert.ok(f.buttons.every(button => button.hidden));
});
test('las familias y la ventana ya instalada no reciben un botón de instalación', t => {
  for (const path of ['/estudio/album', '/index.html?e=estudio', '/?e=estudio&p=album']) {
    const f = page(t, { path }); assert.ok(f.buttons.every(button => button.hidden)); assert.equal(f.registrations.length, 0);
  }
  const installed = page(t, { installed: true }); assert.ok(installed.buttons.every(button => button.hidden));
});
