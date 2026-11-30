# Galería de Fotos · Suite DC

App para que fotógrafos vendan las fotos de actos, comuniones, partidos y eventos desde su propia página, con su marca. Las familias eligen las fotos y mandan el pedido por WhatsApp; el pedido queda guardado en el panel del fotógrafo.

- `index.html` → **versión real**: panel del fotógrafo (con cuenta DC) y página pública de las familias, conectada a Supabase.
- `demo.html` → la demo con datos de ejemplo, para mostrarla en ventas (no guarda nada).
- `og-galeria.jpg` → portadita de los links que reciben las familias (sin marca DC). `og.jpg` es la de la demo.
- `_redirects` → hace que links como `/estudio-aurora/escuela-n-3` abran la app en Netlify.

## Cómo funciona

| Link | Qué abre |
|---|---|
| `/` | Ingreso del fotógrafo (email y contraseña de la cuenta DC) y su panel |
| `/{estudio}` | Lista de páginas publicadas del estudio |
| `/{estudio}/{página}` | La página que ven las familias (colegio, club, parroquia o evento) |

Para probar sin dominio también funciona `index.html?e={estudio}&p={página}`.

- **Acceso:** usa `get_my_product_access_v2('galeria-fotos')`. Si la cuenta tiene `trial_available`, llama a `start_my_product_trial('galeria-fotos')` (30 días). Pasan `product_full`, `bundle_full`, `suite_full` y `trial_active`; el resto ve un aviso para escribir a DC.
- **Fotos:** el navegador del fotógrafo achica cada foto, le pone la marca de agua y sube solo la vista previa (`p{n}.jpg`, máx. 1100 px) y la miniatura (`t{n}.jpg`, 420 px) a `galeria-fotos/{user_id}/{álbum}/`. Los originales nunca salen de su compu.
- **Datos:** `galeria_estudios.datos` guarda todo lo del fotógrafo (marca, precios, páginas, álbumes, nombres de archivo). Al publicar o cambiar marca, precios o cobro se actualiza `galeria_publicas.datos`, que es lo único que lee la página de las familias (no incluye los nombres de archivo).
- **Pedidos:** la familia inserta en `galeria_pedidos` sin cuenta (solo pedidos `nuevo` o selecciones, y solo para estudios publicados) y a la vez abre WhatsApp con el mensaje. El fotógrafo los ve, los marca pagados o entregados y puede cargar pedidos a mano.
- **Vencimiento:** cada álbum queda online 60 días (se puede extender 30). La página pública oculta sola los vencidos.

## Configuración y estado de la base (Alexis)

**Revisado el 29/11/2026:** el producto, las tres tablas con RLS y el bucket ya están creados en Apps Core. No hace falta repetir la migración en esa base. Las instrucciones siguientes sirven como referencia para una instalación nueva.

El detalle de permisos y sus límites está en [la revisión de acceso](docs/revision-acceso-2026-11-29.md). El [barrido de la Suite](docs/revision-suite-accesos-2026-11-29.md) registra las diferencias de ingreso y favicon entre aplicaciones.

1. Revisar y aplicar `supabase/migrations/20261129120000_galeria_fotos.sql` en **Digital Carmelo Apps Core**. Crea las tres tablas con RLS, el bucket `galeria-fotos` con sus permisos, la función `galeria_tiene_acceso()` y el producto `galeria-fotos` (revisar `app_url` antes).
2. Sumar `galeria-fotos` a los bundles que correspondan (Plan Pro).
3. Elegir el subdominio, apuntarlo al proyecto de Netlify y, si cambia, actualizar `appUrl` en `index.html` (objeto `CFG`) y las dos etiquetas `og:image`.
4. Opcional: habilitar el origen nuevo en el puente de sesión de la Suite (para entrar sin volver a poner la contraseña), una tarea diaria que borre del bucket los álbumes vencidos, y el límite de 2 dispositivos.

## Pruebas

- `supabase/tests/rls_galeria.sql` → prueba los permisos en un Postgres local (primero `stubs_supabase_local.sql`, después la migración, después las pruebas). Prueba que nadie toca datos ajenos, que una cuenta vencida no puede subir ni publicar, que las familias pueden pedir pero no leer pedidos, y que cambiar la dirección del estudio actualiza la página publicada.
- `tests/e2e.py` + `tests/mock-supabase.js` → recorre todo con un simulador de Supabase: ingreso, primer uso, crear página, subir fotos, publicar, pedido de la familia, pedidos en el panel, selección por secciones, borrar álbum, salir y cuenta vencida.

```bash
python3 tests/e2e.py   # necesita playwright; usa las fotos de tests/fotos
```
