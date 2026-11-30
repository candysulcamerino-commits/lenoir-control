# LENOIR · Control de Vehículos

App web (PWA) del taller de carrocería Lenoir Automotriz que reemplaza el Excel "RONDA LENOIR".
La desarrolla Candy (rol DEVELOPER). Responder siempre en **español**, simple y claro.

## Cómo está armada
- **Pantallas:** este repositorio. Archivos estáticos sin build: `index.html` (HTML + CSS), `app.js` (toda la lógica), `sw.js` (service worker), `manifest.webmanifest`, `icons/`, `config.js` (URL de Supabase + llave publicable, que es pública a propósito).
- **Publicación:** GitHub Pages desde `main` / root → https://candysulcamerino-commits.github.io/lenoir-control/ . Cada push a `main` se publica solo (tarda unos minutos).
- **Datos:** Supabase, proyecto `zgbsmuphosajyiqwijxr`. Toda la seguridad está en RLS y funciones `security definer` (`mi_rol`, `es_admin`, `es_editor`, `activo`).
- **Espejo en Google Sheets:** trigger `avisar_sheets` (pg_net) → Apps Script. No depende del hosting.

## Reglas
- En cada cambio de pantallas, subir la versión en `sw.js` (`const CACHE = 'lenoir-vNN'`) para que los celulares tomen lo nuevo.
- **Antes de cualquier cambio en Supabase que modifique o borre datos, avisar a Candy y esperar su sí.**
- Nunca poner la llave secreta (`sb_secret_…`) en el código.
- No tocar el Excel ni el Google Sheets originales de la jefa.
- Lo que se registra en la app (llegadas, fotos, historial, cambios hechos en la app) nunca se pisa con datos del Excel.
- Roles: DEVELOPER (Candy, ve Configuración), ADMINISTRADOR (ve Liquidaciones), SUPERVISOR, CONTROL DE CALIDAD, TRABAJADOR (Mis trabajos + Buscar placa, sin montos), CHOFER (Registrar llegada/salida + Buscar placa).

## Carga del Excel de la ronda
Se pasa el Excel a CSV, se sube a `stg_ordenes`, `stg_trabajos` y `stg_repuestos`, y se ejecuta `select * from lenoir_importar();`.
Esa función respeta las órdenes tocadas en la app (`ultimo_uid` no nulo) y no borra órdenes con llegadas, fotos o historial.
Tiene una guarda: no corre si `stg_ordenes` está incompleta.

## Pendiente al 30/11/2026 (carga del Excel _14)
- `stg_trabajos` ya está al día con el Excel _14.
- Falta que Candy suba `ordenes_cambios.csv` (145 filas) a `stg_ordenes` y `repuestos_cambios.csv` (837 filas) a `stg_repuestos`.
- Después: `select * from lenoir_importar();` y además actualizar los campos de `trabajos` existentes (tipo, pc, cia, obs_pp, estado_pp, f_amp, planchador, horas, pintor, panos, sin_pago, fila_excel) desde `stg_trabajos` por `import_key`, solo en órdenes con `ultimo_uid` nulo (la función no actualiza trabajos ya existentes).
- Pendiente de decidir con la jefa: espacio de fotos (1 GB gratis en Supabase; con ~60 fotos por carro se llena en ~2 semanas). Opciones: Supabase Pro, Google Drive, o borrar fotos viejas.
- Netlify (lenoir-control.netlify.app) quedó sin créditos; borrarlo cuando todo el equipo use el link de GitHub, y luego quitar su URL de Supabase → Auth → URL Configuration.
