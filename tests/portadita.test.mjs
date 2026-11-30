// node --test tests/portadita.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import fn, { slugsOf } from '../netlify/edge-functions/portadita.js';

const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const DATOS = { studio: 'Filmarte Audiovisuales', pages: [
  { slug: 'lujan', name: 'Luján', type: 'evento', acts: [] },
  { slug: 'escuela-3', name: 'Escuela N.º 3 <b>', type: 'escolar', acts: [] }] };
const WA = 'WhatsApp/2.23.20.0 A';
const ctx = { next: async () => new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } }) };
let pedidos = [];
globalThis.fetch = async (u) => { pedidos.push(String(u)); const ok = String(u).includes('slug=eq.filmarte-audiovisuales');
  return new Response(JSON.stringify(ok ? [{ datos: DATOS }] : []), { status: 200 }); };
const run = (path, ua = WA) => fn(new Request('https://galeria.digitalcarmelo.com' + path, { headers: { 'user-agent': ua } }), ctx);
const meta = (html, prop) => (html.match(new RegExp('(?:property|name)="' + prop + '" content="([^"]*)"')) || [])[1];

test('WhatsApp ve el nombre de la página y del estudio, con la imagen neutra', async () => {
  const html = await (await run('/filmarte-audiovisuales/lujan')).text();
  assert.equal(meta(html, 'og:title'), 'Luján · Filmarte Audiovisuales');
  assert.equal(meta(html, 'og:image'), 'https://galeria.digitalcarmelo.com/og-fotos.jpg');
  assert.equal(meta(html, 'twitter:title'), 'Luján · Filmarte Audiovisuales');
  assert.match(html, /<title>Luján · Filmarte Audiovisuales<\/title>/);
  assert.equal(meta(html, 'og:url'), 'https://galeria.digitalcarmelo.com/filmarte-audiovisuales/lujan');
  assert.doesNotMatch(meta(html, 'og:title') + meta(html, 'og:description'), /Digital Carmelo/);
});
test('el texto depende del tipo de página y se escapa el HTML', async () => {
  const html = await (await run('/filmarte-audiovisuales/escuela-3')).text();
  assert.equal(meta(html, 'og:title'), 'Escuela N.º 3 &lt;b&gt; · Filmarte Audiovisuales');
  assert.match(meta(html, 'og:description'), /Elegí el acto/);
});
test('el link del estudio y el formato ?e=&p= también funcionan', async () => {
  assert.equal(meta(await (await run('/filmarte-audiovisuales')).text(), 'og:title'), 'Fotos de Filmarte Audiovisuales');
  assert.equal(meta(await (await run('/?e=filmarte-audiovisuales&p=lujan')).text(), 'og:title'), 'Luján · Filmarte Audiovisuales');
});
test('las personas reciben la página de siempre, sin consultar la base', async () => {
  pedidos = [];
  const ua = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
  assert.equal(await run('/filmarte-audiovisuales/lujan', ua), undefined);
  assert.equal(pedidos.length, 0);
});
test('páginas inexistentes, el panel y los archivos quedan como están', async () => {
  assert.equal(await run('/no-existe/lujan'), undefined);
  assert.equal(await run('/filmarte-audiovisuales/no-existe'), undefined);
  assert.equal(await run('/'), undefined);
  assert.equal(slugsOf(new URL('https://x.com/a/b/c')), null);
  assert.equal(slugsOf(new URL('https://x.com/Mal Slug')), null);
});
test('si la base no responde, sale la página de siempre', async () => {
  const f = globalThis.fetch; globalThis.fetch = async () => { throw new Error('caída'); };
  assert.equal(await run('/filmarte-audiovisuales/lujan'), undefined);
  globalThis.fetch = f;
});
