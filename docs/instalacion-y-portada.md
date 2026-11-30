# Instalación de Galería y portada al compartir

## Portada

`og.jpg` conserva la portada original navy/dorada de Digital Carmelo. `og-galeria.jpg` es una segunda imagen verde/gris orientada a las familias. La versión principal de `index.html` apuntaba a esta segunda imagen, mientras `demo.html` apuntaba a `og.jpg`: esa diferencia ya existía en el commit anterior.

El acceso principal ahora usa `og-digital-carmelo.jpg`, una copia byte por byte de `og.jpg`. Se alinean título, descripción, Open Graph y Twitter Card. Se conservan ambos archivos originales. La copia con nombre nuevo evita reutilizar el caché anterior de la URL de imagen; cada servicio de mensajería puede conservar por separado el caché de la página compartida. Los mensajes ya enviados no se modifican. Para pedir una lectura nueva se puede compartir `https://galeria.digitalcarmelo.com/?v=2`.

## Aplicación instalable

Se agrega `manifest.webmanifest` con nombre Galería de Fotos, identidad propia, ventana standalone e iconos DC de 192 y 512 px. Se reutilizan los iconos de marca existentes en Revelado, sin modificarlos. La app abre `/`, donde se conserva el ingreso y la validación de acceso de siempre.

El botón **Instalar Galería** está en el ingreso y en el encabezado del panel. Cuando Chrome/Edge entrega un `beforeinstallprompt`, el botón abre su confirmación nativa. Si el navegador todavía no ofrece ese evento, explica cómo instalar desde el menú. La aplicación no decide por el navegador ni instala sin confirmación. El botón se oculta en una ventana instalada y no se muestra en los enlaces públicos de las familias.

## Conexión y datos

La instalación no vuelve offline a la base de datos. La navegación se consulta a la red con `cache: no-store`. Sin conexión se muestra un aviso claro. El service worker precarga exclusivamente el manifest y los tres iconos; no guarda HTML, sesión, fotos, pedidos, respuestas de Supabase ni archivos JavaScript del panel. No se modifican RLS, permisos o duración de los accesos.

El worker solo elimina versiones anteriores de su propio caché `galeria-dc-install-*`. No borra otras aplicaciones, datos locales o sesiones.

## Validación

`DC_TEST_TOOLS_PATH=/ruta/con/jsdom node --test tests/account-dom.mjs tests/pwa.test.mjs`

14 casos: ingreso/cierre existentes, tamaños reales de iconos, portada idéntica al original, límites de caché, navegación sin conexión, ayuda de instalación, confirmación nativa simulada y exclusión de páginas públicas. La oferta real de instalación depende del navegador, del dispositivo y de si ya está instalada.

## Portadita por página (links de las familias)

`netlify/edge-functions/portadita.js` arma la vista previa de cada link público (`/estudio/pagina`, `/estudio` o `?e=&p=`) cuando lo pide un robot de vista previa (WhatsApp, Facebook, Telegram, etc.). Lee `galeria_publicas` con la clave publicable y reemplaza título, descripción, `og:url` y la imagen por `og-fotos.jpg`, una portadita neutra sin marca DC. El título queda como "Nombre de la página · Nombre del estudio".

Las personas reciben el HTML de siempre: la función no consulta la base si no es un robot. Si la base no responde o la página no existe, sale la portadita general. Pruebas: `node --test tests/portadita.test.mjs`.

WhatsApp guarda la vista previa de cada link un tiempo: para ver la nueva en un link ya compartido, agregá `?v=2` al final.
