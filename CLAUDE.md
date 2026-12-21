# LENOIR · Control de Vehículos

App web (PWA) del taller de carrocería Lenoir Automotriz que reemplaza el Excel "RONDA LENOIR".
La desarrolla Candy (rol DEVELOPER). Responder siempre en **español**, simple y claro.

## Cómo está armada
- **Pantallas:** este repositorio. Archivos estáticos sin build: `index.html` (HTML + CSS), `app.js` (toda la lógica), `sw.js` (service worker), `manifest.webmanifest`, `icons/`, `config.js` (URL de Supabase + llave publicable, que es pública a propósito).
- **Publicación:** GitHub Pages desde `main` / root → https://candysulcamerino-commits.github.io/lenoir-control/ . Cada push a `main` se publica solo (tarda unos minutos).
- **Datos:** Supabase, proyecto `zgbsmuphosajyiqwijxr`. Toda la seguridad está en RLS y funciones `security definer` (`mi_rol`, `es_admin`, `es_editor`, `activo`).
- **Colores (v76):** paleta formal azul marino `#0f2340`, dorado `#b08d57` y gris `#5b6573`. Pantallas: variables en `:root` de `index.html` (`--navy`, `--pri`/`--onpri` botón principal, `--cel` = dorado de acento, `--c01` planchado, `--c02` pintura). Lo impreso: `PC` en `app.js` (`OT_RGB`, `SITC`, `NIVRGB`, `RPDF`).
- **Espejo en Google Sheets:** trigger `avisar_sheets` (pg_net) → Apps Script. No depende del hosting.

## Reglas
- En cada cambio de pantallas, subir la versión en `sw.js` (`const CACHE = 'lenoir-vNN'`) para que los celulares tomen lo nuevo.
- **Antes de cualquier cambio en Supabase que modifique o borre datos, avisar a Candy y esperar su sí.**
- Nunca poner la llave secreta (`sb_secret_…`) en el código.
- No tocar el Excel ni el Google Sheets originales de la jefa.
- Lo que se registra en la app (llegadas, fotos, historial, cambios hechos en la app) nunca se pisa con datos del Excel.
- Roles: DEVELOPER (Candy, ve Configuración), ADMINISTRADOR (ve Liquidaciones), SUPERVISOR, CONTROL DE CALIDAD, TRABAJADOR (Mis trabajos + Buscar placa, sin montos; si su «nombre en el taller» está en la lista de Choferes, también «Registrar» llegada/salida: `soy_chofer()`, `S.esChofer`, migración `trabajador_que_es_chofer`), CHOFER (Registrar llegada/salida + Buscar placa), ALMACEN (solo Repuestos: agrega, edita y marca Recibido), PANTALLA (TVs del taller: solo «Pantalla del taller», sin montos ni F. Gilde).

## Carga del Excel de la ronda
Se pasa el Excel a CSV, se sube a `stg_ordenes`, `stg_trabajos` y `stg_repuestos`, y se ejecuta `select * from lenoir_importar();`.
Esa función respeta las órdenes tocadas en la app (`ultimo_uid` no nulo) y no borra órdenes con llegadas, fotos o historial.
Tiene una guarda: no corre si `stg_ordenes` está incompleta.

## Desarrollo local
- Carpeta de trabajo de Candy: `C:\Users\candy\Documents\LenoirApp\lenoir-control` (clon de este repo). Los cambios se dejan ahí y ella recarga con Ctrl + F5.
- `npm run dev` (server.js, Node) o `powershell -ExecutionPolicy Bypass -File dev.ps1` → http://localhost:5173. Usa los datos REALES de Supabase.

## APIs externas
- Tokens solo como secretos en Supabase → Edge Functions → Secrets. Nunca en el código.
- Edge Function `consulta-placa`: Orden de trabajo → Buscar auto. Usa SUNARP vía ApisTED (secreto `APISTED_TOKEN`, 60 créditos por consulta). Guarda cada consulta para siempre en `placa_cache` (solo filas con fuente 'APISTED'). Antes de pagar, la app usa `vehiculo_guardado(placa)`, que lee el registro de autos `vehiculos` y la consulta guardada.
- Registro de autos `vehiculos` (placa_n, marca, modelo, color, VIN, motor, años; fuente ERP/SUNARP/ORDEN). Se cargó una vez con el reporte R_Autocar del ERP (2022–2026, ~10.4 mil placas, sin color/motor/año) vía `vehiculos_cargar_erp(jsonb)` (solo agrega). `guardar_ot` registra/actualiza el auto con `vehiculo_registrar`. En la orden, al escribir una placa de 6 caracteres (Enter o salir del campo) se busca sola: registro gratis primero; si faltan motor/año el botón dice «Usar SUNARP» (pagado); si no está, consulta SUNARP sola.
- Edge Function `consulta-dni`: Configuración → Listas (nombre del trabajador por DNI). Usa RENIEC vía ApisTED (mismo `APISTED_TOKEN`, 1 crédito). No guarda nada.

## Llegadas y salidas
- `registrar_movimiento(placa, tipo, chofer, obs, p_orden)`: una LLEGADA/RECOJO nunca se pega sola a una OT anterior. Crea un **ingreso sin OT** (origen 'Chofer', ot '', pc_pendiente, marca/modelo/color del registro `vehiculos`). Recojo → llegada del mismo viaje reusa ese ingreso. Si la placa tiene órdenes abiertas, la app pregunta («Ingreso nuevo» marcado por defecto o «Sigue en la OT …» → p_orden). SALIDA usa la orden abierta en taller.
- Formulario de registro (v79, `movFormHTML`): primero la placa; `buscar_placa` (devuelve también salida_ts y f_salida) → `mvEstado`: dentro del taller / en camino (recojo sin llegada) / esperando que llegue (OT abierta) / fuera. `mvPermitidos` sugiere el tipo y bloquea los que no tienen sentido (dentro → solo SALIDA; en camino → LLEGADA; fuera → RECOJO o LLEGADA); «¿No es así? Elegir otro» desbloquea. Tipos con explicación (`MVT`). Fotos con miniaturas (× para quitar). «Hoy registraste» con hora y botón Fotos (`mvHoyRender`, `verFotosMov`).
- «+ Fotos» (v82, `agregarFotosMov`, `puedeFotos`): en «Hoy registraste» y en la ficha (Llegadas, salidas y fotos) se suben fotos de la galería a un registro ya hecho (historial «Fotos agregadas después»). Permiso de subir fotos (storage `lenoir_fotos_subir` y `fotos_agregar`) incluye `soy_chofer()` (migración `fotos_trabajador_chofer`).
- SALIDA del chofer nunca se bloquea (v86): si la app no lo tiene dentro del taller, `mvPermitidos` da solo un aviso (`ojo`, `#mvOjo`). En el servidor (migración `salida_chofer_sin_bloqueo`), si no hay orden abierta la salida va a su orden cerrada sin salida de los últimos 20 días (ENTREGADO primero); solo da error si la placa no tiene ninguna.
- «✎ Corregir placa» (v87, solo DEVELOPER, `corAbrir`/`corBuscar`/`corGuardar`, `#mdCor`): en Llegadas y salidas, debajo de la OT. Función `corregir_placa(orden, placa, unir)` (solo DEVELOPER, migración `corregir_placa_developer`): si la placa correcta tiene orden abierta y el registro es un ingreso del chofer sin OT y sin datos propios, pasa movimientos, fotos, historial y llegada/salida a esa orden y borra el ingreso mal escrito; si no, solo cambia la placa. Historial «correccion».
- Visor de fotos (`visor(urls, i)`, `#zoom`): lupa +/−, rueda o dos dedos para acercar, arrastrar, doble clic, flechas y deslizar para pasar de foto.
- Botón «Abrir orden de trabajo» (roles con erp) tras registrar, en la lista de Llegaron y en el cuadro de detalle de la placa. «+ Nueva orden» con una placa que tiene ingreso sin OT usa ese ingreso.

## Módulo Orden de trabajo
- Tablas `ot_ordenes` y `ot_mano_obra` (solo es_asesor). Se guarda con `guardar_ot(jsonb)`: crea/actualiza la orden en `ordenes` (marca ultimo_uid, el Excel no la pisa), pasa planchador/horas (01) y pintor/paños (02) a trabajos, y escribe las líneas en `erp_detalle` con origen 'APP'.
- N° de orden automático: tabla `ot_correlativo` (serie → siguiente). Se configura con `ot_config_correlativo(serie, n)` (es_admin, botón «⚙ N° de orden»). `guardar_ot` toma el número con `ot_tomar_numero` si la orden no tiene OT (salta números que ya existen en `ordenes`). Una OT provisional (6xxx del Excel) no cuenta: al guardar se reemplaza por el número real y la provisional queda en `ot_anterior`.

- **Lo que se paga ≠ lo que se cobra** (migración `ot_pago_separado_de_cobro`): `ot_mano_obra.pago` = horas/paños que se pagan al trabajador (01, 02, 04). `cantidad` = lo que se cobra. La primera vez que se guarda, `pago` = `cantidad`; después solo cambia en «Personal asignado» → «Horas/Paños que se pagan». `guardar_ot` pasa a `ordenes`/`trabajos` (Mis trabajos, liquidaciones, TV) `sum(coalesce(pago, cantidad))`. En la app `otPago(l)`. La hoja impresa del taller usa lo que se paga.
- Cambiar o quitar al planchador/pintor (v88, migración `cambio_trabajador_sale_de_mis_trabajos`): `guardar_ot` pone el trabajador de la línea 01/02 aunque quede vacío (ya no deja al anterior); `sync_trabajo_original` cambia a la persona en TODOS los trabajos de la orden donde estaba la anterior; al guardar, la app recarga los trabajos de esa orden (`S.trabRows`).
- **Cierre de quincena** (botón «🧾 Cierre de quincena» en Orden de trabajo, `S.otModo = 'cierre'`, `cierreView`): carros que salieron entre dos fechas (`salD`: salida del chofer o F. salida), con accesos rápidos a las últimas 4 quincenas. Por OT: PC/OT (rojo si faltan), lo que se paga (`ordenes.horas/panos`), lo que se cobra (líneas de `ot_mano_obra` o, si vino del Excel, `trabajos_montos` h_cobro/p_cobro/valor), estado CERRADA/POR CERRAR (`ot_ordenes.estado`, `f_cierre`). Cada carro muestra su sede (v84, `.cqsede`; el Excel trae la columna SEDE). «Abrir y cerrar» abre la OT; se cierra con «Cerrar orden». «Exportar a Excel». Al abrir en la app una orden del Excel, `pago` se toma de las horas/paños que ya tiene el trabajador (no de lo que se cobra en el ERP).
- Botón «🖨 Imprimir» (orden guardada): hoja para el taller sin montos, formato del ERP mejorado (`otPDF`/`otPDFdoc`): N° en recuadro, cliente/vehículo, trabajo a realizar, mano de obra (código con color) y trabajadores. 1 hoja si se puede, máximo 2 (achica la letra). Abre la ventana de imprimir (`imprimirPDF`); en celular abre el PDF en otra pestaña.

## Módulo Presupuestos (proformas)
- Vista `pre` (roles con erp). Tablas `pre_proformas` (cabecera: serie, numero, tipo PRESUPUESTO/AMPLIACION, estado EMITIDO/ENVIADO/APROBADO/RECHAZADO/ANULADO, fecha, validez_dias, placa y auto, cliente, seguro, ot_ref, orden_id, observaciones, moneda, t_cambio, dscto_global) y `pre_lineas` (codigo, descripcion, cantidad, precio sin IGV, dscto). Solo lectura por RLS (es_asesor); se escribe con `guardar_proforma(jsonb)` (toma el N° de `pre_correlativo`, registra el auto) y `proforma_estado(id, estado, orden)`.
- N° automático: `pre_config_correlativo(serie, n)` (es_admin, botón «⚙ N° de presupuesto»).
- Aprobado → «Abrir orden de trabajo»: abre una OT nueva con el auto y las líneas copiadas; al guardarla queda APROBADO y enlazado (`orden_id`).
- Botones «🖨 Imprimir» y «✉ Enviar» siempre visibles (si falta guardar, guarda primero). Hoja formal propia (`prePDFdoc`): franja azul, título PRESUPUESTO / AMPLIACIÓN DE PRESUPUESTO, tarjetas Cliente y Vehículo, detalle con tipo de trabajo en color, totales y condiciones; opción «sin código». «✉ Enviar»: en celular abre Compartir con el PDF; en computadora descarga el PDF y abre un correo con asunto y mensaje «para su aprobación» (el PDF se adjunta a mano).

## Repuestos
- Lista por placa: una fila por carro (placa, INGRESO, OT, cuántos pendientes y de qué semáforo, el peor semáforo), ordenada por INGRESO del más antiguo al más reciente. Al tocar la fila se abre el cuadro `#mdRep` solo con los repuestos de esa placa (`S.rpModal`): pendientes como tarjetas `.rpit` y «Recibidos (n)» plegado. No abre la ficha del carro. En el cuadro del carro, pestaña Repuestos, mismo diseño.
- Rol ALMACEN (migración `rol_almacen`): `es_almacen()` = DEVELOPER/JEFE/ADMINISTRADOR/ALMACEN; ve `ordenes` y ve/crea/edita `repuestos`. En la app solo ve Repuestos. `can('rep')` (agregar, editar, Recibido) = DEVELOPER, JEFE, ADMINISTRADOR, ALMACEN; el ASESOR solo mira.
- Trabajo del carro (v81): en la lista, debajo de la OT, quién lo trabaja (`rpQuien`); en el cuadro de la placa, arriba, «Trabajo del carro» (`rpTrabajoHTML`): por OT etapa, estado, si llegó, planchador/pintor/terceros/mecánica y lo que hay que hacer (01–04 de `erp_detalle_de`, sin repuestos ni montos). Lo ven ALMACEN y todos los que ven Repuestos.
- Estados con pasos (v90): `RP_EST_INFO`/`rpInfo`, `rpPasos` (pedir → pedido → en almacén → entregado al taller → instalado; CAMBIAR = llegó mal), botones `rpAcciones`/`rpAccion` (Ya se pidió, Recibido, Entregar al taller con «¿A quién?», Instalado, Llegó mal, Se pidió de nuevo). El cuadro de la placa muestra Pendientes / En almacén por entregar / Entregados e instalados; `loadAll` trae también los repuestos terminados de las órdenes abiertas.
- «+ Agregar repuesto» (arriba: pide la placa; si no tiene orden abierta, confirma y la deja igual — v91) y en el cuadro de la placa; «Editar» en cada repuesto (`rpFormHTML`, `guardarRepNuevo`). Los repuestos creados en la app tienen `fila` nula: la carga del Excel no los borra.

- Colores y fechas (v94): `rpCol(estado)` pinta cada tarjeta `.rpit` (c-imp rojo = importación, todo en rojo; c-ent verde = entregado/instalado; c-alm dorado = almacén; c-ped azul = pedido; c-con morado = concesionario; c-mal rojo oscuro = llegó mal; c-pen gris = falta pedir). `rpFechasHTML`: Ingreso (`f_inicio`, o el día que se registró en la app), Llegada (`f_llegada` + recibido por) y Entrega (`f_entrega` + a quién). Los repuestos nuevos de la app guardan `f_inicio` = hoy. «¿A quién?» incluye la lista ARMADOR (JAIRO, GABRIEL, CHRISTIAN; pestaña Armadores en Configuración → Listas, `CAT_PERS`).
- Editar repuesto (v95): bloque «Fechas y entrega» en `rpFormHTML` (fecha de ingreso, llegada, recibido por, entregado a con `rpPersonas` en `#lRpPer`, fecha de entrega; no deja entrega después de hoy ni antes de la llegada). Vacías → la app pone hoy al cambiar el estado.
- Entregado / instalado (v96): en «Entregado al taller» la tarjeta trae la lista «¿A quién?» (`rpPersonas`) con «Guardar a quién»/«Cambiar» (acción `ASIGNAR`: pone `entregado_a`, y `f_entrega` = hoy si no tenía). En «Instalado», «↩ No está instalado» (acción `DESHACER`, vuelve a ENTREGADO sin perder a quién). Las tarjetas en paso 2 y 3 usan la fila completa para los botones (`.wip`).
- Lo tocado en la app no lo pisa el Excel (migración `repuestos_app_editado`): columna `repuestos.app_editado`; trigger `repuestos_marcar_app` la pone en true en todo update hecho con sesión (no durante `lenoir.importando`). `lenoir_importar` 3.8 ya no borra filas con `app_editado`. Ojo: si el Excel corre sus filas, una fila conservada puede entrar otra vez con otro N° de fila (revisar duplicados por placa+código tras cada carga).
- Repuestos sin orden (v91, migración `repuestos_sin_orden`): Almacén registra repuestos de una placa sin orden abierta (`S.rpSinOrd`, `rpSinOrdenO`, `placaFmt`; modelo desde `vehiculo_guardado`). Quedan con `orden_id` nulo y `fila` nula; en la lista salen con «SIN ORDEN · Falta abrir la orden» y en el cuadro con el aviso `.rpsinot`. El trigger `repuestos_unir_orden` en `ordenes` (insert o cambio de placa/estado, si la orden no está cerrada) les pone el `orden_id` solo.

## TV del taller y Trabajos por persona
- Rol PANTALLA (migración `rol_pantalla_tv`): no lee `ordenes` directo (tiene `valor` y `f_gilde`); usa `pantalla_tablero()` (security definer, solo carros en taller, sin montos ni F. Gilde). `es_produccion()` = es_editor o PANTALLA: puede leer prod_* y usar `prod_registrar` (cualquiera frente a la TV marca «Terminó» eligiendo su nombre). La app: body `.tvmode` sin menú, vista `tv` (`loadTV` cada 60 s, `tvView`).
- Vista `tv` con dos áreas (guardada en localStorage `lenoirTvArea`): «Tablero general» (buscador de placa grande; secciones ATRASADOS, TERMINAN HOY, TERMINAN MAÑANA, EN PROCESO, SIN FECHA; una fila por placa con planchador/horas, pintor/paños, etapa y fecha de trabajo = FIN TRAB. o, si falta, la SUGERIDA: `tvFecha`) y «Pintura» (avance del día por persona y carros por etapa con «Terminó ✓», filtro por pintor; usa `#mdProd`, que se mueve al body).
- Vista `tper` «Trabajos por persona» (solo roles con cfg: DEVELOPER, JEFE, ADMINISTRADOR): planchadores (horas) o pintores (paños); por persona, sus carros en el taller con fecha de trabajo y los entregados del mes (`tperView`).

## Mis trabajos: lo entregado (v93)
- `mis_trabajos()` devuelve también `f_sal` (salida del chofer o F. salida; migración `mis_trabajos_fecha_salida`). En Mis trabajos, bloque «Entregado (para tu pago)» (`#misEntK`): horas/paños entregados en la quincena actual (1–15 / 16–fin), la anterior y el mes, y carros entregados de la quincena; sin las líneas sin pago.

## Trabajadores: nombre en el taller y nombre completo
- En toda la app (trabajos, órdenes, Mis trabajos, liquidaciones, producción, TV) se usa el **nombre corto** del taller (EDGAR, RENSO, ELOY, CRISTIN, VICTOR S), igual que en el Excel. El 10/12 se unificaron los registros que tenían el nombre largo.
- `catalogos.nombre_completo` (migración `catalogos_nombre_completo`) guarda el nombre de RENIEC. `nomCompleto(corto)` lo devuelve; la OT impresa lo usa en «Trabajadores».
- Configuración → Listas: pestañas Planchadores / Pintores / Choferes (+ «Otras listas»). Agregar en 3 pasos: DNI → «Buscar en RENIEC» llena el nombre completo y sugiere el primer nombre como nombre en el taller → «Agregar». Cada persona: «+ Nombre completo» / «Cambiar nombre completo» y «Quitar» / «Volver a activar».

## Fecha de ingreso: abrir la orden NO es que el carro llegó
- La OT se abre antes por los repuestos; el carro puede llegar semanas después. `guardar_ot` ya no pone fecha de ingreso sola (migración `guardar_ot_fecha_ingreso_manual`): `f_ingreso` solo si la pone el asesor en la orden (Recepción y entrega → «Fecha de ingreso del vehículo» / «Llegó hoy», `otIngHTML`) o el chofer al registrar la LLEGADA. No se puede borrar si el chofer registró la llegada.
- En la app: `abiertas()` = órdenes abiertas (Repuestos); `activos()` = abiertas con `llegD` (Carros en taller, Ronda, TV, Dashboard, Reporte del día). `porLlegar()` → pestaña «Por llegar» en Llegadas y salidas, con botón «Llegó» (`marcarLlego`, registra LLEGADA en esa orden). Si la placa tiene una OT esperando que llegue, el formulario del chofer la usa por defecto (`movOpciones`).
- `porAbrir`: solo si ninguna OT es real (sin número o provisional); una OT real con etapa SIN INFO ya no sale en «FALTA ABRIR OT».
- IGV de la OT y del presupuesto como el ERP: por línea, redondeado y sumado (`preTot`).

## Ronda
- Una fila por placa (el carro es una unidad): sin N° de OT, trabajadores juntos, horas y paños sumados, la fecha más lejana; situación = la peor de sus OT. Ordenada en secciones: ATRASADOS, SE ENTREGAN HOY, EN PROCESO y FALTA ABRIR OT (`rondaAgrupar`, `RSEC`, `rSec(fila)`; `porAbrir`: OT provisional o sin OT y sin horas ni paños, o etapa SIN INFO; muestra «FALTA ABRIR OT» y botón «Abrir orden de trabajo»). Imprimir ronda y Reporte del día abren la ventana de imprimir.
- Cambiar desde la fila (v80): en ETAPA cada placa tiene las listas Etapa y Estado (`rSelHTML`, roles con `et`; estado solo con `est`). Cambia **todas las OT del carro a la vez** (`rondaCambiar`, historial «Desde la ronda»); si sus OT tienen etapas distintas muestra «Varias: …». Estados que sacan el carro de la ronda piden confirmación; ENTREGADO abre el cuadro **«Salida»** (v85, `salidaAbrir`/`salidaGuardar`, `#mdSal`, se mueve al body): calendario con Hoy/Ayer/día del chofer (no deja después de hoy), OT del carro marcadas; pasan a ENTREGADO con esa f_salida (historial «Salida del taller»). Botón «Salida» en cada placa de la Ronda (`.rsalbtn`) y en la cabecera de la ficha; elegir ENTREGADO en «Actualizar estado» de la ficha también abre el cuadro.
- Filtros rápidos (`#rQ` buscar placa/modelo/asesor/trabajador, `#rEt` etapa, `#rEs` estado, `#rPer` trabajador, `#rAs` asesor Gildemeister; «Limpiar filtros»). También filtran el PDF y el Excel de la ronda.
- Asesor Gildemeister siempre con nombre y apellido (15/12 se unificaron `ordenes.asesor_agp` y la lista `ASESOR GM`: MIGUEL CORO, CARLOS ROMERO, DAVID MONTERO, etc.; respaldo en `respaldo.asesor_agp_20261215b`). `ASESOR_ALIAS`/`asesorCanon` junta en el filtro las formas cortas que traiga el Excel.
- Columna SUGERIDA (`estEntrega`): f_ingreso + mediana de días según horas + paños×2 (`entrega_medianas()`, entregados del último año; `EST_DEF` de respaldo). Si ya pasó, se recalcula desde hoy según la etapa (60% / 35% / 15%). En rojo si es después de la F. Gilde. También en Orden de trabajo («Usar esta fecha»). No cambia la F. Gilde guardada.

## Fecha de ingreso
- Carros en taller y Ronda muestran la columna INGRESO (`fIngreso`; en la ronda, la más antigua de las OT del carro, `r[18]`) y ordenan del que entró primero al más nuevo (en la ronda, dentro de cada sección). También en el PDF y el Excel de la ronda.
- «+ Nueva orden»: si la placa tiene un ingreso del chofer sin OT o un registro del Excel por abrir (`porAbrir`: OT provisional y sin trabajo / SIN INFO), la orden se abre sobre ese registro (no se duplica).

## Módulo Producción y pintura
- Vista `prod` (menú Taller, roles editores y SUPERVISOR). Preparación → pintura → pulido con meta diaria en paños por persona.
- Tablas `prod_metas` (etapa, meta, minimo; PREPARACION 12/8, PINTURA 12/8 supuesto, PULIDO 15/8), `prod_personal` (nombre, etapa, activo) y `prod_avance` (orden_id, placa, ot, etapa, persona, panos, fecha, usuario). Solo lectura por RLS (es_editor).
- `prod_registrar(orden, etapa, persona, panos, obs, fecha, avanzar)`: guarda el avance y, si el carro está en esa etapa, lo pasa a la siguiente (ESPERA PINTURA / ESPERA PULIDO / CONTROL DE CALIDAD) con historial. Un carro con varias OT es una sola tarjeta: la primera OT lleva los paños y las demás se registran con 0 solo para avanzar (no se muestran ni suman).
- Orden de pasos (v92, migración `produccion_orden_pasos`): planchado → espera preparación → preparación → masillado → base (EN BASE) → lijado (etapa LIJADO, en config) → espera pintura → pintura → espera pulido → pulido → espera armado → armado → control de calidad. Columna Preparación = `PREP_PASOS` (ESPERA PREPARACION, PREPARACION, MASILLADO, EN BASE, LIJADO) con botón «Pasar a … ›» (`prPasoHTML`/`prPasar`, historial «Producción: siguiente paso»); «Terminó» de preparación → ESPERA PINTURA; pulido → ESPERA ARMADO.
- Asignación (v92, tabla `prod_asignacion` placa_n+etapa → persona, migración `prod_asignacion`): lista 👤 en cada carro (`prAsig`/`prAsigHTML`, `data-prasig`), la usan DEVELOPER/JEFE/ADMINISTRADOR/SUPERVISOR (`prod_asignar(orden, etapa, persona)`, historial tipo 'asignacion'). «Terminó» trae marcada a la persona asignada; `prod_registrar` borra la asignación cuando el carro avanza. Una asignación anterior al ingreso del carro no cuenta. En la TV (Pintura) se ve el asignado y los botones de persona incluyen preparadores y pulidores.
- `prod_borrar(id)` (no regresa la etapa), `prod_guardar_personal(id, nombre, etapa, activo)`, `prod_guardar_meta(etapa, meta, minimo)` (es_admin o SUPERVISOR). Botón «⚙ Personal y metas».

## Administración (pago a contratistas y facturación)
- Vista `liq` (menú «Administración», roles con `liq`: DEVELOPER, JEFE, ADMINISTRADOR). Pestañas `S.admTab`: «Pago a contratistas» (`liqView`/`liqCalc`) y «Facturación» (`facView`). Corte: mes + 1ra (1–15) / 2da (16–fin) / mes / otras fechas (`liqPer`).
- Pago: trabajos ENTREGADOS con salida en el corte (`salD`: salida del chofer o F. salida), producción × tarifa con IGV (tabla `tarifas` por grupo de sede `sede_grupo`: HYUNDAI 15/80.51, LA MOLINA 16.95/84.75; el total con IGV se redondea a entero si queda a ±0.015, p. ej. 100). Detracción = 12% si el monto pasa de S/ 700, redondeada (config `descLiq` y `detUmbral`). Ajustes: ADELANTO, DESCUENTO, SCTR restan; BONO/OTRO suman. `liquidaciones.detraccion` y `detalle` (base, igv, aj, lineas). Boleta PDF por contratista (`liqBoleta`, con nombre completo y `catalogos.ruc`). Exportar = hoja General (como el Excel de administración) + Detalle.
- Facturación: tabla `facturacion` (orden_id, n_factura, f_factura, monto, obs; solo es_admin). OT entregadas en el corte con PC, OT, aseguradora, valor sin IGV (Mano de obra de la app o `trabajos_montos.valor`), estado de cierre y factura. «Registrar factura» marca varias OT a la vez; «Quitar» la borra. «Pendientes de cortes anteriores» cuenta desde `cfg.facDesde` (2026-12-01). RECLAMO/INTERNO/INCIDENTE no se facturan.

- Cortes de pago reales: se pagan por avances (1–14 pagado el 15; 15–16 pagado el 17). Se cierran con «Otras fechas».

## Pendiente
- RUC de contratistas (Administración): confirmar el de VICTOR S (en el Excel de administración se repite con el de SANDOVAL) y pedir los de HANSEL, ERSON y ROLANDO si siguen trabajando (Configuración → Listas).
- Etapa 8 (avisos con la app cerrada).
- Decidir espacio de fotos (1 GB gratis en Supabase).
- Borrar Netlify y quitar su URL de Supabase Auth cuando todos usen el link de GitHub.
