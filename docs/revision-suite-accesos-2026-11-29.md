# Revisión de accesos de la Suite — 29 de noviembre de 2026

Alcance: 19 destinos publicados que figuran en `src/data/tools.ts` de la Suite, más Galería. Se consultaron HTML, módulos JavaScript de ingreso y los archivos declarados como iconos. Todos esos 20 destinos respondieron HTTP 200. Un 200 no garantiza que todas las funciones internas operen correctamente.

La referencia de diseño es el ingreso de Invitaciones: navy, dorado, Inter y título serif. Galería, Invitaciones y Agenda también se inspeccionaron visualmente en navegador real; Veterinaria se abrió para confirmar que el enlace del catálogo apunta a la demo. Galería se revisó además en viewport de 390 px. No se iniciaron sesiones reales ni se alteraron datos de clientes.

Esta tabla describe lo encontrado ANTES de los cambios de esta revisión. “Global” significa que alguna acción usa `signOut()` sin scope explícito; Supabase usa global por defecto. “Mixto” significa que también existe un cierre local en el código consultado.

| Herramienta | Favicon declarado y archivo válido | Cierre de sesión encontrado | Observación |
| --- | --- | --- | --- |
| Creador de Invitaciones PRO | Sí | Global | DC → Mi cuenta → Cerrar sesión. Corregido a local en esta revisión. |
| Agenda DC | No declarado | Global | Ingreso navy/dorado correcto; falta declarar favicon. |
| Veterinaria DC | No declarado | No aplica / no encontrado | El catálogo abre demo.html sin cuenta, no la versión con usuario. |
| Entrega Profesional para Eventos | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Presentaciones DC | Sí | Local o mixto | Implementación de acceso propia. |
| Creador de Mini Apps | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Carmelúm | Sí | Local o mixto | Implementación de acceso propia. |
| Creador de Landings | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Creador de Páginas Web | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Creador de eBooks | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Revelado DC | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Armador de Grados | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Respirar Carmelo | Sí | Local o mixto | Identidad propia de bienestar; no se considera una rotura. |
| Descansar Carmelo | Sí | Local o mixto | Identidad propia de bienestar; no se considera una rotura. |
| Facturador Digital Carmelo | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Calculadora de Precios | Sí | Local o mixto | Implementación de acceso propia. |
| Generador de Etiquetas y Códigos | Sí | Global | Menú DC con Volver a la Suite y Cerrar sesión separados. |
| Control de Caja Diaria | Sí | Local o mixto | Implementación de acceso propia. |
| Control de Envíos | Sí | Local o mixto | Implementación de acceso propia. |
| Galería de Fotos | No declarado | Global | Ingreso distinto; favicon y cierre local corregidos en esta revisión. |

## Conclusiones

- No se encontró evidencia de una rotura general de los ingresos. Hay implementaciones y menús distintos; conviene unificarlos gradualmente.
- Favicon sin declarar: Agenda, la demo de Veterinaria y Galería. El de Galería se agrega en esta revisión. Los archivos declarados por las demás aplicaciones respondieron como imágenes reales.
- Once aplicaciones del catálogo incluyen algún cierre global en el código de ingreso; Galería también lo hacía. Se corrigen Invitaciones y Galería. Quedan diez aplicaciones del catálogo para revisar y homogeneizar sin cerrar sesiones en otros dispositivos.
- Veterinaria abre una demo pública desde el catálogo. No se evaluó ese enlace como un fallo del inicio de sesión: ese documento está diseñado para funcionar sin cuenta.
- Facturador ARCA es una oferta de contacto en la Suite, no un enlace directo de aplicación auditable allí. Indumentaria no tiene URL configurada. No se cuentan como ingresos revisados ni se inventan sus direcciones.
- No se navegó por los proyectos privados dentro de las otras aplicaciones. La validación completa de cada editor, datos, publicación y cierre con una cuenta real queda fuera de este barrido de acceso.
