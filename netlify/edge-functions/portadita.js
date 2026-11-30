// Portadita por página: cuando WhatsApp (u otra red) arma la vista previa de un link
// como /filmarte-audiovisuales/lujan, le damos el nombre de esa página y del estudio
// con una imagen neutra, sin marca DC. Las personas reciben la página de siempre.
const SB_URL = 'https://rkkulnehklzqqmffvaqz.supabase.co';
const SB_KEY = 'sb_publishable_tKfKztMCb7iwDEIUdrgszA_qzPSPLZo'; // clave publicable (la misma que usa la página)
const IMG = 'https://galeria.digitalcarmelo.com/og-fotos.jpg';
const BOTS = /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|skypeuripreview|googlebot|bingbot|applebot|pinterest|embedly|redditbot|iframely|vkshare|signal|viber|line\//i;
const HERO = {
  escolar: 'Elegí el acto, mirá las fotos y armá tu pedido.',
  deporte: 'Elegí el partido, mirá las fotos y armá tu pedido.',
  parroquia: 'Elegí la celebración, mirá las fotos y armá tu pedido.',
};
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function slugsOf(url) {
  const seg = url.pathname.split('/').filter(Boolean);
  let e = seg[0], p = seg[1];
  if (!seg.length) { e = url.searchParams.get('e'); p = url.searchParams.get('p'); }
  if (!e || seg.length > 2 || !SLUG.test(e) || (p && !SLUG.test(p))) return null;
  return { e, p: p || null };
}

export function metaFor(datos, slugs, href) {
  const studio = (datos && datos.studio) || '';
  const page = slugs.p && (datos.pages || []).find(x => x.slug === slugs.p);
  if (slugs.p && !page) return null;
  const title = page ? (studio ? page.name + ' · ' + studio : page.name) : (studio ? 'Fotos de ' + studio : 'Galería de fotos');
  const desc = page
    ? (HERO[page.type] || 'Elegí el álbum, mirá las fotos y armá tu pedido.') + ' Lo mandás por WhatsApp.'
    : 'Elegí la página de tu evento, mirá las fotos y armá tu pedido por WhatsApp.';
  return { title, desc, img: IMG, url: href, alt: 'Elegí tus fotos de ' + (page ? page.name : studio) };
}

export function rewrite(html, m) {
  const t = esc(m.title), d = esc(m.desc), set = (re, val) => { html = html.replace(re, val); };
  set(/<title>[^<]*<\/title>/, '<title>' + t + '</title>');
  set(/(<meta name="description" content=")[^"]*/, '$1' + d);
  set(/(<meta property="og:title" content=")[^"]*/, '$1' + t);
  set(/(<meta property="og:description" content=")[^"]*/, '$1' + d);
  set(/(<meta property="og:image" content=")[^"]*/, '$1' + esc(m.img));
  set(/(<meta property="og:image:alt" content=")[^"]*/, '$1' + esc(m.alt));
  set(/(<meta name="twitter:title" content=")[^"]*/, '$1' + t);
  set(/(<meta name="twitter:description" content=")[^"]*/, '$1' + d);
  set(/(<meta name="twitter:image" content=")[^"]*/, '$1' + esc(m.img));
  set(/(<meta property="og:locale"[^>]*>)/, '$1\n<meta property="og:url" content="' + esc(m.url) + '">');
  return html;
}

export default async (request, context) => {
  if (!BOTS.test(request.headers.get('user-agent') || '')) return;
  const url = new URL(request.url);
  const slugs = slugsOf(url);
  if (!slugs) return;
  try {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 2500);
    const q = SB_URL + '/rest/v1/galeria_publicas?select=datos&slug=eq.' + encodeURIComponent(slugs.e);
    const r = await fetch(q, { headers: { apikey: SB_KEY }, signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return;
    const rows = await r.json();
    if (!rows.length) return;
    const m = metaFor(rows[0].datos || {}, slugs, url.href);
    if (!m) return;
    const res = await context.next();
    if (!(res.headers.get('content-type') || '').includes('text/html')) return res;
    const headers = new Headers(res.headers); headers.delete('content-length'); headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return new Response(rewrite(await res.text(), m), { status: res.status, headers });
  } catch (_) { return; }
};

export const config = { path: '/*', excludedPath: ['/*.*', '/assets/*', '/css/*', '/js/*', '/icons/*'] };
