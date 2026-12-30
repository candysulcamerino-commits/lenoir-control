// =============================================================
//  LENOIR · Sistema de Control de Vehículos (PWA) · versión 4
//  Datos: Supabase (PostgreSQL) en tiempo real
// =============================================================
(() => {
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const toast = m => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => t.style.display = 'none', 4000); };
const camel = k => k.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
const snake = k => k.replace(/[A-Z]/g, m => '_' + m.toLowerCase());
const fromRow = r => { const o = {}; for (const k in r) o[camel(k)] = r[k]; o._id = r.id; return o; };
// piezas sueltas: entra solo la pieza (no el vehículo); tipo_trabajo = 'PIEZA SUELTA'
const esPieza = o => /PIEZA/i.test((o && (o.tipoTrabajo || o.tipo_trabajo)) || '');
const pzTag = os => (Array.isArray(os) ? os : [os]).some(esPieza) ? '<span class="pztag" title="Entraron piezas sueltas, no el vehículo">PIEZAS SUELTAS</span>' : '';
const toRow = o => { const r = {}; for (const k in o) if (k !== '_id') r[snake(k)] = o[k]; return r; };

/* ---------- conexión ---------- */
const CFG = window.LENOIR_CONFIG || {};
const cfgOk = /^https:\/\//.test(CFG.url || '') && CFG.anonKey && !/^PEGA/.test(CFG.anonKey);
const sb = cfgOk && window.supabase ? window.supabase.createClient(CFG.url, CFG.anonKey) : null;
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function fetchAll(t, f, key) { let out = [], from = 0; for (;;) { let b = sb.from(t).select('*'); if (f) b = f(b); const d = await q(b.order(key || 'id').range(from, from + 999)); out = out.concat(d); if (d.length < 1000) break; from += 1000; } return out; }
const soft = p => p.catch(() => []); // tablas de la etapa 4: si aún no existen, la app sigue funcionando

/* ---------- catálogos ---------- */
const NIV = {roja:{c:'var(--rojo)',t:'Atrasado',r:6},naranja:{c:'var(--nara)',t:'Riesgo de retraso',r:5},paralizado:{c:'var(--para)',t:'Paralizado',r:4},amarilla:{c:'var(--amar)',t:'Próximo a vencer',r:3},revisar:{c:'var(--rev)',t:'Requiere revisión',r:2},verde:{c:'var(--verde)',t:'Dentro de fecha',r:1},entregado:{c:'var(--entr)',t:'Entregado',r:0}};
const ESTC = {'ENTREGADO':'#2e6b4f','EN PROCESO':'#b8701f','PENDIENTE':'#a32a2e','PARALIZADO':'#6e181c','AVANCE':'#1f4e79','RECHAZADO':'#8a6a3a','DEVOLUCION':'#7a6a2a','PERDIDA':'#7a6a2a','FUERA DE TALLER':'#555','EN COCHERA':'#555','SIN PC':'#555'};
const ESTADOS = ['EN PROCESO','AVANCE','PENDIENTE','PARALIZADO','EN COCHERA','SIN PC','ENTREGADO','RECHAZADO','PERDIDA','DEVOLUCION','FUERA DE TALLER'];
const CERR = ['ENTREGADO','RECHAZADO','PERDIDA','DEVOLUCION','FUERA DE TALLER'];
// ver: carga todo el taller · est/et: estado y etapa · asig/trab: horas, paños y trabajos · fecha: reprogramar · money: montos · liq: liquidaciones · cfg: configuración · erp: cargar y corregir el ERP
const ED = {ver:1,est:1,et:1,asig:1,reg:1,rep:1,mov:1,trab:1,repro:1,otpc:1,erp:1};
const ROLES = {DEVELOPER:Object.assign({fecha:1,cfg:1,money:1,liq:1,dev:1,sis:1}, ED), JEFE:Object.assign({fecha:1,cfg:1,money:1,liq:1,sis:1}, ED),
  ADMINISTRADOR:Object.assign({cfg:1,money:1,liq:1}, ED), ASESOR:Object.assign({fecha:1,money:1}, ED),
  'CONTROL DE CALIDAD':{ver:1,est:1,et:1,repro:1,fecha:1}, SUPERVISOR:{ver:1,et:1}, TRABAJADOR:{mis:1}, CHOFER:{chofer:1}, ALMACEN:{ver:1,rep:1}, PANTALLA:{tv:1}};
delete ROLES.ASESOR.rep;  // los repuestos los agrega y recibe almacén (y jefe, administrador, developer)
const ROL_LIST = ['PENDIENTE','DEVELOPER','JEFE','ADMINISTRADOR','ASESOR','CONTROL DE CALIDAD','SUPERVISOR','ALMACEN','PANTALLA','TRABAJADOR','CHOFER','INACTIVO'];
const VIEWS_ED = ['tablero','atencion','mov','ronda','prod','ot','pre','repuestos','meta','asig','tper','dashboard','historial','config'];
const viewsOf = r => viewsOf0(r).filter(v => v !== 'config' || !!(ROLES[r] || {}).sis);
const viewsOf0 = r => r === 'SUPERVISOR' ? ['tablero','atencion','ronda','prod'] : r === 'ALMACEN' ? ['repuestos'] : r === 'PANTALLA' ? ['tv'] : ROLES[r] && ROLES[r].ver ? VIEWS_ED.filter(v => ((v !== 'ot' && v !== 'pre') || ROLES[r].erp) && (v !== 'tper' || ROLES[r].cfg || r === 'ASESOR')).flatMap(v => v === 'dashboard' && ROLES[r].liq ? ['liq', v] : [v]) : r === 'TRABAJADOR' ? (S.esChofer ? ['mis','chofer','buscar'] : ['mis','buscar']) : r === 'CHOFER' ? ['chofer','buscar'] : [];
const TIPOS_T = ['ORIGINAL','AMPLIACION','INTERNO','RECLAMO','REPROCESO'];
const RESP_T = ['PLANCHADOR','PINTOR','MECANICO','OTRO'];
const DEF_ET = [
['POR ABRIR Y ASIG','inicio',9,1,'ADMINISTRACIÓN'],['SIN PC','inicio',9,2,'ADMINISTRACIÓN'],['POR PRESUPUESTAR','inicio',9,1,'ADMINISTRACIÓN'],['EN PRESUPUESTO','inicio',9,2,'ADMINISTRACIÓN'],['PRESUPUESTADO','inicio',9,2,'ADMINISTRACIÓN'],['ESPERA AMP','inicio',8,3,'ADMINISTRACIÓN'],['ESPERA CONFR','inicio',8,2,'ADMINISTRACIÓN'],['SIN INFO','inicio',9,1,'ADMINISTRACIÓN'],['POR INICIAR','inicio',9,1,'PLANCHADO'],['ESPERA DE RPTS','inicio',8,3,'ALMACÉN / REPUESTOS'],['TRABAJO PENDIENTE','inicio',7,2,'PLANCHADO'],['PLANCHADO','inicio',7,3,'PLANCHADO'],['ESPERA PREPARACION','inicio',6,1,'PINTURA'],
['PREPARACION','media',5,2,'PINTURA'],['MASILLADO','media',5,1,'PINTURA'],['EN BASE','media',5,1,'PINTURA'],['LIJADO','media',5,1,'PINTURA'],['ESPERA PINTURA','media',5,1,'PINTURA'],['PINTURA','media',4,1,'PINTURA'],['PINTADO','media',4,1,'PINTURA'],['ESPERA MECANICA','media',4,1,'MECÁNICA'],['ESP MECANICA','media',4,1,'MECÁNICA'],['MECANICA','media',4,2,'MECÁNICA'],['TERCERO','media',4,3,'TERCEROS'],['RE-PROCESO','media',3,2,'CONTROL DE CALIDAD'],
['ESPERA PULIDO','final',2,1,'PULIDO'],['PULIDO','final',2,1,'PULIDO'],['ESPERA ARMADO','final',2,1,'ARMADO'],['ARMADO','final',1,1,'ARMADO'],['ESPERA LAVADO','final',1,1,'PATIO'],['LAVADO','final',1,1,'PATIO'],['ESPERA CC','final',1,1,'CONTROL DE CALIDAD'],['CONTROL DE CALIDAD','final',1,1,'CONTROL DE CALIDAD'],['LISTO PARA ENTREGA','final',0,1,'PATIO'],['ESPERA RECOJO','final',0,2,'ASESOR'],
['ESPERA GRUA','detenida',null,1,'ADMINISTRACIÓN'],['RECLAMO','detenida',null,2,'ADMINISTRACIÓN'],['INCIDENTE TALLER','detenida',null,1,'ADMINISTRACIÓN'],['EN CARGO','detenida',null,2,'ADMINISTRACIÓN'],['CREDITEX','detenida',null,2,'ADMINISTRACIÓN'],['IMPORT','detenida',null,3,'ALMACÉN / REPUESTOS'],
['FINALIZADO','cerrada',null,null,'PATIO'],['SALIÓ DE TALLER','cerrada',null,null,'PATIO'],['SN CERRAR ORDEN','cerrada',null,null,'ADMINISTRACIÓN'],['DEVOLUCION','cerrada',null,null,'ADMINISTRACIÓN'],['PERDIDA','cerrada',null,null,'ADMINISTRACIÓN']
].map(a => ({n:a[0], g:a[1], resta:a[2], max:a[3], area:a[4]}));
const GR = {inicio:'Inicio', media:'Media', final:'Final', detenida:'Detenida', cerrada:'Cerrada'};
const REC = ['ENTREGADO','ENTREGADA','INSTALADO','DEVUELTO','EN ALMACÉN','EN ALMACEN','ALMACEN','PRESTADO','NO REQUIERE','NO APROBADO'];
// recorrido del repuesto: 0 por pedir · 1 pedido / en camino · 2 en almacén · 3 entregado al taller · 4 instalado (-1 = problema / cerrado sin instalar)
const RP_EST_INFO = {'POR PEDIR':['Falta pedir', 0], 'PENDIENTE':['Pendiente de pedir', 0], 'ESPERA CONFR':['Espera confirmación', 0],
  'PEDIDO':['Pedido al proveedor', 1], 'IMPORT':['Importación', 1], 'IMPORTACION':['Importación', 1], 'INST. CONCESION':['Lo instala el concesionario', 1],
  'ALMACEN':['En almacén', 2], 'EN ALMACEN':['En almacén', 2], 'EN ALMACÉN':['En almacén', 2],
  'ENTREGADO':['Entregado al taller', 3], 'ENTREGADA':['Entregado al taller', 3], 'INSTALADO':['Instalado', 4],
  'CAMBIAR':['Llegó mal · hay que cambiarlo', -1], 'DEVUELTO':['Devuelto', -1], 'PRESTADO':['Prestado', -1], 'NO REQUIERE':['No se necesita', -1], 'NO APROBADO':['No aprobado', -1]};
const rpInfo = e => RP_EST_INFO[e] || [e || 'Pendiente de pedir', 0];
const RP_PASOS = ['Pedir', 'Pedido', 'Almacén', 'Taller', 'Instalado'];
// color de cada repuesto según su estado: importación en rojo, almacén en dorado, entregado/instalado en verde, etc.
const rpCol = e => { e = String(e || '').toUpperCase();
  if (['IMPORT','IMPORTACION','IMPORTACIÓN'].includes(e)) return 'c-imp';
  if (['ENTREGADO','ENTREGADA','INSTALADO'].includes(e)) return 'c-ent';
  if (['ALMACEN','EN ALMACEN','EN ALMACÉN'].includes(e)) return 'c-alm';
  if (e === 'PEDIDO') return 'c-ped';
  if (e === 'INST. CONCESION') return 'c-con';
  if (e === 'CAMBIAR') return 'c-mal';
  if (['DEVUELTO','PRESTADO','NO REQUIERE','NO APROBADO'].includes(e)) return 'c-otr';
  return 'c-pen'; };
// fechas del repuesto: ingreso (cuando se pidió / registró), llegada al almacén y entrega al taller (a quién)
const rpFechasHTML = it => { const ing = it.fInicio || (it.fila == null && it.createdAt ? String(it.createdAt).slice(0, 10) : ''), f = [];
  f.push('<span><small>Ingreso</small>' + (ing ? fmt(ing) : '—') + '</span>');
  f.push('<span><small>Llegada</small>' + (it.fLlegada ? fmt(it.fLlegada) + (it.recibidoPor ? ' · ' + esc(it.recibidoPor) : '') : '—') + '</span>');
  f.push('<span><small>Entrega</small>' + (it.fEntrega || it.entregadoA ? (it.fEntrega ? fmt(it.fEntrega) : '') + (it.entregadoA ? ' · a <b>' + esc(it.entregadoA) + '</b>' : '') : '—') + '</span>');
  if (it.ubic) f.push('<span class="rpubi"><small>Ubicación</small><b>' + esc(it.ubic) + '</b></span>');
  return '<div class="rpfe">' + f.join('') + '</div>'; };

const S = {ord:new Map(), repRows:new Map(), rep:new Map(), hist:[], sol:[], cfg:{etapas:DEF_ET, sinAct:3, feriados:[]}, stats:null, perf:new Map(),
  trabRows:new Map(), trab:new Map(), montos:new Map(), movs:[], repro:[], cat:{}, catRows:[], conteo:[], mis:[], metas:[], sedeGrupo:[], tarifas:[], ajustes:[], liqs:[], rondas:[], rondaVer:null,
  me:null, myName:'', persona:'', role:'PENDIENTE', view:'tablero', atTab:'todos', sort:null, ficha:null, fichaHist:[], fichaFotos:null, openSec:new Set(),
  fDirty:false, movTipo:'LLEGADA', movFiles:[], started:false, loaded:false, channel:null};
const can = k => !!(ROLES[S.role] || {})[k];
const isEd = () => can('ver');
/* ---------- fechas y días hábiles (lunes a sábado, sin feriados) ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pd = s => { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const dOf = ts => ts ? (String(ts).length <= 10 ? String(ts) : ymd(new Date(ts))) : null;
const hoyS = () => ymd(new Date());
const fmt = s => { if (!s) return ''; const d = pd(s); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2); };
const fmtTs = s => { if (!s) return ''; const d = new Date(s); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const esHab = d => d.getDay() !== 0 && !(S.cfg.feriados || []).includes(ymd(d));
function hab(a, b) { const A = pd(a), B = pd(b); if (!A || !B) return null; if (B < A) return -hab(b, a); let n = 0; const d = new Date(A); while (d < B) { d.setDate(d.getDate() + 1); if (esHab(d)) n++; } return n; }
function sumHab(a, n) { const d = pd(a); let k = 0; while (k < n) { d.setDate(d.getDate() + 1); if (esHab(d)) k++; } return ymd(d); }
const sigHab = a => sumHab(a, 1);


/* ---------- motor de alertas ---------- */
// filtro de varias etapas en la Ronda: #rEt guarda las elegidas separadas por «|»
const rEtSel = () => String(($('#rEt') || {}).value || '').split('|').filter(Boolean);
function rEtRender(act) {
  const sel = rEtSel(), ord = (S.cfg.etapas || DEF_ET).map(x => x.n), cnt = {};
  (act || activos()).forEach(o => { if (o.etapa) cnt[o.etapa] = (cnt[o.etapa] || 0) + 1; });
  const L = [...new Set([...Object.keys(cnt), ...sel])].sort((a, b) => a.localeCompare(b, 'es'));  // orden alfabético (v114)
  const key = L.map(n => n + ':' + (cnt[n] || 0)).join('|');
  if (key !== S.rEtKey) { S.rEtKey = key; // solo se vuelve a dibujar si cambió algo (así no se cierra ni salta la lista al marcar)
    $('#rEtOpts').innerHTML = L.map(n => '<label><input type="checkbox" value="' + esc(n) + '"' + (sel.includes(n) ? ' checked' : '') + '><span>' + esc(n) + '</span><small>' + (cnt[n] || 0) + '</small></label>').join('') || '<div class="motivo">No hay carros en el taller.</div>'; }
  $('#rEtLbl').textContent = !sel.length ? 'Todas las etapas' : sel.length === 1 ? sel[0] : sel.length + ' etapas: ' + sel.join(', ');
  $('#rEtBox').classList.toggle('on', !!sel.length); $('#rEtBox').title = sel.join(', ');
}
const etCfg = n => (S.cfg.etapas || DEF_ET).find(e => e.n === n) || null;
const repsDe = o => S.rep.get(norm(o.placa)) || [];
function semRep(it, hoy) { if (REC.includes(it.estado)) return 'RECIBIDO'; if (!it.fEsperada) return ''; if (it.fEsperada === hoy) return 'HOY SE RECIBE'; return it.fEsperada > hoy ? 'EN FECHA' : 'ATRASADO'; }
function evalO(o, hoy) {
  hoy = hoy || hoyS();
  const ec = etCfg(o.etapa), r = {nivel:'verde', mot:[], dias:null, resta:ec?.resta ?? null, area:ec?.area || 'SUPERVISIÓN', grupo:ec?.g || '', flags:{}};
  if (CERR.includes(o.estado)) { r.nivel = 'entregado'; return r; }
  const up = x => { if (NIV[x].r > NIV[r.nivel].r) r.nivel = x; };
  if (o.fGilde) r.dias = hab(hoy, o.fGilde);
  if (o.estado === 'PARALIZADO') { up('paralizado'); r.mot.push('Vehículo paralizado'); r.flags.para = 1; }
  if (!o.fGilde) { up('revisar'); r.mot.push('Sin fecha de entrega (F. GILDE): no se puede calcular el riesgo'); r.flags.sinF = 1; }
  else if (r.dias < 0) { up('roja'); r.mot.push('Venció hace ' + (-r.dias) + ' día(s) hábil(es)'); r.flags.atr = 1; }
  else if (r.dias === 0) { up('amarilla'); r.mot.push('Debe entregarse hoy'); r.flags.hoy = 1; }
  else if (r.dias === 1) { up('amarilla'); r.mot.push('Debe entregarse el siguiente día hábil'); r.flags.man = 1; }
  if (o.fGilde && r.dias >= 0 && r.resta != null && r.resta > r.dias) { up('naranja'); r.mot.push('En ' + o.etapa + ' normalmente faltan ' + r.resta + ' días hábiles y quedan ' + r.dias); r.flags.etapa = 1; }
  if (ec && ec.g === 'detenida') { up('naranja'); r.mot.push('Etapa detenida: ' + o.etapa); r.flags.det = 1; }
  if (!ec && o.etapa) r.mot.push('Etapa sin tiempo configurado: ' + o.etapa);
  const de = o.etapaDesde ? hab(dOf(o.etapaDesde), hoy) : null; r.enEtapa = de;
  if (ec && ec.max != null && de != null && de > ec.max) { up(o.fGilde ? 'naranja' : 'revisar'); r.mot.push('Lleva ' + de + ' días hábiles en ' + o.etapa + ' (estimado máx. ' + ec.max + ')'); r.flags.cuello = 1; }
  const ua = o.ultimaAct ? hab(dOf(o.ultimaAct), hoy) : null; r.sinAct = ua;
  if (ua != null && ua >= (+S.cfg.sinAct || 3)) { up(o.fGilde ? 'naranja' : 'revisar'); r.mot.push('Sin actualizaciones hace ' + ua + ' días hábiles'); r.flags.sinAv = 1; }
  const pend = repsDe(o).filter(i => !REC.includes(i.estado));
  if (pend.length) { r.flags.rep = pend.length;
    const crit = pend.filter(i => semRep(i, hoy) === 'ATRASADO' || (o.fGilde && i.fEsperada && i.fEsperada >= o.fGilde));
    if (crit.length) { up(o.fGilde ? 'naranja' : 'revisar'); r.mot.push(crit.length + ' repuesto(s) pendiente(s) que llegan tarde: ' + crit.slice(0, 2).map(i => i.descr).join(', ')); }
    else r.mot.push(pend.length + ' repuesto(s) pendiente(s)'); }
  if (o.etapa === 'ESPERA DE RPTS') r.flags.rep = r.flags.rep || 1;
  if (/TERCERO/.test(o.etapa || '')) r.flags.ter = 1;
  if (o.fTerm && o.fTerm < hoy && ec && ['inicio', 'media'].includes(ec.g)) { up(o.fGilde ? 'naranja' : 'revisar'); r.mot.push('Ya pasó la fecha de fin de trabajos (' + fmt(o.fTerm) + ') y sigue en ' + o.etapa); r.flags.term = 1; }
  if (!o.ot) { r.mot.push('Sin OT: falta abrir la orden en el ERP'); r.flags.prov = 1; }
  else if (o.otProvisional) { r.mot.push('OT provisional ' + o.ot + ': falta la OT definitiva'); r.flags.prov = 1; }
  if (o.pcPendiente) { r.mot.push('PC pendiente: falta el pedido de compra'); r.flags.prov = 1; }
  if (o.salidaTs) { r.mot.push('El chofer registró su salida (' + fmtTs(o.salidaTs) + '), pero la orden sigue abierta'); r.flags.sal = 1; }
  if (r.resta != null) r.proy = sumHab(hoy, r.resta);
  r.prio = NIV[r.nivel].r * 1000 + (r.dias != null ? Math.max(0, 60 - Math.min(60, r.dias + 30)) : 0) * 5 + r.mot.length;
  return r;
}
function sitEntrega(o, e, hoy) { // igual que la Hoja 787
  if (CERR.includes(o.estado)) return o.estado;
  if (o.estado === 'PARALIZADO') return 'PARALIZADO';
  if (!o.fGilde) return o.estado || 'SIN FECHA';
  return o.fGilde < hoy ? 'ATRASADO' : o.fGilde === hoy ? 'HOY SE ENTREGA' : 'EN FECHA';
}

/* ---------- conteo por carro (placa) ---------- */
const llegD = o => o.llegadaTs ? dOf(o.llegadaTs) : o.fIngreso;
const salD = o => o.salidaTs ? dOf(o.salidaTs) : o.fSalida;
const placasDe = arr => new Set(arr.map(o => norm(o.placa)));
function enTaller(d) { const r = []; for (const o of S.ord.values()) { const l = llegD(o), s = salD(o); if (l && l <= d && ((!s && !CERR.includes(o.estado)) || (s && s > d))) r.push(o); } return r; }
function carrosDia(d) { const all = [...S.ord.values()], dentro = enTaller(d), ll = all.filter(o => llegD(o) === d), sa = all.filter(o => salD(o) === d);
  const m = new Map(); dentro.forEach(o => { const k = norm(o.placa); m.set(k, (m.get(k) || 0) + 1); });
  return {dentro, en:m.size, ot:dentro.length, multi:[...m.values()].filter(n => n > 1).length, ll, sa, nll:placasDe(ll).size, nsa:placasDe(sa).size}; }
function carrosStrip(el) {
  const h = hoyS(), c = carrosDia(h), mes = h.slice(0, 7), all = [...S.ord.values()];
  const llM = placasDe(all.filter(o => (llegD(o) || '').startsWith(mes))).size, saM = placasDe(all.filter(o => (salD(o) || '').startsWith(mes))).size;
  $(el).innerHTML = [['Carros en el taller', c.en, c.ot + ' OT abiertas'], ['Llegaron hoy', c.nll, 'carros'], ['Salieron hoy', c.nsa, 'carros'], ['Llegaron este mes', llM, 'salieron ' + saM], ['Con más de una OT', c.multi, 'carros']]
    .map(x => '<div data-go="mov"><b>' + x[1] + '</b><span>' + x[0] + '</span><small>' + esc(x[2]) + '</small></div>').join('');
}

/* ---------- helpers de UI ---------- */
const alHTML = e => '<span class="al' + (e.flags && (e.flags.atr || e.flags.hoy) ? ' blink' : '') + '"><i style="background:' + NIV[e.nivel].c + '"></i>' + NIV[e.nivel].t + '</span>';
const estHTML = s => s ? '<span class="pill" style="background:' + (ESTC[s] || '#333') + '">' + esc(s) + '</span>' : '';
const diasTxt = e => e.dias == null ? '—' : e.dias < 0 ? (-e.dias) + ' atraso' : e.dias === 0 ? 'hoy' : e.dias + ' d';
const otTxt = o => (o.ot ? esc(o.ot) : '<span class="motivo">sin OT · por abrir</span>') + (o.otProvisional ? '<span class="tag w">PROV</span>' : '') + (o.pcPendiente ? '<span class="tag w">PC</span>' : '');
const opts = (arr, sel, first) => (first != null ? '<option value="">' + esc(first) + '</option>' : '') + arr.map(v => '<option' + (v === sel ? ' selected' : '') + '>' + esc(v) + '</option>').join('');
const uniq = k => [...new Set([...S.ord.values()].map(o => o[k]).filter(Boolean))].sort();
// una orden abierta NO es un carro en el taller: se abre antes por los repuestos. Está en el taller desde que llega (chofer o «Llegó») o si vino del Excel con F. INGRESO.
const abiertas = () => [...S.ord.values()].filter(o => !CERR.includes(o.estado));
const activos = () => abiertas().filter(o => !!llegD(o));
const porLlegar = () => abiertas().filter(o => !llegD(o));
const count = (arr, f) => { const m = new Map(); arr.forEach(x => { const k = f(x) || '(vacío)'; m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
const userName = id => id ? ((S.perf.get(id) || {}).nombre || 'Usuario') : 'Excel';
const num = v => v == null || v === '' ? '' : Math.round(+v * 100) / 100;
const soles = v => v == null || v === '' ? '' : 'S/ ' + (+v).toLocaleString('es-PE', {minimumFractionDigits:2, maximumFractionDigits:2});
const catL = l => (S.cat[l] || []).slice();
const personas = () => [...new Set([...uniq('planchador'), ...uniq('pintor'), ...catL('PLANCHADOR'), ...catL('PINTOR'), ...catL('CHOFER')])].sort();
function hbars(el, rows, color) { const mx = Math.max(1, ...rows.map(r => r[1] + (r[3] || 0))); $(el).innerHTML = rows.length ? rows.map(r => '<div class="hb"><span>' + esc(r[0]) + '</span><span class="t"><i style="width:' + (r[1] / mx * 100) + '%;background:' + (r[2] || color || 'var(--cel)') + '"></i>' + (r[3] ? '<i style="width:' + (r[3] / mx * 100) + '%;background:var(--nara)"></i>' : '') + '</span><span class="v">' + esc(r[4] ?? r[1]) + '</span></div>').join('') : '<div class="motivo">Sin datos todavía.</div>'; }
const NIV_TXT = {verde:'Va a tiempo según su etapa y su F. GILDE.', amarilla:'Se entrega hoy o el siguiente día hábil.', naranja:'Puede atrasarse: su etapa necesita más días de los que quedan, está detenido o sin avances.', roja:'Ya pasó su F. GILDE y sigue en el taller.', paralizado:'Marcado como PARALIZADO.', revisar:'Falta un dato para calcular (por ejemplo la F. GILDE).', entregado:'Ya salió del taller.'};
function renderLegend(el) { if (el === '#legend') { $(el).innerHTML = Object.keys(NIV_TXT).map(k => '<div><i style="background:' + NIV[k].c + '"></i><span><b>' + NIV[k].t + ':</b> ' + NIV_TXT[k] + '</span></div>').join(''); return; } $(el).innerHTML = ['verde','amarilla','naranja','roja','paralizado','revisar','entregado'].map(k => '<span><i style="background:' + NIV[k].c + '"></i>' + NIV[k].t + '</span>').join(''); }
const kpisHTML = arr => arr.map(k => '<div class="kpi"' + (k[3] != null ? ' data-al="' + k[3] + '"' : '') + ' style="--k:' + k[2] + '"><b>' + k[1] + '</b><span>' + k[0] + '</span></div>').join('');

/* ---------- tablero ---------- */
function fillFilters() {
  const set = (id, arr, first) => { const v = $(id).value; $(id).innerHTML = opts(arr, v, first); };
  set('#fSede', uniq('sede'), 'Todas las sedes'); set('#fCia', uniq('cia'), 'Todas las aseguradoras'); set('#fEtapa', uniq('etapa'), 'Todas las etapas'); set('#fEstado', uniq('estado'), 'Todos los estados');
  const v = $('#fAl').value; $('#fAl').innerHTML = '<option value="">Todas las alertas</option>' + Object.keys(NIV).map(k => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + NIV[k].t + '</option>').join('');
  const rs = $('#rSede').value; $('#rSede').innerHTML = opts(uniq('sede'), rs, 'Todas las sedes');
  if ($('#rEt')) { const a = $('#rEt').value, b = $('#rEs').value, c = $('#rPer').value, d = $('#rAs').value, mk = $('#rMa') ? $('#rMa').value : ''; const act = activos();
    if ($('#rMa')) $('#rMa').innerHTML = opts([...new Set(act.map(o => String(o.marca || '').trim().toUpperCase()).filter(Boolean))].sort(), mk, 'Todas las marcas');
    $('#rAs').innerHTML = opts([...new Set(act.map(o => asesorCanon(o.asesorAgp)).filter(Boolean))].sort(), d, 'Todos los asesores Gilde');
    rEtRender(act); $('#rEs').innerHTML = opts([...new Set(act.map(o => o.estado).filter(Boolean))].sort(), b, 'Todos los estados');
    $('#rPer').innerHTML = opts([...new Set(act.flatMap(o => [o.planchador, o.pintor]).filter(x => x && x !== 'S/P'))].sort(), c, 'Todos los trabajadores'); }
}
const sortVal = (x, k) => k === 'dias' ? x.e.dias : k === 'prio' ? x.e.prio : x.o[k];
function cmp(a, b, k, dir) { const A = sortVal(a, k), B = sortVal(b, k); const na = A == null || A === '', nb = B == null || B === '';
  if (na || nb) return na === nb ? 0 : na ? 1 : -1; return (typeof A === 'number' && typeof B === 'number' ? A - B : String(A).localeCompare(String(B), 'es', {numeric:true})) * dir; }
const TB_COLS = () => [['placa','PLACA'],['ot','OT'],['fIngreso','INGRESO'],['etapa','ETAPA Y ESTADO']].concat($('#fCols').checked ? [['sede','SEDE'],['cia','ASEGURADORA'],['planchador','PLANCHADOR'],['pintor','PINTOR']] : [], [['fGilde','ENTREGA'],['dias','DÍAS'],['prio','ALERTA']]);
function tbHead() {
  $('#tbHead').innerHTML = '<tr><th class="bar"></th>' + TB_COLS().map(([k, t]) => { const on = S.sort && S.sort.k === k;
    return '<th data-s="' + k + '" tabindex="0" aria-sort="' + (on ? (S.sort.d > 0 ? 'ascending' : 'descending') : 'none') + '">' + t + (on ? '<span class="ar">' + (S.sort.d > 0 ? '▲' : '▼') + '</span>' : '') + '</th>'; }).join('') + '</tr>';
}
function tbRow(o, e, g) {
  const x = $('#fCols').checked, mo = [o.modelo, o.color].filter(Boolean).join(' · ');
  return '<tr class="row" data-id="' + esc(o._id) + '"><td class="bar" style="background:' + NIV[e.nivel].c + '"></td>' +
    '<td class="c-pl"><b>' + esc(o.placa) + '</b>' + (g && g.n > 1 ? '<span class="tag">' + g.n + ' OT</span>' : '') + pzTag(o) + '<div class="sm">' + esc(mo || '—') + '</div></td>' +
    '<td class="c-ot nw">' + (g && g.n > 1 ? g.ots : otTxt(o)) + '</td>' +
    '<td class="nw c-fi">' + (fmt(g ? g.fi : o.fIngreso) || '<span class="motivo">—</span>') + '</td>' +
    '<td class="c-et"><span>' + esc(g ? g.et : (o.etapa || '—')) + '</span><div class="sm">' + estHTML(o.estado) + '</div></td>' +
    (x ? '<td class="c-x">' + esc(o.sede) + '</td><td class="c-x">' + esc(o.cia) + '</td><td class="c-x">' + esc(g ? g.pl : o.planchador) + '</td><td class="c-x">' + esc(g ? g.pt : o.pintor) + '</td>' : '') +
    '<td class="nw c-fg">' + (fmt(o.fGilde) || '<span class="motivo">sin fecha</span>') + '</td><td class="n c-di">' + diasTxt(e) + '</td>' +
    '<td class="c-al">' + alHTML(e) + (e.mot.length ? '<div class="sm">' + esc(e.mot[0]) + (e.mot.length > 1 ? ' <b>+' + (e.mot.length - 1) + '</b>' : '') + '</div>' : '') + '</td></tr>';
}
const FILTROS = [['fSede', 'Sede'], ['fCia', 'Aseguradora'], ['fEtapa', 'Etapa'], ['fEstado', 'Estado'], ['fAl', 'Alerta'], ['fD1', 'Desde'], ['fD2', 'Hasta'], ['fEnt', 'Con entregados'], ['fCols', 'Más columnas']];
function filtroChips() {
  const act = FILTROS.filter(([id]) => { const el = $('#' + id); return el.type === 'checkbox' ? el.checked : !!el.value; });
  $('#fChips').innerHTML = act.map(([id, l]) => { const el = $('#' + id), v = el.type === 'checkbox' ? '' : (el.type === 'date' ? fmt(el.value) : id === 'fAl' ? NIV[el.value].t : el.value);
    return '<span class="fchip">' + esc(l) + (v ? ': ' + esc(v) : '') + '<button type="button" data-clr="' + id + '" aria-label="Quitar filtro ' + esc(l) + '">×</button></span>'; }).join('') + (act.length > 1 ? '<button class="btn s" type="button" id="bClr2">Quitar todos</button>' : '');
  const n = act.filter(([id]) => id !== 'fCols').length; $('#fCnt').textContent = n; $('#fCnt').classList.toggle('hide', !n);
}
function limpiarFiltros() { FILTROS.forEach(([id]) => { const el = $('#' + id); if (el.type === 'checkbox') el.checked = false; else el.value = ''; }); tablero(); }
function tablero() {
  $('#bErp').classList.toggle('hide', !can('erp'));
  const hoy = hoyS(), qn = norm($('#fQ').value), qs = $('#fQ').value.trim().toUpperCase();
  const all = [...S.ord.values()].filter(o => CERR.includes(o.estado) || llegD(o)).map(o => ({o, e:evalO(o, hoy)}));
  const act = all.filter(x => x.e.nivel !== 'entregado');
  const c = k => act.filter(x => x.e.nivel === k).length;
  const cd = carrosDia(hoy), fa = $('#fAl').value;
  carrosStrip('#tbCarros');
  $('#tbKpis').innerHTML = kpisHTML([['OT abiertas',act.length,'var(--cel)',''],['Atrasados',c('roja'),'var(--rojo)','roja'],['En riesgo',c('naranja'),'var(--nara)','naranja'],['Próximos a vencer',c('amarilla'),'var(--amar)','amarilla'],['Paralizados',c('paralizado'),'var(--para)','paralizado'],['Requieren revisión',c('revisar'),'var(--rev)','revisar'],['Dentro de fecha',c('verde'),'var(--verde)','verde']]);
  $('#tbHero').innerHTML = '<div class="tot"><b>' + cd.en + '</b><span>carros en el taller · ' + act.length + ' OT</span></div><div class="chipsal" role="group" aria-label="Filtrar por alerta">' +
    [['roja','Atrasados'],['naranja','En riesgo'],['amarilla','Próximos'],['paralizado','Paralizados'],['revisar','Revisar'],['verde','En fecha']].map(([k, t]) => { const n = c(k);
      return '<button type="button" class="chipal' + (fa === k ? ' on' : '') + (n ? '' : ' zero') + '" data-alf="' + k + '" aria-pressed="' + (fa === k) + '"><i style="background:' + NIV[k].c + '"></i>' + t + ' <b>' + n + '</b></button>'; }).join('') + '</div>';
  filtroChips(); tbHead();
  const f = {s:$('#fSede').value, c:$('#fCia').value, et:$('#fEtapa').value, es:$('#fEstado').value, al:fa, d1:$('#fD1').value, d2:$('#fD2').value, ent:$('#fEnt').checked, grp:$('#fGrp').checked};
  const L = all.filter(({o, e}) => (f.ent || e.nivel !== 'entregado') && (!qn || norm(o.placa).includes(qn) || norm(o.ot).includes(qn) || (o.modelo || '').toUpperCase().includes(qs)) && (!f.s || o.sede === f.s) && (!f.c || o.cia === f.c) && (!f.et || o.etapa === f.et) && (!f.es || o.estado === f.es) && (!f.al || e.nivel === f.al) && (!f.d1 || (o.fGilde && o.fGilde >= f.d1)) && (!f.d2 || (o.fGilde && o.fGilde <= f.d2)));
  if (S.sort) L.sort((a, b) => cmp(a, b, S.sort.k, S.sort.d) || b.e.prio - a.e.prio);
  else L.sort((a, b) => String(a.o.fIngreso || '9').localeCompare(String(b.o.fIngreso || '9')) || b.e.prio - a.e.prio);  // del que entró primero al más nuevo
  S.tbList = L;
  const MAX = 300; let html, n;
  if (f.grp) {
    const G = new Map(); L.forEach(x => { const k = norm(x.o.placa); if (!G.has(k)) G.set(k, []); G.get(k).push(x); });
    const u = (arr, k) => [...new Set(arr.map(x => x.o[k]).filter(Boolean))].join(', ');
    const gs = [...G.values()]; n = gs.length;
    html = gs.slice(0, MAX).map(arr => { const x = arr[0]; return tbRow(x.o, x.e, {n:arr.length, ots:arr.map(y => otTxt(y.o)).join('<br>'), pl:u(arr, 'planchador'), pt:u(arr, 'pintor'), et:u(arr, 'etapa'), fi:arr.map(y => y.o.fIngreso).filter(Boolean).sort()[0] || ''}); }).join('');
    $('#tbSub').textContent = n + ' carros (' + L.length + ' OT) · en vivo · hoy ' + fmt(hoy);
  } else {
    n = L.length; html = L.slice(0, MAX).map(({o, e}) => tbRow(o, e)).join('');
    $('#tbSub').textContent = L.length + ' OT' + (L.length !== act.length || f.ent ? ' de ' + (f.ent ? all.length : act.length) : ' abiertas') + ' · en vivo · hoy ' + fmt(hoy);
  }
  $('#tbBody').innerHTML = html || '<tr><td colspan="13"><div class="empty">' + (S.ord.size ? 'Ningún vehículo coincide. <button class="btn s" type="button" id="bClr3">Quitar filtros</button>' : 'Todavía no hay vehículos registrados.') + '</div></td></tr>';
  $('#tbMore').textContent = n > MAX ? 'Se muestran los primeros ' + MAX + ' de ' + n + '. Usa la búsqueda o los filtros para encontrar el resto.' : '';
  $('#bVer').textContent = 'Ver ' + n + ' resultado' + (n === 1 ? '' : 's');
}

/* ---------- atención ---------- */
const AT_TABS = [['todos','Todos'],['hoy','Salen hoy'],['man','Salen mañana'],['prox','Próximos a vencer'],['atr','Atrasados'],['etapa','Etapa compromete la fecha'],['para','Paralizados'],['rep','Esperan repuestos'],['ter','Esperan terceros'],['sinAv','Sin avances'],['cuello','Estancados en etapa'],['sinF','Sin F. GILDE'],['prov','OT / PC pendiente'],['sal','Salieron sin cerrar']];
const AT_COL = {todos:'var(--cel)', hoy:'var(--amar)', man:'var(--amar)', prox:'var(--amar)', atr:'var(--rojo)', etapa:'var(--nara)', para:'var(--para)', rep:'var(--cel)', ter:'var(--cel)', sinAv:'var(--rev)', cuello:'var(--nara)', sinF:'var(--rev)', prov:'var(--nara)', sal:'var(--rev)'};
const AT_MAIN = ['atr','hoy','man','etapa','para','rep'];
function atencion() {
  const hoy = hoyS(), qn = norm($('#atQ').value), qs = $('#atQ').value.trim().toUpperCase();
  const L = activos().map(o => ({o, e:evalO(o, hoy)})).filter(x => ['roja','naranja','amarilla','paralizado','revisar'].includes(x.e.nivel) || x.e.flags.rep || x.e.flags.ter || x.e.flags.prov || x.e.flags.sal);
  L.sort((a, b) => b.e.prio - a.e.prio);
  const fl = (x, t) => t === 'todos' || (t === 'prox' ? x.e.nivel === 'amarilla' : !!x.e.flags[t]);
  const nT = t => L.filter(x => fl(x, t)).length, crit = L.filter(x => ['roja','naranja','paralizado'].includes(x.e.nivel)).length;
  $('#cntAt').textContent = crit; document.querySelectorAll('.atN').forEach(x => x.textContent = crit);
  const lab = Object.fromEntries(AT_TABS);
  $('#atHero').innerHTML = '<div class="tot"><b>' + L.length + '</b><span>OT requieren atención · ' + crit + ' críticas</span></div><div class="chipsal" role="group" aria-label="Filtrar por motivo">' +
    AT_MAIN.map(k => { const n = nT(k); return '<button type="button" class="chipal' + (S.atTab === k ? ' on' : '') + (n ? '' : ' zero') + '" data-att="' + k + '" aria-pressed="' + (S.atTab === k) + '"><i style="background:' + AT_COL[k] + '"></i>' + lab[k] + ' <b>' + n + '</b></button>'; }).join('') + '</div>';
  $('#atTabs').innerHTML = AT_TABS.map(([k, t]) => { const n = nT(k); return '<button type="button" data-att="' + k + '" class="' + (S.atTab === k ? 'on' : '') + (n ? '' : ' zero') + '"><i style="background:' + AT_COL[k] + '"></i><span>' + t + '</span><b>' + n + '</b></button>'; }).join('');
  $('#atChips').innerHTML = S.atTab !== 'todos' ? '<span class="fchip">Motivo: ' + esc(lab[S.atTab]) + '<button type="button" data-att="todos" aria-label="Quitar filtro de motivo">×</button></span>' : '';
  const n = S.atTab !== 'todos' ? 1 : 0; $('#bAtMas').innerHTML = 'Todos los motivos' + (n ? ' <span class="cnt blue">1</span>' : '');
  const R = L.filter(x => fl(x, S.atTab) && (!qn || norm(x.o.placa).includes(qn) || norm(x.o.ot).includes(qn) || (x.o.modelo || '').toUpperCase().includes(qs)));
  $('#atSub').textContent = (S.atTab === 'todos' ? 'Todas' : lab[S.atTab]) + ' · ' + R.length + ' OT · primero lo que ya venció o está en riesgo real.';
  $('#atBody').innerHTML = R.length ? R.slice(0, 300).map(({o, e}) => { const mo = [o.modelo, o.color].filter(Boolean).join(' · ');
    return '<tr class="row" data-id="' + esc(o._id) + '"><td class="bar" style="background:' + NIV[e.nivel].c + '"></td>' +
      '<td class="c-pl"><b>' + esc(o.placa) + '</b><div class="sm">' + esc(mo || '—') + '</div></td><td class="c-ot nw">' + otTxt(o) + '</td>' +
      '<td class="c-et"><span>' + esc(e.mot[0] || o.etapa || '') + '</span>' + (e.mot.length > 1 ? ' <b class="sm">+' + (e.mot.length - 1) + '</b>' : '') + '<div class="sm">Responsable: <b>' + esc(e.area) + '</b> · ' + esc(o.etapa || '') + '</div></td>' +
      '<td class="nw c-fg">' + (fmt(o.fGilde) || '<span class="motivo">sin fecha</span>') + '</td><td class="n c-di">' + diasTxt(e) + '</td><td class="c-al">' + alHTML(e) + '</td></tr>'; }).join('')
    : '<tr><td colspan="7"><div class="empty">' + (L.length ? 'Ningún carro con ese motivo o búsqueda. <button class="btn s" type="button" data-att="todos">Ver todos</button>' : 'Nada pendiente. ¡Todo en orden!') + '</div></td></tr>';
  const sol = S.sol.filter(s => s.estado === 'PENDIENTE');
  $('#solic').innerHTML = sol.length ? '<div class="note fx" style="margin-top:0"><span class="sp"><b>' + sol.length + ' solicitud(es) de cambio de fecha</b> ' + (can('fecha') ? 'esperan tu aprobación.' : 'esperan aprobación de administración.') + '</span><button class="btn s p" type="button" id="bSol">Ver solicitudes</button></div>' : '';
  $('#solList').innerHTML = sol.length ? sol.map(s => '<div class="solrow"><span class="sp"><b>' + esc(s.placa) + '</b> OT ' + esc(s.ot) + ' · ' + (s.campo === 'f_gilde' ? 'F. GILDE' : 'Fin de trabajos') + ': ' + fmt(s.ant) + ' → <b>' + fmt(s.nuevo) + '</b><br><span class="motivo">' + esc(s.motivo) + ' · pedido por ' + esc(userName(s.uid)) + '</span></span>' + (can('fecha') ? '<button class="btn p s" data-apr="' + esc(s._id) + '">Aprobar</button><button class="btn s" data-rec="' + esc(s._id) + '">Rechazar</button>' : '') + '</div>').join('') : '<div class="motivo">No hay solicitudes pendientes.</div>';
  if (!sol.length) $('#mdSol').classList.remove('on');
}

/* ---------- ronda ---------- */
// asesor Gildemeister con nombre y apellido (el Excel a veces trae «M CORO», «M. CORO» o solo el nombre)
const ASESOR_ALIAS = {'M CORO':'MIGUEL CORO','M. CORO':'MIGUEL CORO','C ROMERO':'CARLOS ROMERO','C. ROMERO':'CARLOS ROMERO','D MONTERO':'DAVID MONTERO','D. MONTERO':'DAVID MONTERO','CATPO':'CHRISTIAN CATPO','DIEGO':'DIEGO CHACON','QUITO':'EDMUNDO QUITO','E. QUITO':'EDMUNDO QUITO','EDAR':'EDAR NAIRA','JANN':'JANN PIERRE','MARINO':'MARINO RODRIGUEZ','SAMUEL':'SAMUEL ESPINOZA','AYLLIN':'AILLYN'};
// asesores Gildemeister con nombre y apellido: los mismos del filtro de la Ronda (v115)
const asesoresGilde = () => [...new Set(activos().map(o => asesorCanon(o.asesorAgp)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
const asesorCanon = v => { const k = String(v || '').trim().toUpperCase().replace(/\s+/g, ' '); return ASESOR_ALIAS[k] || k; };
function rondaList() {
  const dia = $('#rDia').value || hoyS(), t = $('#rTipo').value, sd = $('#rSede').value, ff = $('#rFecha').value;
  let L = activos().map(o => ({o, e:evalO(o, dia)}));
  if (sd) L = L.filter(x => x.o.sede === sd);
  if (ff) L = L.filter(x => x.o.fGilde === ff);
  // filtros rápidos de la ronda: buscar (placa, modelo, asesor, trabajador), etapa, estado y trabajador
  const rq = norm(($('#rQ') || {}).value || ''), ret = ($('#rEt') || {}).value || '', res = ($('#rEs') || {}).value || '', rpe = ($('#rPer') || {}).value || '', ras = ($('#rAs') || {}).value || '', rma = ($('#rMa') || {}).value || '';
  if (rma) L = L.filter(x => String(x.o.marca || '').trim().toUpperCase() === rma);
  if (rq) L = L.filter(x => [x.o.placa, x.o.modelo, x.o.color, x.o.asesorAgp, x.o.asesorLenoir, x.o.planchador, x.o.pintor, x.o.sede, x.o.ot].some(v => norm(v).includes(rq)));
  if (ret) { const es = ret.split('|'); L = L.filter(x => es.includes(x.o.etapa)); }
  if (res) L = L.filter(x => x.o.estado === res);
  if (rpe) L = L.filter(x => x.o.planchador === rpe || x.o.pintor === rpe);
  if (ras) L = L.filter(x => asesorCanon(x.o.asesorAgp) === ras);
  if (t === 'atrasados') L = L.filter(x => x.e.nivel === 'roja');
  if (t === 'atencion') L = L.filter(x => ['roja','naranja','paralizado','amarilla'].includes(x.e.nivel));
  L.sort((a, b) => String(a.o.sede).localeCompare(String(b.o.sede)) || String(a.o.fGilde || '9').localeCompare(String(b.o.fGilde || '9')));
  return {dia, L};
}
const SIT_COL = {'ATRASADO':'var(--rojo)', 'HOY SE ENTREGA':'var(--nara)', 'EN FECHA':'var(--verde)', 'PARALIZADO':'var(--para)'};
// una fila por placa: si la placa tiene varias OT, sus datos van uno debajo del otro (separados por salto de línea)
/* ---------- entrega sugerida: según horas + paños y lo que suele tardar el taller ---------- */
const EST_DEF = [{hasta:8, dias:4}, {hasta:16, dias:10}, {hasta:30, dias:13}, {hasta:50, dias:19}, {hasta:1e9, dias:27.5}];  // medianas 2026, por si no carga la tabla
async function estCargar() { if (S.estTab) return; S.estTab = EST_DEF; try { const d = await q(sb.rpc('entrega_medianas')); if (d && d.length >= 3) S.estTab = d.map(x => ({hasta:+x.hasta, dias:+x.dias, carros:+x.carros})); } catch (e) {} }
// cuánto le falta según la etapa (0.6 = recién empieza, 0.15 = ya casi sale)
const estFalta = et => { const e = norm(et); return /ARMAD|PULID|LAVAD|LISTO|CONTROL|CALIDAD|TERMINAD|ENTREG/.test(e) ? 0.15 : /PINT|PREP|BASE|MASILL|FONDO|LIJAD/.test(e) ? 0.35 : 0.6; };
function estEntrega(os, hoy) {
  hoy = hoy || hoyS(); const t = os.reduce((a, o) => a + (+o.horas || 0) + 2 * (+o.panos || 0), 0); if (!t) return null;
  const tab = S.estTab || EST_DEF, dias = (tab.find(x => t <= x.hasta) || tab[tab.length - 1]).dias;
  const fi = os.map(o => o.fIngreso).filter(Boolean).sort()[0]; if (!fi) return null;
  const d = pd(fi); d.setDate(d.getDate() + Math.round(dias)); let f = ymd(d), re = false;
  if (f < hoy) { const fal = Math.max(...os.map(o => estFalta(o.etapa))), x = pd(hoy); x.setDate(x.getDate() + Math.max(1, Math.round(dias * fal))); f = ymd(x); re = true; }
  const gil = os.map(o => o.fGilde).filter(Boolean).sort().pop() || '';
  return {f, dias:Math.round(dias), t:Math.round(t * 100) / 100, re, tarde:!!gil && f > gil};
}
// orden de la ronda: primero los atrasados, luego los que se entregan hoy y después el resto
// SIN FECHA: carros sin fin de trabajo ni F. Gilde (pendientes, paralizados…); no se mezclan con EN PROCESO
// carro sin OT real: muestra su etapa del Excel (PRESUPUESTADO (ESPERA RESPUESTA), RECLAMO…); si no hay guía para abrir, SIN INFO
const sinGuia = e => !e || /^SININFO/.test(norm(e));
const etapaSinOT = os => { const o = os.find(x => !sinGuia(x.etapa)) || os[0] || {};
  const et = sinGuia(o.etapa) ? 'SIN INFO' : String(o.etapa).trim();
  return et + (o.estadoPp && et !== 'SIN INFO' ? ' (' + String(o.estadoPp).trim() + ')' : ''); };
const RSEC = [['ATRASADOS', 'var(--rojo)', [155,34,38]], ['SE ENTREGAN HOY', 'var(--nara)', [176,112,32]], ['EN PROCESO', 'var(--entr)', [15,35,64]], ['SIN FECHA', 'var(--para)', [94,60,110]], ['FALTA ABRIR OT', 'var(--mute)', [110,120,130]], ['PRESUPUESTADO', 'var(--cel)', [176,141,87]], ['RECLAMO', '#7a1f2b', [122,31,43]], ['SIN INFO', '#8a8f98', [138,143,152]]];
// carro sin OT real → su sección: 4 falta abrir OT (ya tiene todo), 5 presupuestado, 6 reclamo, 7 sin info (no hay guía)
const secSinOT = os => { const e = norm(etapaSinOT(os)); return /^SININFO/.test(e) ? 7 : /^PRESUP/.test(e) ? 5 : /^RECLAM/.test(e) ? 6 : 4; };
const rSec = r => r[17] ? (r[17] >= 4 ? r[17] : 4) : r[13] === 'ATRASADO' ? 0 : r[13] === 'HOY SE ENTREGA' ? 1 : (!r[10] && !r[11]) ? 3 : 2;  // r = fila de la ronda
// carro que llegó pero aún no tiene su orden: OT provisional o sin OT, y sin horas ni paños (en el Excel dice «SIN INFO»)
// falta abrir OT: ninguna OT real (sin número o provisional del Excel) y sin trabajo asignado o con etapa SIN INFO.
// Si ya tiene su N° de orden real, ya se abrió: no vuelve a salir «FALTA ABRIR OT».
const porAbrir = os => os.every(o => o.otProvisional || !String(o.ot || '').trim()) && (os.every(o => !(+o.horas) && !(+o.panos)) || os.every(o => norm(o.etapa) === 'SININFO'));
function rondaAgrupar(L, dia) {
  const G = new Map(); L.forEach(x => { const k = norm(x.o.placa); if (!G.has(k)) G.set(k, []); G.get(k).push(x); });
  const rows = [], niv = [], ids = [], inf = [];
  G.forEach(xs => {
    xs.sort((a, b) => String(a.o.ot || '').localeCompare(String(b.o.ot || '')));
    const w = xs.slice().sort((a, b) => (NIV[b.e.nivel] || {r:0}).r - (NIV[a.e.nivel] || {r:0}).r)[0], o = w.o;
    // la ronda es por unidad (placa): sin OT; trabajadores juntos, horas y paños sumados, la fecha más lejana
    const uno = f => [...new Set(xs.map(x => f(x.o)).filter(Boolean))].join(' / ');
    const suma = f => { const t = xs.reduce((a, x) => a + (+f(x.o) || 0), 0); return t ? Math.round(t * 100) / 100 : ''; };
    const ult = f => fmt(xs.map(x => f(x.o)).filter(Boolean).sort().pop() || '');
    const es = estEntrega(xs.map(x => x.o), dia);
    rows.push([o.placa, '', o.modelo || '', o.color || '', uno(x => x.sede), uno(x => x.asesorAgp), uno(x => x.planchador), suma(x => x.horas), uno(x => x.pintor), suma(x => x.panos),
      ult(x => x.fTerm), ult(x => x.fGilde), (porAbrir(xs.map(x => x.o)) ? etapaSinOT(xs.map(x => x.o)) : uno(x => x.etapa)), sitEntrega(o, w.e, dia), NIV[w.e.nivel].t, es ? fmt(es.f) : '', es && es.tarde ? 1 : 0, porAbrir(xs.map(x => x.o)) ? secSinOT(xs.map(x => x.o)) : 0, xs.map(x => x.o.fIngreso).filter(Boolean).sort()[0] || '', xs.some(x => esPieza(x.o)) ? 1 : 0, xs.some(x => salD(x.o) && salD(x.o) <= hoyS()) ? 1 : 0]);
    niv.push(w.e.nivel); ids.push(o._id); inf.push({ids:xs.map(x => x.o._id), et:[...new Set(xs.map(x => x.o.etapa || ''))], es:[...new Set(xs.map(x => x.o.estado || ''))],
      ft:xs.map(x => x.o.fTerm).filter(Boolean).sort().pop() || '', fg:xs.map(x => x.o.fGilde).filter(Boolean).sort().pop() || ''});
  });
  const ix = rows.map((r, i) => i).sort((a, b) => rSec(rows[a]) - rSec(rows[b]) || String(rows[a][18] || '9').localeCompare(String(rows[b][18] || '9')) || a - b);  // en cada sección, del que entró primero
  return {rows:ix.map(i => rows[i]), niv:ix.map(i => niv[i]), ids:ix.map(i => ids[i]), inf:ix.map(i => inf[i])};
}
// etapa y estado general del carro, para cambiarlos desde la misma fila (todas sus OT a la vez)
// no salen en la lista de cada carro: repetidas, las de carros que ya salieron y las que no se usan (v114)
const ET_REPE = ['ESP MECANICA', 'PINTURA', 'MASILLADO', 'EN BASE', 'LIJADO', 'FINALIZADO', 'SN CERRAR ORDEN', 'SALIÓ DE TALLER', 'DEVOLUCION', 'PERDIDA', 'SIN PC', 'ESPERA CONFR', 'ESPERA LAVADO', 'LAVADO', 'ESPERA CC', 'ESPERA GRUA', 'INCIDENTE TALLER', 'EN CARGO', 'IMPORT'];
// etapas para cambiar desde la fila: las de Configuración en su orden (del proceso), sin las de arriba; la etapa actual del carro siempre se ve
const etapasRonda = () => [...new Set((S.cfg.etapas || DEF_ET).map(x => String(x.n || '').trim()).filter(n => n && !ET_REPE.includes(n)))];
function rSelHTML(inf, placa) {
  if (!inf || !can('et')) return '';
  const etapas = etapasRonda(), ids = esc(inf.ids.join(','));
  const sel = (vals, lista, campo, tit) => { const v = vals.length === 1 ? vals[0] : ''; const L = v && !lista.includes(v) ? [v].concat(lista) : lista;
    return '<label class="rsel"><span>' + tit + '</span><select data-rcambio="' + campo + '" data-ids="' + ids + '" data-placa="' + esc(placa) + '" aria-label="' + tit + ' de ' + esc(placa) + '">' + (v ? '' : '<option value="" selected disabled>Varias: ' + esc(vals.join(' / ')) + '</option>') + L.map(x => '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select></label>'; };
  return '<div class="rsels">' + sel(inf.et, etapas, 'etapa', 'Etapa') + (can('est') ? sel(inf.es, ESTADOS, 'estado', 'Estado') + '<button type="button" class="btn s rsalbtn" data-salida="' + ids + '" data-placa="' + esc(placa) + '">' + ICO_SAL + ' Salida</button>' : '') + '</div>';
}
/* ---------- Corregir placa mal escrita (solo DEVELOPER) ---------- */
function corAbrir(id, placa) {
  if (S.role !== 'DEVELOPER') return;
  S.corId = id; const o = S.ord.get(id) || {placa};
  $('#mdCorT').textContent = 'Corregir placa ' + placa;
  $('#mdCorB').innerHTML = '<p class="motivo" style="margin:0 0 12px">Registro de <b>' + esc(placa) + '</b>' + (o.ot ? ' · OT ' + esc(o.ot) : ' · ingreso del chofer sin OT') + '. Escribe la placa correcta.</p>' +
    '<label class="corpl"><span>Placa correcta</span><input id="corPl" autocomplete="off" maxlength="8" placeholder="ABC-123"></label><div id="corOps" style="margin-top:12px"></div>' +
    '<div class="fx" style="justify-content:flex-end;gap:10px;margin-top:16px"><button type="button" class="btn" data-close>Cancelar</button><button type="button" class="btn p" id="corOk" disabled>Corregir</button></div>';
  { const m = $('#mdCor'); if (m.parentNode !== document.body) document.body.appendChild(m); m.classList.add('on'); }
  setTimeout(() => $('#corPl').focus(), 50);
}
let corT = 0;
function corBuscar() {
  clearTimeout(corT); const v = $('#corPl').value, n = norm(v), ops = $('#corOps'), ok = $('#corOk'); ok.disabled = true;
  if (n.length < 6) { ops.innerHTML = ''; return; }
  const src = S.ord.get(S.corId) || {}, puedeUnir = !src.ot && src.origen === 'Chofer';
  corT = setTimeout(async () => { try {
    const d = (await q(sb.rpc('buscar_placa', {p_placa:v}))).filter(x => norm(x.placa) === n && x.orden_id !== S.corId);
    if (norm(src.placa) === n) { ops.innerHTML = '<div class="note warn" style="margin:0">Es la misma placa.</div>'; return; }
    ops.innerHTML = (d.length && puedeUnir ? '<div class="note ok" style="margin:0 0 8px"><b>' + esc(plFmt(v)) + '</b> ya tiene orden abierta. Se pasan ahí el recojo, la llegada y las fotos, y se quita el ingreso mal escrito.</div>' +
        d.slice(0, 4).map((x, i) => '<label class="mvop"><input type="radio" name="corUnir" value="' + esc(x.orden_id) + '"' + (i ? '' : ' checked') + '><span>Unir a <b>' + (x.ot ? 'OT ' + esc(x.ot) : 'ingreso sin OT') + '</b> · ' + esc([x.modelo, x.etapa].filter(Boolean).join(' · ')) + '</span></label>').join('') +
        '<label class="mvop"><input type="radio" name="corUnir" value=""><span>No unir · solo cambiar la placa</span></label>'
      : '<div class="note ok" style="margin:0">' + (d.length ? '<b>' + esc(plFmt(v)) + '</b> tiene otra orden abierta, pero este registro ya tiene OT: solo se cambia la placa.' : 'Se cambia la placa a <b>' + esc(plFmt(v)) + '</b>.') + '</div>');
    ok.disabled = false;
  } catch (e) { ops.innerHTML = ''; } }, 300);
}
async function corGuardar() {
  const v = $('#corPl').value, u = (document.querySelector('[name=corUnir]:checked') || {}).value || null;
  await guard(async () => {
    const id = await q(sb.rpc('corregir_placa', {p_orden:S.corId, p_placa:v, p_unir:u}));
    $('#mdCor').classList.remove('on');
    saved('Placa corregida a ' + plFmt(v) + (u ? ' y unida a su orden.' : '.'));
    await loadAll(); if (S.view === 'mov' && typeof movView === 'function') movView();
  });
}
/* ---------- Salida del vehículo: elegir en el calendario el día que salió ---------- */
const CERR_SAL = ['ENTREGADO','RECHAZADO','PERDIDA','DEVOLUCION','FUERA DE TALLER'];
const ICO_SAL = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-2px"><path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h11"/></svg>';
function salidaAbrir(ids, placa) {
  ids = (Array.isArray(ids) ? ids : String(ids).split(',')).filter(Boolean);
  const os = ids.map(i => S.ord.get(i)).filter(o => o && !CERR_SAL.includes(o.estado)); if (!os.length) return toast('Ese carro ya no tiene órdenes abiertas.');
  const hoy = hoyS(), ch = os.filter(o => o.salidaTs).map(o => dOf(o.salidaTs)).sort().pop(), d0 = ch || hoy;
  const ayer = (() => { const d = pd(hoy); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); })();
  S.salIds = os.map(o => o._id);
  $('#mdSalT').textContent = 'Salida de ' + placa;
  $('#mdSalB').innerHTML = '<p class="motivo" style="margin:0 0 12px">Elige el <b>día que salió</b> (o sale hoy) del taller. Las órdenes marcadas pasan a <b>ENTREGADO</b> con esa fecha.</p>' +
    (ch ? '<div class="salch">El chofer registró la salida el <b>' + esc(fmtTs(os.find(o => o.salidaTs && dOf(o.salidaTs) === ch).salidaTs)) + '</b>.</div>' : '') +
    '<div class="salcal"><label><span>Fecha de salida</span><input type="date" id="salF" value="' + d0 + '" max="' + hoy + '"></label>' +
    '<div class="salq"><button type="button" class="chip" data-salq="' + hoy + '">Hoy</button><button type="button" class="chip" data-salq="' + ayer + '">Ayer</button>' + (ch && ch !== hoy && ch !== ayer ? '<button type="button" class="chip" data-salq="' + ch + '">Día del chofer</button>' : '') + '</div></div>' +
    '<div class="salots">' + os.map(o => '<label class="ck"><input type="checkbox" data-salot="' + esc(o._id) + '" checked> <b>' + (o.ot ? 'OT ' + esc(o.ot) : 'sin OT') + '</b> <span class="motivo">' + esc([o.etapa, o.estado].filter(Boolean).join(' · ')) + '</span></label>').join('') + '</div>' +
    '<div class="fx" style="justify-content:flex-end;gap:10px;margin-top:16px"><button type="button" class="btn" data-close>Cancelar</button><button type="button" class="btn p" id="salOk">Registrar salida</button></div>';
  { const m = $('#mdSal'); if (m.parentNode !== document.body) document.body.appendChild(m); m.classList.add('on'); }
}
async function salidaGuardar() {
  const f = $('#salF').value, hoy = hoyS(); if (!f) return toast('Elige la fecha de salida.');
  if (f > hoy) return toast('La fecha no puede ser después de hoy.');
  const ids = [...document.querySelectorAll('[data-salot]')].filter(c => c.checked).map(c => c.dataset.salot); if (!ids.length) return toast('Marca al menos una orden.');
  await guard(async () => { const now = new Date().toISOString();
    for (const id of ids) { const o = S.ord.get(id); if (!o) continue;
      await updOrden(id, {estado:'ENTREGADO', fSalida:f, ultimaAct:now, ultimoUid:S.me});
      await addHist(o, 'cambio', [o.estado, o.etapa].join(' / '), ['ENTREGADO', o.etapa].join(' / '), 'Salida del taller: ' + fmt(f), {estadoAnt:o.estado, estadoNuevo:'ENTREGADO', etapaAnt:o.etapa, etapaNueva:o.etapa}); }
    $('#mdSal').classList.remove('on'); fiesta(); saved('Salida registrada el ' + fmt(f) + (ids.length > 1 ? ' (' + ids.length + ' OT)' : '') + '.');
  });
  if (S.view === 'ronda') ronda(); if (S.ficha && ids.includes(S.ficha)) ficha(S.ficha, true);
}
async function rondaCambiar(sel) {
  const campo = sel.dataset.rcambio, val = sel.value, placa = sel.dataset.placa, ids = sel.dataset.ids.split(',').filter(Boolean); if (!val) return;
  if (campo === 'estado' && ['RECHAZADO','PERDIDA','DEVOLUCION','FUERA DE TALLER'].includes(val) && !confirm(placa + ' pasa a ' + val + ' y sale de la ronda. ¿Seguro?')) { ronda(); return; }
  if (campo === 'estado' && val === 'ENTREGADO') { ronda(); salidaAbrir(ids, placa); return; }
  sel.disabled = true;
  await guard(async () => {
    const now = new Date().toISOString(), hoy = hoyS();
    for (const id of ids) { const o = S.ord.get(id); if (!o || o[campo] === val) continue;
      const up = {ultimaAct:now, ultimoUid:S.me}, et = campo === 'etapa' ? val : o.etapa, es = campo === 'estado' ? val : o.estado;
      if (campo === 'etapa') { up.etapa = val; up.etapaDesde = hoy; } else { up.estado = val; }
      await updOrden(id, up);
      await addHist(o, 'cambio', [o.estado, o.etapa].join(' / '), [es, et].join(' / '), 'Desde la ronda', {estadoAnt:o.estado, estadoNuevo:es, etapaAnt:o.etapa, etapaNueva:et}); }
    saved(placa + ': ' + (campo === 'etapa' ? 'etapa' : 'estado') + ' ' + val + (ids.length > 1 ? ' (sus ' + ids.length + ' OT)' : '') + '.');
  });
  if (S.view === 'ronda') ronda();
}
// calendario para cambiar FIN TRAB. o F. GILDE desde la ronda (todas las OT del carro; queda en el historial)
const rFechaIn = (inf, placa, campo) => '<input type="date" class="rfe" data-rfecha="' + campo + '" data-ids="' + esc(inf.ids.join(',')) + '" data-placa="' + esc(placa) + '" value="' + esc(campo === 'f_term' ? inf.ft : inf.fg) + '" aria-label="' + (campo === 'f_term' ? 'Fin de trabajo' : 'F. Gilde') + ' de ' + esc(placa) + '">';
async function rondaFecha(el) {
  const campo = el.dataset.rfecha, k = camel(campo), nuevo = el.value, lab = campo === 'f_gilde' ? 'F. GILDE' : 'Fin de trabajos';
  const os = el.dataset.ids.split(',').map(id => S.ord.get(id)).filter(Boolean); if (!os.length) return;
  const antes = os.map(o => o[k]).filter(Boolean).sort().pop() || '';
  if (nuevo === antes) return;
  const motivo = prompt(lab + ' de ' + el.dataset.placa + ': ' + (fmt(antes) || 'sin fecha') + ' → ' + (fmt(nuevo) || 'sin fecha') + '\n\nMotivo (opcional):', '');
  if (motivo === null) { el.value = antes; return; }
  await guard(async () => { const now = new Date().toISOString();
    for (const o of os) { if (o[k] === (nuevo || null)) continue;
      await updOrden(o._id, {[k]:nuevo || null, ultimaAct:now, ultimoUid:S.me});
      await addHist(o, 'fecha', lab + ' ' + (fmt(o[k]) || 'sin fecha'), lab + ' ' + (fmt(nuevo) || 'sin fecha'), (motivo.trim() || 'Desde la ronda')); }
    saved(el.dataset.placa + ': ' + lab + ' ' + (fmt(nuevo) || 'sin fecha') + '.'); });
  ronda();
}
function rRow(r, niv, id, inf) { // r = fila de 15 columnas, igual que el PDF
  const sit = r[13];
  return '<tr class="row"' + (id ? ' data-id="' + esc(id) + '"' : '') + '><td class="bar" style="background:' + (NIV[niv] || NIV.revisar).c + '"></td>' +
    '<td class="c-pl"><b>' + esc(r[0]) + '</b>' + (r[19] ? pzTag({tipoTrabajo:'PIEZA SUELTA'}) : '') + (r[20] ? '<span class="sstag" title="El chofer registró la salida, pero la orden sigue abierta">SALIÓ SIN CERRAR</span>' : '') + '<div class="sm">' + esc([r[2], r[3]].filter(Boolean).join(' · ') || '—') + '</div></td>' +
    '<td class="c-x">' + esc(r[4]) + '<div class="sm">' + esc(r[5]) + '</div></td>' +
    '<td class="c-x">' + (r[6] ? esc(r[6]) + ' · ' + esc(r[7]) + ' h' : '<span class="motivo">—</span>') + '<div class="sm">' + (r[8] ? esc(r[8]) + ' · ' + esc(r[9]) + ' paños' : '') + '</div></td>' +
    '<td class="c-et">' + (inf && can('et') ? rSelHTML(inf, r[0]) + (r[17] && /\(/.test(r[12]) ? '<div class="sm r-pp">' + esc(r[12]) + '</div>' : '') : '<span>' + esc(r[12]) + '</span>') + (r[17] && id ? '<div style="margin-top:6px">' + abrirOtBtn(id, r[0]) + '</div>' : '<div class="sm r-pp">' + esc([r[6], r[8]].filter(Boolean).join(' / ')) + '</div>') + '</td>' +
    '<td class="nw c-fi">' + (r[18] ? esc(fmt(r[18])) : '<span class="motivo">—</span>') + '</td>' +
    (inf && can('fecha') && !r[17] ? '<td class="c-x nw">' + rFechaIn(inf, r[0], 'f_term') + '</td><td class="nw c-fg">' + rFechaIn(inf, r[0], 'f_gilde') + '</td>'
      : '<td class="c-x nw">' + esc(r[10]) + '</td><td class="nw c-fg">' + (esc(r[11]) || '<span class="motivo">sin fecha</span>') + '</td>') +
    '<td class="nw c-sg"' + (r[16] ? ' style="color:var(--rojo);font-weight:700" title="Según lo que suele tardar, no llega a la F. Gilde"' : '') + '>' + (r[15] ? esc(r[15]) : '<span class="motivo">—</span>') + '</td>' +
    '<td class="c-al"><span class="pill" style="background:' + (SIT_COL[sit] || ESTC[sit] || '#555') + '">' + esc(sit) + '</span></td></tr>';
}
function ronda() {
  if (!S.estTab) estCargar().then(() => { if (S.view === 'ronda' && !S.rondaVer) ronda(); });
  const R = S.rondaVer, t = $('#rTipo').value, sd = $('#rSede').value, ff = $('#rFecha').value;
  $('#rVer').innerHTML = R ? '<div class="note fx" style="margin-top:0"><span class="sp">Estás viendo la ronda guardada del <b>' + fmt(R.dia) + '</b> (generada ' + fmtTs(R.ts) + '). No cambia aunque cambien los carros.</span><button class="btn s" id="bRhoy">Volver a la ronda de hoy</button></div>' : '';
  let rows, niv, ids, inf = [], base;
  if (R) { rows = R.rows; niv = R.niv; ids = []; base = R.rows.map((r, i) => ({sit:r[13], niv:R.niv[i]})); }
  else { const {dia, L} = rondaList(); ({rows, niv, ids, inf} = rondaAgrupar(L, dia));
    const A = rondaAgrupar(activos().map(o => ({o, e:evalO(o, dia)})), dia); base = A.rows.map((r, i) => ({sit:r[13], niv:A.niv[i]})); }  // se cuenta por carro, no por OT
  const cnt = f => base.filter(f).length;
  $('#rHero').innerHTML = '<div class="tot"><b>' + rows.length + '</b><span>vehículos en esta ronda</span></div><div class="chipsal" role="group" aria-label="Tipo de ronda">' +
    (R ? ['ATRASADO','HOY SE ENTREGA','EN FECHA','PARALIZADO'].map(k => '<span class="chipal info"><i style="background:' + SIT_COL[k] + '"></i>' + k.charAt(0) + k.slice(1).toLowerCase() + ' <b>' + cnt(x => x.sit === k) + '</b></span>').join('')
      : [['activos','Todos los activos', base.length, 'var(--cel)'], ['atrasados','Atrasados', cnt(x => x.niv === 'roja'), 'var(--rojo)'], ['atencion','Requieren atención', cnt(x => ['roja','naranja','paralizado','amarilla'].includes(x.niv)), 'var(--nara)']]
        .map(([k, l, n, c]) => '<button type="button" class="chipal' + (t === k ? ' on' : '') + '" data-rt="' + k + '" aria-pressed="' + (t === k) + '"><i style="background:' + c + '"></i>' + l + ' <b>' + n + '</b></button>').join('')) + '</div>';
  $('#rChips').innerHTML = R ? '' : (sd ? '<span class="fchip">Sede: ' + esc(sd) + '<button type="button" data-rclr="rSede" aria-label="Quitar sede">×</button></span>' : '') + (ff ? '<span class="fchip">Salen el ' + fmt(ff) + '<button type="button" data-rclr="rFecha" aria-label="Quitar fecha">×</button></span>' : '');
  const nf = (sd ? 1 : 0) + (ff ? 1 : 0); $('#rCnt').textContent = nf; $('#rCnt').classList.toggle('hide', !nf);
  const nq = ['#rQ', '#rEt', '#rEs', '#rPer', '#rAs', '#rMa'].filter(x => $(x) && $(x).value).length; if ($('#rFclr')) $('#rFclr').classList.toggle('hide', !nq);
  $('#rSub').textContent = R ? 'Ronda guardada del ' + fmt(R.dia) : 'Ronda del ' + fmt($('#rDia').value || hoyS()) + ' · se arma sola con los datos de la app.';
  let sec = -1;
  $('#rBody').innerHTML = rows.length ? rows.map((r, i) => { const k = rSec(r), cab = k !== sec ? (sec = k, '<tr class="rsec" style="--k:' + RSEC[k][1] + '"><td colspan="10"><b>' + RSEC[k][0] + '</b><span>' + rows.filter(x => rSec(x) === k).length + '</span></td></tr>') : '';
    return cab + rRow(r, niv[i], ids[i], inf[i]); }).join('') : '<tr><td colspan="10"><div class="empty">No hay vehículos para esta ronda.</div></td></tr>';
}

/* ---------- llegadas y salidas ---------- */
const durTxt = (a, b) => { const m = Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'; };
const MVL = {RECOJO:['Recogido en la sede','var(--amar)'], LLEGADA:['Llegó al taller','var(--cel)'], SALIDA:['Salió del taller','var(--ink)']};
function movDet(id) {
  const o = S.ord.get(id); if (!o) return; S.mvDet = id;
  const os = [...S.ord.values()].filter(x => norm(x.placa) === norm(o.placa) && !CERR.includes(x.estado) || x._id === id);
  const ids = new Set(os.map(x => x._id)), mv = S.movs.filter(x => ids.has(x.ordenId)).sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  const dato = (l, v) => v ? '<div><small>' + l + '</small><b>' + esc(v) + '</b></div>' : '';
  let pasos = '';
  mv.forEach((x, i) => { const L = MVL[x.tipo] || [x.tipo, 'var(--rev)'], prev = mv[i - 1];
    const dur = prev && prev.tipo === 'RECOJO' && x.tipo === 'LLEGADA' ? '<div class="mvdur">⏱ ' + durTxt(prev.ts, x.ts) + ' de viaje de la sede al taller</div>' : prev && prev.tipo === 'LLEGADA' && x.tipo === 'SALIDA' ? '<div class="mvdur">🛠 ' + durTxt(prev.ts, x.ts) + ' en el taller</div>' : '';
    pasos += dur + '<div class="mvp" style="--k:' + L[1] + '"><div class="mvh"><b>' + fmtTs(x.ts).slice(11) + '</b><span>' + fmt(dOf(x.ts)) + '</span></div><div class="mvt"><b>' + L[0] + '</b><span>Chofer ' + esc(x.chofer || '—') + '</span>' + (x.obs ? '<i>«' + esc(x.obs) + '»</i>' : '') + '</div></div>'; });
  if (!mv.length) pasos = '<div class="motivo" style="text-align:center">Sin registros del chofer.' + (o.fIngreso ? ' Según el Excel llegó el ' + fmt(o.fIngreso) + (o.fSalida ? ' y salió el ' + fmt(o.fSalida) : '') + ' (sin hora).' : '') + '</div>';
  $('#mmIn').innerHTML = '<div class="mmcar"><div class="mmpl">' + esc(o.placa) + '</div><div class="motivo">' + esc([o.marca, o.modelo, o.color].filter(Boolean).join(' · ') || '—') + '</div>' + estHTML(o.estado) + '</div>' +
    '<div class="mmdat">' + dato('OT', os.map(x => x.ot || 'sin OT').join(' · ')) + dato('Sede', o.sede) + dato('Aseguradora', o.cia) + dato('Asesor', o.asesorAgp) + dato('Etapa', o.etapa) + dato('Entrega', fmt(o.fGilde)) + '</div>' +
    '<h3 class="mmh">Recorrido</h3><div class="mvl">' + pasos + '</div><h3 class="mmh">Fotos</h3><div id="mmFotos"><div class="motivo">Cargando fotos…</div></div>' +
    '<div class="fx" style="justify-content:center;margin-top:14px;gap:10px"><button class="btn" type="button" data-mmficha="' + esc(id) + '">Ver ficha completa</button>' + abrirOtBtn(id, o.placa, o.ot && !o.otProvisional ? 'Ver orden de trabajo' : 'Abrir orden de trabajo') + '</div>';
  $('#mdMov').classList.add('on');
  (async () => { try { const d = await q(sb.from('fotos').select('*').in('orden_id', [...ids]).order('id')); let urls = [];
      if (d.length) { const {data} = await sb.storage.from('fotos').createSignedUrls(d.map(f => f.ruta), 3600); urls = data || []; }
      if (S.mvDet !== id) return; const el = $('#mmFotos'); if (!el) return;
      el.innerHTML = d.length ? '<div class="thumbs">' + d.map((f, i) => (urls[i] || {}).signedUrl ? '<img src="' + esc(urls[i].signedUrl) + '" data-zoom="' + esc(urls[i].signedUrl) + '" alt="Foto de ' + esc(f.tipo) + '">' : '').join('') + '</div>' : '<div class="motivo" style="text-align:center">Sin fotos.</div>';
    } catch (e) { const el = $('#mmFotos'); if (el) el.innerHTML = '<div class="motivo">No se pudieron cargar las fotos.</div>'; } })();
}
const plDet = a => (a && a.length) ? '<details><summary class="motivo" style="cursor:pointer">ver ' + a.length + '</summary><span class="motivo">' + esc(a.join(', ')) + '</span></details>' : '';
function conteoVivo() { // historial guardado + el día de hoy en vivo
  const h = hoyS(), c = carrosDia(h), rows = S.conteo.filter(x => x.dia < h);
  rows.push({dia:h, en_taller:c.en, ordenes_abiertas:c.ot, llegaron:c.nll, salieron:c.nsa, placas_llegaron:[...new Set(c.ll.map(o => o.placa))].sort(), placas_salieron:[...new Set(c.sa.map(o => o.placa))].sort()});
  return rows;
}
function movView() {
  const mn = $('#mvNota'); if (mn) mn.textContent = S.role === 'DEVELOPER' ? 'Antes de usar la app, la llegada sale de F. INGRESO y la salida de F. SALIDA del Excel (sin hora). Desde que el chofer registra en la app, quedan con hora exacta.' : 'La hora exacta aparece cuando el chofer registra la llegada o la salida.';
  const h = hoyS(), d = $('#mDia').value || h, all = [...S.ord.values()], c = carrosDia(h), mes = h.slice(0, 7);
  const llM = placasDe(all.filter(o => (llegD(o) || '').startsWith(mes))).size, saM = placasDe(all.filter(o => (salD(o) || '').startsWith(mes))).size;
  const ll = all.filter(o => llegD(o) === d), sa = all.filter(o => salD(o) === d), tipo = S.mvTab || 'LLEGADA';
  const info = (t, n, col) => '<span class="chipal info"><i style="background:' + col + '"></i>' + t + ' <b>' + n + '</b></span>';
  $('#mvHero').innerHTML = '<div class="chipsal">' + info('Llegaron este mes', llM, 'var(--cel)') + info('Salieron este mes', saM, 'var(--ink)') + info('Con más de una OT', c.multi, 'var(--rev)') + '</div>';
  const nl = placasDe(ll).size, ns = placasDe(sa).size;
  const PL = porLlegar(), npl = placasDe(PL).size;
  $('#mvSeg').innerHTML = [['LLEGADA', 'Llegaron', nl], ['SALIDA', 'Salieron', ns], ['PORLLEGAR', 'Por llegar', npl]].map(([k, t, n]) => '<button type="button" role="tab" data-mvt="' + k + '" aria-selected="' + (tipo === k) + '"' + (tipo === k ? ' class="on"' : '') + '>' + t + ' <b>' + n + '</b></button>').join('');
  $('#mvSub').textContent = (d === h ? 'Hoy, ' : '') + fmt(d) + ' · se cuenta por placa, no por OT.';
  $('#mvTable thead tr').innerHTML = tipo === 'PORLLEGAR' ? '<th class="bar"></th><th>PLACA</th><th>OT</th><th>ASEGURADORA Y ETAPA</th><th>REPUESTOS</th><th></th>' : '<th class="bar"></th><th>PLACA</th><th>OT</th><th>CHOFER Y ETAPA</th><th>HORA</th><th>ESTADO</th>';
  if (tipo === 'PORLLEGAR') { mvPorLlegar(PL); return movViewFin(h); }
  const arr = tipo === 'LLEGADA' ? ll : sa, G = new Map(); arr.forEach(o => { const k = norm(o.placa); if (!G.has(k)) G.set(k, []); G.get(k).push(o); });
  $('#mvBody').innerHTML = G.size ? [...G.values()].map(os => {
    const o = os[0], m = S.movs.find(x => x.tipo === tipo && dOf(x.ts) === d && os.some(y => y._id === x.ordenId)), mo = [o.modelo, o.color].filter(Boolean).join(' · ');
    const chofer = m ? m.chofer : (tipo === 'LLEGADA' ? o.llegadaPor : o.salidaPor);
    const rc = tipo === 'LLEGADA' && m ? S.movs.filter(x => x.tipo === 'RECOJO' && os.some(y => y._id === x.ordenId) && String(x.ts) <= String(m.ts) && dOf(x.ts) === d).sort((a, b) => String(b.ts).localeCompare(String(a.ts)))[0] : null;
    return '<tr class="row" data-mvo="' + esc(o._id) + '"><td class="bar" style="background:' + (tipo === 'LLEGADA' ? 'var(--cel)' : 'var(--ink)') + '"></td>' +
      '<td class="c-pl"><b>' + esc(o.placa) + '</b>' + (os.length > 1 ? '<span class="tag">' + os.length + ' OT</span>' : '') + pzTag(os) + '<div class="sm">' + esc(mo || '—') + '</div></td><td class="c-ot nw">' + os.map(otTxt).join('<br>') + (tipo === 'LLEGADA' ? os.filter(x => !x.ot).slice(0, 1).map(x => '<div style="margin-top:6px">' + abrirOtBtn(x._id, x.placa) + '</div>').join('') : '') + (S.role === 'DEVELOPER' ? '<div style="margin-top:6px"><button type="button" class="btn s" data-corplaca="' + esc(os[0]._id) + '" data-placa="' + esc(o.placa) + '">✎ Corregir placa</button></div>' : '') + '</td>' +
      '<td class="c-et"><span>' + (chofer ? 'Chofer: <b>' + esc(chofer) + '</b>' : '<span class="motivo">Sin registro del chofer</span>') + '</span><div class="sm">' + esc(o.etapa || '') + '</div></td>' +
      '<td class="n c-di">' + (m ? fmtTs(m.ts).slice(11) : '<span class="motivo">sin hora</span>') + (rc ? '<div class="sm">recogido ' + fmtTs(rc.ts).slice(11) + ' · ' + durTxt(rc.ts, m.ts) + '</div>' : '') + '</td><td class="c-al">' + estHTML(o.estado) + '</td></tr>'; }).join('')
    : '<tr><td colspan="6"><div class="empty">Ningún carro ' + (tipo === 'LLEGADA' ? 'llegó' : 'salió') + ' el ' + fmt(d) + '.</div></td></tr>';
  movViewFin(h);
}
// órdenes abiertas (por repuestos) cuyo carro todavía no llega: no están en Carros en taller ni en la Ronda
function mvPorLlegar(PL) {
  const G = new Map(); PL.forEach(o => { const k = norm(o.placa); if (!G.has(k)) G.set(k, []); G.get(k).push(o); });
  const puede = can('erp') || ['CHOFER'].includes(S.role);
  $('#mvSub').textContent = 'Órdenes abiertas cuyo carro todavía no llega al taller. Aparecen en Carros en taller y en la Ronda cuando el chofer registra la llegada (o tocas «Llegó»).';
  $('#mvBody').innerHTML = G.size ? [...G.values()].sort((a, b) => String(a[0].placa).localeCompare(String(b[0].placa))).map(os => { const o = os[0], mo = [o.marca, o.modelo, o.color].filter(Boolean).join(' · ');
    const rp = (S.rep && S.rep.get(norm(o.placa))) || [], pend = rp.filter(x => !REC.includes(x.estado)).length;
    return '<tr class="row"><td class="bar" style="background:var(--rev)"></td><td class="c-pl"><b>' + esc(o.placa) + '</b>' + (os.length > 1 ? '<span class="tag">' + os.length + ' OT</span>' : '') + pzTag(os) + '<div class="sm">' + esc(mo || '—') + '</div></td>' +
      '<td class="c-ot nw">' + os.map(otTxt).join('<br>') + '</td><td class="c-et"><span>' + esc(o.cia || '—') + '</span><div class="sm">' + esc([...new Set(os.map(x => x.etapa).filter(Boolean))].join(' / ')) + '</div></td>' +
      '<td class="n c-di">' + (rp.length ? (pend ? '<b>' + pend + '</b> pendiente' + (pend > 1 ? 's' : '') : 'todos recibidos') : '—') + '</td>' +
      '<td class="c-al">' + (puede ? '<button type="button" class="btn s p" data-llego="' + esc(o._id) + '" data-placa="' + esc(o.placa) + '">Llegó</button>' : '') + '</td></tr>'; }).join('')
    : '<tr><td colspan="6"><div class="empty">No hay órdenes esperando que llegue el carro.</div></td></tr>';
}
async function marcarLlego(id, placa) {
  if (!confirm('¿Confirmas que ' + placa + ' ya llegó al taller? Pasa a Carros en taller y a la Ronda con fecha de ingreso de hoy.')) return;
  try { await q(sb.rpc('registrar_movimiento', {p_placa:placa, p_tipo:'LLEGADA', p_chofer:S.myName || S.role, p_obs:'Llegada confirmada en la app', p_orden:id}));
    const r = await q(sb.from('ordenes').select('*').eq('placa', placa)); r.forEach(x => S.ord.set(x.id, fromRow(x)));
    try { await loadMovs(); } catch (e) {}
    saved(placa + ' llegó al taller.'); renderAll(); }
  catch (e) { toast('No se pudo registrar: ' + (e.message || e)); }
}
function movViewFin(h) {
  const rows = conteoVivo(), days = rows.slice(-30), mx = Math.max(1, ...days.map(x => Math.max(x.llegaron, x.salieron)));
  $('#mChart').innerHTML = days.length ? '<div class="cols">' + days.map(x => '<div class="c" title="' + fmt(x.dia) + ': llegaron ' + x.llegaron + ', salieron ' + x.salieron + ', en taller ' + x.en_taller + '"><i style="height:' + (x.llegaron / mx * 100) + '%;background:var(--cel)"></i><i style="height:' + (x.salieron / mx * 100) + '%;background:var(--ink)"></i></div>').join('') + '</div><div class="colx">' + days.map((x, i) => '<span>' + (i % 5 === 0 || i === days.length - 1 ? fmt(x.dia).slice(0, 5) : '') + '</span>').join('') + '</div>' : '<div class="motivo">Sin datos todavía.</div>';
  const DSEM = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'], chips = a => (a || []).map(p => '<span class="hpl">' + esc(p) + '</span>').join('');
  $('#mHist').innerHTML = rows.slice().reverse().slice(0, 31).map(x => { const pl = (x.placas_llegaron || []).length + (x.placas_salieron || []).length;
    return '<div class="hd' + (x.dia === h ? ' hoy' : '') + '"><div class="hdd"><b>' + fmt(x.dia).slice(0, 5) + '</b><span>' + DSEM[pd(x.dia).getDay()] + (x.dia === h ? ' · hoy' : '') + '</span></div>' +
      '<div class="hdn"><span><b>' + x.en_taller + '</b>en taller</span><span><b>' + x.ordenes_abiertas + '</b>OT abiertas</span><span class="ll"><b>' + x.llegaron + '</b>llegaron</span><span class="sa"><b>' + x.salieron + '</b>salieron</span></div>' +
      (pl ? '<details class="hdp"><summary>Ver placas</summary>' + ((x.placas_llegaron || []).length ? '<div><small>Llegaron</small>' + chips(x.placas_llegaron) + '</div>' : '') + ((x.placas_salieron || []).length ? '<div><small>Salieron</small>' + chips(x.placas_salieron) + '</div>' : '') + '</details>' : '<div class="hdp motivo">Sin movimientos</div>') + '</div>'; }).join('');
}

/* ---------- repuestos ---------- */
const SEMC = {'ATRASADO':'var(--rojo)','HOY SE RECIBE':'var(--nara)','EN FECHA':'var(--verde)','RECIBIDO':'var(--entr)'};
function repuestos() {
  const hoy = hoyS(), qq = $('#rpQ').value.trim().toUpperCase(), qn = norm(qq), fe = $('#rpEst').value, cf = S.rpF || '';
  const actBy = new Map(); abiertas().forEach(o => { const k = norm(o.placa); if (!actBy.has(k)) actBy.set(k, []); actBy.get(k).push(o); });
  let A = []; for (const [k, items] of S.rep) { let os = actBy.get(k);
    if (!os) { const so = items.filter(it => !it.ordenId && it.fila == null); if (!so.length) continue; os = [rpSinOrdenO(so[0])]; so.forEach(it => A.push({k, it, os, s:semRep(it, hoy), tarde:false})); continue; }
    if (os) items.forEach(it => A.push({k, it, os, s:semRep(it, hoy), tarde:!REC.includes(it.estado) && os.some(o => o.fGilde && it.fEsperada && it.fEsperada >= o.fGilde)})); }
  const isRec = x => REC.includes(x.it.estado), pend = A.filter(x => !isRec(x));
  const CH = [['pedir','Falta pedir', x => rpInfo(x.it.estado)[1] === 0, 'var(--para)'], ['mal','Llegaron mal', x => x.it.estado === 'CAMBIAR', 'var(--rojo)'], ['alm','En almacén sin entregar', x => rpInfo(x.it.estado)[1] === 2, 'var(--cel)'], ['atr','Atrasados', x => x.s === 'ATRASADO', 'var(--rojo)'], ['hoy','Se reciben hoy', x => x.s === 'HOY SE RECIBE', 'var(--nara)'], ['tarde','Llegan tarde para la entrega', x => x.tarde, 'var(--para)'], ['sinf','Sin fecha', x => !x.s, 'var(--rev)']];
  $('#rpHero').innerHTML = '<div class="tot"><b>' + pend.length + '</b><span>repuestos pendientes · ' + new Set(pend.map(x => x.k)).size + ' carros esperando</span></div><div class="chipsal">' +
    CH.map(([k, t, f, c]) => { const n = (k === 'alm' ? A : pend).filter(f).length; return '<button type="button" class="chipal' + (cf === k ? ' on' : '') + (n ? '' : ' zero') + '" data-rpf="' + k + '" aria-pressed="' + (cf === k) + '"><i style="background:' + c + '"></i>' + t + ' <b>' + n + '</b></button>'; }).join('') + '</div>';
  $('#rpSeg').innerHTML = [['pend','Pendientes', pend.length], ['rec','Recibidos', A.length - pend.length], ['','Todos', A.length]].map(([k, t, n]) => '<button type="button" role="tab" data-rpe="' + k + '" aria-selected="' + (fe === k) + '"' + (fe === k ? ' class="on"' : '') + '>' + t + ' <b>' + n + '</b></button>').join('');
  $('#rpChips').innerHTML = cf ? '<span class="fchip">' + esc(CH.find(c => c[0] === cf)[1]) + '<button type="button" data-rpf="' + cf + '" aria-label="Quitar filtro">×</button></span>' : '';
  const ff = cf ? CH.find(c => c[0] === cf)[2] : null;
  let L = A.filter(x => (fe === '' || cf === 'alm' || (fe === 'pend' ? !isRec(x) : isRec(x))) && (!ff || ff(x)) && (!qq || x.k.includes(qn) || norm(x.it.codigo).includes(qn) || (x.it.descr || '').toUpperCase().includes(qq)));
  const ord = {'ATRASADO':0, 'HOY SE RECIBE':1, 'EN FECHA':2, '':3, 'RECIBIDO':4};
  // una fila por placa (el carro es una unidad), del que ingresó primero al más reciente
  const G = new Map(); L.forEach(x => { if (!G.has(x.k)) G.set(x.k, []); G.get(x.k).push(x); });
  const fiDe = os => os.map(o => o.fIngreso).filter(Boolean).sort()[0] || '';
  const P = [...G.values()].map(xs => { xs.sort((a, b) => isRec(a) - isRec(b) || (ord[a.s] ?? 3) - (ord[b.s] ?? 3) || String(a.it.fEsperada || '9').localeCompare(String(b.it.fEsperada || '9')));
    return {xs, os:xs[0].os, fi:fiDe(xs[0].os), peor:xs.reduce((m, x) => Math.min(m, ord[x.s] ?? 3), 9)}; })
    .sort((a, b) => String(a.fi || '9').localeCompare(String(b.fi || '9')) || norm(a.os[0].placa).localeCompare(norm(b.os[0].placa)));
  const PEOR = ['ATRASADO', 'HOY SE RECIBE', 'EN FECHA', '', 'RECIBIDO'], MAX = 150;
  const item = x => { const d = x.it.fEsperada ? hab(hoy, x.it.fEsperada) : null, rec = isRec(x);
    return '<div class="rpit ' + rpCol(x.it.estado) + (rec ? ' ok' : '') + ([2, 3].includes(rpInfo(x.it.estado)[1]) && can('rep') ? ' wip' : '') + '" style="--k:' + (SEMC[x.s] || 'var(--rev)') + '"><div class="rpd"><b>' + esc(x.it.descr || '—') + (x.it.cant && +x.it.cant !== 1 ? ' <span class="rpc">× ' + esc(x.it.cant) + '</span>' : '') + '</b>' +
      '<span>' + esc([x.it.codigo, x.it.tipo ? 'tipo ' + x.it.tipo : ''].filter(Boolean).join(' · ')) + '</span>' + rpPasos(x.it) + '<span class="rpestl">' + esc(rpInfo(x.it.estado)[0]) + (rpInfo(x.it.estado)[1] >= 0 ? ' <small>· paso ' + (rpInfo(x.it.estado)[1] + 1) + ' de 5</small>' : '') + (x.it.obs ? ' · ' + esc(x.it.obs) : '') + '</span>' + rpFechasHTML(x.it) + '</div>' +
      '<div class="rpf">' + (x.it.fEsperada ? '<b>' + fmt(x.it.fEsperada) + '</b><span>' + (rec ? 'recibido' : d < 0 ? (-d) + ' día(s) de atraso' : d === 0 ? 'llega hoy' : 'en ' + d + ' día(s)') + '</span>' : (rec ? '' : '<span>sin fecha</span>')) + '</div>' +
      '<div class="rps">' + (x.s ? '<span class="pill" style="background:' + SEMC[x.s] + '">' + x.s + '</span>' : '') + (x.tarde ? '<span class="tag w">Tarde para la entrega</span>' : '') + '</div>' +
      '<div class="rpb">' + rpAcciones(x.it) + (can('rep') ? '<button class="btn s lnkb" type="button" data-rpedit="' + esc(x.it._id) + '">Editar</button>' : '') + '</div></div>'; };
  const SEMN = {'ATRASADO':'atrasado', 'HOY SE RECIBE':'llega hoy', 'EN FECHA':'en fecha', '':'sin fecha'};
  $('#rpBody').innerHTML = P.length ? P.slice(0, MAX).map(g => { const o = g.os[0], pe = g.xs.filter(x => !isRec(x)), cnt = {};
    pe.forEach(x => { cnt[x.s || ''] = (cnt[x.s || ''] || 0) + 1; });
    const prox = pe.map(x => x.it.fEsperada).filter(f => f && f >= hoy).sort()[0], peor = PEOR[g.peor];
    return '<tr class="row rprow" data-rppl="' + esc(g.xs[0].k) + '" tabindex="0" role="button" aria-label="Ver repuestos de ' + esc(o.placa) + '"><td class="bar" style="background:' + (SEMC[peor] || 'var(--rev)') + '"></td>' +
      '<td class="c-pl"><b>' + esc(o.placa) + '</b>' + pzTag(g.os) + '<div class="sm">' + esc([o.modelo, o.color].filter(Boolean).join(' · ') || '—') + '</div></td>' +
      '<td class="nw c-fi">' + (fmt(g.fi) || '—') + '</td><td class="c-ot nw">' + (o.sinOrden ? '<span class="tag w">SIN ORDEN</span><div class="sm">Falta abrir la orden</div>' : g.os.map(otTxt).join('<br>') + '<div class="sm">' + esc(rpQuien(g.os) || '') + '</div>') + '</td>' +
      '<td class="c-et"><b>' + (pe.length ? pe.length + ' pendiente' + (pe.length > 1 ? 's' : '') : 'Todo recibido') + '</b><span class="sm"> de ' + g.xs.length + ' repuesto' + (g.xs.length > 1 ? 's' : '') + '</span>' +
        '<div class="sm">' + ['ATRASADO', 'HOY SE RECIBE', 'EN FECHA', ''].filter(k => cnt[k]).map(k => cnt[k] + ' ' + SEMN[k]).join(' · ') + (prox ? (pe.length ? ' · ' : '') + 'próximo llega ' + fmt(prox) : '') + '</div></td>' +
      '<td class="c-al">' + (peor ? '<span class="pill" style="background:' + SEMC[peor] + '">' + peor + '</span>' : '') + '<span class="rpver">Ver repuestos ›</span></td></tr>'; }).join('')
    : '<tr><td colspan="6"><div class="empty">Sin repuestos en esta lista.</div></td></tr>';
  // cuadro con los repuestos de una sola placa
  $('#rpNuevo').classList.toggle('hide', !can('rep'));
  const enForm = document.activeElement && document.activeElement.closest && document.activeElement.closest('#mdRepB form');
  if (S.rpModal === '?') {
    if (!enForm) { const pls = [...new Set(abiertas().map(o => o.placa).filter(Boolean))].sort();
      $('#mdRepT').innerHTML = 'Agregar repuesto <span class="rpsub">Primero escribe la placa del carro. Si todavía no tiene orden, igual se puede registrar.</span>';
      $('#mdRepB').innerHTML = '<form class="f" id="fRpPlaca"><label class="w">Placa<input name="placa" list="lRpPl" required placeholder="ABC-123" style="text-transform:uppercase" autocomplete="off"></label><datalist id="lRpPl">' + pls.map(p => '<option value="' + esc(p) + '">').join('') + '</datalist><div class="w"><button class="btn p" type="submit">Continuar</button></div></form>'; } }
  else if (S.rpModal && S.rpModal !== '#cod' && !enForm) { const xs = A.filter(x => x.k === S.rpModal); let osP = abiertas().filter(o => norm(o.placa) === S.rpModal);
    if (!xs.length && !osP.length && S.rpSinOrd && S.rpSinOrd.k === S.rpModal) osP = [rpSinOrdenO(S.rpSinOrd)];
    if (!xs.length && !osP.length) { $('#mdRep').classList.remove('on'); S.rpModal = null; }
    else { const o = (xs[0] ? xs[0].os : osP)[0], pe = xs.filter(x => !isRec(x)).sort((a, b) => (ord[a.s] ?? 3) - (ord[b.s] ?? 3) || String(a.it.fEsperada || '9').localeCompare(String(b.it.fEsperada || '9'))), rr = xs.filter(isRec);
      const osL = xs[0] ? xs[0].os : osP;
      $('#mdRepT').innerHTML = esc(o.placa) + ' <span class="rpsub">' + esc([o.modelo, o.color].filter(Boolean).join(' · ')) + ' · ' + (o.sinOrden ? 'todavía sin orden' : osL.map(x => x.ot ? 'OT ' + x.ot : 'sin OT').join(', ')) + (fiDe(osL) ? ' · ingresó ' + fmt(fiDe(osL)) : '') + '</span>';
      $('#mdRepB').innerHTML = (o.sinOrden ? '<div class="rpsinot"><b>Esta placa todavía no tiene orden.</b> Los repuestos quedan guardados por placa y se pasan solos a la orden cuando el asesor la abra.</div>' : rpTrabajoHTML(osL)) + '<h3 class="rph">Pendientes (' + pe.length + ')</h3><div class="rplist">' + (pe.length ? pe.map(item).join('') : '<div class="motivo">No hay repuestos pendientes.</div>') + '</div>' +
        (() => { const al = rr.filter(x => rpInfo(x.it.estado)[1] === 2), fin = rr.filter(x => rpInfo(x.it.estado)[1] !== 2);
          return (al.length ? '<h3 class="rph">En almacén · por entregar al taller (' + al.length + ')</h3><div class="rplist">' + al.map(item).join('') + '</div>' : '') +
            (fin.length ? '<details class="rprec"><summary>Entregados e instalados (' + fin.length + ')</summary><div class="rplist">' + fin.map(item).join('') + '</div></details>' : ''); })() + rpPegarHTML() + rpFormHTML(); } }
  else if (S.rpModal === '#cod' && !document.activeElement?.closest?.('#mdRepB')) {
    if (!$('#rpCodQ')) { $('#mdRepT').innerHTML = 'Seguimiento por código <span class="rpsub">Escribe el código del repuesto: ves en qué carro está, en qué paso va, dónde está guardado y a quién se entregó.</span>';
      $('#mdRepB').innerHTML = '<div class="rpcodq"><input type="search" id="rpCodQ" placeholder="Ej. 98850F8000" autocomplete="off" style="text-transform:uppercase" aria-label="Código del repuesto"><button type="button" class="btn p" id="rpCodB">Buscar</button></div><div id="rpCodR"></div>'; } }
  $('#rpMore').textContent = P.length > MAX ? 'Se muestran ' + MAX + ' de ' + P.length + ' carros. Usa la búsqueda para encontrar el resto.' : '';
}


// carro que todavía no tiene orden: sus repuestos se guardan por placa (orden_id vacío) y la base los une solos a la orden cuando se abre
const rpSinOrdenO = it => ({placa:it.placa, modelo:it.modelo || '', color:'', sede:it.sede || '', ot:'', fIngreso:'', sinOrden:true});
const placaFmt = v => { const n = norm(v); return n.length === 6 ? n.slice(0, 3) + '-' + n.slice(3) : String(v || '').trim().toUpperCase(); };
// formulario para agregar o editar un repuesto (almacén)
const RP_EST = ['POR PEDIR','PEDIDO','IMPORT','ESPERA CONFR','INST. CONCESION','ALMACEN','ENTREGADO','INSTALADO','CAMBIAR','DEVUELTO','NO REQUIERE'];
// personas a quien se entrega: los que trabajan el carro, armadores, planchadores y pintores
const rpPersonas = it => { const pn = it.placaN || norm(it.placa || '') || S.rpModal;
  const quien = abiertas().filter(o => norm(o.placa) === pn).flatMap(o => [o.planchador, o.pintor, o.mecanica]).map(x => String(x || '').trim().toUpperCase()).filter(x => x && !NOPERS.includes(x) && isNaN(x));
  return [...new Set([...quien, ...catL('ARMADOR'), ...catL('PLANCHADOR'), ...catL('PINTOR')].filter(Boolean))]; };
function rpFormHTML(it) {
  if (!can('rep')) return '';
  const e = it || {}, ed = !!it;
  return '<details class="rpadd"' + (ed ? ' open' : '') + ' id="rpAdd"><summary>' + (ed ? 'Editar repuesto' : '+ Agregar repuesto') + '</summary><form class="f" id="fRepNew">' + (ed ? '<input type="hidden" name="rid" value="' + esc(e._id) + '">' : '') +
    '<label class="w">Descripción<input name="descr" required maxlength="200" value="' + esc(e.descr || '') + '" placeholder="Ej. FARO DELANTERO LH" style="text-transform:uppercase"></label>' +
    '<label>Código<input name="codigo" maxlength="40" value="' + esc(e.codigo || '') + '" style="text-transform:uppercase"></label>' +
    '<label>Cantidad<input name="cant" type="number" min="0" step="1" value="' + esc(e.cant ?? 1) + '"></label>' +
    '<label>Estado<select name="estado">' + [...new Set([...(e.estado ? [e.estado] : []), ...RP_EST])].map(v => '<option value="' + esc(v) + '"' + (v === (e.estado || 'POR PEDIR') ? ' selected' : '') + '>' + esc(rpInfo(v)[0]) + '</option>').join('') + '</select></label>' +
    '<label>Fecha que llega<input name="f_esperada" type="date" value="' + esc(e.fEsperada || '') + '"></label>' +
    '<label class="w">Observación<input name="obs" maxlength="200" value="' + esc(e.obs || '') + '"></label>' +
    '<div class="w rpfeh">Entrega y ubicación <small>(si dejas la fecha vacía, la app pone la de hoy al entregar)</small></div>' +
    '<label>Recibido por<input name="recibido_por" maxlength="60" value="' + esc(e.recibidoPor || '') + '" style="text-transform:uppercase"></label>' +
    '<label>Entregado a<input name="entregado_a" maxlength="60" list="lRpPer" value="' + esc(e.entregadoA || '') + '" placeholder="Elige o escribe" style="text-transform:uppercase"></label>' +
    '<datalist id="lRpPer">' + rpPersonas(e).map(n => '<option value="' + esc(n) + '">').join('') + '</datalist>' +
    '<label>Fecha de entrega<input name="f_entrega" type="date" value="' + esc(e.fEntrega || '') + '"></label>' +
    '<label>Ubicación en almacén<input name="ubic" maxlength="30" list="lRpUbi" value="' + esc(e.ubic || '') + '" placeholder="Ej. H1, SEC A" style="text-transform:uppercase"></label>' + rpUbiList() +
    '<div class="w fx">' + (ed ? '<button class="btn" type="button" id="rpEditNo">Cancelar</button>' : '') + '<button class="btn p" type="submit">' + (ed ? 'Guardar cambios' : 'Agregar repuesto') + '</button></div></form></details>';
}
// ubicaciones ya usadas en almacén (para elegir)
const rpUbiList = () => '<datalist id="lRpUbi">' + [...new Set([...S.repRows.values()].map(r => String(r.ubic || '').trim().toUpperCase()).filter(Boolean))].sort().map(u => '<option value="' + esc(u) + '">').join('') + '</datalist>';
// datos del carro para un repuesto nuevo de la placa abierta en el cuadro
function rpBase() {
  const xs = S.rep.get(S.rpModal) || [], o = abiertas().filter(x => norm(x.placa) === S.rpModal)[0], so = S.rpSinOrd && S.rpSinOrd.k === S.rpModal ? S.rpSinOrd : null;
  if (!o && !xs[0] && !so) return null;
  const b = o || {}, x0 = xs[0] || so || {};
  return {o, row:{placa:b.placa || x0.placa, placa_n:S.rpModal, modelo:b.modelo || x0.modelo || null, sede:b.sede || x0.sede || null, orden_id:b._id || x0.ordenId || null}};
}
/* ---------- pegar varios repuestos de una vez (de un correo o WhatsApp: una línea por repuesto) ---------- */
// en cada línea busca el código (palabra con números, 5 o más caracteres), la cantidad (2x, x2, 2 und, (2), cant 2) y el resto es la descripción
function rpParse(txt) {
  const out = [];
  String(txt || '').split(/\r?\n/).forEach(l0 => {
    let l = l0.replace(/[\u200e\u200f*_~]/g, ' ').replace(/^\s*(\[[^\]]*\]\s*[^:]{0,40}:\s*)/, '').replace(/^\s*(?:[-•·▪►✔✅➤>]+|\d{1,3}\s*[.)\-:]\s+)/, '').trim();
    if (!l || l.length < 3 || /:\s*$/.test(l)) return;  // vacía o un título («estos son los repuestos:»)
    let cant = null;
    const qs = [/\b(?:cant(?:idad)?\.?|qty)\s*[:=]?\s*(\d{1,3})\b/i, /\((\d{1,3})\s*(?:und|unid|uds?|pzas?|piezas?)?\.?\)/i, /\b(\d{1,3})\s*(?:und|unid(?:ades)?|uds?|pzas?|piezas?)\b\.?/i, /(?:^|\s)[x×]\s*(\d{1,3})\b/i, /\b(\d{1,3})\s*[x×](?=\s|$)/i, /^(\d{1,2})\s+(?=[A-Za-zÁÉÍÓÚÑ])/];
    for (const re of qs) { const m = l.match(re); if (m) { cant = +m[1]; l = l.replace(m[0], ' '); break; } }
    l = l.replace(/\b(?:c[oó]d(?:igo)?|n[°º]?\s*parte|p\/n|part)\s*[.:#]?\s*/gi, ' ');
    const toks = l.split(/[\s\t|;,]+/).filter(Boolean), esCod = t => { const u = t.replace(/[^A-Za-z0-9-]/g, ''); return u.length >= 5 && /\d/.test(u) && (/[A-Za-z]/.test(u) || u.length >= 7) && !/^\d{1,2}[-/]\d{1,2}/.test(u) && !/^[A-Za-z]{3}-?\d{3}$/.test(u); };  // una placa no es código
    let cod = ''; for (let i = toks.length - 1; i >= 0; i--) if (esCod(toks[i])) { cod = toks[i].replace(/[^A-Za-z0-9-]/g, '').toUpperCase(); toks.splice(i, 1); break; }
    if (cant == null && toks.length > 1 && /^\d{1,3}$/.test(toks[toks.length - 1])) cant = +toks.pop();  // cantidad suelta al final (columna del Excel)
    const descr = toks.join(' ').replace(/\s*[-:|]+\s*$/, '').replace(/^\s*[-:|]+\s*/, '').replace(/\s{2,}/g, ' ').trim().toUpperCase();
    if (!descr && !cod) return;
    out.push({descr:descr || cod, codigo:cod, cant:cant || 1});
  });
  return out;
}
function rpPegarHTML() {
  if (!can('rep')) return '';
  const L = S.rpPeg || null;
  return '<details class="rpadd rppeg" id="rpPeg"' + (L ? ' open' : '') + '><summary>📋 Pegar varios repuestos</summary><form id="fRpPeg" autocomplete="off">' +
    (!L ? '<p class="motivo" style="margin:6px 0 8px">Copia la lista del correo o del WhatsApp y pégala aquí: <b>un repuesto por línea</b>, con su código y cantidad si los tiene. La app separa cada uno y tú revisas antes de guardar.</p>' +
      '<textarea id="rpPegTxt" rows="7" placeholder="Ej.&#10;1. PLUMILLA POSTERIOR 98850F8000&#10;2. FARO DELANTERO LH 92101-F8000 x2&#10;- MOLDURA PUERTA DEL. DER. 87722F8000 (1 und)"></textarea>' +
      '<div class="fx" style="margin-top:8px"><button class="btn p" type="button" data-rppeg="rev">Revisar</button></div>'
    : '<p class="motivo" style="margin:6px 0 8px">Revisa cada repuesto. Puedes corregir la descripción, el código o la cantidad, o quitar los que no van.</p>' +
      '<div class="rppl">' + L.map((r, i) => '<div class="rppr" data-i="' + i + '"><span class="n">' + (i + 1) + '</span><label><small>Descripción</small><input data-pf="descr" value="' + esc(r.descr) + '" style="text-transform:uppercase"></label><label><small>Código</small><input data-pf="codigo" value="' + esc(r.codigo) + '" style="text-transform:uppercase"></label><label class="c"><small>Cant.</small><input data-pf="cant" type="number" min="1" step="1" value="' + esc(r.cant) + '"></label><button type="button" class="btn s" data-rppeg="del" aria-label="Quitar ' + esc(r.descr) + '">×</button></div>').join('') + '</div>' +
      '<div class="rppopt"><label>Estado para todos<select id="rpPegEst">' + RP_EST.slice(0, 6).map(v => '<option value="' + esc(v) + '">' + esc(rpInfo(v)[0]) + '</option>').join('') + '</select></label><label>Fecha que llegan<input id="rpPegF" type="date"></label></div>' +
      '<div class="fx" style="margin-top:10px"><button class="btn" type="button" data-rppeg="back">← Volver a pegar</button><button class="btn p" type="button" data-rppeg="ok"' + (L.length ? '' : ' disabled') + '>Agregar ' + L.length + ' repuesto' + (L.length === 1 ? '' : 's') + '</button></div>') +
    '</form></details>';
}
async function rpPegarGuardar() {
  const L = (S.rpPeg || []).map(r => ({descr:String(r.descr || '').trim().toUpperCase(), codigo:String(r.codigo || '').trim().toUpperCase() || null, cant:+r.cant || 1})).filter(r => r.descr);
  if (!L.length) return toast('No hay repuestos para agregar.');
  const B = rpBase(); if (!B) return toast('No encontré el carro de esta placa.');
  const est = ($('#rpPegEst') || {}).value || 'POR PEDIR', fe = ($('#rpPegF') || {}).value || null, now = new Date().toISOString(), pas = rpInfo(est)[1];
  const rows = L.map(r => Object.assign({}, B.row, r, {estado:est, f_esperada:fe, f_inicio:hoyS(), updated_at:now}, pas >= 2 ? {f_llegada:hoyS(), recibido_por:S.myName || null} : {}));
  await guard(async () => {
    const R = await q(sb.from('repuestos').insert(rows).select());
    (R || []).forEach(r => S.repRows.set(String(r.id), fromRow(r))); groupReps();
    if (B.o) await addHist(B.o, 'repuesto', '', est, rows.length + ' repuestos agregados de una vez: ' + L.map(r => r.descr).join(', ').slice(0, 400));
    S.rpPeg = null; if (document.activeElement) document.activeElement.blur(); saved(rows.length + ' repuesto' + (rows.length === 1 ? '' : 's') + ' agregado' + (rows.length === 1 ? '' : 's') + '.'); repuestos();
  });
}
/* ---------- seguimiento por código: en qué carro está y cómo va ---------- */
async function rpCodBuscar() {
  const inp = $('#rpCodQ'), v = String((inp || {}).value || '').trim().toUpperCase().replace(/\s+/g, ''), box = $('#rpCodR'); if (!box) return;
  if (v.length < 3) { box.innerHTML = '<div class="motivo">Escribe al menos 3 caracteres del código.</div>'; return; }
  box.innerHTML = '<div class="motivo">Buscando…</div>';
  try {
    const d = await q(sb.from('repuestos').select('*').ilike('codigo', '%' + v.replace(/[%_]/g, '') + '%').order('created_at', {ascending:false}).limit(60));
    if (norm(($('#rpCodQ') || {}).value) !== norm(v)) return;
    box.innerHTML = d.length ? '<div class="motivo" style="margin-bottom:6px">' + d.length + (d.length === 60 ? '+' : '') + ' repuesto' + (d.length === 1 ? '' : 's') + ' con ese código</div>' + d.map(r0 => { const it = fromRow(r0), o = it.ordenId ? S.ord.get(it.ordenId) : null, pk = it.placaN || norm(it.placa), ab = abiertas().some(x => norm(x.placa) === pk) || (S.rep.get(pk) || []).length;
      return '<div class="rpcod ' + rpCol(it.estado) + '"><div class="rpcodh"><b class="pl">' + esc(it.placa || '—') + '</b><span>' + esc([o ? (o.ot ? 'OT ' + o.ot : 'sin OT') : (it.ordenId ? '' : 'sin orden'), it.modelo || (o && o.modelo), o && o.estado].filter(Boolean).join(' · ')) + '</span>' +
        (ab ? '<button type="button" class="btn s" data-rpcodpl="' + esc(pk) + '">Ver la placa ›</button>' : '') + '</div>' +
        '<div class="rpd"><b>' + esc(it.descr || '—') + (it.cant && +it.cant !== 1 ? ' <span class="rpc">× ' + esc(it.cant) + '</span>' : '') + '</b><span>' + esc(it.codigo || '') + '</span>' + rpPasos(it) + '<span class="rpestl">' + esc(rpInfo(it.estado)[0]) + (it.fEsperada ? ' · llega ' + fmt(it.fEsperada) : '') + (it.obs ? ' · ' + esc(it.obs) : '') + '</span>' + rpFechasHTML(it) + '</div></div>'; }).join('')
      : '<div class="empty">No hay repuestos con el código «' + esc(v) + '».</div>';
  } catch (e) { box.innerHTML = '<div class="motivo">No se pudo buscar: ' + esc(e.message || e) + '</div>'; }
}
async function guardarRepNuevo(f) {
  const fd = new FormData(f), id = fd.get('rid'), descr = String(fd.get('descr') || '').trim().toUpperCase();
  if (!descr) return toast('Falta la descripción.');
  const xs = S.rep.get(S.rpModal) || [], os = abiertas().filter(o => norm(o.placa) === S.rpModal), o = os[0];
  const row = {descr, codigo:String(fd.get('codigo') || '').trim().toUpperCase() || null, cant:fd.get('cant') === '' ? null : +fd.get('cant'), estado:fd.get('estado') || 'POR PEDIR',
    f_esperada:fd.get('f_esperada') || null, obs:String(fd.get('obs') || '').trim() || null, updated_at:new Date().toISOString()};
  { const p0 = id ? S.repRows.get(String(id)) || {} : {}, v = k => String(fd.get(k) || '').trim(), pas = rpInfo(row.estado)[1];
    if (v('f_entrega') && v('f_entrega') > hoyS()) return toast('La fecha de entrega no puede ser después de hoy.');
    if (p0.fLlegada && v('f_entrega') && v('f_entrega') < p0.fLlegada) return toast('La entrega no puede ser antes de la llegada (' + fmt(p0.fLlegada) + ').');
    if (!id) row.f_inicio = hoyS();
    if (pas >= 2 && !p0.fLlegada) row.f_llegada = hoyS();
    row.ubic = v('ubic').toUpperCase() || null;
    row.recibido_por = v('recibido_por').toUpperCase() || (pas >= 2 && !p0.recibidoPor ? S.myName : null);
    row.entregado_a = v('entregado_a').toUpperCase() || null;
    row.f_entrega = v('f_entrega') || (pas >= 3 && !p0.fEntrega ? hoyS() : null); }
  await guard(async () => {
    let r;
    if (id) { const prev = S.repRows.get(String(id)); r = (await q(sb.from('repuestos').update(row).eq('id', id).select()))[0];
      if (o && prev && prev.estado !== row.estado) await addHist(o, 'repuesto', prev.estado, row.estado, descr); }
    else { const B = rpBase(); if (!B) return toast('No encontré el carro de esta placa.');
      Object.assign(row, B.row, {f_inicio:hoyS()});
      r = (await q(sb.from('repuestos').insert(row).select()))[0];
      if (o) await addHist(o, 'repuesto', '', row.estado, 'Nuevo repuesto: ' + descr); }
    if (r) { S.repRows.set(String(r.id), fromRow(r)); groupReps(); }
    if (document.activeElement) document.activeElement.blur();
    saved(id ? 'Repuesto actualizado.' : 'Repuesto agregado.');
  });
}
/* ---------- dashboard ---------- */
function dashboard() {
  const hoy = hoyS(), all = [...S.ord.values()], act = activos().map(o => ({o, e:evalO(o, hoy)}));
  const mes = hoy.slice(0, 7), entM = all.filter(o => o.estado === 'ENTREGADO' && (o.fSalida || '').startsWith(mes));
  const c = k => act.filter(x => x.e.nivel === k).length;
  const conG = entM.filter(o => o.fGilde), aT = conG.filter(o => o.fSalida <= o.fGilde);
  const cum = conG.length ? Math.round(aT.length / conG.length * 100) : null, lim = sigHab(hoy);
  $('#dbSub').textContent = 'Datos reales de la app al ' + fmt(hoy) + '.';
  $('#dbTitle').textContent = cum != null ? 'Este mes ' + cum + '% de las entregas salió a tiempo' : 'Dashboard gerencial';
  const cd = carrosDia(hoy), info = (t, n, c) => '<span class="chipal info"><i style="background:' + c + '"></i>' + t + ' <b>' + n + '</b></span>';
  $('#dbHero').classList.add('hide');  // el total y los entregados ya están en Carros en taller y en Metas
  const dt = S.dbTab || 'ent';
  $('#dbSeg').innerHTML = [['ent','Entregas'],['tal','Taller'],['eq','Equipo']].map(([k, t]) => '<button type="button" role="tab" data-dbt="' + k + '" aria-selected="' + (dt === k) + '"' + (dt === k ? ' class="on"' : '') + '>' + t + '</button>').join('');
  document.querySelectorAll('[data-dpanel]').forEach(el => el.classList.toggle('hide', el.dataset.dpanel !== dt));
  const meses = new Map(); ((S.stats && S.stats.meses) || []).forEach(m => { if (m.mes < '2026-11') meses.set(m.mes, {g:m.conGilde, a:m.aTiempo}); });
  all.filter(o => o.estado === 'ENTREGADO' && o.fSalida && o.fSalida >= '2026-11').forEach(o => { const k = o.fSalida.slice(0, 7); const m = meses.get(k) || {g:0, a:0}; if (o.fGilde) { m.g++; if (o.fSalida <= o.fGilde) m.a++; } meses.set(k, m); });
  const mn = ['ene','feb','mar','abr','may','jun','jul','ago','set','oct','nov','dic'];
  const mr = [...meses].sort((a, b) => a[0].localeCompare(b[0])).slice(-8), mx = Math.max(1, ...mr.map(x => x[1].g));
  $('#dbMes').innerHTML = mr.length ? mr.map(([k, m]) => '<div class="hb"><span>' + mn[+k.slice(5) - 1] + ' ' + k.slice(2, 4) + '</span><span class="t"><i style="width:' + (m.a / mx * 100) + '%;background:var(--verde)"></i><i style="width:' + ((m.g - m.a) / mx * 100) + '%;background:var(--rojo)"></i></span><span class="v">' + (m.g ? Math.round(m.a / m.g * 100) : 0) + '%</span></div>').join('') + '<div class="legend"><span><i style="background:var(--verde)"></i>A tiempo</span><span><i style="background:var(--rojo)"></i>Salieron tarde</span></div>' : '<div class="motivo">Sin datos todavía.</div>';
  // carros por mes (placas distintas)
  const byM = new Map(); const addM = (k, t, p) => { if (!k || k < '2026-01') return; const m = byM.get(k) || {ll:new Set(), sa:new Set()}; m[t].add(p); byM.set(k, m); };
  all.forEach(o => { addM((llegD(o) || '').slice(0, 7), 'll', norm(o.placa)); addM((salD(o) || '').slice(0, 7), 'sa', norm(o.placa)); });
  const cierre = new Map(); conteoVivo().forEach(r => cierre.set(r.dia.slice(0, 7), r.en_taller));
  const ms = [...byM].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
  $('#dbMov').innerHTML = ms.length ? '<div class="scroll"><table><thead><tr><th>MES</th><th>LLEGARON</th><th>SALIERON</th><th>EN TALLER AL CIERRE</th></tr></thead><tbody>' + ms.map(([k, m]) => '<tr><td>' + mn[+k.slice(5) - 1] + ' ' + k.slice(0, 4) + '</td><td class="n">' + m.ll.size + '</td><td class="n">' + m.sa.size + '</td><td class="n">' + (cierre.get(k) ?? '—') + '</td></tr>').join('') + '</tbody></table></div><p class="motivo">Cuenta carros (placas), no OT.</p>' : '<div class="motivo">Sin datos todavía.</div>';
  hbars('#dbCuello', count(act, x => x.o.etapa).slice(0, 14).map(([k, n]) => { const over = act.filter(x => x.o.etapa === k && x.e.flags.cuello).length; return [k, n - over, 'var(--cel)', over, n + (over ? ' (' + over + ')' : '')]; }));
  hbars('#dbAl', Object.keys(NIV).filter(k => k !== 'entregado').map(k => [NIV[k].t, c(k), NIV[k].c]));
  hbars('#dbSede', count(act, x => x.o.sede)); hbars('#dbCia', count(act, x => x.o.cia));
  const sumBy = (k, v) => { const m = new Map(); act.forEach(x => { const n = x.o[k] || '(sin asignar)'; m.set(n, (m.get(n) || 0) + (+x.o[v] || 0)); }); return [...m].sort((a, b) => b[1] - a[1]).map(r => [r[0], Math.round(r[1] * 10) / 10]); };
  hbars('#dbPl', sumBy('planchador', 'horas')); hbars('#dbPt', sumBy('pintor', 'panos'));
  const px = []; let d = hoy; for (let i = 0; i < 6; i++) { const n = act.filter(x => x.o.fGilde === d).length, r = act.filter(x => x.o.fGilde === d && ['naranja','roja'].includes(x.e.nivel)).length; px.push([fmt(d) + (i === 0 ? ' (hoy)' : ''), n - r, 'var(--cel)', r, String(n)]); d = sigHab(d); }
  hbars('#dbProx', px);
  hbars('#dbRepro', count(S.repro, x => x.falla).slice(0, 8).map(r => [r[0], r[1], 'var(--para)']));
  const byO = new Map(); S.hist.filter(h => h.tipo === 'cambio' && h.etapaAnt !== h.etapaNueva).forEach(h => { if (!byO.has(h.oid)) byO.set(h.oid, []); byO.get(h.oid).push(h); });
  const dur = new Map(); for (const [, ev] of byO) { ev.sort((a, b) => String(a.ts).localeCompare(String(b.ts))); for (let i = 0; i < ev.length - 1; i++) { const n = ev[i].etapaNueva, dd = hab(dOf(ev[i].ts), dOf(ev[i + 1].ts)); if (dd != null) { if (!dur.has(n)) dur.set(n, []); dur.get(n).push(dd); } } }
  const rr = [...dur].map(([k, v]) => { const a = Math.round(v.reduce((s, x) => s + x, 0) / v.length * 10) / 10; return [k, a, 'var(--cel)', 0, a + ' d · ' + v.length + ' casos (est. ' + (etCfg(k)?.max ?? '—') + ')']; });
  if (rr.length) hbars('#dbReal', rr); else $('#dbReal').innerHTML = '<div class="motivo">Aparecerá cuando los carros pasen de una etapa a otra en la app. Con esos datos se ajustan los tiempos estimados.</div>';
}

/* ---------- historial ---------- */
const HLAB = {cambio:'Estado / etapa', asignacion:'Asignación', fecha:'Fecha', avance:'Avance', registro:'Registro', repuesto:'Repuesto', movimiento:'Llegada / salida', trabajo:'Trabajo', reproceso:'Reproceso', otpc:'OT y PC'};
const HCOL = {cambio:'var(--cel)', asignacion:'var(--verde)', fecha:'var(--nara)', avance:'var(--rev)', registro:'var(--ink)', repuesto:'var(--entr)', movimiento:'var(--cel)', trabajo:'var(--verde)', reproceso:'var(--rojo)', otpc:'var(--para)'};
function historial() {
  const qn = norm($('#hQ').value), t = $('#hTipo').value;
  const base = S.hist.filter(h => !qn || norm(h.placa).includes(qn) || norm(h.ot).includes(qn));
  const tipos = count(base, h => h.tipo).filter(([k]) => k !== '(vacío)');
  $('#hHero').innerHTML = '<div class="tot"><b>' + base.length + '</b><span>cambios recientes' + (qn ? ' de esa placa' : '') + '</span></div><div class="chipsal">' +
    '<button type="button" class="chipal' + (!t ? ' on' : '') + '" data-ht="" aria-pressed="' + !t + '"><i style="background:var(--ink)"></i>Todos <b>' + base.length + '</b></button>' +
    tipos.map(([k, n]) => '<button type="button" class="chipal' + (t === k ? ' on' : '') + '" data-ht="' + esc(k) + '" aria-pressed="' + (t === k) + '"><i style="background:' + (HCOL[k] || 'var(--rev)') + '"></i>' + esc(HLAB[k] || k) + ' <b>' + n + '</b></button>').join('') + '</div>';
  const L = base.filter(h => !t || h.tipo === t), MAX = 300;
  $('#hBody').innerHTML = L.length ? L.slice(0, MAX).map(h => '<tr class="row" data-id="' + esc(h.oid) + '"><td class="bar" style="background:' + (HCOL[h.tipo] || 'var(--rev)') + '"></td>' +
    '<td class="c-pl"><b>' + esc(h.placa) + '</b><div class="sm">' + (h.ot ? 'OT ' + esc(h.ot) : 'sin OT') + '</div></td>' +
    '<td class="c-di nw">' + fmtTs(h.ts) + '</td>' +
    '<td class="c-et"><span class="tag" style="margin:0 0 4px">' + esc(HLAB[h.tipo] || h.tipo) + '</span><div>' + (h.antes ? esc(h.antes) + ' <b>→</b> ' : '') + esc(h.ahora || '') + '</div></td>' +
    '<td class="c-x">' + (h.obs ? esc(h.obs) : '<span class="motivo">—</span>') + '</td>' +
    '<td class="c-fg" data-lbl="Por ">' + esc(h.usuario || userName(h.uid)) + '</td></tr>').join('')
    : '<tr><td colspan="6"><div class="empty">Todavía no hay cambios registrados.</div></td></tr>';
  $('#hMore').textContent = (L.length > MAX ? 'Se muestran ' + MAX + ' de ' + L.length + '. ' : '') + 'La app guarda los últimos 800 cambios aquí; el historial completo de cada carro está en su ficha.';
}

/* ---------- configuración ---------- */
function config() {
  $('#cSinAct').value = S.cfg.sinAct || 3; $('#cFer').value = (S.cfg.feriados || []).join(', ');
  const dis = can('cfg') ? '' : ' disabled';
  $('#cEt').innerHTML = (S.cfg.etapas || DEF_ET).map((e, i) => '<tr><td><b>' + esc(e.n) + '</b></td><td><select data-ei="' + i + '" data-k="g"' + dis + '>' + Object.keys(GR).map(g => '<option value="' + g + '"' + (g === e.g ? ' selected' : '') + '>' + GR[g] + '</option>').join('') + '</select></td><td><input type="number" min="0" style="width:90px" data-ei="' + i + '" data-k="resta" value="' + (e.resta ?? '') + '"' + dis + '></td><td><input type="number" min="0" style="width:90px" data-ei="' + i + '" data-k="max" value="' + (e.max ?? '') + '"' + dis + '></td><td><input data-ei="' + i + '" data-k="area" value="' + esc(e.area) + '"' + dis + '></td></tr>').join('');
  $('#bCfgSave').disabled = !can('cfg');
  const P = [...S.perf.values()].sort((a, b) => (a.rol === 'PENDIENTE' ? -1 : 0) - (b.rol === 'PENDIENTE' ? -1 : 0) || String(a.nombre).localeCompare(String(b.nombre)));
  const roles = S.role === 'DEVELOPER' ? ROL_LIST : ROL_LIST.filter(r => r !== 'DEVELOPER');
  $('#cRoles').innerHTML = (P.length ? P.map(p => { const edit = can('cfg') && p.id !== S.me && !(p.rol === 'DEVELOPER' && S.role !== 'DEVELOPER'), ini = String(p.nombre || p.email || '?').trim().charAt(0).toUpperCase();
    return '<div class="urow"><span class="av">' + esc(ini) + '</span><span class="nm"><b>' + esc(p.nombre || 'Sin nombre') + '</b>' + (p.rol === 'PENDIENTE' ? ' <span class="tag w">NUEVO</span>' : '') + '<br><span class="motivo">' + esc(p.email || '') + '</span></span>' + (edit ? '<select data-rid="' + esc(p.id) + '" aria-label="Rol de ' + esc(p.nombre || '') + '">' + opts(roles, p.rol) + '</select>' : '<span class="pill" style="background:var(--ink)">' + esc(p.rol) + '</span>') +
      (can('cfg') && ['TRABAJADOR','CHOFER','SUPERVISOR','CONTROL DE CALIDAD'].includes(p.rol) ? '<label class="ps">Nombre en el taller <input data-pid="' + esc(p.id) + '" value="' + esc(p.persona || '') + '" list="lPers" placeholder="ej. ELOY" style="flex:1;max-width:260px"></label>' : (p.persona ? '<span class="ps">Nombre en el taller: ' + esc(p.persona) + '</span>' : '')) + '</div>'; }).join('') : '<div class="motivo">Sin usuarios.</div>') +
    '<datalist id="lPers">' + personas().map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>';
  const np = P.filter(p => p.rol === 'PENDIENTE').length; $('#cntPend').textContent = np; $('#cntPend').classList.toggle('hide', !np || !can('cfg'));
  const tab = S.cTab || 'usu';
  $('#cSeg').innerHTML = [['usu','Usuarios', np ? np + ' nuevos' : P.length], ['eta','Etapas', (S.cfg.etapas || DEF_ET).length], ['lis','Listas', new Set(S.catRows.map(r => r.lista)).size], ['umb','Alertas y feriados', '']].map(([k, t, n]) => '<button type="button" role="tab" data-ctab="' + k + '" aria-selected="' + (tab === k) + '"' + (tab === k ? ' class="on"' : '') + '>' + t + (n !== '' ? ' <b>' + n + '</b>' : '') + '</button>').join('');
  document.querySelectorAll('[data-cpanel]').forEach(p => p.classList.toggle('hide', p.dataset.cpanel !== tab));
  $('#bCfgSave').classList.toggle('hide', !['eta','umb'].includes(tab));
}

/* ---------- trabajador: mis trabajos ---------- */
function misView() {
  const qn = norm($('#misQ').value), ent = $('#misEnt').checked, hoy = hoyS();
  const act = S.mis.filter(x => !CERR.includes(x.estado));
  const tot = (esp) => Math.round(act.filter(x => x.especialidad === esp && !x.sinPago).reduce((s, x) => s + (+x.cantidad || 0), 0) * 10) / 10;
  $('#misSub').textContent = (S.persona ? 'Asignado como ' + S.persona + '. ' : '') + 'Solo ves tus propios carros, con tus horas o paños.';
  $('#misKpis').innerHTML = kpisHTML([['Carros en proceso', placasDe(act).size, 'var(--cel)'], ['Horas de planchado en proceso', tot('PLANCHADO'), 'var(--cel)'], ['Paños de pintura en proceso', tot('PINTURA'), 'var(--cel)'], ['Atrasados', act.filter(x => x.fGilde && x.fGilde < hoy).length, 'var(--rojo)']]);
  // lo ENTREGADO (por fecha de salida: la del chofer o la F. salida), como se paga: quincena actual, la anterior y el mes
  const M3 = ['ene','feb','mar','abr','may','jun','jul','ago','set','oct','nov','dic'], dd = d => +d.slice(8, 10), ult = (y, m) => new Date(y, m, 0).getDate();
  const y = +hoy.slice(0, 4), m = +hoy.slice(5, 7), mm = hoy.slice(0, 7), q1 = dd(hoy) <= 15;
  const qAct = q1 ? [mm + '-01', mm + '-15', '1–15 ' + M3[m - 1]] : [mm + '-16', mm + '-' + ult(y, m), '16–' + ult(y, m) + ' ' + M3[m - 1]];
  const pm = m === 1 ? [y - 1, 12] : [y, m - 1], pmm = pm[0] + '-' + String(pm[1]).padStart(2, '0');
  const qAnt = q1 ? [pmm + '-16', pmm + '-' + ult(pm[0], pm[1]), '16–' + ult(pm[0], pm[1]) + ' ' + M3[pm[1] - 1]] : [mm + '-01', mm + '-15', '1–15 ' + M3[m - 1]];
  const ent0 = S.mis.filter(x => x.estado === 'ENTREGADO' && x.fSal && !x.sinPago);
  const sumE = (esp, a, b) => Math.round(ent0.filter(x => x.especialidad === esp && x.fSal >= a && x.fSal <= b).reduce((s, x) => s + (+x.cantidad || 0), 0) * 100) / 100;
  const carE = (a, b) => placasDe(ent0.filter(x => x.fSal >= a && x.fSal <= b)).size;
  const mis = ['PLANCHADO','PINTURA'].filter(k => S.mis.some(x => x.especialidad === k)), U = {PLANCHADO:'Horas', PINTURA:'Paños'};
  $('#misEntK').innerHTML = mis.length ? '<h3 class="misenth">Entregado (para tu pago)</h3><div class="kpis">' + kpisHTML(mis.flatMap(k => [[U[k] + ' entregadas · ' + qAct[2], sumE(k, qAct[0], qAct[1]), 'var(--verde)'], [U[k] + ' entregadas · ' + qAnt[2], sumE(k, qAnt[0], qAnt[1]), 'var(--navy)'], [U[k] + ' entregadas · ' + M3[m - 1] + ' completo', sumE(k, mm + '-01', mm + '-31'), 'var(--cel)']]).concat([['Carros entregados · ' + qAct[2], carE(qAct[0], qAct[1]), 'var(--verde)']])) + '</div>' +
    '<p class="motivo">Cuenta los carros que ya salieron del taller, por su fecha de salida.</p>' : '';
  // botón "Pintar hoy" / "Planchar hoy": sus carros que ya están en esa etapa del taller
  const HOYB = {PINTURA:['Pintar hoy', 'var(--cel)', '🎨'], PLANCHADO:['Planchar hoy', 'var(--nara)', '🔨']};
  const tocaHoy = (x, esp) => x.especialidad === esp && !CERR.includes(x.estado) && x.etapa !== 'PINTADO' && (etCfg(x.etapa) || {}).area === esp;
  const esps = Object.keys(HOYB).filter(k => act.some(x => x.especialidad === k)); if (!esps.includes(S.misHoy)) S.misHoy = '';
  $('#misHoy').innerHTML = esps.map(k => { const n = placasDe(act.filter(x => tocaHoy(x, k))).size;
    return '<button type="button" class="chipal' + (S.misHoy === k ? ' on' : '') + (n ? '' : ' zero') + '" data-mishoy="' + k + '" aria-pressed="' + (S.misHoy === k) + '"><span aria-hidden="true">' + HOYB[k][2] + '</span>' + HOYB[k][0] + ' <b>' + n + '</b></button>'; }).join('');
  const L = S.mis.filter(x => (S.misHoy ? tocaHoy(x, S.misHoy) : (ent || !CERR.includes(x.estado))) && (!qn || norm(x.placa).includes(qn) || norm(x.ot).includes(qn)))
    .sort((a, b) => CERR.includes(a.estado) - CERR.includes(b.estado) || String(a.fGilde || '9').localeCompare(String(b.fGilde || '9')));
  $('#misList').innerHTML = L.length ? L.slice(0, 300).map(x => { const d = x.fGilde ? hab(hoy, x.fGilde) : null, cerr = CERR.includes(x.estado);
    const k = cerr ? 'var(--entr)' : d == null ? 'var(--rev)' : d < 0 ? 'var(--rojo)' : d <= 1 ? 'var(--amar)' : 'var(--verde)';
    return '<div class="vc' + (!cerr && d != null && d <= 0 ? ' blink' : '') + '" style="--k:' + k + '"><div class="r"><h3>' + esc(x.placa) + '</h3>' + estHTML(x.estado) + '</div><div class="r"><span>OT ' + esc(x.ot || '—') + ' · ' + esc(x.modelo || '') + '</span></div><div class="r"><span>Etapa: <b>' + esc(x.etapa || '—') + '</b></span></div><div class="r"><span>Entrega ' + (fmt(x.fGilde) || '—') + '</span><b>' + (cerr ? '' : d == null ? '' : d < 0 ? (-d) + ' día(s) de atraso' : d === 0 ? 'sale hoy' : 'faltan ' + d + ' día(s)') + '</b></div><div class="r" style="border-top:1px solid var(--line);padding-top:6px;margin-top:8px"><span>' + (x.especialidad === 'PLANCHADO' ? 'Planchado' : 'Pintura') + '</span><b>' + num(x.cantidad) + (x.especialidad === 'PLANCHADO' ? ' h' : ' paños') + (x.sinPago ? ' · sin pago' : '') + '</b></div>' + erpCards(x.placa, x.ot, x.especialidad === 'PLANCHADO' ? ['01','04'] : ['02'], 'Lo que te toca') + '</div>'; }).join('') :
    '<div class="empty">' + (S.persona ? 'No tienes carros en esta lista.' : 'Administración todavía no puso tu "Nombre en el taller". Pídele que lo complete en Configuración.') + '</div>';
}


/* ---------- detalle de la orden traído del ERP (reporte 17. Detalle de Ordenes) ---------- */
const ERPA = {'01':['Planchado',' h','var(--c01)'],'02':['Pintura',' paños','var(--c02)'],'03':['Terceros','','#785c34'],'04':['Mecánica','','#4a6a8a'],'05':['Repuestos','','var(--mute)']};
// quién trabaja el carro (planchador y pintor de sus OT abiertas), sin montos
const rpQuien = os => { const u = f => [...new Set(os.map(f).filter(x => x && x !== 'S/P'))].join(' / ');
  return [u(o => o.planchador) && 'Planchado: ' + u(o => o.planchador), u(o => o.pintor) && 'Pintura: ' + u(o => o.pintor)].filter(Boolean).join(' · '); };
// trabajo de cada OT del carro: etapa, quién lo trabaja y lo que hay que hacer (planchado, pintura, terceros, mecánica)
function rpTrabajoHTML(os) {
  const sinCargar = os.some(o => o.ot && !(S.erpOt && S.erpOt.has(String(o.ot))));
  if (sinCargar) erpLoad(os.map(o => o.placa), os.map(o => o.ot)).then(() => { if (S.rpModal && $('#mdRep').classList.contains('on')) repuestos(); });
  return '<details class="rptrab" open><summary>Trabajo del carro</summary>' + os.map(o => {
    const L = ((o.ot && S.erpOt && S.erpOt.get(String(o.ot))) || []).filter(r => r.codigo !== '05' && r.descripcion);
    const per = [['Planchado', o.planchador], ['Pintura', o.pintor], ['Terceros', o.tercero], ['Mecánica', o.mecanica]].filter(x => x[1] && x[1] !== 'S/P' && isNaN(+x[1]));
    return '<div class="rptot"><div class="rpth"><b>' + (o.ot ? 'OT ' + esc(o.ot) : 'Sin OT') + '</b><span class="pill" style="background:' + (ESTC[o.estado] || '#5b6573') + '">' + esc(o.estado || '—') + '</span><span>' + esc(o.etapa || '') + '</span>' + (llegD(o) ? '<span class="sm">llegó ' + esc(fmt(dOf(llegD(o)))) + '</span>' : '<span class="sm">todavía no llega</span>') + '</div>' +
      '<div class="rpper">' + (per.length ? per.map(([k, v]) => '<span><small>' + k + '</small><b>' + esc(v) + '</b></span>').join('') : '<span class="motivo">Sin trabajadores asignados todavía.</span>') + '</div>' +
      (L.length ? '<div class="rpdesc">' + L.map(r => '<div><i style="background:' + ((OT_COD[r.codigo] || [])[1] || 'var(--mute)') + '"></i><b>' + esc((OT_COD[r.codigo] || [ERPW[r.codigo] || r.codigo])[0]) + '</b><span>' + esc(String(r.descripcion).replace(/^(PLANCHADO|PINTURA|TERCEROS|MECANICA)\s*/i, '')) + '</span></div>').join('') + '</div>'
        : '<div class="motivo">' + (sinCargar ? 'Cargando el trabajo…' : 'Esta OT no tiene el detalle del trabajo.') + '</div>') + '</div>'; }).join('') + '</details>';
}
const ERPW = {'01':'PLANCHADO','02':'PINTURA','03':'TERCEROS','04':'MECANICA','05':'REPUESTOS'};
async function erpLoad(placas, ots) {
  if (!sb) return; S.erp = S.erp || new Map(); S.erpOt = S.erpOt || new Map();
  const need = [...new Set(placas.map(norm).filter(Boolean))].filter(p => !S.erp.has(p)), needO = [...new Set((ots || []).map(x => String(x || '').trim()).filter(Boolean))].filter(o => !S.erpOt.has(o));
  if (!need.length && !needO.length) return;
  try { const d = await q(sb.rpc('erp_detalle_de', {p_placas:need, p_ots:needO}));
    need.forEach(p => S.erp.set(p, [])); needO.forEach(o => S.erpOt.set(o, []));
    d.forEach(r => { if (S.erp.has(r.placa_n) && need.includes(r.placa_n)) S.erp.get(r.placa_n).push(r); if (needO.includes(r.ot)) S.erpOt.get(r.ot).push(r); }); } catch (e) { /* sin detalle del ERP todavía */ }
}
const erpReset = () => { S.erp = new Map(); S.erpOt = new Map(); };
// la misma placa con un error de tipeo (0 por O, letras cambiadas de lugar, VIN)
const placaParecida = (a, b) => { a = norm(a).replace(/O/g, '0'); b = norm(b).replace(/O/g, '0'); return !!a && !!b && (a === b || a.includes(b) || b.includes(a) || [...a].sort().join('') === [...b].sort().join('')); };
function erpGroups(placa, ot) { // todas las OT abiertas de la placa en el ERP (la de la app primero)
  const byP = ((S.erp && S.erp.get(norm(placa))) || []), byO = ot && S.erpOt ? (S.erpOt.get(String(ot)) || []).filter(r => placaParecida(r.placa_n, placa)) : [];
  const seen = new Set(), rows = byP.concat(byO).filter(r => { const k = r.ot + '|' + r.codigo + '|' + r.seq; if (seen.has(k)) return false; seen.add(k); return true; }); if (!rows.length) return [];
  const all = [...new Set(rows.map(r => r.ot))], o = ot ? String(ot) : null;
  if (o && all.includes(o)) return [rows.filter(r => r.ot === o).sort((a, b) => a.codigo.localeCompare(b.codigo) || a.seq - b.seq)];
  let keys = all.filter(k => rows.some(r => r.ot === k && r.estado === 'ABIERTA'));
  if (!keys.length) keys = [all.sort((a, b) => (+b || 0) - (+a || 0))[0]];
  keys.sort((a, b) => (b === o) - (a === o) || (+b || 0) - (+a || 0));
  return keys.map(k => rows.filter(r => r.ot === k).sort((a, b) => a.codigo.localeCompare(b.codigo) || a.seq - b.seq));
}
const erpCards = (placa, ot, only, titulo) => erpGroups(placa, ot).map(g => erpCard(g, only, titulo, placa)).join('');
function erpItems(r) {
  let L = String(r.descripcion || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const w = ERPW[r.codigo];
  if (L.length && w) { const f = L[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); if (f === w) L.shift(); else if (f.startsWith(w + ' ')) L[0] = L[0].slice(w.length).trim(); }
  if (r.codigo === '05') L = L.flatMap(x => x.split(/\s+-\s*(?=\S)/)).map(x => x.replace(/^-\s*/, '').trim()).filter(Boolean);
  return L;
}
function erpCard(rows, only, titulo, placa) {
  if (!rows.length) return '';
  const by = {}; rows.forEach(r => (by[r.codigo] = by[r.codigo] || []).push(r));
  const bloque = c => { const a = ERPA[c] || ['Código ' + c, '', 'var(--rev)'], rs = by[c], cant = a[1] && rs.some(r => r.cantidad != null) ? rs.reduce((s, r) => s + (+r.cantidad || 0), 0) : 0;
    return '<div class="erpb" style="--k:' + a[2] + '"><div class="erpt"><b>' + a[0] + '</b>' + (cant ? '<span title="Lo que dice el ERP">' + num(cant) + (cant === 1 && a[1] === ' paños' ? ' paño' : a[1]) + ' en el ERP' + (rs[0].estado === 'C' ? ' (cobro)' : '') + '</span>' : '') + '</div><ul>' + rs.flatMap(erpItems).map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>'; };
  const cods = Object.keys(by).sort(), mine = only ? cods.filter(c => only.includes(c)) : cods, rest = cods.filter(c => !mine.includes(c));
  const fc = rows.map(r => r.cargado_at).sort().pop();
  return '<div class="erp"><div class="erph"><b>' + (titulo || 'Qué hay que hacer') + '</b><span class="motivo">OT ' + esc(rows[0].ot) + ' · del ERP' + (fc ? ', cargado ' + fmtTs(fc) : '') + (rows.some(r => r.origen === 'MANUAL') ? ' · agregado a mano' : '') + '</span></div>' +
    (placa && rows[0].placa_n && rows[0].placa_n !== norm(placa) && S.role === 'DEVELOPER' ? '<div class="motivo">En el ERP esta OT figura con la placa <b>' + esc(rows[0].placa_n) + '</b>.</div>' : '') +
    (mine.length ? mine.map(bloque).join('') : '<div class="motivo">Esta orden no tiene líneas de tu especialidad.</div>') +
    (rest.length ? (only ? '<details class="erpm"><summary>Ver la orden completa</summary>' + rest.map(bloque).join('') + '</details>' : '') : '') + '</div>';
}
const ERPNO = '<div class="motivo">Todavía no hay detalle del ERP para esta placa. Se carga desde «Carros en taller» con «Cargar ERP».</div>';
async function cargarErp(file) {
  const out = $('#erpRes'); if (!file) return;
  if (!window.XLSX) { out.innerHTML = '<div class="note warn">No se pudo cargar el lector de Excel. Revisa tu conexión.</div>'; return; }
  out.innerHTML = '<div class="motivo">Leyendo el Excel…</div>';
  try {
    const wb = XLSX.read(await file.arrayBuffer(), {cellDates:true}), ws = wb.Sheets[wb.SheetNames[0]];
    const R = XLSX.utils.sheet_to_json(ws, {defval:null, raw:true});
    if (!R.length || !('No.OT' in R[0]) || !('Descripcion' in R[0]) || !('Codigo' in R[0])) { out.innerHTML = '<div class="note warn">Este no parece el Excel del reporte <b>17. Detalle de Ordenes</b> del ERP. Expórtalo desde ahí con el botón verde.</div>'; return; }
    const dt = v => { if (v instanceof Date) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0');
      const m = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : ''; };
    const cnt = {}, P = [];
    R.forEach(r => { const ot = String(r['No.OT'] ?? '').trim(), c = String(r['Codigo'] ?? '').trim(); if (!ot || !c) return;
      const k = ot + '|' + c; cnt[k] = (cnt[k] || 0) + 1;
      P.push({ot, codigo:c, seq:cnt[k], placa:String(r['Placa'] || '').trim(), descripcion:String(r['Descripcion'] || '').trim(), cantidad:r['Cantidad'] ?? '',
        estado:String(r['Estado'] || '').trim(), f_orden:dt(r['Fec.Orden']), f_cierre:dt(r['F_cierre']), marca:String(r['Marca'] || '').trim(), modelo:String(r['Modelo'] || '').trim()}); });
    if (!P.length) { out.innerHTML = '<div class="note warn">El Excel no tiene líneas de órdenes.</div>'; return; }
    out.innerHTML = '<div class="motivo">Guardando ' + P.length + ' líneas…</div>';
    const res = await q(sb.rpc('cargar_erp', {p:P})); erpReset();
    out.innerHTML = '<div class="note ok">Listo: <b>' + res.ots + '</b> órdenes (' + res.lineas + ' líneas) cargadas. <b>' + res.en_app + '</b> ya están en la app; las demás se verán cuando su placa se registre.</div>';
    if (S.ficha) ficha(S.ficha, true);
  } catch (e) { out.innerHTML = '<div class="note warn">No se pudo cargar: ' + esc((e && e.message) || e) + '</div>'; }
  finally { const f = $('#erpFile'); if (f) f.value = ''; }
}

/* ---------- buscar placa (trabajador y chofer) ---------- */
let bqT = 0;
function buscarPlaca() {
  clearTimeout(bqT); const v = $('#bqQ').value;
  if (norm(v).length < 2) { $('#bqList').innerHTML = '<div class="motivo">Escribe al menos 2 letras o números de la placa.</div>'; return; }
  bqT = setTimeout(async () => { try { const d = await q(sb.rpc('buscar_placa', {p_placa:v})); if (v !== $('#bqQ').value) return;
    $('#bqList').innerHTML = d.length ? d.map(x => '<div class="vc" style="--k:' + (ESTC[x.estado] || 'var(--cel)') + '"><div class="r"><h3>' + esc(x.placa) + '</h3>' + estHTML(x.estado) + '</div><div class="r"><span>' + esc([x.modelo, x.color].filter(Boolean).join(' · ') || 'Sin datos del modelo') + '</span><span>' + esc(x.sede || '') + '</span></div><div class="r"><span>Etapa: <b>' + esc(x.etapa || '—') + '</b></span><span>Entrega ' + (fmt(x.f_gilde) || '—') + '</span></div>' + (x.llegada_ts ? '<div class="motivo">Llegó: ' + fmtTs(x.llegada_ts) + '</div>' : '') + '<div data-erpp="' + esc(norm(x.placa)) + '"></div></div>').join('') : '<div class="empty">No hay ningún carro en el taller con esa placa.</div>';
    if (d.length) { await erpLoad(d.map(x => x.placa)); if (v !== $('#bqQ').value) return; document.querySelectorAll('#bqList [data-erpp]').forEach(el => { el.innerHTML = erpCards(el.dataset.erpp) || ERPNO; }); }
  } catch (e) { $('#bqList').innerHTML = '<div class="note warn">No se pudo buscar: ' + esc(e.message || e) + '</div>'; } }, 300);
}
// paleta formal de lo que se imprime: azul marino, dorado y gris
const PC = {NAVY:[15,35,64], ORO:[176,141,87], GRIS:[91,101,115], CREMA:[243,241,236], CREMA2:[249,248,245], LINEA:[222,217,206], TINTA:[26,28,32], ROJO:[155,34,38], AMBAR:[176,112,32], VERDE:[46,107,79], AZUL:[31,78,121], MORADO:[94,60,110]};
const SITC = {'ATRASADO':PC.ROJO,'HOY SE ENTREGA':PC.AMBAR,'EN FECHA':PC.VERDE,'AVANCE':PC.AZUL,'PARALIZADO':[110,24,28],'PENDIENTE':PC.ROJO};
const NIVRGB = {roja:PC.ROJO,naranja:PC.AMBAR,paralizado:PC.MORADO,amarilla:[201,162,39],revisar:[138,143,150],verde:PC.VERDE,entregado:PC.NAVY};
// logo real de la app (negro sobre blanco) para los PDF
const LOGO_PDF = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAkkAAACGCAYAAADJoR58AAApqUlEQVR42u2dd5xkRbn+v6e7dxd2V8LCsgSJIki4iAIqiIJiQBBFBdSrBBUR8Yokw5UgQRC4KgYwAQYuqLiKgZ+IgiL+QPRekQwiguS4xGXjdJ9z/3jfcmqL07MzuxP6nH6ez+d8erb7zGxXnaq3nnrDUxnw38AaQM4gMuAk4Gr/uUBYVjS8b/cCPgLMA5oVbk8OTAZuAz4FzK/xGMn8ilHUsK1l7SSxCcLY9Hna90WXe8vGn57PxNl0+mS+dLMNY41iiPkwrmgBuwKrl3x2btRJIknLN8gANgZ2rlG7Zvn4qTOKPhn7heb4uNmChr+2R6HPG9EmTM9wfDeK/YKJHldNH+MxacrHk0C1gAXRJIsZY0dzYVTR9n4eACZVuB0dH7iL+uCZrQY8LzGK9/fSLmeUMANYqcSb/KCPV2H5SFER2dhgV1f0zemqPs5WAaYD0/yzFdxmzHMbPQ94GpgDPAk87v/Oh/j/hLHBOr52FhFZXQA8UsO2ruxjNB9HUrbQx/t8ny+dYW4U8rEiSY1oYmVdXLzC6BnMcFV5Z9Go+fgIk+7TwN5OFAonh+cBn/G506k4UQrtPBzYzxflRvSMXwf8I7pPGP5cb3p/BgM/GdgEeBWwA7Cpk6MZTpCGi3nAU06S7gP+DFwJXAfMjf6/1lguHH2MJvBzJ7iB+Law1JQwh+oQfWl5W/YHjnIb2BhnkhSuZ4HH/LoDuB64y++Lx/iYjPmWxvy4kou8BoYrdyOQ90GIdBawbvLZccCtwIVuMOvgcV0DWK/k/cmatiNeQMPC2ca8QS8DdgPeBmxIuRe5iAh3NoT9aGKepmnuzdgK2N0/exS4DPgFcBXwUJfvJSz/xmJj97DEuKem7Z1RYgMnGgNOmG4EbgZucJL6z7EY8yJJ44fJPsGm1CRpcWofeBsHIlIbvClN4OtY4vqNNfGypO0slIu4TMmtgTCvCxyI5Xu+rMtmKSbjwfNUlCSuZslrnuSKBM/0LOC9ft3hROm7wB+i79VUGsWoYCEWho+fwaKap4nkJZ6ksbYPRckca/hGY22/dvXP7wN+heVS/4+P82w07JhI0vgl+V0BnIq5D6sebpsE3OvGoh9CpHHsu4PF6L+NJeLPqwFRSttZKNw+InIUdqzbOkk5IPE0dKL+LYaokspG4OXMS3Ljwhh8oV/7A792Un+pk+GsDzzB47FRbJQQ1X6wgROZOB7nTmfRZ4VvTA4CPgD8HvgmMHs0vEoiSeNXyniNX3VuI30SUukA2/jis68IRV9LexTAFsAxwFswD2ts0BuRkc5LbG4OLMYKAh5mMEl7vm9GpvvfXBXYCAvhtZKFuUh2+nkUnnuTX9cAnwcuij6TV0lYns1/Pka2r5F4ULMSkhZ7t5rJmN/Fr59hMjW3R2QvF0nq/d1HnYhRp4+fZdu9BjcC/xUlOgr0hXcxeBQ/6oZ4RZb0GjWSnW9471E32rdgIbG7gDuxZOx2FyMewnErAhtguU0vwUJ5mwIviLTXYu9G7F3aHvgJlkv3WSyXAyXlC8uwGc6Aj2Eem6ljsA5Mw6ptn+fXSj7XtsA8RusCM5P1tCjxsu4JvBo4ETjL59cybQ7uT0pUw/WOCXSxCQIT7C0Cy+mIk2rjK/dJNx94bUXnSvi+ZyXtDLZgM9mArsJ6bwRuisZDOynzb0efzcMSqvfzPm2Mcjn6G4AzgQdKxmfZ95sDHFEy3oWlY5IT3dDHYc78NnI61MGzHNpybDSm82gM7TJB32s6sLnPvyOx/KM8GedlP1+OhcOXyTkkkiQIIydJ8fv3Mlgd1hRJqvWYmIxVOAYDPJCQo3is3IrJRazfZRFqjlBOI05ebZWMtemYd/O3yTjttnD8BHi+iJJI0jKQpDd5Oycn0jajeTWjq9WF3DSx3NBvY7pu6TjPIwmXpyJe0xRJEoSxI0llO5fLMddzlcKqIkkjGw8zsTyHbp6a8PO1WHXbzC7qwdkoP8Nmyd98PZa4mpd4kuLF/U7glUq/EEkaIUnadYLGzFCbhBdix6ktKpmTgSjNxwoaRvTdRZIEYdnCbekC+aWK7cpFkoY/FtbHXPup9yheKO/DcpRayWIzXotmVjL2XosJThZDLBxPYvkb8iiJJPU6Sepmx+LvsQOmm1Qk37kTvY7IoySSJAhLJ0lhfjyLCfUVXUIa+1dosRFJGt442A64OyEWKXn+IVZ9lnqNmEDF7yzSNPvP6LuXecAWAh+UR0kkqYIkKfWqhjF/4hBE6Qlg6+E+L5EkQShfHL9TQpKeAt7uXoMi8SjkwDPAKypClESSlj4GtsByzrqRi6cw71GvJkHHz24nrKoubUtM9g6RR0kkqaIkqWzMHzHE3P0rVkk3ZIqECJAgLF24L8ZU4E/AwTxX4KzASlbPwc7l6khDiapKPHSw0vqfYyXH7Yg4hJ9vwXJ/vhp5bzo9eoxQEzvjbWcGj9SJtZzCAvgl4J3RQdaCQEWPzmoBXwROSOZm+PklwCeGI4EhT5IgDD/ctgArQQX43BC7lB9HlRmZPEmVIkgZdp7d9UN4Xa5ksDKsVbFxDZbgWiZdUGAH5e4ijxLyJFXTk1SWo3dmiY3LMXmOFwxl50SABIFlElXL3ID8v+jE93iX8g5MhbmjeUYVj2D4OvDixIMUnuVFwB6+waySiGgnIoHHAoclIpTBgzbdNwjrafwKNThUPsNy8u6KvKbhaJ6pwFFDkVsNfkFY9vOEOsCHgL/7YtlJwjXHYkdVKHRRHZLUxvIY3u4/tyKC0QQuw46ieSZSXqeCZ0k2gS9j4YYseT/HvGRnY8egZAobCxW21Q3MO3p8Ei0LKRL7YF7zUjstkiQILJdL+kHsQNN5yeGwwdX7LWAT7cipQigqx5KbT/GfmxGxaGKl9O/GtFaaFT7Oo4ja9F/AaUnORiB/b8COXFFunUDFc5QamG7YVdHcDZvZGcBuKHFbEBiL8EUTOzz00ORE+ODWnQVcgCV0o8WGXvUgFVily5mYijDR82wAjwDvAh6PjGsdQhEN4NNYgnqa3FoAR2MSCLnWC6Hi6RELsSTuONeukeRgd0SSBGFsiNK3sQTo2MMQduTbAl+IFhoRpd4jSTlWyr9l9JzisOohmFZSq0YHwhbRTvtg4J5o/Abi2AJOjxYVjV2hqnY6A67AVOZJ7PFLGTxaKhNJEgTGxJ37CQbduZ0oJNfBhPoOUdiNXqxmKzAhyLQcuIhydy5KEvTrNnYfdqK0KNl955hswHvkTRJq4j29ItkkFMAUYEeRJEEYW3fufOyk9/tKPEo55k3aSYnc9GKo7XBg1SRU2gBux1z0WY08SGXjtwVcCnwvqQAKn38CC0fm8iYJVFvW4IoSTypYWPk5vEgkSRAY1fLqfwLvjw5ZLKJFZQXgXGBteZToJdHITYH3RgSpiJ7pMQxWshV9UCp9MuZVakT9AaY8/u7kPUGoYnj5RkwpvxXZaICNk/tEkgSB0Q9dtIDLgeN4rqpxUHE+J0qM1a584nEksEpSFtzABCN/GnlW+kGl+F6s4i32nIWF5DBgZXmThIqTpCeAOUkUAExAdkpazSmSJAiMiUfpdKyqrZlo0HSAN2Fl5kWPK3JTcy9S7qR1ny73nB7llhX0T/jxPMwjmiZxbwG8NRq3glBFPOtXSpJm+oVIkiCM/W4lAz4CXFeSn9Rx78XeWCKw5uHEHcnyVsw70omeTQP4A3bURNZHBCnkYc0Bzi9J4C6AvaJ+ErkXqmibY5IUY0W/JAEgCOMUungaeB/wZLTQZNGp018HtlJ+EhOlrD0JO14kJbc5JgLajsKi/VaEcDYWlmgmHs9dgA36rE8Eaica+0yJh7jlNkEkSRDGiSg1gRuAg5JKobAQr+Y79tWVEDvuJAng34Adouqu4El5ALik5hVtSyP492FHsBTJmJ2KeZO0fghV3QDAoNRFSqCaCrcJAuMuNPljrGqokSga575QfzWamAphjB9Rej2mrp16RS5lSe9fv/bPBcl4DP20W5/laQn1GdPB/k4v+XyhX0uMbZEkQRgfj9JJvvi2ShS534WdRC39pPHdVe7UxcN0QZ+T1eA9ugb4R4lu0sbAOhKXFCo6tqcAK5UIRy7AtO5QuE0Qxn/BWYTpJ93ZxaP0Od+ht0WUxuUIkpUwL17qir8L01GJ9VPo09yNOZiCPEmV25rA1lpDhIqG2VeKSBIJSVookiQITJg36SFMtHBuksgdFqWzfZeuRG7GvKptO0wXJXXDX48l3Pe7J6kR9QfRGVfB27mthpJQUUxnyQPHw2ZoLiUJ3TLEgsC45if9Cfh4ouAcPEtrY0KTU3SY6JjvJjfD8pHSUva/RKS26PPxGvpjYTReQ19tGVUJapwKVZr7zwdmJeKxYF7kAQaVuCE6y0QY871ZkTGbBsyuR3tu2bvghCzXg10movRNLFxxcPReEJrcCTvj7T+Sg3KF0cX6LKkNFAzjLUpKfs4RDk9jR+rEC806TuYXaigJFcOrsFL/ts/74Cy6oWzuiySNG4fNCi14QhRiOwLYHHh1RJSCR+kjWJjjHBGlMatuWafEW/cs8KC6aYkcrbnAo8nOG0wraapIklBB7+ibWDKSFl6vFUmaKA9SlhUb/+juzSc1Gtvn7Xxh0WxW1z2dd2g0Ws2sM/DY1I0fv+zabbcdgCKDTOXAI8v3WAAciCk7rxl5NEIl0Rd9F/8/fXJ22Hj2/wqYyz3OSciwfIQHk5PBBSs2+Lekv2YBMzDByUyeN6EiobZ1Gcyni0PI92KpEM+Z+yJJY4y9Z9OYDZ1W0dyjtfLqp7afeqzIqkySsozGitNoz597/dOPbnAVMKBjWpf5INw7gAOAX7DkgbcFllh4PuYafkREaVQx1Rf41JM01/tao3lJQnQv5Qnwq2MSAYJQlarW9/smKY889y3g58C8MjsrkjR+0ba86AwURZYN0GlPqnBLOkVnoJkpBLS8CKX+vwY+DXw+iZF3gBdi+Ut7lSQZCsu+6DcZTI4nEZPrKMT5HDxFeZ7WNHWNQHWOIlkfywMtovEc5FYu6VYso+q28XbDFEUWKStX8CoyyLTTZlSlAb4A/NAJUjua2B3sANajJQswqphEyUGWlB96KZQI7DHokRMEKhJm/zgWJs4Tj9FtWFpDqcK+PEnjt4ctKAoTqLPXqjbEvn8hj8YoCk1mwCHAFljuR5yf1AGOxfKTfpoQKWHZ0GLJaq1YJ0WVbc/FXLrrzQgCPa6L1nG7emDiPQraX19j8DDnjkjShFGLrJVNXiHLGo3JWbPC3Z7nrWzyFFi8YIqe6qh5kxrYWWHvAa4EVonIU+affxPLYbpZ4aBRFZUsK3sXKK0KoiSMIQj0cJitg+Ufno2F2PPIY9Twzee3hjqnUSRpjDH7X7pI+cPtZ574R9HJ55IvalU5J6kzf+4KRVHcOvnZjhKJRzfsdhOmj3RBFF4LbuGZmCTALlj4Q/lJLFc+2AJg1aQPp0vEk5F4jOapa4QeJ0jTMXHCl0fEKD5y6Bhg8VCFMSJJY4199ukA3HrLeudtzuzvr7Hz3pUnFs/+/dpso1W3yWfvk3UiDShh+XfrLeD7wFbAJ0v0k14OfAX4QJSMqL5fdpKU4nnqGpEkgaoXZzQigvRD4LVRUUxsa78AXLy0ymGRpPHCCVl+KyzmhHo051o90bEiSg3f3WyFiZ6litzvx1zEX1bYjWVVkW5TLoI4GWkkMUSCdiaSJND73qMO8ArgDH/NI64TyNKVWEHMUj3yqpYRhN5cxA/CzhJqRot22PGcCuwcEShhZFhMecXWVGDlRFlaMLFThpAGEISJJEaNaJM5FTgOuMIJUlwVHAjSDcB+wCKRJEGgsvlJ92Neo/mJKnRQjP4esJ6kAVjWkvaHk2NiwBLm10N5SSlp36TLcSVzlPAuMP6htGaiJ5djofL3Ab8FTnAb2YlEegNBug54MyaQOiyBXhlXQaBn85OuBA6LKi+KyLO0HvAdTO8n06I+7EW/5f13d8kCvxLlZ7r1c39Nxo5ySOUS7kThNvrcg9Mao6sZFa1kyXjM3T62/edtgZOxqt9vM+g9KhIvfAu4Gni7b0Cbww2rKydJEHqXKDWx0tVtgA8lidxtLCHxREwkTYncIzvD6e7o31nUty9I9FXoY4mEHPMirVziXbpHJIl+V2FvM36abU1M4X0TYDPscPCtgZ0iYdgi8sQXSbL2VzG9uadHmsspkiQIvbuLDyWrR2FiaDtEi3nwiByFxdjPVyL3iEJIdycGNby/TUSaEEliO6xKqEjCwXdGu3WNuf7Drliu2licKbkqJnkyE9M4mgmsgR3TNL0kDzNNOQh2swXcAhwP/DjaFHVGqjwrCELvLugN7LiM/YA/AGtHRiDccxZwK/BXHYTLcHK+AK7HBDxXi/oZzH0/zftcWlTwssSzGRao6xSWpF+9sGAVuBN9UkGeVP42ovF5LyaX8l3g8RJ9JJEkQaBesgB3Ah/EjiZpRgt7juXSnItVvD0jorRUkpRhlYN3RCQpEKItsHyv2/qYJGVYqGIa8JJkgWxgRzhcJ7mEvrdL+RiTsayEnGXJSQQk6u9/AX7O4FEjLK+3U4nbglCNhb2FnVR9fJJ/FHJntga+Ic/HiIzwlcl7oT/37PN+DOvC5k6SioR43wvcPtRRDkLfVJqNxRUXogSPUV7CV8IcfRrLOXod8Grgs06QGqORWyiSJAjV8ih9DlORjaszwk7pXZgbPJeXeFi4pIsm0l4MCkvSx3lboR/yZOG6DPM0af3obyLdHIcrrnrrlHh3C6yA4Ays/H+h/14WkSuW9zRsQRCqsXCFherDWIXHi6MdVtgxHYPlJl2isNtSScB1mHr5i5Pkzy2B7TFPU2scK3h6xUMQtLj2SjbTgSRdKH2kvp43mROSexg8NJZRFntd4IRnEVZJdw/wIHAI8O9RjlyO5WmeC7zRv2NntMfm/ZFLq4iud8jbJNC/GiBgSX9FFH8vfPK+aALnRjNKMH4m0g2JjcODDJayN4fhST4r+f3Q1s1qbANCv5zibR2IyoYLTIOq0Yf2L2yc901CHUGX5hoGvWz9mLQ9CXg00ewpnDS0atQvoS3HJjYw2IbXT9D3moGFemN7FebsZ4Zh81C4TRDoC/2kvwAHJ7H74E1aCzgPU6EtNM+HxC9959qK+qoA9gE27bP+CyGKFTFvZRGF2oIn8+dJfwn9u5HMnDRmY3Q1EoXtSViu0UeiTU1s9z6F6SaN6ikEMp6CQGUTub8PnJYkJ4b8pB2A05NjN4QlyWaGqfBek4Q0C+wMqMP7jAiE8OyuWLgxVi1u+gL1Y1W1CUkp/lhdeaKwPeB273LMA9xM8uVWAM5hyYpVkSRB6FPjFDxKJwC/icQlY6J0MCYboINwh65yO71LXs6+mJhi3gf9F7xI0zAVdxIvZYblIv1DuW5CDxSwnIzlDMYaSR1gY+BLkYcpE0kShP7exS3ADsL9Z+JRCmGjLwGvFFEaMhn+d8BVUf8FwrCCE6jWaO5M6V0vUoGdFbhlUknUwA4FPkNeSaFH5uwAdlTTExFpD/P3vdhht6MSdhNJEgQqHXZrAg8AB/hCliV5JFOxgx9njXasvkaK5gudAMThtuDK3xl4TxedljoRpA6W7P/xhBCGsXQOJr4pbSSBHsnLvB04IsmZC2T/i1hO4XLbPBlMQaiHwfgD8InISBAdhLsJViI7KdG7EQaN6EVYUnIjyUPKMW2qjWrqjQvjYQqmUrxyksDewCqgP69xI/Sg3fseS55bGQjTKk7spy6vzRNJEoT6GIyzgLMTGf4gwrY7cJLCbkOShaMx9V4SorAW5o1bsYZhtzBWjgbekIhEhrYeD9wnL5JAb4bePoZ5lZpJ2G1HH9fL5U0SSRIEanUm2WFYxVYzyU/qYJ6mvX0hlJDsc08NvxXLQSqrFtwJODW6N6sJQWpjopHHJAnqYWH5LSYn0VDJv9CjNu8JrEhlIMmjy4FPOvlfZqIkkiQI9dpVzQcOBB4pKZEF+Dp2JldbHqVSonRGJAyYJyTzUCxnpw7euOBh3BnzkpFUuTUw0cSgSSOFbaGX8zJ/j53ZliVht+BhX2tZOY9IkiDUTz/pb1jpfyq4VmAaIhcAqyp0UnrkwgInmQ8l1W5Nv+d037W2I0G9KhKkNvBSTGsrFR0NffFRLIyhkn+h1+duE9OM+120AWhGsgBfXFbNOJEkQagXwuJ9MXakQFnYbWvgK5ELWgm5S+5K78bOiOqUhJk62InjH4v6tSr9FxSS25gH6WLfYcehiAHvgy8BP0oOUhaEXp23BXbO28HAY9GmJj78+8Bl9QLr7DZBoDJntw13MQxejh8lZ5PFPx/h93+zD89uG87zP9T7pFPSNwWm+puNxXlRjE2Zf/iub8MS1ONnHp+B9QPfjYtAo7PbupzdtmtyXy/N23+PVLrzaP4+Dmy1LPNVJEkQ6kWS4kVxBnBzCQnq+M5reywhWSSpfAwcxZLHJKSL4w+Amcl5Vr1GmOOF7DBMFyomRTFxno2JaEoqQiSpaiQpi8j9d5MxHp7T/8fkLka0ARBJEoT6kaT4+20NPJm0IxiN24BLSkhAv5OkeBwcXmJs8+i9W1jyVPRmD/RZSo5eBPy0C+EL7fihLyCIIIkkVZAkxX0/A6tWjedsGOenjtSbJJIkCPUkSXFb9osMRd5lzhciSc8xuKHt+2KVg6kHph3lQ3yBwSqasIBkE/jMwbxCn8CqHdOxHC/y34gIkmy+SFJVSVI8/l+DeU3j7z7g771xJESpG0nayydLcF/14lWlwZj1cD/Wve/7mSTFhuz0kkU+F0ka9nh4Q7RAtku8cgXwIJbrNbNLjthY5qA1Ey/iW4BrSwhd+vOxJTtxQSSpqiQpnrNHdwm73Q2sOdywcjeS9FbNB0GepFqQpEDQJwGXliySIknDIyFgiZ/XlCySedKntwKfSsgSo5gQnSWb2Pjv74PpxhTR+C37no8B+5ckdgsiSVUnSUTz47LE5oXXHw0nl7A1hAFcHVgjEVXrtQ6YDzxVkUE3DdOmaVOPAzEXYUqnEpijUidnHwRcCWxQ80NbR7v/QunwjZgb/2RMBiAukW9G926Gnfl2qBvjXzi5WjDE+WlZySJbRK9Fyb/zKO9sF6yy56XJPY2kDU3g11iu1W0sKRMhCNRMEuUQ7BSC1ZNjS/b2z7421BxoYQlOZez3JKyyo9mDC2HQP7gUEzzrdUKRYzoNn8bioa0aCBbehOW5PBupmwq9rwF0L/ABLFl7cg3PImMczshbCBwJ/AY4EXhZolEVbyzXcjL1MeB/gT8BVwF/BB5OvE+MwIs0HdgWeBWwA1aluFLJwb2NhBw9gonunRlpIokgCXW2eXf4ZuUHEUlqROKwVwM3dBNNbQ2xYK/FkkmIvYgNqIarHswrt1GNBuBCeSEquci3MFXaI32hrLJy9ET1YQh1/Rq4AhOwOzyyR/FxJkVkmLfz66OYJ/Y27ODYOU6YngLmRddkTA17qhOgmcAsf32Rv2bJrjnOG8wjcrQQOBer7Lk/ERcVhDrP1wZWufk63yB2Ig/wNOAcTFx1YRlRag2xg+llldVgdBZW6GENRNn1k2qwm16g+Vfp53cW8JLEaAiMOPy2GFMv/5mTpQ9ibv2UtJAcmjsFC5FtPUpqw1nkwQoHGAcv0WxMQfvP0f+fS0lboL/yCo/EPK6bJ2G3bTGP8JFlG/+hPAGNJFbea1ejYp6MrAJ9Wte+F5Zc4IOBONwXToVclp1wEoUxP+2k5xTgzi5J2qlGUawI3I6uAb/i99Lk2bwkVBeSVZ8FLgReCbw7es5ZlGwsCPRJ2C3DVOYP8o1NlhxbcgSwR+R9XWJCtbtceUXOa6na7rNOZ+X0wyI4UHJVve3B8zAX0/952P+9uGbtHG+XfgN4ACs73sn79ifez1mUrxSIU+zNSSVCmpEoZSy7EZOrRvI3O8BfMF2knbA8yD9H/7fIEaOWDJzahDb1JRh1sIGB/FztXqMMC3kPRM/zK8A6yVmGtDCxMSpaoj2pYt851TKhwqWhk/vAGK5SMsYmVTzxPl3Y78DCRD8reaYthJEY4ZjsPACc79fzMY2l7bBcog2B9Uahf+cA92Beq2uxMvTrkwONibxVwuhgVoknffWatnV6l3V2SoUTuU/DCh7eyHNznC/E5A3mEU3oN3fphAXOrrIe3Qm3gIewklx6PMxWAOsDW3q/NiruhWhhx1z8taY7qPDMtvXnVkTvd3wxmluTqr7Qhtdgla5xW39To3YyQWfndboUnKzrRGlTJ07rLqWSOHNSdDvwNyy8dy8mijevyyZSxGhsnutuThLiufIoVrVY1MwGbobl8BTJZ1dhlZJVsw3h+66N5ScV0XuFc6FLsHC11FUFQVjCcAhjn4/YLeQ1HDHHzhDe3VQ3SRCEMTgEkQq6z/IK7UAaNdKlKfpgp9qtNL6OuR1lbVUOy9jY3PgaqQ3LkpymQs+IiUo56Ad72K1Ip+q2Yajio7aGuCAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgiAIgjBeyIb5edFHfVH0YZ9kI7y/6IOxkHk7iz6zBcU4/V7VxwZ9MD762S5kfWz/6j63s577Q4JQkYnT9CtGA2j10XzIkI0oQ9nYyPpsbAiDz7yp597fBjHsolcAFvZJX0zy14FRuq9KaPhVJO8B5Mm4yJP36tL+uE3TgWnAAuCZIe6rIwlYHM3/pdmOApgCtIFOTfslfeZTgee5XXy65mOjzC5kkR1I0anhfMij9mc+1ukDmxDIYKdPxnXZPRnQbg1h/D4JvA34I3BEjcNMhS+Kl7rh2x1YNMR9v/aFc/eKD574eX4P2MInRCBHi/11ckSWmsAtwMHAvGEuplVZBFcGDgDeCGzo/54L3AP8HjgXeKSGRrHpz/19wIHAycDF0ftD9dmbgWOAc/yqW9+E9qwI7Otz/gXADB//9wFXe9vvqcl8iO3dccBbvA+yaHOYu12IF5rFwB7AnIr3Qxj37wEOiTYChbcrPPf/Bc4DHq/ZuA9t2QU4EfgVcFLN5vS5wIuTcZ2O/QV+76Xd4u1rOxEonDBsw2A4oo6etFW8rR03iN3uW9XvW1iDvohzKy4DnnAS8Jj/HPItnvD3HnGDcLnvpOsQbgmEcDvgtqjNDwE3uTEM790P7JP8Xh0QNkqf83be4vMh6/J8M2//SlGfnVrDfglt2QT4czQOHvWxcU8yRz5Uoz4IbTjT5/yjbgPmRG2e6zZhjl8PALNqYBfCfDguWv9COx/zdoc+uAfYs2ah57Cuvdfb+KMaepEujcb1nOQKYz0849O6ddDxfsOl/vqtmuYghPas7JPhiaWQpFV8x/RIzQjjTGBdYB0nyJv5QHkK2MrfW8fvWaNmC8F20aQ41/+9FhZqngW8FDjDP8/d21QnQhAWhROxUELh879bG8O4/4zf2/bfrVOfhPn+IuAub+ds4BXA891GzPS5cWJkUD9es35YNbEL6wF/8Gf+NmDN6PN1amITw3w4ytv5RW/net7GDd1GfCUii9vU6LmHZ/hOb/93qR/W8Hm8TnKtB6wGfDXiP9PLYnAznCE/CKwP3ArM98lQN6IUk6Q2lmOwNJLUccbZpL6Y6m18xttMTcnxqu45KYBjl/I7h2Chhsfdu1AXoxgWhZOixf4ZYPPIa5R6H1/oG4pAqk6qGTlo+By42tv3haXc/04sDDPfiRQ1tg+Xe59sX9P2hfnw8WTDUIYzos1V/Lt1IEnv8radR39hN7fz9zqReo4BLIC3OqP6oZOlc504HFRDl7qwZCJb019XiD5bIfmsTl6kfZ0M/B7LxQnJio2IIIRKlq8Bv/BNxH41Hgu/wXIwTikhlcFGnOIE86IabpxamMfw7cAOwHXA0QwWbcRjo+n3X+iLyYrA/gzm8FW9X7Jk7k+OFtEp/t6kGtmFbuMhbedk75vv+HPeIsplUsVbdda7RvRswaIGF/jmb38sxaIZD+zcB8RhWEjpW/7AL3SvwgGYmyoXUaod8pJrOJ9VFSGpdE//+axoXLejipY8qWY501/fUqMkXZLKpO9jLva3+q4qj/IRc2BXYC+3DxfXsJgjjO/X+eu5WA5iK0paDmOjEyX0ftvt5usxz3RRk3mSzv2ixnZhuH0QbMUi/3xl30z2i35Snda7wuf1algB0yrAx4ArAvFtRC62AngTFmf/KfA3f/9+N5zP992VBoJQ9d1x7kZtHX/vpqWQnrAA3Aw8i+VnrBItkHXbZR3nC/7pmBRCCMOtiHncnsWq2ho1HRtTsCq28MyHGhuBKN2E5SqGykhpzdVnPkyKruAx6gCv8c//iYVbm1ofK+kpzbBIwZbAl30D+K/q3kbElicBh/oHX0v+2DfcaB4elUP2o7poIeNXG6zoY37Ar2KY3pa57lWYVtN+meaL/RlYKPKj0W76A5hL+jQs2X1qTedDK/IMLBimZtRCvxo1yU0RDHPdPiz0147bjT2wXLwM+G91U2UJcAfLO9sHS9T+ZKqh1PKrjSUc7oRVL/w5cq83sFLfn/kf2hMLwTVrJB7WAZ50oz/dJ0TZ7nGq98eTNXYv98sO4mnf/U3GJA2ypYir4gvnTCx5+/GaSvaH8NppWFjtU5gbug181m3BV4cQFKwDFmCJ6Rmw+jDHxgzMgxTIEvIqUIcE5gOAHaPnOcXXiJC4fjbwYx8HHXVb5fSw3o15zv+J5V0vSnWvWtE/DnGGvAUmIDkpCid0sJgdmJDgz5xV1yUvYwFwJ1bauaYbyNRzlGHhmQK4XQaQKucYhAlyg4/3ffznbIgJNQC8wefM9T5mshqOgxBae9IJ0mxMB2muk4D9I6XposZj43p/3nsAlyTn+ZEo8C8GXuUE+o+R/RCqH1lYF5MCaUZzI1RDvx95kapMkLbFpByexcRD7ytz/gS30qa+a3wKy0GaFBmDwheGh33y7wC8siYJ3DEJvMt/frm3bVIkTR/I5PZ+z52q9KtF4vbX/HkejMWj29FzD1U9ISQ3C1Oeh8EE7qzmx/RchLmg9wM+4mTh4miXXdR4bJwfGc8dfQy0SsbGYvcsHBFVPC1UfkrlEQo2voXpZW2BhZ83x3J0W06KUXi1cuS3EyVqr+5z95qoyq0ZXf9a4z8fiaHFB3pmySGOH/D7flKjRSIY/Df7xLgZ2KDkvk2Af7gHYYeakqRYDyroJK1RU32s0J4gCncjg6JwKTbFwtCFG8jGUkIwVFAX5nhv34cZLPEG2NrnRduJZPw7B/nvnFxDnSQw7azCN0Wv7XLvhsAv/b7fuKHNaqon1wJ+5219dU31oIajk7QWcHfkQaxTP9RZJykkak/B5FyK4Ry50vId8j6YHPeFUfitKGHVF/qg2c2Z9S01OLcmeMR+iZ3B9CFnlWdj3iUw8bwPY9owp2Au9WbNY9DtGnvKimjCHI251Pf0536+LwSLfH7s6J6U6Zie0qFR3k7dSt/b0VwOmi/Xex8t8A1EI7mnXcPcpMLbeSpW5bY/8FsnyJdhuWwNLDx/gO9K/4KFXwZqGoYleeZFH5SJtxMNuY6/PuTrwSVYNdSOmJBonZ57UdODq3O3Z3tg4bW/Y2KwRcmzy7A0A05nUCtmKEYc3v9Pv//CaPDUCQcBd0SdVkRnWu1b8zBLrEQdDOGaNW5zLJJ4BKYuX5Rcd/rEWqGm4olgidoFppMWv98o6a/w3n/475xR8/DzB4G/dhkb92Hn3q3SB/OkhR3sWjDoWaurJyl4ET9f0s5mEoG5MBLdzWriSdoviRrVBVOiaubhXI9lPthXc+/IA0Ow4ZC/NAM7Ifhp31XVscJlJhZa2Nw79HYssfepmu8SifJRdo88bIuod4w6PM/VsNOhN8Q8rI9j3sSbffdIDZ9/aM8Wfl3rpDArkbwokt/ZCEt+vI2la01VXRbkecBLvM1rY4ntd3nb701OUK/zXNkJC8Ff4TIQdZ0PL8I0A28t0crKIhmR3d3b8ivqUcwRvv96WMX7PVi1OzUKpe/uz24o2Z8QbZj7f+7I/zMCMu77AAAAAElFTkSuQmCC';
function pdfHead(doc, W, titulo, sub) { // encabezado blanco: logo a la izquierda, título y línea celeste
  doc.addImage(LOGO_PDF, 'PNG', 8, 5, 46, 46 * 134 / 585);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...PC.NAVY); doc.text(titulo, W - 8, 11, {align:'right'});
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(...PC.GRIS); doc.text(sub, W - 8, 17, {align:'right'});
  doc.setDrawColor(...PC.NAVY); doc.setLineWidth(0.9); doc.line(8, 20.2, W - 8, 20.2); doc.setDrawColor(...PC.ORO); doc.setLineWidth(0.35); doc.line(8, 21.4, W - 8, 21.4); doc.setLineWidth(0.2);
}
function rondaData() { const {dia, L} = rondaList(), A = rondaAgrupar(L, dia); return {dia, rows:A.rows, niv:A.niv}; }
const RPDF = [PC.ROJO, PC.AMBAR, PC.NAVY, PC.MORADO, PC.GRIS, [176,141,87], [122,31,43], [138,143,152]];
async function rondaPDF() {
  const R = S.rondaVer || rondaData(), dia = R.dia; if (!R.rows.length) return toast('No hay vehículos para la ronda.');
  if (!window.jspdf) return toast('No se pudo cargar el generador de PDF. Revisa tu conexión.');
  const doc = new window.jspdf.jsPDF({orientation:'landscape', unit:'mm', format:'a4'});
  const ix = R.rows.map((r, i) => i).sort((a, b) => rSec(R.rows[a]) - rSec(R.rows[b]) || String(R.rows[a][18] || '9').localeCompare(String(R.rows[b][18] || '9')) || a - b), body = [], nvs = [], tds = [];
  ix.forEach((i, n) => { const k = rSec(R.rows[i]);
    if (!n || rSec(R.rows[ix[n - 1]]) !== k) { body.push([{content:RSEC[k][0] + '  (' + ix.filter(j => rSec(R.rows[j]) === k).length + ')', colSpan:14, styles:{fillColor:RPDF[k], textColor:[255,255,255], fontStyle:'bold', fontSize:9}}]); nvs.push(null); }
    const r = R.rows[i], f = r.slice(0, 15).filter((x, c) => c !== 1); if (r[19]) f[0] = r[0] + '\nPIEZAS SUELTAS'; f.splice(1, 0, r[18] ? fmt(r[18]) : ''); f.splice(11, 1); body.push(f); nvs.push(R.niv[i]); });
  const ets = S.rondaVer ? [] : rEtSel();
  pdfHead(doc, 297, 'RONDA DIARIA', 'Ronda del ' + fmt(dia) + ' · ' + R.rows.length + ' vehículos' + (ets.length ? ' · etapas: ' + ets.join(', ') : '') + ' · generada ' + fmtTs(R.ts || new Date().toISOString()));
  doc.autoTable({startY:25, head:[['PLACA','INGRESO','MODELO','COLOR','SEDE','ASESOR AGP','PLANCH','HORAS','PINTOR','PAÑOS','FIN TRABAJO','ETAPA/AREA','ESTADO GENERAL','ALERTA']], body,
    styles:{fontSize:7.2, cellPadding:1.3, textColor:PC.TINTA, lineColor:PC.LINEA}, headStyles:{fillColor:PC.NAVY, textColor:[255,255,255]}, alternateRowStyles:{fillColor:PC.CREMA2}, margin:{left:6, right:6},
    didParseCell:d => { if (d.section !== 'body' || nvs[d.row.index] === null) return; const nv = nvs[d.row.index] || 'revisar';
      if (d.column.index === 12) { const c = SITC[d.cell.raw]; if (c) { d.cell.styles.fillColor = c; d.cell.styles.textColor = [255,255,255]; d.cell.styles.fontStyle = 'bold'; } }
      if (d.column.index === 10) { d.cell.styles.fontStyle = 'bold'; }
      if (d.column.index === 13) { d.cell.styles.fillColor = NIVRGB[nv]; d.cell.styles.textColor = nv === 'amarilla' ? PC.TINTA : [255,255,255]; d.cell.styles.fontStyle = 'bold'; }
      if (d.column.index === 0 && nv === 'roja') { d.cell.styles.textColor = PC.ROJO; d.cell.styles.fontStyle = 'bold'; } }});
  const y = doc.lastAutoTable.finalY + 5; doc.setFontSize(7); doc.setTextColor(80); doc.text('FIN TRABAJO = fecha en que el planchador y el pintor deben terminar (F. PROM TRAB TERM). Alerta calculada por el sistema.', 6, Math.min(y, 205));
  imprimirPDF(doc, 'Ronda_Lenoir_' + dia + '.pdf');
  const filtrada = ['#rQ', '#rEt', '#rEs', '#rPer', '#rAs', '#rMa'].some(x => $(x) && $(x).value);
  if (!S.rondaVer && !filtrada) { try { await q(sb.from('rondas').upsert({fecha:dia, datos:{rows:R.rows, niv:R.niv}, tipo:$('#rTipo').selectedOptions[0].textContent, generado_ts:new Date().toISOString(), uid:S.me}, {onConflict:'fecha'})); loadRondas(); } catch (e) {} }
}
/* ---------- reporte del día (PDF con letra grande para imprimir) ---------- */
function reporteDatos(hoy) {
  const act = activos().map(o => ({o, e:evalO(o, hoy)})), mc = o => [o.modelo, o.color].filter(Boolean).join(' · ');
  const uni = a => [...new Set(a.filter(Boolean))].join(' / ');
  // una fila por placa: sus OT juntas
  const porPlaca = L => { const G = new Map(); L.forEach(({o}) => { const k = norm(o.placa); if (!G.has(k)) G.set(k, []); G.get(k).push(o); });
    return [...G.values()].map(os => os.sort((a, b) => String(a.ot || '').localeCompare(String(b.ot || ''))))
      .sort((a, b) => String(a[0].fGilde || '').localeCompare(String(b[0].fGilde || '')) || String(a[0].placa).localeCompare(String(b[0].placa))); };
  const pan = os => { const t = os.reduce((s, o) => s + (+o.panos || 0), 0); return t ? String(Math.round(t * 100) / 100) : ''; };
  return {
    hoy: porPlaca(act.filter(x => x.o.fGilde === hoy)).map(os => [os[0].placa, uni(os.map(o => o.ot)), mc(os[0]), uni(os.map(o => o.etapa)), uni(os.map(o => o.planchador)), uni(os.map(o => o.pintor)), '']),
    pin: porPlaca(act.filter(x => x.e.area === 'PINTURA')).map(os => [os[0].placa, uni(os.map(o => o.ot)), mc(os[0]), uni(os.map(o => o.etapa)), uni(os.map(o => o.pintor)), pan(os), fmt(os.map(o => o.fGilde).filter(Boolean).sort()[0])])
  };
}
function reportePDF() {
  if (!window.jspdf) return toast('No se pudo cargar el generador de PDF. Revisa tu conexión.');
  const hoy = hoyS(), D = reporteDatos(hoy);
  const doc = new window.jspdf.jsPDF({orientation:'landscape', unit:'mm', format:'a4'}), W = 297;
  pdfHead(doc, W, 'REPORTE DEL DÍA', fmt(hoy) + ' · impreso ' + fmtTs(new Date().toISOString()));
  let y = 28;
  const parte = (titulo, col, head, body, vacio, anchos) => {
    if (y > 170) { doc.addPage(); y = 12; }
    doc.setFillColor(...col); doc.rect(8, y, W - 16, 11, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(255, 255, 255); doc.text(titulo + '  (' + body.length + ')', 12, y + 7.8);
    y += 13;
    if (!body.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.setTextColor(80); doc.text(vacio, 10, y + 6); y += 14; return; }
    doc.autoTable({startY:y, head:[head], body, theme:'grid', rowPageBreak:'avoid', margin:{left:8, right:8},
      styles:{fontSize:13, cellPadding:1.5, textColor:PC.TINTA, lineColor:PC.LINEA, lineWidth:0.2, valign:'middle', overflow:'linebreak'},
      headStyles:{fillColor:PC.NAVY, textColor:[255,255,255], fontSize:12, fontStyle:'bold'}, alternateRowStyles:{fillColor:PC.CREMA2},
      columnStyles:Object.assign({0:{fontStyle:'bold', fontSize:15}}, anchos)});
    y = doc.lastAutoTable.finalY + 9;
  };
  parte('SALEN HOY', PC.ORO, ['PLACA','OT','MODELO / COLOR','ETAPA','PLANCHADOR','PINTOR','LISTO'], D.hoy, 'Hoy no sale ningún carro.', {6:{cellWidth:21}});
  parte('EN PINTURA HOY', PC.NAVY, ['PLACA','OT','MODELO / COLOR','ETAPA','PINTOR','PAÑOS','SALE'], D.pin, 'No hay carros en pintura.', {});
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(110); doc.text('Lenoir · Reporte del día ' + fmt(hoy) + ' · página ' + i + ' de ' + n, 8, 204); }
  imprimirPDF(doc, 'Reporte_del_dia_' + hoy + '.pdf');
}
/* =========================================================
   PRESUPUESTOS Y AMPLIACIONES (proformas)
   ========================================================= */
const PRE_EST = {EMITIDO:'var(--mute)', ENVIADO:'var(--cel)', APROBADO:'var(--verde)', RECHAZADO:'var(--rojo)', ANULADO:'#555'};
const PRE_FIL = [['todos','Todos'], ['EMITIDO','Emitidos'], ['ENVIADO','Enviados'], ['APROBADO','Aprobados'], ['RECHAZADO','Rechazados'], ['amp','Ampliaciones']];
// como el ERP: el IGV se calcula y redondea por línea y luego se suma (si no, el total puede salir 1 céntimo distinto)
const r2c = n => Math.round((n + Number.EPSILON) * 100) / 100;
const preTot = (lin, dg) => { const f = 1 - otNum(dg) / 100; let sub = 0, dsc = 0, vv = 0, igv = 0;
  lin.forEach(l => { const c = otLinea(l), v = r2c(c.sub * f); sub += c.sub; dsc += c.dsc; vv += v; igv += r2c(v * IGV); });
  vv = r2c(vv); igv = r2c(igv); return {sub, dsc, dg:sub - vv, vv, igv, tot:r2c(vv + igv)}; };
async function preCorrelativo() { const r = await soft(q(sb.from('pre_correlativo').select('*'))); const c = r.find(x => x.serie === 'CHORRILLOS') || r[0]; S.preSig = c ? String(c.siguiente) : ''; preCfgPanel(); }
function preCfgPanel() {
  const el = $('#preCfgBox'); if (!el) return;
  if (!S.preCfgOpen) { el.innerHTML = S.preSig ? '' : '<div class="card motivo otaviso">Aún no está configurado el N° de presupuesto' + (can('cfg') ? ': toca <b>⚙ N° de presupuesto</b> y pon el siguiente número (después del último del ERP).' : '. Pídele a Candy o al jefe que lo configure.') + '</div>'; return; }
  el.innerHTML = '<form class="card" id="fPreCorr"><h3>N° de presupuesto</h3><p class="motivo">El siguiente presupuesto que se guarde tomará este número, y así sucesivamente.</p>' +
    '<div class="f3"><label>Serie<input name="serie" value="CHORRILLOS" readonly class="ro"></label><label>Siguiente N°<input name="n" type="number" min="1" required value="' + esc(S.preSig || '') + '"></label>' +
    '<div class="fx" style="align-items:end"><button class="btn p">Guardar</button><button class="btn" type="button" id="preCfgX">Cerrar</button></div></div></form>';
}
async function guardarPreCorr(f) {
  const n = parseInt(new FormData(f).get('n'), 10); if (!n) return toast('Pon el número.');
  try { await q(sb.rpc('pre_config_correlativo', {p_serie:'CHORRILLOS', p_siguiente:n})); S.preCfgOpen = false; toast('El próximo presupuesto será el N° ' + n + '.'); preCorrelativo(); }
  catch (e) { toast('No se pudo guardar: ' + (e.message || e)); }
}
async function preView() {
  if (!can('erp')) return;
  $('#preCfgBtn').classList.toggle('hide', !can('cfg'));
  preCorrelativo();
  if (S.pre) return preEditor();
  $('#preSub').textContent = 'Presupuestos y ampliaciones para la aseguradora. Cuando lo aprueben, ábrele su orden de trabajo desde aquí.';
  if (!S.preLista) { $('#preBox').innerHTML = '<div class="card motivo">Cargando presupuestos…</div>';
    const L = await soft(q(sb.from('pre_proformas').select('id,serie,numero,tipo,estado,fecha,placa,marca,modelo,seguro,orden_id,ot_ref,creado_por,updated_at').order('id', {ascending:false}).limit(300)));
    const ids = L.map(r => r.id), Ln = ids.length ? await soft(q(sb.from('pre_lineas').select('proforma_id,cantidad,precio,dscto').in('proforma_id', ids))) : [];
    L.forEach(r => { r.total = preTot(Ln.filter(l => l.proforma_id === r.id), 0).tot; });
    S.preLista = L; }
  preLista();
}
function preLista() {
  const qv = $('#preQ') ? $('#preQ').value : '', qn = norm(qv), fil = S.preFil || 'todos';
  const pasa = k => r => k === 'todos' ? true : k === 'amp' ? r.tipo === 'AMPLIACION' : r.estado === k;
  const base = (S.preLista || []).filter(r => !qn || norm(r.placa).includes(qn) || norm(r.numero).includes(qn) || norm(r.seguro).includes(qn) || norm(r.ot_ref).includes(qn));
  const L = base.filter(pasa(fil));
  let h = '<div class="filters"><input type="search" id="preQ" placeholder="Buscar placa, N° de presupuesto, aseguradora u OT" value="' + esc(qv) + '"></div>';
  if ((S.preLista || []).length) h += '<div class="otfil" role="group" aria-label="Filtrar presupuestos">' + PRE_FIL.map(([k, t]) => { const n = base.filter(pasa(k)).length;
    return '<button type="button" class="chipal' + (fil === k ? ' on' : '') + (n ? '' : ' zero') + '" data-prefil="' + k + '" aria-pressed="' + (fil === k) + '">' + t + ' <b>' + n + '</b></button>'; }).join('') + '</div>';
  h += L.length ? '<div class="otrows">' + L.map(r => { const k = PRE_EST[r.estado] || 'var(--mute)';
    return '<button type="button" class="otr" data-preabrir="' + r.id + '" style="--k:' + k + '"><b class="pl">' + esc(r.placa || '—') + '</b><span class="n">N° ' + esc(r.numero) + '</span>' +
      '<span class="m">' + (r.tipo === 'AMPLIACION' ? '<b style="color:var(--para)">AMPLIACIÓN</b>' + (r.ot_ref ? ' · OT ' + esc(r.ot_ref) : '') : esc([r.marca, r.modelo].filter(Boolean).join(' ') || 'Presupuesto')) + '</span>' +
      '<span class="rc">' + esc(r.seguro || '—') + ' · S/ ' + s2(r.total || 0) + '</span><span class="f">' + esc(fmt(r.fecha) || '') + '</span>' +
      '<span class="pill" style="background:' + k + '">' + esc(r.estado) + (r.orden_id ? ' · OT' : '') + '</span></button>'; }).join('') + '</div>'
    : '<div class="card motivo" style="text-align:center">' + ((S.preLista || []).length ? 'Ningún presupuesto en este filtro' + (qn ? ' con «' + esc(qv) + '»' : '') + '.' : 'Todavía no hay presupuestos. Toca «+ Nuevo presupuesto».') + '</div>';
  $('#preBox').innerHTML = h;
  const i = $('#preQ'); i.oninput = () => { const p = i.selectionStart; preLista(); const j = $('#preQ'); j.focus(); j.setSelectionRange(p, p); };
}
const preLinea = (cod, extra) => Object.assign({codigo:cod || '01', descripcion:otTit(cod || '01') + '\n', cantidad:cod === '03' || cod === '05' ? 1 : 0, precio:0, dscto:0}, extra || {});
async function preAbrir(id, base) {
  let c = {}, lin = [];
  if (id) { c = (await soft(q(sb.from('pre_proformas').select('*').eq('id', id))))[0] || {}; lin = await soft(q(sb.from('pre_lineas').select('*').eq('proforma_id', id).order('item'))); }
  c = Object.assign({}, c, base || {});
  S.pre = {id:id || null, numero:c.numero || '', orden_id:c.orden_id || '', dirty:!!base, vehPlaca:norm(c.placa || ''), sinCod:false, gen:{
    serie:c.serie || 'CHORRILLOS', fecha:c.fecha || hoyS(), validez_dias:c.validez_dias ?? 7, tipo:c.tipo || 'PRESUPUESTO', estado:c.estado || 'EMITIDO',
    placa:c.placa || '', marca:c.marca || '', modelo:c.modelo || '', color:c.color || '', vin:c.vin || '', motor:c.motor || '', anio:c.anio || '', km:c.km || '',
    cliente_doc:c.cliente_doc || OT_CLIENTE.doc, cliente_nombre:c.cliente_nombre || OT_CLIENTE.nombre, telefono:c.telefono || OT_CLIENTE.tel, direccion:c.direccion || (c.cliente_doc && c.cliente_doc !== OT_CLIENTE.doc ? '' : OT_CLIENTE.dir),
    seguro:c.seguro || '', ot_ref:c.ot_ref || '', observaciones:c.observaciones || '', moneda:c.moneda || 'SOLES', t_cambio:c.t_cambio ?? '', dscto_global:c.dscto_global ?? 0},
    lin:lin.map(l => ({codigo:l.codigo || '01', descripcion:l.descripcion || '', cantidad:l.cantidad ?? 0, precio:l.precio ?? 0, dscto:l.dscto ?? 0}))};
  if (S.view !== 'pre') location.hash = '#pre'; else preEditor();
  if (!id && S.pre.gen.placa) preBuscarAuto(true);
}
function preLeer() { const f = $('#preGen'); if (!f) return; new FormData(f).forEach((v, k) => { S.pre.gen[k] = typeof v === 'string' ? v.trim() : v; }); if (S.pre.gen.placa) S.pre.gen.placa = S.pre.gen.placa.toUpperCase(); }
const preVig = g => { const d = pd(g.fecha || hoyS()); d.setDate(d.getDate() + (parseInt(g.validez_dias, 10) || 0)); return ymd(d); };
function preEditor() {
  const T = S.pre, g = T.gen, t = preTot(T.lin, g.dscto_global), cerr = g.estado === 'ANULADO';
  $('#preSub').textContent = T.id ? 'Editando el presupuesto. Los cambios se guardan al tocar «Guardar».' : 'Presupuesto nuevo. Llena los datos y toca «Guardar».';
  const F = (lbl, name, type, extra, w) => '<label' + (w ? ' class="w"' : '') + '>' + lbl + (type === 'textarea' ? '<textarea name="' + name + '" rows="2">' + esc(g[name] ?? '') + '</textarea>'
    : type === 'select' ? '<select name="' + name + '">' + extra + '</select>' : '<input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(g[name] ?? '') + '"' + (extra || '') + '>') + '</label>';
  const cias = [...new Set([...catL('CIA'), ...uniqOrd('cia'), 'PACIFICO', 'RIMAC', 'MAPFRE', 'QUALITAS', 'LA POSITIVA', 'PARTICULAR'])].filter(Boolean).sort();
  const otBtn = T.orden_id ? '<button class="btn" type="button" data-otficha="' + esc(T.orden_id) + '">Ver orden de trabajo</button>'
    : T.id && g.estado === 'APROBADO' ? '<button class="btn p" type="button" id="preAOT">Abrir orden de trabajo</button>' : '';
  let h = '<div class="othead"><div class="otid"><b class="pl">' + esc(g.placa || 'PLACA') + '</b><span class="rec">' + (g.tipo === 'AMPLIACION' ? 'AMPLIACIÓN' : 'PRESUPUESTO') + ' N° ' + esc(T.numero || 'por asignar') + '</span><span class="veh">' + esc([g.marca, g.modelo, g.color].filter(Boolean).join(' ')) + '</span></div>' +
    '<div class="fx"><button class="btn" type="button" id="preVolver">← Presupuestos</button>' + '<label class="ck" style="font-size:13px"><input type="checkbox" id="preSinCod"' + (T.sinCod ? ' checked' : '') + '> sin código</label><button class="btn" type="button" id="prePrint">🖨 Imprimir</button><button class="btn" type="button" id="prePdf" title="Descarga el PDF y abre un correo para enviarlo">✉ Enviar</button>' + otBtn + '<button class="btn p" type="button" id="preGuardar">Guardar</button></div></div>';
  if (T.orden_id) h += '<div class="card motivo otaviso" style="--k:var(--verde)">Aprobado: ya tiene su orden de trabajo abierta.</div>';
  else if (T.id && g.estado === 'APROBADO') h += '<div class="card motivo otaviso">La aseguradora lo aprobó: toca <b>Abrir orden de trabajo</b> y se abre la orden con estos trabajos.</div>';
  h += '<form class="otgen" id="preGen" autocomplete="off">' +
    '<div class="card"><h3>Presupuesto</h3><div class="f2">' + F('Tipo', 'tipo', 'select', opts(['PRESUPUESTO','AMPLIACION'], g.tipo)) + F('Estado', 'estado', 'select', opts(Object.keys(PRE_EST), g.estado)) +
      F('Fecha', 'fecha', 'date') + F('Validez (días)', 'validez_dias', 'number', ' min="0"') + '<label>Vigente hasta<input class="ro" readonly value="' + esc(fmt(preVig(g))) + '"></label>' +
      F('Aseguradora', 'seguro', '', ' list="lPreCia"') + F('OT de referencia' + (g.tipo === 'AMPLIACION' ? ' (la orden que se amplía)' : ' (opcional)'), 'ot_ref') + F('Observaciones', 'observaciones', 'textarea', '', 1) + '</div></div>' +
    '<div class="card"><h3>Vehículo</h3><div class="f2"><label>Placa<span class="inb"><input name="placa" value="' + esc(g.placa) + '" placeholder="ABC-123" style="text-transform:uppercase"><button class="btn s" type="button" id="preBusca"' + (S.preBuscando && S.preBuscando === norm(g.placa) ? ' disabled>Buscando…' : '>' + preBtnTxt()) + '</button></span></label>' +
      F('Marca', 'marca') + F('Modelo', 'modelo') + F('Color', 'color') + F('Serie (VIN)', 'vin') + F('N° motor', 'motor') + F('Año', 'anio') + F('Kilometraje', 'km') + '</div></div>' +
    '<div class="card"><h3>Cliente</h3><div class="f2">' + F('RUC / DNI', 'cliente_doc') + F('Nombre', 'cliente_nombre') + F('Teléfono', 'telefono') + F('Dirección', 'direccion') +
      F('Moneda', 'moneda', 'select', opts(['SOLES','DOLARES'], g.moneda)) + F('Tipo de cambio', 't_cambio', 'number', ' step="0.0001"') + '</div></div>' +
    '<datalist id="lPreCia">' + cias.map(x => '<option value="' + esc(x) + '">').join('') + '</datalist></form>';
  h += '<h3 class="otsep">Trabajos y repuestos <span class="mu">· precios sin IGV</span></h3><div class="otlin">' + (T.lin.length ? T.lin.map((l, i) => { const c = otLinea(l), k = OT_COD[l.codigo] || ['Otro', 'var(--mute)'];
    return '<div class="otl" style="--k:' + k[1] + '" data-i="' + i + '"><div class="r"><span class="it">' + (i + 1) + '</span><select data-p="codigo" aria-label="Código">' + Object.entries(OT_COD).map(([cv, [n]]) => '<option value="' + cv + '"' + (cv === l.codigo ? ' selected' : '') + '>' + cv + ' · ' + n + '</option>').join('') + '</select>' +
      '<button type="button" class="btn s predel" aria-label="Eliminar línea ' + (i + 1) + '">Eliminar</button></div>' +
      '<label class="w">Descripción<textarea data-p="descripcion" rows="3" placeholder="Ej. REPUESTOS&#10;ESCARPIN DELT LH">' + esc(l.descripcion) + '</textarea></label>' +
      '<div class="f3"><label>' + (l.codigo === '01' ? 'Horas' : l.codigo === '02' ? 'Paños' : 'Cantidad') + '<input data-p="cantidad" type="number" step="0.01" value="' + esc(l.cantidad) + '"></label>' +
      '<label>Valor unitario (sin IGV)<input data-p="precio" type="number" step="0.01" value="' + esc(l.precio) + '"></label><label>% Dscto.<input data-p="dscto" type="number" step="0.01" value="' + esc(l.dscto) + '"></label></div>' +
      '<div class="otsum"><span>Subtotal <b>' + s2(c.sub) + '</b></span><span>IGV <b>' + s2(c.igv) + '</b></span><span class="tt">Total <b>S/ ' + s2(c.tot) + '</b></span></div></div>'; }).join('')
    : '<div class="card motivo" style="text-align:center">Agrega los trabajos y repuestos con los botones de abajo.</div>') + '</div>';
  h += '<div class="otadd">' + Object.entries(OT_COD).map(([cv, [n, col]]) => '<button type="button" class="chipal" data-preadd="' + cv + '"><i style="background:' + col + '"></i>+ ' + n + '</button>').join('') + '</div>';
  h += '<div class="card ottot" id="preTot">' + preTotHTML(t, g) + '</div>';
  $('#preBox').innerHTML = h;
}
const preTotHTML = (t, g) => '<div><span>Subtotal</span><b>' + s2(t.sub) + '</b></div>' +
  '<div><span>% Dscto. global</span><b><input id="preDg" type="number" step="0.01" min="0" max="100" value="' + esc(g.dscto_global) + '" style="width:80px;text-align:right"></b></div>' + (t.dg ? '<div><span>Monto dscto.</span><b>− ' + s2(t.dg) + '</b></div>' : '') +
  '<div><span>Valor venta</span><b>' + s2(t.vv) + '</b></div><div><span>IGV 18%</span><b>' + s2(t.igv) + '</b></div><div class="tt"><span>Total venta</span><b>S/ ' + s2(t.tot) + '</b></div>';
// texto del botón del presupuesto: si el auto vino del registro sin motor/año, ofrece completar con SUNARP (igual que en la orden)
const preBtnTxt = () => S.pre && S.pre.regSolo && S.pre.regSolo === norm(S.pre.gen.placa) ? 'Usar SUNARP' : 'Buscar auto';
// pone en el presupuesto los datos del auto (registro o SUNARP); SUNARP manda sobre marca/modelo/color/motor/VIN/año
function preAplicarAuto(d, pn) {
  const T = S.pre; if (!T || norm(T.gen.placa) !== pn) return false;
  if ($('#preGen')) preLeer();
  const g = T.gen, v = x => x && x !== 'NINGUNA' ? String(x).trim() : '';
  ['marca','modelo','color','motor'].forEach(k => { if (v(d[k])) g[k] = v(d[k]); });
  if (v(d.vin || d.serie)) g.vin = v(d.vin || d.serie); if (d.anio_modelo) g.anio = String(d.anio_modelo);
  if (pn.length === 6) g.placa = pn.slice(0, 3) + '-' + pn.slice(3);
  T.dirty = true; preEditor(); return true;
}
// misma búsqueda que la orden de trabajo: 1) lo que ya hay en la app, 2) registro de autos / consulta guardada (gratis), 3) SUNARP (pagada)
// silencio = al abrir con placa ya puesta: solo lo gratis, sin consulta pagada
async function preBuscarAuto(silencio) {
  preLeer(); const T = S.pre, g = T.gen, pn = norm(g.placa); if (pn.length < 5) return silencio ? null : toast('Escribe la placa primero.');
  if (S.preBuscando === pn) return silencio ? null : toast('Ya se está consultando esa placa…');
  if (T.vehPlaca && pn !== T.vehPlaca) { ['marca','modelo','color','vin','motor','anio'].forEach(k => g[k] = ''); T.regSolo = null; }
  T.vehPlaca = pn;
  const o = [...S.ord.values()].filter(x => norm(x.placa) === pn).sort((a, b) => String(b.fIngreso || '').localeCompare(String(a.fIngreso || '')))[0];
  if (o) { ['marca','modelo','color'].forEach(k => { if (!g[k] && o[k]) g[k] = o[k]; }); if (!g.seguro && o.cia) g.seguro = o.cia; if (pn.length === 6) g.placa = pn.slice(0, 3) + '-' + pn.slice(3); T.dirty = true; preEditor(); }
  const forzar = T.regSolo === pn && !silencio;  // ya vino del registro y pidieron completar con SUNARP
  S.preBuscando = pn; const b = $('#preBusca'); if (b) { b.disabled = true; b.textContent = 'Buscando…'; }
  const fin = () => { S.preBuscando = null; const b2 = $('#preBusca'); if (b2) { b2.disabled = false; b2.textContent = preBtnTxt(); } };
  const gu = forzar ? null : await otGuardado(pn);
  if (S.pre !== T || norm(T.gen.placa) !== pn) return fin();
  if (gu && String(gu.vin || gu.serie || gu.marca || '').trim()) {
    preAplicarAuto(gu, pn);
    const falta = !String(gu.motor || '').trim() || !gu.anio_modelo; T.regSolo = falta ? pn : null; fin();
    return silencio ? null : toast('Auto ya registrado: datos cargados sin costo' + (falta ? '. Faltan motor/año: escríbelos o toca «Usar SUNARP» (consulta pagada).' : '.'));
  }
  if (silencio) return fin();
  if (b) b.textContent = 'Consultando SUNARP…';
  toast('Consultando SUNARP… puede tardar hasta 30 segundos.');
  let msg = '';
  try {
    const {data, error} = await sb.functions.invoke('consulta-placa', {body:{placa:pn}});
    let d = data; if (error) { try { d = await error.context.json(); } catch (e) { d = {error:error.message}; } }
    if (d && d.error) msg = 'SUNARP: ' + d.error;
    else if (d && d.encontrado === false) msg = 'SUNARP no encontró esa placa: llena los datos del auto a mano.';
    else if (d) { const ok = preAplicarAuto(d, pn);
      msg = ok ? 'Datos de SUNARP cargados' + (d.desde_cache ? ' (consulta guardada, sin costo).' : '.') + (d.alerta_robo ? ' ⚠ TIENE ALERTA DE ROBO.' : '')
               : 'Llegaron los datos de SUNARP de ' + pn + ', pero ese presupuesto ya no está abierto. Ábrelo y toca «Buscar auto» otra vez (sin costo).'; }
  } catch (e) { msg = 'No se pudo consultar SUNARP: ' + (e.message || e); }
  finally { if (S.pre && S.pre.regSolo === pn) S.pre.regSolo = null; fin(); }
  toast(msg || 'Sin datos nuevos.');
}
async function preGuardar() {
  preLeer(); const T = S.pre, g = T.gen;
  if (norm(g.placa).length < 5) return toast('Falta la placa.');
  const b = $('#preGuardar'); if (b) { b.disabled = true; b.textContent = 'Guardando…'; }
  try {
    const r = await q(sb.rpc('guardar_proforma', {p:{id:T.id, gen:g, lineas:T.lin}}));
    T.id = r.id; T.numero = r.numero; T.dirty = false; S.preLista = null; preCorrelativo();
    toast('Presupuesto N° ' + r.numero + ' guardado.'); preEditor();
  } catch (e) { toast('No se pudo guardar: ' + (e.message || e)); if (b) { b.disabled = false; b.textContent = 'Guardar'; } }
}
// aprobado: se abre la orden de trabajo con los datos y trabajos del presupuesto
async function preAbrirOT() {
  const T = S.pre, g = T.gen; if (!T.id || T.dirty) return toast('Primero toca «Guardar».');
  S.ot = null; await otAbrir(null); const O = S.ot; if (!O) return;
  Object.assign(O.gen, {placa:g.placa, marca:g.marca, modelo:g.modelo, color:g.color, vin:g.vin, motor:g.motor, anio_mod:g.anio, anio_fab:g.anio, km:g.km || O.gen.km,
    cliente_doc:g.cliente_doc, cliente_nombre:g.cliente_nombre, telefono:g.telefono, seguro:g.seguro, observaciones:[g.tipo === 'AMPLIACION' ? 'AMPLIACIÓN' + (g.ot_ref ? ' DE LA OT ' + g.ot_ref : '') : '', 'PRESUPUESTO N° ' + T.numero, g.observaciones].filter(Boolean).join(' · ')});
  O.lin = T.lin.map(l => otNueva(l.codigo, {descripcion:l.descripcion, cantidad:l.cantidad, precio:l.precio, dscto:l.dscto}));
  O.vehPlaca = norm(g.placa); O.fromPre = T.id; O.dirty = true; S.pre = null;
  if (S.view !== 'ot') location.hash = '#ot'; else otEditor();
  toast('Revisa la orden y toca «Guardar»: el presupuesto quedará como APROBADO con su OT.');
}
// proforma impresa (con precios), formato del ERP mejorado
async function prePDF(enviar) {
  const T = S.pre; if (!T) return; preLeer();
  if (!window.jspdf) return toast('No se pudo cargar el generador de PDF. Revisa tu conexión.');
  if (!T.id || T.dirty) { await preGuardar(); if (!S.pre || !S.pre.id || S.pre.dirty) return; }
  const P = S.pre; let doc = null;
  for (const f of [9.6, 9, 8.4, 7.8]) { doc = prePDFdoc(P, f); if (doc.getNumberOfPages() === 1) break; }
  const name = (P.gen.tipo === 'AMPLIACION' ? 'Ampliacion_' : 'Presupuesto_') + P.numero + '_' + norm(P.gen.placa) + '.pdf';
  if (!enviar) return imprimirPDF(doc, name);
  const blob = doc.output('blob'), file = typeof File === 'function' ? new File([blob], name, {type:'application/pdf'}) : null;
  if (file && navigator.canShare && navigator.canShare({files:[file]}) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    try { await navigator.share({files:[file], title:name.replace('.pdf', ''), text:(P.gen.tipo === 'AMPLIACION' ? 'Ampliación' : 'Presupuesto') + ' N° ' + P.numero + ' · ' + P.gen.placa}); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  saveFile(name, blob);
  // en la computadora: abre un correo listo (el PDF descargado se adjunta a mano)
  const g = P.gen, t = preTot(P.lin, g.dscto_global), tit = (g.tipo === 'AMPLIACION' ? 'Ampliación de presupuesto' : 'Presupuesto') + ' N° ' + P.numero + ' · ' + g.placa;
  const cuerpo = 'Buen día,\n\nSe envía el ' + (g.tipo === 'AMPLIACION' ? 'presupuesto de ampliación' : 'presupuesto') + ' N° ' + P.numero + ' de la placa ' + g.placa + ([g.marca, g.modelo].filter(Boolean).length ? ' (' + [g.marca, g.modelo].filter(Boolean).join(' ') + ')' : '') + ' para su aprobación.\n' +
    'Total: ' + (g.moneda === 'DOLARES' ? 'US$ ' : 'S/ ') + s2(t.tot) + ' incluido IGV. Válido hasta el ' + fmt(preVig(g)) + '.\n\nAdjunto el PDF.\n\nSaludos,\nLENOIR S.A.C.';
  setTimeout(() => { location.href = 'mailto:?subject=' + encodeURIComponent(tit) + '&body=' + encodeURIComponent(cuerpo); toast('Se descargó el PDF y se abrió el correo: adjunta el archivo ' + name + '.'); }, 400);
}
// presupuesto formal para enviar (con precios)
function prePDFdoc(T, F) {
  const g = T.gen, W = 210, H = 297, M = 12, doc = new window.jspdf.jsPDF({orientation:'portrait', unit:'mm', format:'a4'});
  const NAVY = PC.NAVY, AZ = PC.ORO, GR = PC.GRIS, LN = PC.LINEA, SUAVE = PC.CREMA;
  const v = x => String(x ?? '').trim(), t = preTot(T.lin, g.dscto_global), mon = g.moneda === 'DOLARES' ? 'US$' : 'S/', amp = g.tipo === 'AMPLIACION';
  const corta = (s0, w) => { s0 = v(s0) || '—'; while (s0.length > 3 && doc.getTextWidth(s0) > w) s0 = s0.slice(0, -2) + '…'; return s0; };
  // franja superior
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 4, 'F'); doc.setFillColor(...AZ); doc.rect(0, 4, W, 0.8, 'F');
  doc.addImage(LOGO_PDF, 'PNG', M, 11, 50, 50 * 134 / 585);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...NAVY); doc.text('LENOIR S.A.C.', M, 28);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GR); doc.text('RUC 20605445781 · Carrocería y pintura automotriz', M, 32.5);
  // título y número
  doc.setFont('helvetica', 'bold'); doc.setFontSize(amp ? 17 : 22); doc.setTextColor(...NAVY); doc.text(amp ? 'AMPLIACIÓN DE PRESUPUESTO' : 'PRESUPUESTO', W - M, 17, {align:'right'});
  doc.setFontSize(11); doc.setTextColor(...AZ); doc.text('N° ' + String(T.numero), W - M, 24, {align:'right'});
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GR);
  doc.text('Fecha: ' + (fmt(g.fecha) || '—') + '     Válido hasta: ' + (fmt(preVig(g)) || '—'), W - M, 30, {align:'right'});
  const otr = g.ot_ref || (T.orden_id && (S.ord.get(T.orden_id) || {}).ot); if (otr) doc.text((amp ? 'Amplía la O.T. ' : 'O.T. ') + otr, W - M, 34.5, {align:'right'});
  let y = 41;
  // tarjetas cliente / vehículo
  const cw = (W - 2 * M - 6) / 2, card = (x, tit, filas) => {
    doc.setDrawColor(...LN); doc.setLineWidth(0.25); doc.roundedRect(x, y, cw, 36, 2, 2);
    doc.setFillColor(...SUAVE); doc.roundedRect(x, y, cw, 7, 2, 2, 'F'); doc.rect(x, y + 4, cw, 3, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...NAVY); doc.text(tit, x + 4, y + 4.8);
    filas.forEach(([k, val, big], i) => { const yy = y + 12.5 + i * 5;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...GR); doc.text(k, x + 4, yy);
      doc.setFont('helvetica', 'bold'); let fs = big ? 10.5 : 8.8; doc.setFontSize(fs); while (!big && fs > 7 && doc.getTextWidth(v(val)) > cw - 28) doc.setFontSize(fs -= 0.3); doc.setTextColor(20, 24, 30); doc.text(corta(val, cw - 28), x + 24, yy); });
  };
  card(M, 'CLIENTE', [['Nombre', g.cliente_nombre], ['RUC / DNI', g.cliente_doc], ['Teléfono', g.telefono], ['Dirección', g.direccion], ['Aseguradora', g.seguro]]);
  card(M + cw + 6, 'VEHÍCULO', [['Placa', g.placa, 1], ['Modelo', [g.marca, g.modelo].filter(Boolean).join(' ')], ['Color · año', [g.color, g.anio].filter(Boolean).join(' · ')], ['Serie (VIN)', g.vin], ['Motor · km', [g.motor, v(g.km) ? v(g.km) + ' km' : ''].filter(Boolean).join(' · ')]]);
  y += 42;
  // detalle
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...NAVY); doc.text('DETALLE DEL PRESUPUESTO', M, y); y += 2.5;
  const sinC = T.sinCod, NOM = {'01':'Planchado', '02':'Pintura', '03':'Repuestos', '04':'Mecánica', '05':'Terceros'};
  const head = [['#', 'DESCRIPCIÓN', 'CANT.', 'P. UNIT.', 'DSCTO.', 'IMPORTE']];
  const partes = l => { const ls = (v(l.descripcion) || '—').split(/\r?\n/); return esTit(ls[0]) ? {tit:ls[0].trim().toUpperCase(), resto:ls.slice(1).join('\n')} : {tit:(NOM[l.codigo] || 'Otro').toUpperCase(), resto:ls.join('\n')}; };
  const body = T.lin.map((l, i) => { const c = otLinea(l), p0 = partes(l);
    return [String(i + 1), p0.tit + '\n' + p0.resto, nfmt(l.cantidad), s2(otNum(l.precio)), otNum(l.dscto) ? nfmt(l.dscto) + '%' : '—', s2(c.sub)]; });
  doc.autoTable({startY:y, head, body:body.length ? body : [['', 'Sin líneas.', '', '', '', '']], theme:'plain', margin:{left:M, right:M, bottom:18},
    styles:{fontSize:F, cellPadding:{top:2, bottom:2, left:2.5, right:2.5}, textColor:[20, 24, 30], valign:'middle', overflow:'linebreak'},
    headStyles:{fillColor:NAVY, textColor:[255, 255, 255], fontStyle:'bold', fontSize:F - 1.4},
    alternateRowStyles:{fillColor:PC.CREMA2},
    columnStyles:{0:{cellWidth:9, halign:'center', textColor:GR}, 2:{cellWidth:16, halign:'right'}, 3:{cellWidth:24, halign:'right'}, 4:{cellWidth:18, halign:'right'}, 5:{cellWidth:27, halign:'right', fontStyle:'bold'}},
    didParseCell:d => { if (d.section === 'head' && d.column.index >= 2) d.cell.styles.halign = 'right'; if (d.section === 'head' && d.column.index === 0) d.cell.styles.halign = 'center'; },
    willDrawCell:d => { if (d.section === 'body' && d.column.index === 1 && T.lin[d.row.index]) { d.cell._t1 = d.cell.text[0]; d.cell.text = [''].concat(d.cell.text.slice(1)); } },
    didDrawCell:d => { if (d.section !== 'body' || d.column.index !== 1 || d.cell._t1 == null) return; const l = T.lin[d.row.index];
      const k = sinC ? [0, 0, 0] : (OT_RGB[l.codigo] || GR); doc.setFont('helvetica', 'bold'); doc.setFontSize(F); doc.setTextColor(...k);
      doc.text(d.cell._t1, d.cell.x + d.cell.padding('left'), d.cell.y + d.cell.padding('top') + F / doc.internal.scaleFactor * 0.85); }});
  y = doc.lastAutoTable.finalY; doc.setDrawColor(...LN); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 6;
  if (y > H - 62) { doc.addPage(); y = 18; }
  // totales
  const tw = 78, tx = W - M - tw, y0 = y; let ty = y + 5;
  const fila = (k, val) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GR); doc.text(k, tx + 4, ty); doc.setTextColor(20, 24, 30); doc.text(val, W - M - 4, ty, {align:'right'}); ty += 5.6; };
  const nF = t.dg ? 4 : 2; doc.setFillColor(...SUAVE); doc.roundedRect(tx, y0, tw, nF * 5.6 + 4, 2, 2, 'F');
  fila('Subtotal (sin IGV)', mon + ' ' + s2(t.sub)); if (t.dg) { fila('Descuento ' + nfmt(g.dscto_global) + '%', '− ' + mon + ' ' + s2(t.dg)); fila('Valor de venta', mon + ' ' + s2(t.vv)); } fila('IGV (18%)', mon + ' ' + s2(t.igv));
  ty = y0 + nF * 5.6 + 6; doc.setFillColor(...NAVY); doc.roundedRect(tx, ty, tw, 11, 2, 2, 'F');
  doc.setFillColor(...AZ); doc.rect(tx, ty + 10, tw, 1, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(255); doc.text('TOTAL', tx + 4, ty + 7.2); doc.setFontSize(13); doc.text(mon + ' ' + s2(t.tot), W - M - 4, ty + 7.4, {align:'right'});
  // observaciones y condiciones (a la izquierda de los totales)
  const lw = W - 2 * M - tw - 8; let ly = y0 + 3;
  if (v(g.observaciones)) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...NAVY); doc.text('OBSERVACIONES', M, ly); ly += 4.2;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(20, 24, 30); const ob = doc.splitTextToSize(v(g.observaciones), lw); doc.text(ob, M, ly); ly += ob.length * 3.8 + 3; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...NAVY); doc.text('CONDICIONES', M, ly); ly += 4.2;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(...GR);
  const cond = ['Precios en ' + (g.moneda === 'DOLARES' ? 'dólares americanos' : 'soles') + (v(g.t_cambio) ? ' (T.C. ' + v(g.t_cambio) + ')' : '') + '. El total incluye IGV 18%.', 'Presupuesto válido hasta el ' + (fmt(preVig(g)) || '—') + '.'];
  if (amp) cond.push('Trabajos adicionales a la orden ' + (otr ? 'O.T. ' + otr : 'original') + '.');
  cond.forEach(c => { const tl = doc.splitTextToSize('•  ' + c, lw); doc.text(tl, M, ly); ly += tl.length * 3.7 + 0.8; });
  // pie
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor(...AZ); doc.setLineWidth(0.4); doc.line(M, H - 12, W - M, H - 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(...GR);
    doc.text('LENOIR S.A.C. · RUC 20605445781', M, H - 7.5); doc.text((amp ? 'Ampliación' : 'Presupuesto') + ' N° ' + T.numero + ' · ' + v(g.placa) + (n > 1 ? ' · página ' + i + ' de ' + n : ''), W - M, H - 7.5, {align:'right'}); }
  return doc;
}
/* ---------- orden de trabajo impresa para el taller (sin montos) ---------- */
const esTit = x => /^(PLANCHADO|PINTURA|TERCEROS?|MEC[AÁ]NICA|REPUESTOS?|PRESUPUESTOS?|OTROS?)\b/i.test(String(x || '').trim()) && String(x).trim().length <= 30;
// dibuja en negrita la primera línea de la celda (título del trabajo)
const titNegrita = doc => ({willDrawCell:d => { if (d.section === 'body' && d.column.index === 1 && d.cell.text && esTit(d.cell.text[0])) { d.cell._tit = d.cell.text[0]; d.cell.text = [''].concat(d.cell.text.slice(1)); } },
  didDrawCell:d => { if (!d.cell._tit) return; const fs = d.cell.styles.fontSize; doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); doc.setTextColor(0, 0, 0); doc.text(d.cell._tit, d.cell.x + d.cell.padding('left'), d.cell.y + d.cell.padding('top') + fs / doc.internal.scaleFactor * 0.85); }});
const OT_RGB = {'01':PC.NAVY, '02':PC.ORO, '03':[120,92,52], '04':[74,106,138], '05':PC.GRIS};
function otPDF() {
  const T = S.ot; if (!T) return;
  if ($('#otGen')) otLeerGen();
  if (!T.id || T.dirty) return toast('Primero toca «Guardar» y luego imprime.');
  if (!window.jspdf) return toast('No se pudo cargar el generador de PDF. Revisa tu conexión.');
  // mismo formato del ERP, más limpio: 1 hoja si se puede (letra un poco menor), máximo 2
  let doc = null;
  for (const f of [11, 10.3, 9.6]) { doc = otPDFdoc(T, f); if (doc.getNumberOfPages() === 1) break; }
  if (doc.getNumberOfPages() > 1) for (const f of [11, 10, 9, 8.2, 7.5]) { doc = otPDFdoc(T, f); if (doc.getNumberOfPages() <= 2) break; }
  const g = T.gen; imprimirPDF(doc, 'OT_' + (g.ot || 'SIN_N') + '_' + norm(g.placa) + '.pdf');
}
// abre la ventana de imprimir del equipo (ahí también se puede «Guardar como PDF»)
function imprimirPDF(doc, name) {
  const movil = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  try {
    doc.autoPrint();
    const url = URL.createObjectURL(doc.output('blob'));
    if (movil) { const w = window.open(url, '_blank'); if (!w) saveFile(name, doc.output('blob')); else toast('Se abrió la orden: toca Compartir → Imprimir.'); return; }
    let fr = $('#printFrame'); if (fr) fr.remove();
    fr = document.createElement('iframe'); fr.id = 'printFrame'; fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    fr.onload = () => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } };
    fr.src = url; document.body.appendChild(fr);
    setTimeout(() => URL.revokeObjectURL(url), 300000);
  } catch (e) { saveFile(name, doc.output('blob')); }
}
function otPDFdoc(T, F) {
  const g = T.gen, W = 210, H = 297, M = 9, doc = new window.jspdf.jsPDF({orientation:'portrait', unit:'mm', format:'a4'});
  const v = x => String(x ?? '').trim(), num = g.ot || 'SIN N°', GR = PC.GRIS;
  // cabecera: logo, N° de orden en recuadro y fechas
  doc.addImage(LOGO_PDF, 'PNG', M, 7, 44, 44 * 134 / 585);
  doc.setDrawColor(...PC.NAVY); doc.setLineWidth(0.5); doc.roundedRect(78, 6, 52, 13, 2, 2);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GR); doc.text('ORDEN N°', 104, 10.5, {align:'center'});
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(...PC.NAVY); doc.text(num, 104, 17, {align:'center'});
  const kv = (k, val, x, y, w) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GR); doc.text(k, x, y);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(0); let t = v(val) || '—'; while (w && t.length > 3 && doc.getTextWidth(t) > w) t = t.slice(0, -2) + '…'; doc.text(t, x + 19, y); };
  kv('FECHA', fmtTs(new Date().toISOString()), 140, 9, 42); kv('F. ORDEN', fmt(g.fecha), 140, 14, 42); kv('RECEP.', g.recepcionista, 140, 19, 42);
  doc.setDrawColor(...PC.NAVY); doc.setLineWidth(0.8); doc.line(M, 23, W - M, 23); doc.setDrawColor(...PC.ORO); doc.setLineWidth(0.3); doc.line(M, 24.1, W - M, 24.1); doc.setLineWidth(0.2);
  // cliente (izquierda) y vehículo (derecha)
  let y = 27; doc.setDrawColor(...PC.LINEA); doc.roundedRect(M, y, W - 2 * M, 37, 2, 2);
  const dir = v(g.cliente_doc) === OT_CLIENTE.doc ? OT_CLIENTE.dir : '';
  [['CLIENTE', g.cliente_nombre], ['DNI / RUC', g.cliente_doc], ['DIRECCIÓN', dir], ['TELÉFONO', [g.telefono, g.celular].map(v).filter(Boolean).join(' · ')], ['CONTACTO', g.contacto], ['EMAIL', g.email]]
    .forEach(([k, val], i) => kv(k, val, M + 4, y + 6 + i * 5.6, 78));
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GR); doc.text('PLACA', 118, y + 7);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...PC.NAVY); doc.text(v(g.placa) || '—', 137, y + 7.5);
  [['MARCA', g.marca], ['MODELO', g.modelo], ['COLOR', g.color], ['AÑO', g.anio_mod], ['MOTOR', g.motor], ['CHASIS', g.vin]].forEach(([k, val], i) => kv(k, val, 118, y + 13.5 + (i % 6) * 4.3, 55));
  kv('KM', g.km, 172, y + 13.5, 14);
  y += 42;
  // trabajo a realizar: sede/PC, asesor y aseguradora (como en el ERP)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...PC.NAVY); doc.text('TRABAJO A REALIZAR', M, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(0);
  const tr = [[g.sede, g.pc ? 'PC ' + v(g.pc) : ''].map(v).filter(Boolean).join('  ·  '), v(g.asesor_gm), v(g.seguro)].filter(Boolean);
  tr.forEach((t, i) => doc.text(t, M, y + 5.5 + i * 5)); y += 5.5 + Math.max(1, tr.length) * 5 + 2;
  // mano de obra (izquierda) y trabajadores (derecha)
  const lin = T.lin.filter(l => v(l.descripcion) || otNum(l.cantidad) || otPago(l)).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
  // hoja del taller: horas y paños que se PAGAN (no lo que se cobra)
  const cnt = l => ['01','02','04'].includes(l.codigo) ? otPago(l) : otNum(l.cantidad), hrs = l => cnt(l) ? cnt(l).toFixed(2) : '';
  const est = {theme:'plain', styles:{fontSize:F, cellPadding:{top:1.4, bottom:1.4, left:2, right:2}, textColor:PC.TINTA, lineColor:PC.LINEA, lineWidth:0.2, valign:'top', overflow:'linebreak'},
    headStyles:{fillColor:PC.NAVY, textColor:[255, 255, 255], fontStyle:'bold', fontSize:F - 0.5, lineWidth:0.2, lineColor:PC.NAVY}};
  const wMO = 122, xT = M + wMO + 5, wT = W - M - xT;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...PC.NAVY); doc.text('MANO DE OBRA', M, y); doc.text('TRABAJADORES', xT, y);
  doc.autoTable(Object.assign({}, est, {startY:y + 2, margin:{left:M, right:W - M - wMO, top:10, bottom:12}, tableWidth:wMO,
    head:[['CÓD.', 'DESCRIPCIÓN', 'HRS']], body:lin.length ? lin.map(l => [l.codigo, v(l.descripcion) || '—', hrs(l)]) : [['', 'Sin mano de obra registrada.', '']],
    columnStyles:{0:{cellWidth:17, fontStyle:'bold'}, 2:{cellWidth:15, halign:'right', fontStyle:'bold'}},
    didParseCell:d => { if (d.section === 'body' && d.column.index === 0) { const c = OT_RGB[d.cell.raw]; if (c) d.cell.styles.textColor = c; } },
    willDrawCell:titNegrita(doc).willDrawCell,
    didDrawCell:d => { titNegrita(doc).didDrawCell(d); if (d.section === 'body' && d.column.index === 0) { const c = OT_RGB[d.cell.raw]; if (c) { doc.setFillColor(...c); doc.rect(d.cell.x, d.cell.y, 1.4, d.cell.height, 'F'); } } }}));
  const pagMO = doc.getNumberOfPages(), finMO = doc.lastAutoTable.finalY;
  const trab = []; lin.forEach(l => { const n = v(l.trabajador); if (!n) return; const t = trab.find(x => x[0] === n); if (t) t[1] += cnt(l); else trab.push([n, cnt(l)]); });
  doc.setPage(1);
  doc.autoTable(Object.assign({}, est, {startY:y + 2, margin:{left:xT, right:M, top:10, bottom:12}, tableWidth:wT,
    head:[['NOMBRE', 'HRS']], body:trab.length ? trab.map(([n, h]) => [nomCompleto(n), h ? h.toFixed(2) : '']) : [['Sin asignar', '']],
    columnStyles:{1:{cellWidth:15, halign:'right', fontStyle:'bold'}}}));
  doc.setPage(pagMO);
  if (v(g.observaciones)) {
    let yo = finMO + 6; doc.setFontSize(F); const ob = doc.splitTextToSize(v(g.observaciones), W - 2 * M);
    if (yo + 6 + ob.length * F * 0.42 > H - 12) { doc.addPage(); yo = 14; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...PC.NAVY); doc.text('OBSERVACIONES', M, yo);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(F); doc.setTextColor(20); doc.text(ob, M, yo + 5);
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...PC.GRIS); doc.text('Lenoir Automotriz · OT ' + num + ' · ' + v(g.placa) + ' · hoja para el taller' + (n > 1 ? ' · página ' + i + ' de ' + n : ''), M, H - 6); }
  return doc;
}
function saveFile(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); toast('Descargando ' + name);
}
const xls = (name, head, rows) => xlsMulti(name, [['Datos', head, rows]]);
function xlsMulti(name, sheets) { if (!window.XLSX) return toast('No se pudo cargar el generador de Excel.'); const wb = XLSX.utils.book_new(); sheets.forEach(([n, head, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), n.slice(0, 31))); saveFile(name, new Blob([XLSX.write(wb, {bookType:'xlsx', type:'array'})], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); }


/* =========================================================
   ETAPA 5 · metas, asignación, liquidaciones
   ========================================================= */
const mesDe = id => ($(id) && $(id).value) || hoyS().slice(0, 7);
const finMes = m => { const [y, mm] = m.split('-').map(Number); return ymd(new Date(y, mm, 0)); };
function periodo(m, qn) { const fin = finMes(m); return qn === '1' ? {desde:m + '-01', hasta:m + '-15'} : qn === '2' ? {desde:m + '-16', hasta:fin} : {desde:m + '-01', hasta:fin}; }
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','setiembre','octubre','noviembre','diciembre'];
const mesTxt = m => MESES[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
const perTxt = (p, qn) => (qn === '1' ? '1ra quincena' : qn === '2' ? '2da quincena' : 'mes completo') + ' (' + fmt(p.desde) + ' al ' + fmt(p.hasta) + ')';
const NOPERS = ['', 'S/P', 'SP', '-', '—'];
const ESP = {PLANCHADO:{campo:'planchador', cant:'horas', u:'h'}, PINTURA:{campo:'pintor', cant:'panos', u:'paños'}};
function trabBase() { const r = []; for (const t of S.trabRows.values()) { const o = S.ord.get(t.ordenId); if (o) r.push({t, o}); } return r; }
const r2 = v => Math.round((+v || 0) * 100) / 100;
// cantidades que se cobran: hasta 4 decimales (como el ERP), para que cuadre el cierre
const n4 = v => { const x = Math.round((+v || 0) * 10000) / 10000; return x ? x.toLocaleString('es-PE', {maximumFractionDigits:4}) : '0'; };
const nfmt = v => { const x = r2(v); return x ? x.toLocaleString('es-PE', {maximumFractionDigits:2}) : '0'; };
function diasMes(m) { const d0 = pd(m + '-01'), fin = finMes(m), hoy = hoyS(); let tot = 0, trab = 0; const d = new Date(d0);
  while (ymd(d) <= fin) { if (esHab(d)) { tot++; if (ymd(d) <= hoy) trab++; } d.setDate(d.getDate() + 1); } return {tot, trab, rest:tot - trab}; }

/* ---------- metas ---------- */
async function loadMeta(m) {
  const p = periodo(m, 'mes'); S.metaDia = S.metaDia || {};
  try { S.metaDia[m] = await q(sb.rpc('avance_meta', {p_desde:p.desde, p_hasta:p.hasta})); } catch (e) { S.metaDia[m] = null; toast('Para ver la meta, ejecuta el SQL de la etapa 5.'); }
  if (S.view === 'meta') metaView();
}
function metaCard(t, av, meta, d, unidad) {
  const pct = meta ? av / meta * 100 : 0, ritmo = d.trab ? av / d.trab : 0, proy = ritmo * d.tot, ideal = d.tot ? meta / d.tot * d.trab : 0, falta = Math.max(0, meta - av), nec = d.rest ? falta / d.rest : null;
  const k = pct >= 100 ? 'var(--verde)' : av >= ideal ? 'var(--verde)' : av >= ideal * 0.9 ? 'var(--amar)' : 'var(--rojo)';
  return '<div class="card meta" style="--k:' + k + '"><h3>' + t + '</h3><div class="mbig"><b>' + nfmt(av) + '</b><span>de ' + nfmt(meta) + ' ' + unidad + '</span><i>' + Math.round(pct) + '%</i></div>' +
    '<div class="mbar"><span style="width:' + Math.min(100, pct) + '%"></span><em style="left:' + Math.min(100, d.tot ? d.trab / d.tot * 100 : 0) + '%" title="Donde debería ir hoy"></em></div>' +
    '<div class="mgrid"><div><span>A hoy debería llevar</span><b>' + nfmt(ideal) + '</b><small>' + (av >= ideal ? 'vamos ' + nfmt(av - ideal) + ' adelante' : 'faltan ' + nfmt(ideal - av) + ' para ir al día') + '</small></div>' +
    '<div><span>Falta para la meta</span><b>' + nfmt(falta) + '</b><small>' + (pct >= 100 ? 'meta cumplida' : d.rest ? nfmt(nec) + ' por día hábil' : 'mes cerrado') + '</small></div>' +
    '<div><span>Ritmo actual</span><b>' + nfmt(ritmo) + '</b><small>por día hábil</small></div>' +
    '<div><span>Si seguimos así, cerramos con</span><b>' + nfmt(proy) + '</b><small>' + Math.round(meta ? proy / meta * 100 : 0) + '% de la meta</small></div></div></div>';
}
function metaView() {
  const m = mesDe('#mtMes'), rows = (S.metaDia || {})[m];
  $('#bMtEdit').classList.toggle('hide', !can('cfg'));
  if (rows === undefined) { $('#mtBody').innerHTML = '<div class="motivo">Cargando…</div>'; loadMeta(m); return; }
  if (rows === null) { $('#mtBody').innerHTML = '<div class="note warn">Falta ejecutar el SQL de la etapa 5 en Supabase.</div>'; return; }
  const mt = S.metas.find(x => String(x.mes).slice(0, 7) === m) || {horas_meta:2400, panos_meta:800}, d = diasMes(m);
  const sum = k => rows.reduce((s, r) => s + (+r[k] || 0), 0), tp = sum('panos_cobro'), th = sum('horas_cobro');
  $('#mtSub').textContent = mesTxt(m) + ' · cuenta los carros ENTREGADOS por su F. SALIDA, con lo que cobra Lenoir (P. COBRO y H. COBRO), igual que la hoja META.';
  const info = (t, n, c) => '<span class="chipal info"><i style="background:' + c + '"></i>' + t + ' <b>' + n + '</b></span>';
  $('#mtHero').innerHTML = '<div class="tot"><b>' + d.trab + '/' + d.tot + '</b><span>días hábiles trabajados</span></div><div class="chipsal">' + info('Faltan', d.rest + (d.rest === 1 ? ' día' : ' días'), 'var(--rev)') + info('Carros entregados', sum('unidades'), 'var(--cel)') + info('Paños', Math.round(tp / (+mt.panos_meta || 1) * 100) + '%', tp >= +mt.panos_meta ? 'var(--verde)' : 'var(--cel)') + info('Horas', Math.round(th / (+mt.horas_meta || 1) * 100) + '%', th >= +mt.horas_meta ? 'var(--verde)' : 'var(--ink)') + '</div>';
  const mx = Math.max(0.0001, ...rows.map(r => Math.max(+r.panos_cobro / (+mt.panos_meta || 1), +r.horas_cobro / (+mt.horas_meta || 1))));
  $('#mtBody').innerHTML = '<div class="grid2">' + metaCard('Pintura · paños', tp, +mt.panos_meta, d, 'paños') + metaCard('Planchado · horas', th, +mt.horas_meta, d, 'horas') + '</div>' +
    '<div class="card" style="margin-top:16px"><h3>Avance por día</h3>' + (rows.length ? '<div class="cols">' + rows.map(r => '<div class="c" title="' + fmt(r.dia) + ': ' + nfmt(r.panos_cobro) + ' paños, ' + nfmt(r.horas_cobro) + ' horas, ' + r.unidades + ' carros"><i style="height:' + (r.panos_cobro / (+mt.panos_meta || 1) / mx * 100) + '%;background:var(--cel)"></i><i style="height:' + (r.horas_cobro / (+mt.horas_meta || 1) / mx * 100) + '%;background:var(--ink)"></i></div>').join('') + '</div><div class="colx">' + rows.map((r, i) => '<span>' + (i % 4 === 0 || i === rows.length - 1 ? fmt(r.dia).slice(0, 5) : '') + '</span>').join('') + '</div><div class="legend"><span><i style="background:var(--cel)"></i>Paños</span><span><i style="background:var(--ink)"></i>Horas</span><span>(cada barra en proporción a su meta)</span></div>' : '<div class="motivo">Todavía no hay entregas este mes.</div>') + '</div>';
  $('#mtDia').innerHTML = '<div class="scroll"><table class="stack"><thead><tr><th>F. SALIDA</th><th>CARROS</th><th>PAÑOS (COBRO)</th><th>HORAS (COBRO)</th><th>PAÑOS (PAGO)</th><th>HORAS (PAGO)</th></tr></thead><tbody>' +
    (rows.length ? rows.map(r => '<tr><td class="nw">' + fmt(r.dia) + '</td><td class="n">' + r.unidades + '</td><td class="n">' + nfmt(r.panos_cobro) + '</td><td class="n">' + nfmt(r.horas_cobro) + '</td><td class="n">' + nfmt(r.panos_pago) + '</td><td class="n">' + nfmt(r.horas_pago) + '</td></tr>').join('') +
      '<tr style="font-weight:700"><td>TOTAL</td><td class="n">' + sum('unidades') + '</td><td class="n">' + nfmt(tp) + '</td><td class="n">' + nfmt(th) + '</td><td class="n">' + nfmt(sum('panos_pago')) + '</td><td class="n">' + nfmt(sum('horas_pago')) + '</td></tr>' : '<tr><td colspan="6"><div class="empty">Todavía no hay entregas este mes.</div></td></tr>') +
    '</tbody></table></div><p class="motivo">COBRO = lo que cobra Lenoir (cuenta para la meta). PAGO = lo que se paga a planchadores y pintores (sin reprocesos).</p>';
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#fMeta')) return;
  $('#mtEdit').innerHTML = '<form class="f" id="fMeta"><label>Meta de paños de ' + mesTxt(m) + '<input type="number" name="panos" value="' + esc(mt.panos_meta) + '" step="1"></label><label>Meta de horas<input type="number" name="horas" value="' + esc(mt.horas_meta) + '" step="1"></label><div class="w"><button class="btn p">Guardar meta</button></div></form>';
  S.metaRows = rows;
}
async function guardarMeta(form) {
  const m = mesDe('#mtMes'), fd = new FormData(form);
  await guard(async () => { const row = {mes:m + '-01', panos_meta:+fd.get('panos') || 0, horas_meta:+fd.get('horas') || 0}; await q(sb.from('metas').upsert(row, {onConflict:'mes'}));
    const i = S.metas.findIndex(x => String(x.mes).slice(0, 7) === m); if (i >= 0) S.metas[i] = row; else S.metas.push(row); saved('Meta guardada.'); });
}

/* ---------- asignación y producción ---------- */
const ASIG_COLS = [
  ['ENTREGADO', 'Q1 · del mes', (s, i, P) => s >= P.x1 && s <= P.x2 && i >= P.x1 && i <= P.aa2],
  ['ENTREGADO', 'Q1 · rezagado', (s, i, P) => s >= P.x1 && s <= P.x2 && i < P.x1],
  ['ENTREGADO', 'Q2 · del mes', (s, i, P) => s >= P.aa1 && s <= P.aa2 && i >= P.aa1 && i <= P.aa2],
  ['ENTREGADO', 'Q2 · rezagado meses ant.', (s, i, P) => s >= P.aa1 && s <= P.aa2 && i < P.x1],
  ['ENTREGADO', 'Q2 · rezagado de Q1', (s, i, P) => s >= P.aa1 && s <= P.aa2 && i >= P.x1 && i <= P.x2],
  ['EN PROCESO', 'del mes (Q2)', (s, i, P) => i >= P.aa1 && i <= P.aa2], ['EN PROCESO', 'meses anteriores', (s, i, P) => i < P.x1], ['EN PROCESO', 'de Q1', (s, i, P) => i >= P.x1 && i <= P.x2],
  ['AVANCE', 'del mes (Q2)', (s, i, P) => i >= P.aa1 && i <= P.aa2], ['AVANCE', 'meses anteriores', (s, i, P) => i < P.x1], ['AVANCE', 'de Q1', (s, i, P) => i >= P.x1 && i <= P.x2],
  ['PARALIZADO', 'del mes (Q2)', (s, i, P) => i >= P.aa1 && i <= P.aa2], ['PARALIZADO', 'meses anteriores', (s, i, P) => i < P.x1], ['PARALIZADO', 'de Q1', (s, i, P) => i >= P.x1 && i <= P.x2]];
const ASIG_ASIGNADO = [0, 2, 4, 5, 7, 8, 10, 11, 13]; // como "TOTAL ASIGNADO EN EL MES" del Excel
function asignacion(m, esp) {
  const P = {x1:m + '-01', x2:m + '-15', aa1:m + '-16', aa2:finMes(m)}, E = ESP[esp], per = new Map();
  trabBase().forEach(({t, o}) => { const n = (t[E.campo] || '').toUpperCase().trim(), c = +t[E.cant] || 0; if (NOPERS.includes(n) || !c) return;
    const s = o.fSalida || '', i = o.fInicio || '';
    ASIG_COLS.forEach((col, k) => { if (o.estado === col[0] && (col[0] !== 'ENTREGADO' || s) && i && col[2](s, i, P)) { if (!per.has(n)) per.set(n, new Array(ASIG_COLS.length).fill(0)); per.get(n)[k] += c; } }); });
  return [...per].sort((a, b) => a[0].localeCompare(b[0]));
}
function produccion(p, esp) { // como la hoja PROYECTADO: entregado por F. SALIDA y en proceso por F. GILDE
  const E = ESP[esp], per = new Map();
  trabBase().forEach(({t, o}) => { const n = (t[E.campo] || '').toUpperCase().trim(), c = +t[E.cant] || 0; if (!n || !c) return;
    const ent = o.estado === 'ENTREGADO' && o.fSalida >= p.desde && o.fSalida <= p.hasta, pro = o.estado === 'EN PROCESO' && o.fGilde >= p.desde && o.fGilde <= p.hasta;
    if (!ent && !pro) return; const r = per.get(n) || {ent:0, pro:0, sp:0}; if (ent) { r.ent += c; if (t.sinPago) r.sp += c; } else r.pro += c; per.set(n, r); });
  return [...per].sort((a, b) => (b[1].ent + b[1].pro) - (a[1].ent + a[1].pro));
}
function asigView() {
  const m = mesDe('#asMes'), qn = $('#asQ').value || 'mes', p = periodo(m, qn), esp = S.asEsp || 'PLANCHADO', u = ESP[esp].u; S.asigP = {m, qn, p};
  const L = produccion(p, esp), tot = k => L.reduce((a, [, r]) => a + r[k], 0), mx = Math.max(1, ...L.map(([, r]) => r.ent + r.pro));
  $('#asSub').textContent = mesTxt(m) + ' · ' + perTxt(p, qn);
  const info = (t, n, c) => '<span class="chipal info"><i style="background:' + c + '"></i>' + t + ' <b>' + n + '</b></span>';
  $('#asHero').innerHTML = '<div class="tot"><b>' + nfmt(tot('ent') + tot('pro')) + '</b><span>' + u + ' de ' + (esp === 'PLANCHADO' ? 'planchado' : 'pintura') + ' en el periodo</span></div><div class="chipsal">' + info('Entregado', nfmt(tot('ent')), 'var(--verde)') + info('En proceso', nfmt(tot('pro')), 'var(--nara)') + info(esp === 'PLANCHADO' ? 'Planchadores' : 'Pintores', L.filter(([n]) => !NOPERS.includes(n)).length, 'var(--cel)') + '</div>';
  $('#asSeg').innerHTML = [['PLANCHADO','Planchado (horas)'],['PINTURA','Pintura (paños)']].map(([k, t]) => '<button type="button" role="tab" data-asesp="' + k + '" aria-selected="' + (esp === k) + '"' + (esp === k ? ' class="on"' : '') + '>' + t + '</button>').join('');
  $('#asHead').innerHTML = '<tr><th class="bar"></th><th>' + (esp === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR') + '</th><th>ENTREGADO</th><th>EN PROCESO</th><th>TOTAL</th></tr>';
  $('#asBody').innerHTML = L.length ? L.map(([n, r]) => '<tr class="row"><td class="bar" style="background:' + (NOPERS.includes(n) ? 'var(--rev)' : 'var(--cel)') + '"></td><td class="c-pl"><b>' + esc(n) + '</b>' + (NOPERS.includes(n) ? '<div class="sm">sin asignar</div>' : '<div class="mini"><i style="width:' + ((r.ent + r.pro) / mx * 100) + '%"></i></div>') + '</td>' +
    '<td class="c-et" data-lbl="Entregado ">' + nfmt(r.ent) + ' ' + u + (r.sp ? ' <span class="motivo">(' + nfmt(r.sp) + ' sin pago)</span>' : '') + '</td><td class="c-fg" data-lbl="En proceso ">' + nfmt(r.pro) + ' ' + u + '</td><td class="n c-di"><b>' + nfmt(r.ent + r.pro) + ' ' + u + '</b></td></tr>').join('')
    : '<tr><td colspan="5"><div class="empty">Sin datos en este periodo.</div></td></tr>';
  const A = asignacion(m, esp), sm = arr => arr.reduce((a, v) => a + v, 0);
  $('#mdAsDetT').textContent = 'Asignación de ' + mesTxt(m) + ' · ' + (esp === 'PLANCHADO' ? 'planchado (horas)' : 'pintura (paños)');
  $('#asDet').innerHTML = '<div class="scroll"><table class="asig"><thead><tr><th rowspan="2">' + (esp === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR') + '</th><th colspan="5">ENTREGADO</th><th colspan="3">EN PROCESO</th><th colspan="3">AVANCE</th><th colspan="3">PARALIZADO</th><th rowspan="2">TOTAL ASIGNADO</th><th rowspan="2">TOTAL ENTREGADO</th><th rowspan="2">TOTAL GENERAL</th></tr><tr>' + ASIG_COLS.map(c => '<th>' + esc(c[1]) + '</th>').join('') + '</tr></thead><tbody>' +
    (A.length ? A.map(([n, v]) => '<tr><td><b>' + esc(n) + '</b></td>' + v.map(x => '<td class="n">' + (x ? nfmt(x) : '<span class="motivo">0</span>') + '</td>').join('') + '<td class="n"><b>' + nfmt(ASIG_ASIGNADO.reduce((a, k) => a + v[k], 0)) + '</b></td><td class="n"><b>' + nfmt(sm(v.slice(0, 5))) + '</b></td><td class="n"><b>' + nfmt(sm(v)) + '</b></td></tr>').join('') : '<tr><td colspan="18"><div class="motivo">Sin datos.</div></td></tr>') +
    '</tbody></table></div><p class="motivo">Q1 = del 1 al 15 · Q2 = del 16 al fin de mes. "Del mes" o "rezagado" se decide por la F. INICIO del carro, igual que la hoja ASIGNACION CONTRATISTA.</p>';
}

/* ---------- liquidaciones (solo administración) ---------- */
const grupoDe = sede => { const g = S.sedeGrupo.find(x => x.sede === sede); return g ? g.grupo : 'HYUNDAI'; };
function tarifaDe(grupo, tipo, fecha) { const L = S.tarifas.filter(t => t.grupo === grupo && t.tipo === tipo && t.vigente_desde <= fecha).sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde)); const t = L[0]; if (!t) return null; let total = r2(+t.base * (1 + +t.igv)); if (Math.abs(total - Math.round(total)) < 0.015) total = Math.round(total); return {base:+t.base, igv:+t.igv, total}; }  // 84.75 + IGV = 100 (no 100.01), igual que el Excel
// detracción SUNAT: 12% del monto con IGV si pasa de S/ 700, redondeada a soles enteros (configurable en «Tarifas y detracción»)
const DET = () => ({pct:+(S.cfg.descLiq ?? 12), umbral:+(S.cfg.detUmbral ?? 700)});
const detraccion = m => { const d = DET(); return m > d.umbral ? Math.round(m * d.pct / 100) : 0; };
const AJ_RESTA = ['ADELANTO', 'DESCUENTO', 'SCTR'];
const signo = a => AJ_RESTA.includes(a.tipo) ? -1 : 1;
const ajPor = (L, tipos) => r2(L.filter(a => tipos.includes(a.tipo)).reduce((s, a) => s + Math.abs(+a.monto || 0), 0));
// datos del contratista: nombre completo y RUC (Configuración → Listas)
const contratista = n => { const c = (S.catRows || []).filter(x => ['PLANCHADOR', 'PINTOR'].includes(x.lista) && String(x.valor).toUpperCase() === String(n).toUpperCase()).sort((a, b) => (b.activo !== false) - (a.activo !== false))[0] || {}; return {nombre:c.nombreCompleto || c.nombre_completo || n, ruc:c.ruc || ''}; };
// periodo elegido arriba (mes + quincena, o fechas a mano)
function liqPer() {
  const qn = $('#lqQ').value || '1';
  if (qn === 'otro') { const a = $('#lqD').value || hoyS(), b = $('#lqH').value || a; return {p:{desde:a <= b ? a : b, hasta:a <= b ? b : a}, qn, txt:'del ' + fmt(a <= b ? a : b) + ' al ' + fmt(a <= b ? b : a)}; }
  const m = mesDe('#lqMes'), p = periodo(m, qn); return {p, qn, txt:perTxt(p, qn)};
}
function liqCalc(p) {
  const {pct, umbral} = DET(), M = new Map(), faltan = new Set();
  ['PLANCHADO', 'PINTURA'].forEach(tipo => { const E = ESP[tipo];
    trabBase().forEach(({t, o}) => { const n = (t[E.campo] || '').toUpperCase().trim(), c = +t[E.cant] || 0, sd = salD(o);
      if (NOPERS.includes(n) || !c || t.sinPago || o.estado !== 'ENTREGADO' || !sd || sd < p.desde || sd > p.hasta) return;
      const g = grupoDe(o.sede), tf = tarifaDe(g, tipo, p.hasta); if (!tf) { faltan.add(g + ' ' + tipo); return; }
      const k = n + '|' + tipo, r = M.get(k) || {contratista:n, tipo, cantidad:0, monto:0, base:0, lineas:[]};
      r.cantidad += c; r.monto += c * tf.total; r.base += c * tf.total / (1 + tf.igv);
      r.lineas.push({placa:o.placa, ot:o.ot, pc:o.pc || '', f_salida:sd, sede:o.sede, grupo:g, trabajo:t.tipo, cantidad:c, tarifa:tf.total, monto:r2(c * tf.total)}); M.set(k, r); }); });
  const rows = [...M.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.contratista.localeCompare(b.contratista)), usado = new Set();
  rows.forEach(r => { r.cantidad = r2(r.cantidad); r.monto = r2(r.monto); r.base = r2(r.base); r.igv = r2(r.monto - r.base);
    r.detraccion = detraccion(r.monto); r.descuento_pct = pct; r.descuento = r.detraccion;
    const aj = usado.has(r.contratista) ? [] : S.ajustes.filter(a => a.contratista === r.contratista && !a.liquidacion_id && a.fecha <= p.hasta); usado.add(r.contratista);
    r.ajList = aj; r.aj = {SCTR:ajPor(aj, ['SCTR']), DESCUENTO:ajPor(aj, ['DESCUENTO']), ADELANTO:ajPor(aj, ['ADELANTO']), BONO:ajPor(aj, ['BONO', 'OTRO'])};
    r.ajustes = r2(aj.reduce((s, a) => s + signo(a) * Math.abs(+a.monto), 0)); r.neto = r2(r.monto - r.detraccion + r.ajustes);
    r.guardada = S.liqs.find(l => l.desde === p.desde && l.hasta === p.hasta && l.contratista === r.contratista && l.tipo === r.tipo) || null; });
  // liquidaciones guardadas del periodo que ya no salen en el cálculo (siguen visibles)
  S.liqs.filter(l => l.desde === p.desde && l.hasta === p.hasta && !rows.some(r => r.contratista === l.contratista && r.tipo === l.tipo)).forEach(l => { const d = l.detalle || {}; rows.push({contratista:l.contratista, tipo:l.tipo, cantidad:+l.cantidad, monto:+l.monto, base:r2(+l.monto / 1.18), igv:r2(+l.monto - +l.monto / 1.18), detraccion:+(l.detraccion ?? 0), descuento_pct:+l.descuento_pct, ajustes:+l.ajustes, neto:+l.neto, aj:d.aj || {}, lineas:d.lineas || [], ajList:[], guardada:l}); });
  return {rows, faltan:[...faltan], pct, umbral};
}
// valores a mostrar: si está CERRADA, lo que se guardó; si no, lo calculado
const liqVal = r => { const g = r.guardada; if (!g || g.estado !== 'CERRADA') return r; const d = g.detalle || {}, m = +g.monto;
  return {cantidad:+g.cantidad, monto:m, base:d.base ?? r2(m / 1.18), igv:d.igv ?? r2(m - m / 1.18), detraccion:+(g.detraccion ?? r2(m * g.descuento_pct / 100)), ajustes:+g.ajustes, aj:d.aj || {}, neto:+g.neto}; };
function liqView() {
  if (!can('liq')) return;
  const tab = S.admTab || 'pago';
  document.querySelectorAll('[data-admtab]').forEach(b => b.classList.toggle('on', b.dataset.admtab === tab));
  $('#admPago').classList.toggle('hide', tab !== 'pago'); $('#admFac').classList.toggle('hide', tab !== 'fac');
  $('#lqRango').classList.toggle('hide', $('#lqQ').value !== 'otro'); $('#lqMesL').classList.toggle('hide', $('#lqQ').value === 'otro');
  if ($('#lDesc').value === '') $('#lDesc').value = S.cfg.descLiq ?? 12;
  if ($('#lUmbral').value === '') $('#lUmbral').value = S.cfg.detUmbral ?? 700;
  $('#lPersL').innerHTML = personas().map(v => '<option value="' + esc(v) + '">').join('');
  const {p, qn, txt} = liqPer();
  if (tab === 'fac') { $('#lqSub').textContent = 'Liquidaciones a Gildemeister · carros entregados ' + txt + '. Solo administración.'; facView(); return; }
  const {rows, faltan, pct, umbral} = liqCalc(p); S.liqRows = {p, rows, txt};
  const V = rows.map(liqVal), tot = k => r2(V.reduce((s, v) => s + (+v[k] || 0), 0));
  $('#lqWarn').innerHTML = faltan.length ? '<div class="note warn">Falta la tarifa de: ' + esc(faltan.join(', ')) + '. Agrégala en «Tarifas y detracción».</div>' : '';
  const nC = rows.filter(r => r.guardada && r.guardada.estado === 'CERRADA').length;
  $('#lqSub').textContent = 'Pago a contratistas · ' + txt + ' · ' + rows.length + ' contratista(s). Solo administración.';
  $('#lqHero').innerHTML = '<div><b>' + soles(tot('neto')) + '</b><span>total a transferir</span></div><div><b>' + soles(tot('monto')) + '</b><span>monto a facturar (con IGV)</span></div><div><b>' + soles(tot('detraccion')) + '</b><span>detracción ' + pct + '% (más de S/ ' + umbral + ')</span></div><div><b>' + soles(tot('ajustes')) + '</b><span>SCTR, descuentos y adelantos</span></div><div class="' + (nC === rows.length && rows.length ? 'cqok' : '') + '"><b>' + nC + ' de ' + rows.length + '</b><span>pagos cerrados</span></div>';
  const ajTxt = v => { const a = v.aj || {}, L = [['SCTR', a.SCTR], ['Desc.', a.DESCUENTO], ['Adel.', a.ADELANTO]].filter(x => +x[1]); return (L.length ? L.map(x => x[0] + ' −' + s2(x[1])).join(' · ') : '') + (+a.BONO ? (L.length ? ' · ' : '') + 'Bono +' + s2(a.BONO) : '') || 'sin ajustes'; };
  $('#lqList').innerHTML = rows.length ? rows.map((r, i) => { const g = r.guardada, cerr = g && g.estado === 'CERRADA', v = V[i], cambio = g && !cerr && r2(g.neto) !== r.neto, c = contratista(r.contratista);
    return '<div class="adrow' + (cerr ? ' ok' : g ? ' bo' : '') + '"><div class="adpl"><b>' + esc(r.contratista) + '</b><span>' + (r.tipo === 'PLANCHADO' ? 'Planchador' : 'Pintor') + (c.ruc ? ' · RUC ' + esc(c.ruc) : ' · <i class="cqbad">sin RUC</i>') + '</span></div>' +
      '<div class="adc"><b>' + nfmt(v.cantidad) + ' ' + ESP[r.tipo].u + '</b><span>' + (r.lineas.length || '') + (r.lineas.length ? ' trabajos' : 'producción') + '</span></div>' +
      '<div class="adc"><b>' + soles(v.monto) + '</b><span>a facturar · neto ' + s2(v.base) + ' + IGV ' + s2(v.igv) + '</span></div>' +
      '<div class="adc"><b>' + (v.detraccion ? '−' + soles(v.detraccion) : '—') + '</b><span>detracción</span></div>' +
      '<div class="adc"><b>' + (+v.ajustes ? (v.ajustes < 0 ? '−' : '+') + soles(Math.abs(v.ajustes)) : '—') + '</b><span>' + esc(ajTxt(v)) + '</span></div>' +
      '<div class="adc adt"><b>' + soles(v.neto) + '</b><span>a transferir</span></div>' +
      '<div class="ade">' + (cerr ? '<span class="pill" style="background:var(--verde)">CERRADO</span><span class="sm">' + fmtTs(g.cerrado_ts) + '</span>' : g ? '<span class="pill" style="background:var(--rev)">BORRADOR</span>' + (cambio ? '<span class="sm" style="color:var(--nara)">cambió desde que se guardó</span>' : '') : '<span class="sm">sin guardar</span>') +
        '<div class="fx" style="gap:4px;justify-content:flex-end"><button class="btn s" data-ldet="' + i + '">Ver</button><button class="btn s" data-lbol="' + i + '">Boleta</button>' + (cerr ? '' : '<button class="btn s" data-lsave="' + i + '">Guardar</button><button class="btn s k" data-lclose="' + i + '">Cerrar</button>') + '</div></div></div>'; }).join('')
    : '<div class="card motivo" style="text-align:center">No hay trabajos entregados ' + esc(txt) + '.</div>';
  const npa = S.ajustes.filter(a => !a.liquidacion_id).length; $('#ajCnt').textContent = npa; $('#ajCnt').classList.toggle('hide', !npa);
  const pend = S.ajustes.filter(a => !a.liquidacion_id).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  $('#ajList').innerHTML = pend.length ? '<div class="scroll"><table class="stack"><thead><tr><th>FECHA</th><th>CONTRATISTA</th><th>TIPO</th><th>MONTO</th><th>MOTIVO</th><th></th></tr></thead><tbody>' + pend.map(a => '<tr><td class="nw">' + fmt(a.fecha) + '</td><td><b>' + esc(a.contratista) + '</b></td><td>' + esc(a.tipo) + '</td><td class="n">' + (signo(a) < 0 ? '−' : '+') + soles(Math.abs(a.monto)) + '</td><td>' + esc(a.motivo) + '</td><td><button class="btn s" data-ajdel="' + a.id + '">Quitar</button></td></tr>').join('') + '</tbody></table></div>' : '<div class="motivo">No hay ajustes pendientes.</div>';
  $('#tfList').innerHTML = '<div class="scroll"><table><thead><tr><th>GRUPO</th><th>TIPO</th><th>BASE</th><th>IGV</th><th>CON IGV</th><th>DESDE</th></tr></thead><tbody>' + S.tarifas.slice().sort((a, b) => a.grupo.localeCompare(b.grupo) || a.tipo.localeCompare(b.tipo) || b.vigente_desde.localeCompare(a.vigente_desde)).map(t => '<tr><td>' + esc(t.grupo) + '</td><td>' + esc(t.tipo) + '</td><td class="n">' + soles(t.base) + '</td><td class="n">' + Math.round(t.igv * 100) + '%</td><td class="n"><b>' + soles(t.base * (1 + +t.igv)) + '</b></td><td class="nw">' + fmt(t.vigente_desde) + '</td></tr>').join('') + '</tbody></table></div>';
  const sedes = [...new Set([...uniq('sede'), ...S.sedeGrupo.map(x => x.sede)])].sort(), grupos = [...new Set(['HYUNDAI', 'LA MOLINA', ...S.tarifas.map(t => t.grupo)])];
  $('#sgList').innerHTML = '<div class="scroll"><table><thead><tr><th>SEDE</th><th>GRUPO DE TARIFA</th></tr></thead><tbody>' + sedes.map(s => '<tr><td>' + esc(s) + '</td><td><select data-sg="' + esc(s) + '">' + opts(grupos, grupoDe(s)) + '</select></td></tr>').join('') + '</tbody></table></div>';
  const hist = S.liqs.filter(l => l.estado === 'CERRADA').sort((a, b) => String(b.hasta).localeCompare(String(a.hasta)) || a.contratista.localeCompare(b.contratista)).slice(0, 60);
  $('#lqHist').innerHTML = hist.length ? '<div class="scroll"><table class="stack"><thead><tr><th>PERIODO</th><th>CONTRATISTA</th><th>TIPO</th><th>CANTIDAD</th><th>A TRANSFERIR</th><th>CERRADO</th></tr></thead><tbody>' + hist.map(l => '<tr><td class="nw">' + fmt(l.desde) + ' – ' + fmt(l.hasta) + '</td><td><b>' + esc(l.contratista) + '</b></td><td>' + esc(l.tipo) + '</td><td class="n">' + nfmt(l.cantidad) + '</td><td class="n"><b>' + soles(l.neto) + '</b></td><td class="nw">' + fmtTs(l.cerrado_ts) + ' · ' + esc(userName(l.cerrado_por)) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="motivo">Todavía no hay pagos cerrados.</div>';
}
function liqDetalle(i) {
  const r = S.liqRows.rows[i]; if (!r) return; const p = S.liqRows.p, v = liqVal(r), c = contratista(r.contratista);
  S.ficha = null;
  $('#drIn').innerHTML = '<div class="dhead fx"><div class="sp"><h1>' + esc(r.contratista) + ' · ' + (r.tipo === 'PLANCHADO' ? 'Planchador' : 'Pintor') + '</h1><div class="sub">' + esc(c.nombre) + (c.ruc ? ' · RUC ' + esc(c.ruc) : '') + ' · ' + fmt(p.desde) + ' al ' + fmt(p.hasta) + ' · ' + r.lineas.length + ' trabajos</div></div><button class="btn" id="fClose">← Volver</button></div>' +
    '<div class="kpis">' + kpisHTML([['Producción', nfmt(v.cantidad) + ' ' + ESP[r.tipo].u, 'var(--cel)'], ['A facturar', soles(v.monto), 'var(--cel)'], ['Detracción', soles(v.detraccion), 'var(--nara)'], ['A transferir', soles(v.neto), 'var(--verde)']]) + '</div>' +
    (r.ajList.length ? '<div class="note">Ajustes: ' + r.ajList.map(a => esc(a.tipo) + ' ' + (signo(a) < 0 ? '−' : '+') + soles(Math.abs(a.monto)) + ' (' + esc(a.motivo) + ')').join(' · ') + '</div>' : '') +
    '<div class="scroll"><table class="stack"><thead><tr><th>PLACA</th><th>OT</th><th>PC</th><th>F. SALIDA</th><th>SEDE</th><th>TRABAJO</th><th>CANTIDAD</th><th>TARIFA C/IGV</th><th>MONTO</th></tr></thead><tbody>' + r.lineas.slice().sort((a, b) => String(a.f_salida).localeCompare(String(b.f_salida))).map(l => '<tr><td class="nw"><b>' + esc(l.placa) + '</b></td><td>' + esc(l.ot) + '</td><td>' + esc(l.pc || '') + '</td><td class="nw">' + fmt(l.f_salida) + '</td><td>' + esc(l.sede || '') + ' <span class="motivo">' + esc(l.grupo) + '</span></td><td>' + esc(l.trabajo) + '</td><td class="n">' + nfmt(l.cantidad) + '</td><td class="n">' + soles(l.tarifa) + '</td><td class="n">' + soles(l.monto) + '</td></tr>').join('') + '</tbody></table></div>' +
    '<div class="fx" style="margin-top:12px;gap:8px"><button class="btn" id="bLdetXls" data-i="' + i + '">Exportar detalle a Excel</button><button class="btn p" data-lbol="' + i + '">Boleta de pago (PDF)</button></div>';
  $('#dr').classList.add('on');
}
// boleta de pago del contratista (PDF), igual que la hoja BOLETA del Excel de administración pero con el detalle de carros
function liqBoleta(i) {
  const r = S.liqRows && S.liqRows.rows[i]; if (!r) return;
  if (!window.jspdf) return toast('No se pudo cargar el generador de PDF. Revisa tu conexión.');
  const p = S.liqRows.p, v = liqVal(r), c = contratista(r.contratista), g = r.guardada, a = v.aj || {}, u = r.tipo === 'PLANCHADO' ? 'HORAS' : 'PAÑOS';
  const W = 210, M = 14, doc = new window.jspdf.jsPDF({orientation:'portrait', unit:'mm', format:'a4'});
  doc.setFillColor(...PC.NAVY); doc.rect(0, 0, W, 26, 'F'); doc.setFillColor(...PC.ORO); doc.rect(0, 26, W, 1, 'F');
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('BOLETA DE PAGO · CONTRATISTA', M, 12);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('LENOIR S.A.C.  ·  RUC 20605445781  ·  Av. Los Faisanes 348, Chorrillos - Lima', M, 20);
  doc.setFontSize(9); doc.text(g && g.estado === 'CERRADA' ? 'CERRADO ' + fmtTs(g.cerrado_ts) : 'BORRADOR', W - M, 12, {align:'right'});
  // datos del contratista
  let y = 36; doc.setDrawColor(...PC.LINEA); doc.setFillColor(...PC.CREMA); doc.roundedRect(M, y - 6, W - 2 * M, 25, 2, 2, 'FD');
  const dato = (l, t, x, yy) => { doc.setTextColor(...PC.GRIS); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(l, x, yy); doc.setTextColor(...PC.NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.text(String(t || '—'), x, yy + 5); };
  dato('CONTRATISTA', c.nombre, M + 4, y); dato('RUC', c.ruc || '—', 140, y);
  dato('CARGO', r.tipo === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR', M + 4, y + 11); dato('PERIODO', fmt(p.desde) + ' al ' + fmt(p.hasta), 80, y + 11); dato('PRODUCCIÓN', nfmt(v.cantidad) + ' ' + u.toLowerCase(), 140, y + 11);
  // detalle de carros
  const L = r.lineas.slice().sort((x, z) => String(x.f_salida).localeCompare(String(z.f_salida)) || String(x.placa).localeCompare(String(z.placa)));
  doc.autoTable({startY:y + 24, head:[['PLACA', 'OT', 'PC', 'F. SALIDA', 'SEDE', u, 'TARIFA C/IGV', 'MONTO']], body:L.map(l => [l.placa, l.ot || '', l.pc || '', fmt(l.f_salida), l.sede || '', nfmt(l.cantidad), s2(l.tarifa), s2(l.monto)]),
    foot:[['', '', '', '', 'TOTAL', nfmt(v.cantidad), '', s2(v.monto)]], theme:'plain', margin:{left:M, right:M}, styles:{fontSize:8.5, cellPadding:1.6, halign:'center'},
    headStyles:{fillColor:PC.NAVY, textColor:255, fontStyle:'bold'}, footStyles:{fontStyle:'bold', fillColor:PC.CREMA, textColor:PC.NAVY}, alternateRowStyles:{fillColor:PC.CREMA2}, columnStyles:{0:{fontStyle:'bold'}, 7:{halign:'right'}}});
  // resumen
  const R = [['Producción', nfmt(v.cantidad) + ' ' + u.toLowerCase()], ['Importe neto (sin IGV)', 'S/ ' + s2(v.base)], ['IGV 18%', 'S/ ' + s2(v.igv)], ['Monto a facturar', 'S/ ' + s2(v.monto)],
    ['Detracción (-)', v.detraccion ? '- S/ ' + s2(v.detraccion) : '—']].concat(+a.SCTR ? [['Seguro SCTR (-)', '- S/ ' + s2(a.SCTR)]] : [], +a.DESCUENTO ? [['Descuento (-)', '- S/ ' + s2(a.DESCUENTO)]] : [], +a.ADELANTO ? [['Adelanto (-)', '- S/ ' + s2(a.ADELANTO)]] : [], +a.BONO ? [['Bono / otros (+)', '+ S/ ' + s2(a.BONO)]] : [], [['TOTAL A TRANSFERIR', 'S/ ' + s2(v.neto)]]);
  let yy = doc.lastAutoTable.finalY + 8; if (yy > 230) { doc.addPage(); yy = 20; }
  doc.autoTable({startY:yy, body:R, theme:'plain', margin:{left:W - M - 90, right:M}, tableWidth:90, styles:{fontSize:10, cellPadding:1.8}, columnStyles:{1:{halign:'right'}},
    didParseCell:d => { if (d.row.index === R.length - 1) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fontSize = 12; d.cell.styles.fillColor = PC.NAVY; d.cell.styles.textColor = 255; } }});
  if (r.ajList && r.ajList.length) { doc.setFontSize(8); doc.setTextColor(...PC.GRIS); doc.setFont('helvetica', 'normal'); doc.text(doc.splitTextToSize('Ajustes: ' + r.ajList.map(x => x.tipo + ' S/ ' + s2(Math.abs(x.monto)) + ' (' + x.motivo + ')').join(' · '), W - 2 * M), M, doc.lastAutoTable.finalY + 6); }
  const fy = Math.min(275, doc.lastAutoTable.finalY + 30); doc.setDrawColor(...PC.ORO); doc.line(M + 10, fy, M + 70, fy); doc.line(W - M - 70, fy, W - M - 10, fy);
  doc.setFontSize(8.5); doc.setTextColor(...PC.NAVY); doc.text('LENOIR S.A.C.', M + 40, fy + 5, {align:'center'}); doc.text(c.nombre, W - M - 40, fy + 5, {align:'center'});
  doc.text('Emitido el ' + fmt(hoyS()) + ' · Lenoir · Control de Vehículos', W / 2, 290, {align:'center'});
  saveFile('Boleta_' + r.contratista.replace(/\s+/g, '_') + '_' + p.desde + '_al_' + p.hasta + '.pdf', doc.output('blob'));
}
// ---------- facturación a Gildemeister (N° de factura por OT) ----------
const NOFACT = ['RECLAMO', 'INTERNO', 'INCIDENTE', 'INCIDENTE TALLER'];
const facNo = o => NOFACT.includes(String(o.cia || '').toUpperCase().trim());
async function facView() {
  const box = $('#facBox'), {p} = liqPer(), F = S.facF || (S.facF = {est:'por', cia:'', ant:true, q:''});
  if (!S.facts) { box.innerHTML = '<div class="card motivo">Cargando…</div>'; const d = await soft(q(sb.from('facturacion').select('*'))); S.facts = new Map((d || []).map(r => [r.orden_id, r])); }
  // los pendientes de cortes anteriores se cuentan desde que la facturación se controla en la app (antes ya se facturaba con el Excel)
  const d0 = new Date(p.desde + 'T12:00:00'); d0.setDate(d0.getDate() - 90); const ant = [d0.toISOString().slice(0, 10), S.cfg.facDesde || '2026-12-01'].sort()[1];
  const OS = [...S.ord.values()].filter(o => { if (o.estado !== 'ENTREGADO') return false; const sd = salD(o); if (!sd || sd > p.hasta) return false;
    return sd >= p.desde || (F.ant && sd >= ant && !S.facts.has(o._id) && !facNo(o)); });
  const ids = OS.map(o => o._id), key = p.desde + '|' + p.hasta + '|' + F.ant + '|' + ids.join(',').length;
  if (S.facKey !== key) { S.facKey = key; box.innerHTML = '<div class="card motivo">Cargando…</div>';
    const parte = (t, cols) => { const L = []; for (let i = 0; i < ids.length; i += 120) L.push(soft(q(sb.from(t).select(cols).in('orden_id', ids.slice(i, i + 120))))); return Promise.all(L).then(x => x.flat()); };
    const [cab, lin] = ids.length ? await Promise.all([parte('ot_ordenes', 'orden_id,estado,f_cierre'), parte('ot_mano_obra', 'orden_id,codigo,cantidad,precio,dscto,costo_total')]) : [[], []];
    if (S.facKey !== key) return;
    S.facCab = new Map(cab.map(r => [r.orden_id, r])); S.facLin = new Map(); lin.forEach(l => { (S.facLin.get(l.orden_id) || S.facLin.set(l.orden_id, []).get(l.orden_id)).push(l); }); }
  const rows = OS.map(o => { const L = S.facLin.get(o._id) || [], ts = (S.trab && S.trab.get(o._id)) || [], sd = salD(o); let monto = null;
    if (L.length) monto = r2(L.reduce((s, l) => s + otLinea(l).sub, 0)); else { const ms = ts.map(t => S.montos && S.montos.get(t._id)).filter(Boolean); if (ms.length) monto = r2(ms.reduce((s, m) => s + (+m.valor || 0), 0)); }
    const c = S.facCab.get(o._id), nof = facNo(o);
    return {o, f:S.facts.get(o._id) || null, c, cerr:!!(c && c.estado === 'CERRADA'), monto, nof, sd, ant:sd < p.desde, falta:[!o.pc && !nof && 'sin PC', (!String(o.ot || '').trim() || o.otProvisional) && 'sin OT'].filter(Boolean)}; });
  const per = rows.filter(r => !r.ant && !r.nof), sm = L => r2(L.reduce((s, r) => s + (r.monto || 0), 0));
  const fac = per.filter(r => r.f), por = rows.filter(r => !r.f && !r.nof);
  const cias = [...new Set(rows.map(r => r.o.cia || '—'))].sort();
  const vis = rows.filter(r => (!F.cia || (r.o.cia || '—') === F.cia) && (F.est === 'todas' || (F.est === 'fact' ? r.f : !r.f && !r.nof)) && (!F.q || norm(r.o.placa).includes(norm(F.q)) || String(r.o.ot || '').includes(F.q) || String(r.o.pc || '').includes(F.q)))
    .sort((a, b) => String(a.sd).localeCompare(String(b.sd)) || norm(a.o.placa).localeCompare(norm(b.o.placa)));
  S.facRows = vis; S.facSel = new Set([...(S.facSel || [])].filter(id => vis.some(r => r.o._id === id && !r.f)));
  const est = (k, t) => '<button type="button" class="chipal' + (F.est === k ? ' on' : '') + '" data-facest="' + k + '">' + t + '</button>';
  let h = '<div class="cqtop"><div class="otfil">' + est('por', 'Por facturar (' + por.length + ')') + est('fact', 'Facturadas (' + fac.length + ')') + est('todas', 'Todas') + '</div>' +
    '<label class="cqr">Aseguradora<select id="facCia"><option value="">Todas</option>' + cias.map(c => '<option' + (c === F.cia ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
    '<label class="cqr">Buscar<input id="facQ" placeholder="Placa, OT o PC" value="' + esc(F.q) + '"></label>' +
    '<label class="facant"><input type="checkbox" id="facAnt"' + (F.ant ? ' checked' : '') + '> Incluir pendientes de cortes anteriores</label>' +
    '<div class="fx" style="gap:8px;margin-left:auto"><button class="btn p" type="button" id="facReg"' + (S.facSel.size ? '' : ' disabled') + '>Registrar factura' + (S.facSel.size ? ' (' + S.facSel.size + ')' : '') + '</button><button class="btn" type="button" id="facXls">Exportar a Excel</button></div></div>';
  h += '<div class="cqhero"><div><b>' + per.length + '</b><span>OT entregadas en el corte</span></div><div><b>S/ ' + s2(sm(per)) + '</b><span>valor sin IGV del corte</span></div><div><b>S/ ' + s2(r2(sm(per) * (1 + IGV_F))) + '</b><span>total con IGV del corte</span></div><div class="cqok"><b>' + fac.length + '</b><span>facturadas · S/ ' + s2(sm(fac)) + ' sin IGV</span></div><div class="' + (por.length ? 'cqno' : '') + '"><b>' + por.length + '</b><span>por facturar · S/ ' + s2(sm(por)) + ' sin IGV</span></div><div class="' + (por.filter(r => r.falta.length).length ? 'cqno' : '') + '"><b>' + por.filter(r => r.falta.length).length + '</b><span>por facturar sin PC u OT</span></div></div>';
  const sel = vis.filter(r => !r.f && !r.nof);
  h += vis.length ? '<div class="fchead"><label><input type="checkbox" id="facAll"' + (sel.length && sel.every(r => S.facSel.has(r.o._id)) ? ' checked' : '') + (sel.length ? '' : ' disabled') + '> Marcar todas las que se pueden facturar</label></div><div class="cqlist">' + vis.map(r => { const o = r.o;
    return '<div class="fcrow' + (r.f ? ' ok' : r.nof ? ' nf' : '') + '"><div class="fcck">' + (!r.f && !r.nof ? '<input type="checkbox" data-facsel="' + esc(o._id) + '"' + (S.facSel.has(o._id) ? ' checked' : '') + ' aria-label="Marcar ' + esc(o.placa) + '">' : '') + '</div>' +
      '<div class="cqpl"><b>' + esc(o.placa) + '</b><span>' + esc([o.marca, o.modelo].filter(Boolean).join(' ')) + '</span></div>' +
      '<div class="cqot"><b>' + (o.ot && !o.otProvisional ? 'OT ' + esc(o.ot) : '<span class="cqbad">' + (o.ot ? 'OT ' + esc(o.ot) + ' provisional' : 'sin OT') + '</span>') + '</b><span>' + (o.pc ? 'PC ' + esc(o.pc) : r.nof ? 'no se factura' : '<span class="cqbad">sin PC</span>') + '</span></div>' +
      '<div class="cqw"><b>' + esc(o.cia || '—') + '</b><span>' + esc(o.sede || '') + (o.asesorAgp ? ' · ' + esc(o.asesorAgp) : '') + '</span></div>' +
      '<div class="cqs"><b>' + fmt(r.sd) + '</b><span>' + (r.ant ? '<span style="color:var(--nara);font-weight:700">corte anterior</span>' : 'salió') + '</span></div>' +
      '<div class="cqs"><span class="pill" style="background:' + (r.cerr ? 'var(--verde)' : 'var(--rojo)') + '">' + (r.cerr ? 'CERRADA' : 'POR CERRAR') + '</span></div>' +
      '<div class="cqs"><b>' + (r.monto != null ? 'S/ ' + s2(r.monto) : '—') + '</b><span>' + (r.monto != null ? 'sin IGV · IGV ' + s2(r2(r.monto * IGV_F)) : 'sin IGV') + '</span></div>' +
      '<div class="cqs fctot"><b>' + (r.monto != null ? 'S/ ' + s2(r2(r.monto * (1 + IGV_F))) : '—') + '</b><span>total con IGV</span></div>' +
      '<div class="fcf">' + (r.f ? '<b>Factura ' + esc(r.f.n_factura) + '</b><span>' + fmt(r.f.f_factura) + '</span><button class="btn s" type="button" data-facdel="' + esc(o._id) + '">Quitar</button>' : r.nof ? '<span class="sm">' + esc(o.cia) + '</span>' : '<span class="pill" style="background:var(--nara)">POR FACTURAR</span>') + '</div></div>'; }).join('') + '</div>'
    : '<div class="card motivo" style="text-align:center">No hay OT para mostrar con estos filtros.</div>';
  h += '<p class="motivo">Salen las OT ENTREGADAS con salida en el corte (salida del chofer o F. salida). Marca las que entran en una factura y toca «Registrar factura». RECLAMO, INTERNO e INCIDENTE no se facturan. El valor es lo que se cobra sin IGV (Mano de obra de la orden, o el valor del Excel); la factura lleva además el IGV 18 %.</p>';
  box.innerHTML = h;
}
// contador del botón sin redibujar la lista
function facSelUI() { const b = $('#facReg'), n = S.facSel.size, R = (S.facRows || []).filter(r => !r.f && !r.nof); if (b) { b.disabled = !n; b.textContent = 'Registrar factura' + (n ? ' (' + n + ')' : ''); } const a = $('#facAll'); if (a) a.checked = R.length > 0 && R.every(r => S.facSel.has(r.o._id)); }
async function facGuardar(form) {
  const fd = new FormData(form), n = String(fd.get('n') || '').trim().toUpperCase(), f = fd.get('f') || hoyS(), obs = String(fd.get('obs') || '').trim() || null;
  if (!n) return toast('Escribe el N° de factura.');
  const R = (S.facRows || []).filter(r => S.facSel.has(r.o._id)); if (!R.length) return toast('Marca al menos una OT.');
  await guard(async () => { const rows = R.map(r => ({orden_id:r.o._id, n_factura:n, f_factura:f, monto:r.monto, obs}));
    const d = await q(sb.from('facturacion').upsert(rows, {onConflict:'orden_id'}).select('*')); d.forEach(x => S.facts.set(x.orden_id, x));
    S.facSel = new Set(); $('#mdFac').classList.remove('on'); form.reset(); saved('Factura ' + n + ' registrada en ' + d.length + ' OT.'); facView(); });
}
async function facQuitar(id) {
  const f = S.facts.get(id); if (!f || !confirm('¿Quitar la factura ' + f.n_factura + ' de esta OT? Volverá a «Por facturar».')) return;
  await guard(async () => { await q(sb.from('facturacion').delete().eq('orden_id', id)); S.facts.delete(id); saved('Factura quitada.'); facView(); });
}
function facXls() { const R = S.facRows || [], {p} = liqPer();
  xls('Facturacion_' + p.desde + '_al_' + p.hasta + '.xlsx', ['PLACA','MARCA','MODELO','OT','PC','ASEGURADORA','SEDE','ASESOR AGP','F. SALIDA','VALOR SIN IGV','IGV','TOTAL CON IGV','ORDEN','N° FACTURA','F. FACTURA'],
    R.map(r => { const m = r.monto != null ? r.monto : ''; return [r.o.placa, r.o.marca || '', r.o.modelo || '', r.o.ot || '', r.o.pc || '', r.o.cia || '', r.o.sede || '', r.o.asesorAgp || '', fmt(r.sd), m, m !== '' ? r2(m * IGV_F) : '', m !== '' ? r2(m * (1 + IGV_F)) : '', r.cerr ? 'CERRADA' : 'POR CERRAR', r.f ? r.f.n_factura : (r.nof ? 'NO SE FACTURA' : 'POR FACTURAR'), r.f ? fmt(r.f.f_factura) : '']; })); }
const IGV_F = 0.18;
async function liqGuardar(i, cerrar) {
  const r = S.liqRows.rows[i], p = S.liqRows.p; if (!r || (r.guardada && r.guardada.estado === 'CERRADA')) return;
  await guard(async () => {
    const row = {desde:p.desde, hasta:p.hasta, contratista:r.contratista, tipo:r.tipo, cantidad:r.cantidad, tarifa:r.cantidad ? r2(r.monto / r.cantidad) : 0, monto:r.monto, descuento_pct:r.descuento_pct, detraccion:r.detraccion, ajustes:r.ajustes, neto:r.neto, detalle:{base:r.base, igv:r.igv, aj:r.aj, lineas:r.lineas, ajustes:r.ajList.map(a => ({id:a.id, tipo:a.tipo, monto:a.monto, motivo:a.motivo}))}, estado:'BORRADOR'};
    const d = await q(sb.from('liquidaciones').upsert(row, {onConflict:'desde,hasta,contratista,tipo'}).select('*')); const g = d[0];
    if (cerrar) {
      if (r.ajList.length) await q(sb.from('ajustes').update({liquidacion_id:g.id}).in('id', r.ajList.map(a => a.id)));
      const c = await q(sb.from('liquidaciones').update({estado:'CERRADA', cerrado_por:S.me, cerrado_ts:new Date().toISOString()}).eq('id', g.id).select('*')); Object.assign(g, c[0]);
      r.ajList.forEach(a => { a.liquidacion_id = g.id; });
    }
    const k = S.liqs.findIndex(l => l.id === g.id); if (k >= 0) S.liqs[k] = g; else S.liqs.push(g);
    saved(cerrar ? 'Pago de ' + r.contratista + ' cerrado. Ya no se puede cambiar.' : 'Borrador guardado.');
  });
}
async function guardarAjuste(form) {
  const fd = new FormData(form), row = {contratista:(fd.get('contratista') || '').trim().toUpperCase(), tipo:fd.get('tipo'), monto:Math.abs(+fd.get('monto') || 0), fecha:fd.get('fecha') || hoyS(), motivo:(fd.get('motivo') || '').trim()};
  if (!row.contratista || !row.monto || !row.motivo) return toast('Completa contratista, monto y motivo.');
  await guard(async () => { const d = await q(sb.from('ajustes').insert(row).select('*')); S.ajustes.push(d[0]); form.reset(); saved('Ajuste registrado.'); });
}
async function borrarAjuste(id) { await guard(async () => { await q(sb.from('ajustes').delete().eq('id', id)); S.ajustes = S.ajustes.filter(a => a.id !== +id); saved('Ajuste quitado.'); }); }
async function guardarTarifa(form) {
  const fd = new FormData(form), row = {grupo:(fd.get('grupo') || '').trim().toUpperCase(), tipo:fd.get('tipo'), base:+fd.get('base'), igv:(+fd.get('igv') || 0) / 100, vigente_desde:fd.get('desde')};
  if (!row.grupo || !row.base || !row.vigente_desde) return toast('Completa grupo, tarifa y fecha.');
  await guard(async () => { const d = await q(sb.from('tarifas').upsert(row, {onConflict:'grupo,tipo,vigente_desde'}).select('*')); S.tarifas = S.tarifas.filter(t => t.id !== d[0].id).concat(d); form.reset(); saved('Tarifa guardada.'); });
}
async function setSedeGrupo(sede, grupo) { await guard(async () => { await q(sb.from('sede_grupo').upsert({sede, grupo}, {onConflict:'sede'})); S.sedeGrupo = S.sedeGrupo.filter(x => x.sede !== sede).concat([{sede, grupo}]); saved('Grupo de ' + sede + ': ' + grupo + '.'); }); }
async function guardarDesc() { const v = Math.max(0, Math.min(100, +$('#lDesc').value || 0)), u = Math.max(0, +$('#lUmbral').value || 0); await guard(async () => { const data = Object.assign({}, S.cfg, {descLiq:v, detUmbral:u}); await q(sb.from('config').upsert({id:'app', data, editado:new Date().toISOString()})); S.cfg = data; saved('Detracción guardada: ' + v + '% cuando el monto pasa de S/ ' + u + '.'); }); }

/* ---------- catálogos editables ---------- */
// Listas: trabajadores (nombre en el taller + nombre completo de RENIEC) y otras listas
const CAT_PERS = [['PLANCHADOR', 'Planchadores'], ['PINTOR', 'Pintores'], ['ARMADOR', 'Armadores'], ['CHOFER', 'Choferes']];
// nombre del taller (EDGAR) a partir del nombre completo (EDGARD SAYO ANAYA) o de un nombre viejo
const nomCorto = n => { const k = String(n || '').trim().toUpperCase(); if (!k) return ''; const P = ['PLANCHADOR', 'PINTOR', 'CHOFER'], R = S.catRows || [];
  if (R.some(x => P.includes(x.lista) && x.activo !== false && String(x.valor).toUpperCase() === k)) return k;
  const r = R.find(x => P.includes(x.lista) && x.activo !== false && String(x.nombreCompleto || '').toUpperCase() === k); return r ? String(r.valor).toUpperCase() : k; };
const nomCompleto = n => { const k = String(n || '').trim().toUpperCase(); if (!k) return ''; const r = (S.catRows || []).find(x => ['PLANCHADOR', 'PINTOR', 'CHOFER'].includes(x.lista) && String(x.valor).toUpperCase() === k && x.nombreCompleto);
  return r ? r.nombreCompleto : k; };
function catView() {
  const el = $('#catBody'); if (!el) return;
  const listas = [...new Set(S.catRows.map(r => r.lista))].sort(), otras = listas.filter(l => !CAT_PERS.some(p => p[0] === l));
  let l = S.catL || 'PLANCHADOR'; if (!listas.includes(l) && !CAT_PERS.some(p => p[0] === l)) l = 'PLANCHADOR'; S.catL = l;
  const esPers = CAT_PERS.some(p => p[0] === l), ed = can('cfg');
  const vals = S.catRows.filter(r => r.lista === l).sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.valor.localeCompare(b.valor)), act = vals.filter(v => v.activo), ina = vals.filter(v => !v.activo);
  let h = '<div class="cattabs" role="tablist">' + CAT_PERS.map(([k, t]) => '<button type="button" role="tab" class="chipal' + (l === k ? ' on' : '') + '" data-catl="' + k + '" aria-selected="' + (l === k) + '">' + t + ' <b>' + S.catRows.filter(r => r.lista === k && r.activo).length + '</b></button>').join('') +
    '<label class="catotra">Otras listas<select id="catL" aria-label="Otras listas"><option value="">Elegir…</option>' + otras.map(o => '<option' + (o === l ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select></label></div>';
  if (esPers) {
    const nom = (CAT_PERS.find(p => p[0] === l) || [])[1].toLowerCase();
    if (ed) h += '<form class="catadd" id="fCat" autocomplete="off"><h3>Agregar ' + nom.replace(/es$/, '').replace(/s$/, '') + '</h3>' +
      '<div class="catpaso"><span>1</span><label>DNI<span class="inb"><input name="dni" inputmode="numeric" maxlength="8" placeholder="8 dígitos" aria-label="Número de DNI"><button class="btn s" type="button" id="bDni">Buscar en RENIEC</button></span><small>Trae el nombre completo. El DNI no se guarda.</small></label></div>' +
      '<div class="catpaso"><span>2</span><label>Nombre completo<input name="completo" placeholder="Se llena solo con el DNI" style="text-transform:uppercase"><small>Sale en la orden de trabajo impresa.</small></label></div>' +
      '<div class="catpaso"><span>3</span><label>Nombre en el taller<input name="valor" required placeholder="Ej. EDGAR, RENSO, VICTOR S" style="text-transform:uppercase"><small>Corto, como lo llaman. Es el que se usa en toda la app y en el Excel.</small></label></div>' +
      '<div class="catgo"><button class="btn p" type="submit">Agregar</button></div></form>';
    const fila = v => '<div class="catp' + (v.activo ? '' : ' off') + '"><div class="catn"><b>' + esc(v.valor) + '</b><span>' + (v.nombreCompleto ? esc(v.nombreCompleto) : '<i>sin nombre completo</i>') + '</span></div>' +
      (ed ? '<div class="fx"><button class="btn s" type="button" data-catedit="' + v.id + '">' + (v.nombreCompleto ? 'Cambiar nombre completo' : '+ Nombre completo') + '</button><button class="btn s" type="button" data-cattog="' + v.id + '">' + (v.activo ? 'Quitar' : 'Volver a activar') + '</button></div>' : '') + '</div>';
    h += '<h3 class="rph">Activos (' + act.length + ')</h3><div class="catlist">' + (act.length ? act.map(fila).join('') : '<div class="motivo">Nadie todavía.</div>') + '</div>' +
      (ina.length ? '<details class="rprec"><summary>Quitados (' + ina.length + ')</summary><div class="catlist">' + ina.map(fila).join('') + '</div></details>' : '') +
      '<p class="motivo">«Quitar» = ya no aparece para elegir, pero sus trabajos antiguos no se tocan.</p>';
  } else {
    h += '<div class="motivo" style="margin:6px 0">' + act.length + ' activos de ' + vals.length + '</div><div class="chips">' + vals.map(v => '<label class="chipc' + (v.activo ? '' : ' off') + '"><input type="checkbox" data-catid="' + v.id + '"' + (v.activo ? ' checked' : '') + (ed ? '' : ' disabled') + '> ' + esc(v.valor) + '</label>').join('') + '</div>' +
      (ed ? '<form class="fx catf" id="fCat" style="margin-top:8px"><input name="valor" placeholder="Nuevo valor para ' + esc(l) + '" style="flex:1" aria-label="Nuevo valor"><button class="btn p">Agregar</button></form>' : '') +
      '<p class="motivo">Desmarcar = ya no aparece en las listas para elegir, pero no se borra de los datos antiguos.</p>';
  }
  el.innerHTML = h;
}
async function setCatActivo(id, activo) { await guard(async () => { await q(sb.from('catalogos').update({activo}).eq('id', id)); const r = S.catRows.find(x => x.id === +id); if (r) r.activo = activo; setCat(S.catRows); saved(activo ? 'Valor activado.' : 'Valor desactivado.'); }); }
// DNI → nombre completo (RENIEC vía ApisTED, por la función segura de Supabase; el DNI no se guarda)
async function buscarDni() {
  const f = $('#fCat'); if (!f) return; const dni = f.dni.value.replace(/\D/g, '');
  if (dni.length !== 8) { toast('El DNI debe tener 8 dígitos.'); f.dni.focus(); return; }
  if (S.dniBusy === dni) return; S.dniBusy = dni;
  const b = $('#bDni'); if (b) { b.disabled = true; b.textContent = 'Buscando…'; }
  try {
    const {data, error} = await sb.functions.invoke('consulta-dni', {body:{dni}});
    let d = data; if (error) { try { d = await error.context.json(); } catch (e) { d = {error:error.message}; } }
    const f2 = $('#fCat');
    if (d && d.nombre_completo && f2) { const nc = d.nombre_completo.toUpperCase().trim(); if (f2.completo) f2.completo.value = nc; if (!f2.valor.value) f2.valor.value = nc.split(/\s+/)[0]; f2.valor.focus(); f2.valor.select(); toast('Nombre encontrado. Revisa el nombre en el taller y toca «Agregar».'); }
    else toast((d && d.error) || 'No se encontró ese DNI.');
  } catch (e) { toast('No se pudo consultar el DNI: ' + (e.message || e)); }
  finally { S.dniBusy = null; const b2 = $('#bDni'); if (b2) { b2.disabled = false; b2.textContent = 'Buscar DNI'; } }
}
async function addCat(form) { const fd = new FormData(form), v = (fd.get('valor') || '').trim().toUpperCase(), nc = (fd.get('completo') || '').trim().toUpperCase(), l = S.catL; if (!v || !l) return;
  if (CAT_PERS.some(p => p[0] === l) && S.catRows.some(r => r.lista === l && r.activo && r.nombreCompleto && nc && r.nombreCompleto === nc && String(r.valor).toUpperCase() !== v)) return toast('Esa persona ya está en la lista con otro nombre en el taller.');
  await guard(async () => { const row = {lista:l, valor:v, activo:true, orden:999}; if (nc) row.nombre_completo = nc;
    const d = (await q(sb.from('catalogos').upsert(row, {onConflict:'lista,valor'}).select('*'))).map(fromCat); S.catRows = S.catRows.filter(r => r.id !== d[0].id).concat(d); setCat(S.catRows); form.reset(); catView(); saved('Agregado a ' + l.toLowerCase() + ': ' + v + '.'); }); }
const fromCat = r => Object.assign({}, r, {nombreCompleto:r.nombre_completo || r.nombreCompleto || ''});
async function editCompleto(id) { const r = S.catRows.find(x => x.id === +id); if (!r) return;
  const v = prompt('Nombre completo de ' + r.valor + ' (sale en la orden impresa):', r.nombreCompleto || ''); if (v === null) return;
  await guard(async () => { const nc = v.trim().toUpperCase() || null; await q(sb.from('catalogos').update({nombre_completo:nc}).eq('id', id)); r.nombreCompleto = nc || ''; r.nombre_completo = nc; catView(); saved('Nombre completo guardado.'); }); }

/* ---------- rondas guardadas ---------- */
async function loadRondas() { S.rondas = await soft(q(sb.from('rondas').select('fecha,tipo,generado_ts').order('fecha', {ascending:false}).limit(120))); rondaHistSel(); }
function rondaHistSel() { const el = $('#rHistList'); if (!el) return; el.innerHTML = S.rondas.length ? S.rondas.map(r => '<button type="button" data-rver="' + r.fecha + '"' + (S.rondaVer && S.rondaVer.dia === r.fecha ? ' class="on"' : '') + '><i style="background:var(--cel)"></i><span><b style="font:inherit">' + fmt(r.fecha) + '</b> · ' + esc(r.tipo || '') + '</span><span class="motivo">' + fmtTs(r.generado_ts).slice(11) + '</span></button>').join('') : '<div class="motivo">Todavía no hay rondas guardadas.</div>'; }
async function verRonda(fecha) {
  if (!fecha) { S.rondaVer = null; ronda(); return; }
  try { const d = await q(sb.from('rondas').select('*').eq('fecha', fecha).limit(1)); if (!d[0]) return; S.rondaVer = {dia:fecha, rows:d[0].datos.rows || [], niv:d[0].datos.niv || [], ts:d[0].generado_ts}; ronda(); } catch (e) { toast('No se pudo abrir la ronda: ' + (e.message || e)); }
}

/* ---------- ficha del vehículo ---------- */
async function loadFichaHist(id) { try { const d = await q(sb.from('historial').select('*').eq('oid', id).order('ts', {ascending:false}).limit(300)); if (S.ficha === id) { S.fichaHist = d.map(fromRow); const el = $('#fHist'); if (el) el.innerHTML = histTL(); } } catch (e) {} }
async function loadFotos(id) {
  try { const d = await q(sb.from('fotos').select('*').eq('orden_id', id).order('id')); let urls = [];
    if (d.length) { const {data, error} = await sb.storage.from('fotos').createSignedUrls(d.map(f => f.ruta), 3600); if (!error) urls = data || []; }
    if (S.ficha === id) { S.fichaFotos = d.map((f, i) => ({tipo:f.tipo, ts:f.ts, url:(urls[i] || {}).signedUrl})); const el = $('#fFotos'); if (el) el.innerHTML = fotosHTML(); }
  } catch (e) { if (S.ficha === id) { S.fichaFotos = []; const el = $('#fFotos'); if (el) el.innerHTML = fotosHTML(); } }
}
const fotosHTML = () => S.fichaFotos == null ? '<div class="motivo">Cargando fotos…</div>' : S.fichaFotos.length ? '<div class="thumbs">' + S.fichaFotos.filter(f => f.url).map(f => '<img src="' + esc(f.url) + '" data-zoom="' + esc(f.url) + '" alt="Foto de ' + esc(f.tipo) + ' del ' + fmtTs(f.ts) + '" title="' + esc(f.tipo) + ' · ' + fmtTs(f.ts) + '" loading="lazy">').join('') + '</div>' : '<div class="motivo">Sin fotos todavía.</div>';
function histTL() { const h = S.fichaHist; return h.length ? '<div class="tl">' + h.map(x => '<div><small>' + fmtTs(x.ts) + ' · ' + esc(x.usuario || userName(x.uid)) + ' · ' + esc(HLAB[x.tipo] || x.tipo) + '</small><br>' + esc(x.antes ? x.antes + ' → ' + x.ahora : x.ahora || '') + (x.obs ? ' <i>«' + esc(x.obs) + '»</i>' : '') + '</div>').join('') + '</div>' : '<div class="motivo">Sin cambios registrados todavía (los datos iniciales vienen del Excel).</div>'; }
const sec = (k, title, body) => { S._sec.push({k, title, body}); return ''; };  // las secciones se reparten en pestañas
const trabDe = id => (S.trab.get(id) || []).slice().sort((a, b) => a._id - b._id);
function ficha(id, keep) {
  const o = S.ord.get(id); if (!o) { closeF(); return; }
  const hoy = hoyS(), e = evalO(o, hoy); S.ficha = id;
  if (!keep) { S.fichaHist = []; S.fichaFotos = null; S.fDirty = false; S.fTab = 'res'; loadFichaHist(id); loadFotos(id);
    if (!(S.erp && S.erp.has(norm(o.placa)) && (!o.ot || (S.erpOt && S.erpOt.has(String(o.ot)))))) erpLoad([o.placa], [o.ot]).then(() => { if (S.ficha === id && ['res','erp'].includes(S.fTab)) ficha(id, true); }); }
  S._sec = [];
  const otras = [...S.ord.values()].filter(x => norm(x.placa) === norm(o.placa) && x._id !== id).sort((a, b) => String(b.fIngreso || '').localeCompare(String(a.fIngreso || '')));
  const reps = repsDe(o), pend = reps.filter(i => !REC.includes(i.estado));
  const F = (l, v) => '<div><span>' + l + '</span><b>' + esc(v || '—') + '</b></div>';
  const etapas = (S.cfg.etapas || DEF_ET).map(x => x.n);
  const ts = trabDe(id), money = can('money'), movs = S.movs.filter(m => m.ordenId === id), rp = S.repro.filter(r => r.ordenId === id);
  const scroll = keep ? $('#drIn').scrollTop : 0;
  const tot = k => Math.round(ts.filter(t => !t.sinPago).reduce((s, t) => s + (+t[k] || 0), 0) * 100) / 100;
  const valorT = money ? ts.reduce((s, t) => s + (+((S.montos.get(t._id) || {}).valor) || 0), 0) : 0;

  let h = '<div class="dhead fx"><div class="sp"><h1>' + esc(o.placa) + ' <span style="color:var(--celD)">' + (o.ot ? 'OT ' + esc(o.ot) : 'sin OT') + '</span>' + (o.otProvisional ? '<span class="tag w">OT PROVISIONAL</span>' : '') + (o.pcPendiente ? '<span class="tag w">PC PENDIENTE</span>' : '') + '</h1><div class="sub">' + esc([o.marca, o.modelo, o.color].filter(Boolean).join(' · ')) + ' · ' + esc(o.sede || '') + ' · ' + esc(o.cia || '') + '</div><div class="fsub">' + alHTML(e) + estHTML(o.estado) + '<span class="motivo">etapa <b>' + esc(o.etapa || '—') + '</b>' + (o.fGilde ? ' · entrega ' + fmt(o.fGilde) : '') + '</span></div></div>' + (can('est') && !CERR_SAL.includes(o.estado) ? '<button class="btn" type="button" data-salida="' + esc([id].concat(otras.filter(x => !CERR_SAL.includes(x.estado)).map(x => x._id)).join(',')) + '" data-placa="' + esc(o.placa) + '">' + ICO_SAL + ' Salida</button>' : '') + (can('erp') ? '<button class="btn" type="button" data-otficha="' + esc(id) + '">Orden de trabajo</button>' : '') + '<button class="btn" id="fClose">← Volver</button></div>';
  h += '<div class="note" style="border-left-color:' + NIV[e.nivel].c + (e.mot.length || e.proy ? '' : ';display:none') + '">' + (e.mot.length ? '<ul style="margin:0;padding-left:18px">' + e.mot.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>' : '') +
    (e.proy ? '<div' + (e.mot.length ? ' style="margin-top:6px"' : '') + '>Según su etapa, saldría alrededor del <b>' + fmt(e.proy) + '</b>' + (o.fGilde ? (e.proy > o.fGilde ? ' — <b style="color:var(--nara)">después</b> de su F. GILDE (' + fmt(o.fGilde) + ')' : ' — antes o en su F. GILDE (' + fmt(o.fGilde) + ')') : '') + '.</div>' : '') + '</div>';
  if (otras.length) h += '<div class="motivo">Esta placa tiene otras visitas u OT: ' + otras.map(x => '<a href="#" class="lnk" data-id="' + esc(x._id) + '">' + esc(x.ot || 'sin OT') + ' (' + esc(x.estado || '') + (x.fIngreso ? ', ' + fmt(x.fIngreso) : '') + ')</a>').join(', ') + '. Cada una lleva su propio seguimiento.</div>';
  h += '<div class="facts">' + F('F. GILDE (entrega)', fmt(o.fGilde)) + F('Días hábiles restantes', e.dias == null ? '—' : String(e.dias)) + F('Planchador', (o.planchador || '—') + ' · ' + tot('horas') + ' h') + F('Pintor', (o.pintor || '—') + ' · ' + tot('panos') + ' paños') + F('Llegó al taller', o.llegadaTs ? fmtTs(o.llegadaTs) + (o.llegadaPor ? ' · ' + o.llegadaPor : '') : fmt(o.fIngreso)) + F('Última actualización', fmtTs(o.ultimaAct)) + '</div>' +
    '<details class="sec"><summary>Más datos</summary><div class="facts">' + F('Salió del taller', o.salidaTs ? fmtTs(o.salidaTs) + (o.salidaPor ? ' · ' + o.salidaPor : '') : fmt(o.fSalida)) + F('Inicio de trabajos', fmt(o.fInicio)) + F('Fin de trabajos (programado)', fmt(o.fTerm)) + F('En la etapa desde', fmt(o.etapaDesde)) +
    F('Tercero', o.tercero) + F('Mecánica', o.mecanica) + F('Asesor AGP', o.asesorAgp) + F('Asesor Lenoir', o.asesorLenoir) + F('PC', o.pc) + F('Tipo de visita', o.tipoVisita) + (o.otAnterior ? F('OT anterior', o.otAnterior) : '') + F('Nivel de daños', o.nivel) + F('Obs. PP', o.obsPp) + F('Estado PP', o.estadoPp) + (money ? F('Valor total (soles)', valorT ? soles(valorT) : '') : '') + '</div>' + (o.obs ? '<div class="motivo">Obs. del Excel: ' + esc(o.obs) + '</div>' : '') + '</details>';
  const cut = h.indexOf('<div class="note"'), head = h.slice(0, cut), resumen = h.slice(cut); h = '';

  h += sec('upd', 'Actualizar estado y etapa', can('et') ? '<form class="f" id="fUpd"><label>Etapa<select name="etapa">' + opts(etapas, o.etapa) + '</select></label>' + (can('est') ? '<label>Estado general<select name="estado">' + opts(ESTADOS, o.estado) + '</select></label>' : '') + '<label class="w">Observación / avance<textarea name="obs" placeholder="Qué se hizo o qué falta"></textarea></label><div class="w fx"><button class="btn p">Guardar cambio</button><button class="btn" type="button" id="fAv">Solo registrar avance</button></div></form>' : '<div class="motivo">Tu rol no permite cambiar este vehículo.</div>');
  if (can('otpc')) h += sec('otpc', 'OT y PC' + (o.otProvisional || o.pcPendiente || !o.ot ? ' <span class="tag w">PENDIENTE</span>' : ''), '<div class="motivo">Cuando llegue la OT definitiva o la PC, ponla aquí. La OT anterior queda guardada.</div><form class="f" id="fOtpc"><label>OT<input name="ot" value="' + esc(o.ot) + '"></label><label>PC<input name="pc" value="' + esc(o.pc) + '"></label><label class="ck"><input type="checkbox" name="otProvisional"' + (o.otProvisional ? ' checked' : '') + '> OT provisional</label><label class="ck"><input type="checkbox" name="pcPendiente"' + (o.pcPendiente ? ' checked' : '') + '> PC pendiente</label><div class="w"><button class="btn p">Guardar OT y PC</button></div></form>');

  // trabajos
  const TCOL = {ORIGINAL:'var(--cel)', AMPLIACION:'var(--verde)', INTERNO:'var(--rev)', RECLAMO:'var(--nara)', REPROCESO:'var(--rojo)'};
  const tCards = ts.map((t, i) => { const m = S.montos.get(t._id) || {}, sinP = !t.planchador && !t.pintor;
    const pers = (cls, lbl, who, cant, u) => '<div class="tper ' + cls + '"><span class="tlb">' + lbl + '</span><b>' + esc(who || '—') + '</b><span class="tq">' + (cant != null && cant !== '' ? num(cant) + ' ' + u : '—') + '</span></div>';
    return '<article class="tcard" style="--k:' + (TCOL[t.tipo] || 'var(--cel)') + '"><header><span class="tbadge">' + esc(t.tipo) + '</span>' + (i === 0 ? '<span class="motivo">principal</span>' : '') + (t.sinPago ? '<span class="tag w">SIN PAGO</span>' : '') +
      '<span class="tpc">' + (t.pc ? 'PC ' + esc(t.pc) : '<span class="motivo">sin PC</span>') + '</span>' + (can('trab') ? '<button class="btn s" type="button" data-tedit="' + t._id + '">Editar</button>' : '') + '</header>' +
      '<div class="tpers">' + pers('pl', 'Planchado', t.planchador, t.horas, 'h') + pers('pt', 'Pintura', t.pintor, t.panos, (+t.panos === 1 ? 'paño' : 'paños')) + '</div>' +
      (money ? '<div class="tmon"><span>Valor <b>' + (m.valor != null && m.valor !== '' ? soles(m.valor) : '—') + '</b></span><span>Cobro <b>' + (m.h_cobro != null && m.h_cobro !== '' ? num(m.h_cobro) + ' h' : '—') + '</b> · <b>' + (m.p_cobro != null && m.p_cobro !== '' ? num(m.p_cobro) + ' paños' : '—') + '</b></span></div>' : '') +
      (t.obs ? '<div class="tobs">' + esc(t.obs) + '</div>' : '') + '</article>'; }).join('');
  const sumH = ts.reduce((a, t) => a + (+t.horas || 0), 0), sumP = ts.reduce((a, t) => a + (+t.panos || 0), 0);
  const fld = (lbl, inner) => '<label>' + lbl + inner + '</label>';
  h += sec('trab', 'Trabajos (' + ts.length + ')', '<div class="motivo">' + (money ? 'Horas y paños: lo que se paga. Cobro: lo que cobra Lenoir.' : 'Horas y paños de cada trabajo de esta visita.') + '</div>' +
    (ts.length > 1 ? '<div class="ttot">Total de la visita: <b>' + num(sumH) + ' h</b> de planchado · <b>' + num(sumP) + ' paños</b> de pintura</div>' : '') +
    (ts.length ? '<div class="tcards">' + tCards + '</div>' : '<div class="motivo">Sin trabajos.</div>') +
    (can('trab') ? '<details class="tadd" id="dTrab"><summary id="fTrabT">+ Agregar trabajo</summary><form class="f tform" id="fTrab"><input type="hidden" name="id">' +
      '<div class="tgrp"><div class="tgt">Trabajo</div>' + fld('Tipo', '<select name="tipo">' + opts(TIPOS_T.filter(x => x !== 'ORIGINAL'), 'AMPLIACION') + '</select>') + fld('PC', '<input name="pc">') + '</div>' +
      '<div class="tgrp pl"><div class="tgt">Planchado</div>' + fld('Planchador', '<input name="planchador" list="lPl">') + fld('Horas', '<input name="horas" type="number" step="0.25">') + '</div>' +
      '<div class="tgrp pt"><div class="tgt">Pintura</div>' + fld('Pintor', '<input name="pintor" list="lPt">') + fld('Paños', '<input name="panos" type="number" step="0.25">') + '</div>' +
      (money ? '<div class="tgrp mo"><div class="tgt">Cobro (solo administración)</div>' + fld('Valor (S/)', '<input name="valor" type="number" step="0.01">') + fld('H. cobro', '<input name="h_cobro" type="number" step="0.25">') + fld('P. cobro', '<input name="p_cobro" type="number" step="0.25">') + fld('N° vale PL', '<input name="vale_pl">') + fld('N° vale PT', '<input name="vale_pt">') + '</div>' : '') +
      '<label class="ck w"><input type="checkbox" name="sinPago"> Sin pago (no se paga a nadie)</label><label class="w">Observación<input name="obs"></label><div class="w fx"><button class="btn p" id="fTrabB">Agregar trabajo</button><button class="btn" type="button" id="bTnew">Limpiar</button></div></form></details>' : ''));

  // reprocesos
  const vis = [o].concat(otras);
  h += sec('repro', 'Reprocesos (' + rp.length + ')', (rp.length ? '<div class="tl">' + rp.map(r => '<div><small>' + fmtTs(r.ts) + ' · ' + esc(userName(r.uid)) + '</small><br><b>' + esc(r.falla || '') + '</b> · ' + esc(r.responsableTipo || '') + ' ' + esc(r.responsable || '') + (r.ordenOrigen && r.ordenOrigen !== id ? ' · hecho en la visita ' + esc((S.ord.get(r.ordenOrigen) || {}).ot || r.ordenOrigen) : '') + (r.detalle ? ' <i>«' + esc(r.detalle) + '»</i>' : '') + '</div>').join('') + '</div>' : '<div class="motivo">Sin reprocesos.</div>') +
    (can('repro') ? '<details class="tadd"><summary>+ Registrar reproceso</summary><form class="f" id="fRepro"><label>¿En qué visita se hizo mal?<select name="origen">' + vis.map(x => '<option value="' + esc(x._id) + '">' + esc((x.ot ? 'OT ' + x.ot : 'sin OT') + (x.fIngreso ? ' · ' + fmt(x.fIngreso) : '') + (x._id === id ? ' (esta)' : '')) + '</option>').join('') + '</select></label><label>Responsable<select name="rtipo">' + opts(RESP_T, 'PLANCHADOR') + '</select></label><label>Nombre<input name="resp" list="lPers2" required></label><label>Falla<select name="falla" required>' + opts(catL('FALLA'), '', 'Elige la falla') + '</select></label><label class="w">Detalle<textarea name="detalle" placeholder="Qué se encontró"></textarea></label><label class="ck w"><input type="checkbox" name="crear" checked> Agregar un trabajo REPROCESO sin pago</label><div class="w"><button class="btn p">Registrar reproceso</button></div></form></details>' : ''));

  // llegadas, salidas y fotos
  h += sec('mov', 'Llegadas, salidas y fotos (' + movs.length + ')', (movs.length ? '<div class="tl">' + movs.slice().sort((a, b) => String(b.ts).localeCompare(String(a.ts))).map(m => '<div><small>' + fmtTs(m.ts) + '</small><br><b>' + esc(m.tipo) + '</b> · chofer ' + esc(m.chofer) + (m.obs ? ' <i>«' + esc(m.obs) + '»</i>' : '') + (puedeFotos() ? ' <button type="button" class="btn s" data-movmas="' + esc(m._id) + '">+ Agregar fotos</button>' : '') + '</div>').join('') + '</div>' : '<div class="motivo">Sin registros del chofer. ' + (o.fIngreso ? 'Según el Excel ingresó el ' + fmt(o.fIngreso) + '.' : '') + '</div>') + '<div id="fFotos">' + fotosHTML() + '</div>' +
    (can('mov') ? '<button class="btn" type="button" data-movp="' + esc(o.placa) + '">Registrar llegada o salida</button>' : ''));

  if (can('fecha')) h += sec('fecha', 'Cambiar fecha programada', '<div class="motivo">' + (S.role === 'DEVELOPER' ? 'La fecha programada nunca cambia sola. Solo el asesor, control de calidad y el jefe la reprograman, siempre con su motivo.' : 'Pon la nueva fecha y el motivo.') + '</div><form class="f" id="fFecha"><label>Fecha<select name="campo"><option value="f_gilde">F. GILDE (entrega)</option><option value="f_term">Fin de trabajos</option></select></label><label>Nueva fecha<input type="date" name="nuevo" required></label><label class="w">Motivo (obligatorio)<input name="motivo" required></label><div class="w"><button class="btn p">' + (can('fecha') ? 'Cambiar fecha' : 'Solicitar cambio') + '</button></div></form>');
  { const it = i => { const sm = semRep(i, hoy), rec = REC.includes(i.estado), d = i.fEsperada ? hab(hoy, i.fEsperada) : null;
      return '<div class="rpit ' + rpCol(i.estado) + (rec ? ' ok' : '') + ([2, 3].includes(rpInfo(i.estado)[1]) && can('rep') ? ' wip' : '') + '" style="--k:' + (SEMC[sm] || 'var(--rev)') + '"><div class="rpd"><b>' + esc(i.descr || '—') + (i.cant && +i.cant !== 1 ? ' <span class="rpc">× ' + esc(i.cant) + '</span>' : '') + '</b><span>' + esc(i.codigo || '') + '</span>' + rpPasos(i) + '<span class="rpestl">' + esc(rpInfo(i.estado)[0]) + (rpInfo(i.estado)[1] >= 0 ? ' <small>· paso ' + (rpInfo(i.estado)[1] + 1) + ' de 5</small>' : '') + '</span>' + rpFechasHTML(i) + '</div>' +
        '<div class="rpf">' + (i.fEsperada ? '<b>' + fmt(i.fEsperada) + '</b><span>' + (rec ? 'recibido' : d < 0 ? (-d) + ' día(s) de atraso' : d === 0 ? 'llega hoy' : 'en ' + d + ' día(s)') + '</span>' : (rec ? '' : '<span>sin fecha</span>')) + '</div>' +
        '<div class="rps">' + (sm ? '<span class="pill" style="background:' + SEMC[sm] + '">' + sm + '</span>' : '') + '</div>' +
        '<div class="rpb">' + rpAcciones(i) + '</div></div>'; };
    const rp0 = reps.filter(i => !REC.includes(i.estado)), rr = reps.filter(i => REC.includes(i.estado));
    h += sec('rep', 'Repuestos (' + pend.length + ' pendientes)', reps.length ? '<div class="rplist">' + (rp0.length ? rp0.map(it).join('') : '<div class="motivo">No hay repuestos pendientes.</div>') + '</div>' +
      (() => { const al = rr.filter(i => rpInfo(i.estado)[1] === 2), fin = rr.filter(i => rpInfo(i.estado)[1] !== 2);
        return (al.length ? '<h4 class="rph">En almacén · por entregar al taller (' + al.length + ')</h4><div class="rplist">' + al.map(it).join('') + '</div>' : '') +
          (fin.length ? '<details class="rprec"><summary>Entregados e instalados (' + fin.length + ')</summary><div class="rplist">' + fin.slice(0, 80).map(it).join('') + '</div></details>' : ''); })() : '<div class="motivo">Sin repuestos para esta placa.</div>'); }
  h += sec('hist', 'Historial', '<div id="fHist">' + histTL() + '</div>');
  const erpR = erpCards(o.placa, o.ot, null, 'Orden del ERP'), erpOk = S.erp && S.erp.has(norm(o.placa));
  const erpMan = can('erp') ? '<details class="sec" style="margin-top:12px"' + (erpR ? '' : ' open') + '><summary>' + (erpR ? 'Corregir o agregar a mano' : 'Agregar a mano (copiar y pegar del ERP)') + '</summary><div class="motivo">Copia el texto de la mano de obra en el ERP y pégalo aquí, un área a la vez. Si luego cargas el Excel del ERP con esta OT, se reemplaza por lo del ERP. Para borrar un área, guárdala vacía.</div>' +
    '<form class="f" id="fErpMan"><label>Área<select name="codigo">' + Object.entries(ERPA).map(([c, a]) => '<option value="' + c + '">' + a[0] + '</option>').join('') + '</select></label><label class="w">Lo que hay que hacer<textarea name="desc" rows="6" placeholder="PLANCHADO&#10;DM FUNDA DELT + ACC Y CUADRAR&#10;CUADRAR ZONA DELT"></textarea></label><div class="w"><button class="btn p">Guardar</button></div></form></details>' : '';
  h += sec('erp', 'Qué hay que hacer', (erpR ? erpR : erpOk ? (can('erp') ? '<div class="motivo">Esta OT todavía no tiene detalle del ERP.</div>' : ERPNO) : '<div class="motivo">Cargando el detalle del ERP…</div>') + erpMan);
  const TABS = [['res', 'Resumen', null], ['erp', 'Qué hacer', ['erp']], ['act', 'Actualizar', ['upd','otpc','asig','fecha']], ['mov', 'Llegadas y fotos', ['mov']], ['rep', 'Repuestos' + (pend.length ? ' (' + pend.length + ')' : ''), ['rep']], ['hist', 'Historial', ['hist']]];
  if (!TABS.some(t => t[0] === S.fTab)) S.fTab = 'res';
  const tabsHTML = '<div class="ftabs" role="tablist">' + TABS.map(t => '<button type="button" role="tab" data-ftab="' + t[0] + '" aria-selected="' + (S.fTab === t[0]) + '"' + (S.fTab === t[0] ? ' class="on"' : '') + '>' + t[1] + '</button>').join('') + '</div>';
  const tab = TABS.find(t => t[0] === S.fTab);
  h = head.replace(/<\/div>$/, tabsHTML + '</div>') + '<div role="tabpanel">' + (tab[2] ? S._sec.filter(x => tab[2].includes(x.k)).map(x => '<div class="fsec"><h3>' + x.title + '</h3>' + x.body + '</div>').join('') : resumen) + '</div>';
  h += '<datalist id="lPl">' + [...new Set([...uniq('planchador'), ...catL('PLANCHADOR')])].sort().map(v => '<option value="' + esc(v) + '">').join('') + '</datalist><datalist id="lPt">' + [...new Set([...uniq('pintor'), ...catL('PINTOR')])].sort().map(v => '<option value="' + esc(v) + '">').join('') + '</datalist><datalist id="lPers2">' + personas().map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>';
  $('#drIn').innerHTML = h;
  $('#dr').classList.add('on'); if (keep) $('#drIn').scrollTop = scroll;
}
function closeF() { $('#dr').classList.remove('on'); S.ficha = null; S.fDirty = false; S.movDrawer = false; }
function fillTrab(tid) {
  const t = S.trabRows.get(String(tid)), f = $('#fTrab'); if (!t || !f) return;
  const m = S.montos.get(t._id) || {};
  const tipoSel = f.elements.tipo; tipoSel.innerHTML = opts(t.tipo === 'ORIGINAL' ? ['ORIGINAL'] : TIPOS_T.filter(x => x !== 'ORIGINAL'), t.tipo);
  const set = (n, v) => { if (f.elements[n]) f.elements[n].value = v ?? ''; };
  set('id', t._id); set('pc', t.pc); set('planchador', t.planchador); set('horas', t.horas); set('pintor', t.pintor); set('panos', t.panos); set('obs', t.obs);
  set('valor', m.valor); set('h_cobro', m.h_cobro); set('p_cobro', m.p_cobro); set('vale_pl', m.vale_pl); set('vale_pt', m.vale_pt);
  f.elements.sinPago.checked = !!t.sinPago;
  $('#fTrabT').textContent = 'Editar trabajo ' + t.tipo; $('#fTrabB').textContent = 'Guardar cambios'; const d = $('#dTrab'); if (d) d.open = true; f.scrollIntoView({behavior:'smooth', block:'center'});
}
function resetTrab() { const f = $('#fTrab'); if (!f) return; f.reset(); f.elements.id.value = ''; f.elements.tipo.innerHTML = opts(TIPOS_T.filter(x => x !== 'ORIGINAL'), 'AMPLIACION'); $('#fTrabT').textContent = '+ Agregar trabajo'; $('#fTrabB').textContent = 'Agregar trabajo'; }

/* ---------- escrituras ---------- */
let busy = false;
async function guard(fn) {
  if (!sb) return; if (busy) return; busy = true;
  try { await fn(); }
  catch (e) { const m = (e && (e.message || e.error_description)) || String(e);
    toast(/row-level security|permission|Tu rol/i.test(m) ? (/Tu rol|Solo administraci/.test(m) ? m : 'Tu rol no permite este cambio.') : 'No se pudo guardar: ' + m); }
  finally { busy = false; }
}
const saved = msg => { S.fDirty = false; toast(msg); schedule(); };
async function updOrden(id, patch) { await q(sb.from('ordenes').update(toRow(patch)).eq('id', id)); const o = S.ord.get(id); if (o) S.ord.set(id, Object.assign({}, o, patch)); }
async function addHist(o, tipo, antes, ahora, obs, extra) { await q(sb.from('historial').insert(Object.assign({oid:o._id, placa:o.placa, ot:o.ot || '', tipo, antes:antes || '', ahora:ahora || '', obs:obs || '', uid:S.me, usuario:S.myName}, toRow(extra || {})))); }
async function guardarErpMan(form) {
  const o = S.ord.get(S.ficha); if (!o) return; const fd = new FormData(form), c = fd.get('codigo'), d = String(fd.get('desc') || '').trim();
  await guard(async () => { await q(sb.rpc('guardar_erp_manual', {p_ot:o.ot || o._id, p_placa:o.placa, p_codigo:c, p_desc:d}));
    erpReset(); await erpLoad([o.placa], [o.ot || o._id]); toast(d ? (ERPA[c] || [c])[0] + ' guardado.' : (ERPA[c] || [c])[0] + ' borrado.'); S.fTab = 'erp'; ficha(o._id, true); });
}
function erpManPrefill(sel) {
  const o = S.ord.get(S.ficha); if (!o) return; const k = String(o.ot || o._id), g = erpGroups(o.placa, k).find(x => x[0] && x[0].ot === k) || [];
  const t = g.filter(r => r.codigo === sel.value).map(r => r.descripcion || '').join('\n'); sel.form.desc.value = t;
}
async function guardarCambio(form, soloAv) {
  const o = S.ord.get(S.ficha), fd = new FormData(form), now = new Date().toISOString(), hoy = hoyS();
  const et = soloAv ? o.etapa : fd.get('etapa'), es = soloAv || !can('est') ? o.estado : fd.get('estado'), obs = (fd.get('obs') || '').trim();
  if (soloAv && !obs) return toast('Escribe el avance en la observación.');
  if (!soloAv && et === o.etapa && es === o.estado && !obs) return toast('No hay cambios.');
  if (es === 'ENTREGADO' && o.estado !== 'ENTREGADO') { salidaAbrir([o._id], o.placa); return toast('Elige el día que salió el carro.'); }
  await guard(async () => {
    const up = {ultimaAct:now, ultimoUid:S.me};
    if (et !== o.etapa) { up.etapa = et; up.etapaDesde = hoy; }
    if (es !== o.estado) { up.estado = es; }
    await updOrden(o._id, up);
    if (et !== o.etapa || es !== o.estado) await addHist(o, 'cambio', [o.estado, o.etapa].join(' / '), [es, et].join(' / '), obs, {estadoAnt:o.estado, estadoNuevo:es, etapaAnt:o.etapa, etapaNueva:et});
    else await addHist(o, 'avance', '', o.etapa, obs);
    saved('Guardado. Todos lo ven al instante.');
  });
}
async function guardarAsig(form) {
  const o = S.ord.get(S.ficha), fd = new FormData(form), up = {}, ch = [];
  for (const k of ['planchador','pintor','tercero','mecanica']) { const v = (fd.get(k) || '').trim().toUpperCase(); if (v !== (o[k] || '')) { up[k] = v; ch.push(k + ': ' + (o[k] || '—') + ' → ' + (v || '—')); } }
  for (const k of ['horas','panos']) { const s = fd.get(k), v = s === '' ? null : +s; if (v !== (o[k] == null ? null : +o[k])) { up[k] = v; ch.push(k + ': ' + (o[k] ?? '—') + ' → ' + (v ?? '—')); } }
  if (!ch.length) return toast('No hay cambios.');
  await guard(async () => { up.ultimaAct = new Date().toISOString(); up.ultimoUid = S.me; await updOrden(o._id, up); await addHist(o, 'asignacion', '', ch.join(' · '), ''); saved('Asignación guardada.'); });
}
async function guardarOtpc(form) {
  const o = S.ord.get(S.ficha), fd = new FormData(form), up = {}, ch = [];
  const ot = (fd.get('ot') || '').trim().toUpperCase(), pc = (fd.get('pc') || '').trim().toUpperCase(), prov = fd.has('otProvisional'), pcp = fd.has('pcPendiente');
  if (ot !== (o.ot || '')) { up.ot = ot; ch.push('OT ' + (o.ot || '—') + ' → ' + (ot || '—')); }
  if (pc !== (o.pc || '')) { up.pc = pc; ch.push('PC ' + (o.pc || '—') + ' → ' + (pc || '—')); }
  if (prov !== !!o.otProvisional) { up.otProvisional = prov; ch.push(prov ? 'OT marcada provisional' : 'OT definitiva'); }
  const pcp2 = pc && !o.pc && pcp === !!o.pcPendiente ? false : pcp; // si se puso la PC, ya no está pendiente
  if (pcp2 !== !!o.pcPendiente) { up.pcPendiente = pcp2; ch.push(pcp2 ? 'PC pendiente' : 'PC recibida'); }
  if (!ch.length) return toast('No hay cambios.');
  await guard(async () => { up.ultimaAct = new Date().toISOString(); up.ultimoUid = S.me; if ('ot' in up && o.ot) up.otAnterior = o.ot; await updOrden(o._id, up); await addHist(o, 'otpc', '', ch.join(' · '), ''); saved('OT y PC guardadas.'); });
}
async function guardarTrab(form) {
  const o = S.ord.get(S.ficha), fd = new FormData(form), tid = fd.get('id'), money = can('money');
  const n = k => { const s = fd.get(k); return s === null || s === '' ? null : +s; }, t = k => { const v = (fd.get(k) || '').trim().toUpperCase(); return v || null; };
  const row = {tipo:fd.get('tipo'), pc:t('pc'), planchador:t('planchador'), horas:n('horas'), pintor:t('pintor'), panos:n('panos'), sin_pago:fd.has('sinPago'), obs:(fd.get('obs') || '').trim() || null};
  if (!tid && !row.planchador && !row.pintor && !row.pc && !row.obs) return toast('Completa al menos el planchador, el pintor o la PC.');
  const mon = money ? {valor:n('valor'), h_cobro:n('h_cobro'), p_cobro:n('p_cobro'), vale_pl:t('vale_pl'), vale_pt:t('vale_pt')} : null;
  await guard(async () => {
    let id = tid ? +tid : null; const first = trabDe(o._id)[0];
    if (id) {
      if (first && first._id === id) { // trabajo principal: se actualiza también la orden (planchador, horas, pintor, paños, PC)
        const up = {planchador:row.planchador, horas:row.horas, pintor:row.pintor, panos:row.panos, pc:row.pc, ultimaAct:new Date().toISOString(), ultimoUid:S.me};
        if (row.pc && !o.pc) up.pcPendiente = false; await updOrden(o._id, up); }
      const r = Object.assign({}, row); if (first && first._id === id) delete r.tipo;
      await q(sb.from('trabajos').update(r).eq('id', id));
    } else { const d = await q(sb.from('trabajos').insert(Object.assign({orden_id:o._id}, row)).select('id')); id = d[0].id; }
    if (mon && Object.values(mon).some(v => v != null)) await q(sb.from('trabajos_montos').upsert(Object.assign({trabajo_id:id, updated_at:new Date().toISOString()}, mon), {onConflict:'trabajo_id'}));
    await addHist(o, 'trabajo', '', (tid ? 'Editado ' : 'Nuevo ') + row.tipo + (row.planchador ? ' · PL ' + row.planchador + ' ' + (row.horas ?? '') + 'h' : '') + (row.pintor ? ' · PT ' + row.pintor + ' ' + (row.panos ?? '') + ' paños' : '') + (row.sin_pago ? ' · sin pago' : ''), row.obs || '');
    await reloadTrab(o._id); resetTrab(); saved(tid ? 'Trabajo actualizado.' : 'Trabajo agregado.');
  });
}
async function reloadTrab(oid) {
  const d = await q(sb.from('trabajos').select('*').eq('orden_id', oid)); [...S.trabRows.values()].filter(t => t.ordenId === oid).forEach(t => S.trabRows.delete(String(t._id))); d.forEach(r => S.trabRows.set(String(r.id), fromRow(r)));
  if (can('money') && d.length) { const m = await q(sb.from('trabajos_montos').select('*').in('trabajo_id', d.map(r => r.id))); m.forEach(r => S.montos.set(r.trabajo_id, r)); }
  groupTrab();
}
async function guardarRepro(form) {
  const o = S.ord.get(S.ficha), fd = new FormData(form), rt = fd.get('rtipo'), resp = (fd.get('resp') || '').trim().toUpperCase(), falla = fd.get('falla'), det = (fd.get('detalle') || '').trim();
  if (!resp || !falla) return toast('Pon el responsable y la falla.');
  await guard(async () => {
    const d = await q(sb.from('reprocesos').insert({orden_id:o._id, orden_origen:fd.get('origen') || o._id, responsable_tipo:rt, responsable:resp, falla, detalle:det || null}).select('*'));
    if (d[0] && !S.repro.some(r => r._id === d[0].id)) S.repro.unshift(fromRow(d[0]));
    if (fd.has('crear')) { await q(sb.from('trabajos').insert({orden_id:o._id, tipo:'REPROCESO', sin_pago:true, planchador:rt === 'PLANCHADOR' ? resp : null, pintor:rt === 'PINTOR' ? resp : null, obs:falla})); await reloadTrab(o._id); }
    await addHist(o, 'reproceso', '', falla + ' · ' + rt + ' ' + resp, det);
    form.reset(); saved('Reproceso registrado.');
  });
}
async function guardarFecha(form) {
  const o = S.ord.get(S.ficha), fd = new FormData(form), campo = fd.get('campo'), nuevo = fd.get('nuevo'), motivo = (fd.get('motivo') || '').trim(), k = camel(campo);
  if (!nuevo || !motivo) return toast('Pon la nueva fecha y el motivo.');
  const lab = campo === 'f_gilde' ? 'F. GILDE' : 'Fin de trabajos';
  await guard(async () => {
    if (can('fecha')) { await updOrden(o._id, {[k]:nuevo, ultimaAct:new Date().toISOString(), ultimoUid:S.me}); await addHist(o, 'fecha', lab + ' ' + fmt(o[k]), lab + ' ' + fmt(nuevo), motivo); saved('Fecha cambiada y registrada.'); }
    else { await q(sb.from('solicitudes').insert({oid:o._id, placa:o.placa, ot:o.ot, campo, ant:o[k] || null, nuevo, motivo, uid:S.me})); saved('Solicitud enviada a administración.'); }
    form.reset();
  });
}
async function resolverSol(id, ok) {
  const s = S.sol.find(x => String(x._id) === String(id)); if (!s) return; const o = S.ord.get(s.oid), k = camel(s.campo), lab = s.campo === 'f_gilde' ? 'F. GILDE ' : 'Fin de trabajos ';
  await guard(async () => {
    if (ok && o) { await updOrden(o._id, {[k]:s.nuevo, ultimaAct:new Date().toISOString(), ultimoUid:S.me}); await addHist(o, 'fecha', lab + fmt(s.ant), lab + fmt(s.nuevo), s.motivo + ' (solicitado por ' + userName(s.uid) + ', aprobado)'); }
    await q(sb.from('solicitudes').update({estado:ok ? 'APROBADA' : 'RECHAZADA', resuelto_por:S.me, resuelto:new Date().toISOString()}).eq('id', id));
    saved(ok ? 'Cambio aprobado.' : 'Solicitud rechazada.');
  });
}
function rpPasos(it) {
  const [lbl, p] = rpInfo(it.estado);
  return '<div class="rpstep' + (p < 0 ? ' bad' : '') + '" title="' + esc(lbl) + '">' + RP_PASOS.map((t, i) => '<i class="' + (p >= 0 && i < p ? 'ok' : p === i ? 'on' : '') + '"><em>' + t + '</em></i>').join('') + '</div>';
}
function rpAcciones(it) {
  if (!can('rep')) return '';
  const id = esc(it._id), p = rpInfo(it.estado)[1], b = (k, t, c) => '<button class="btn s' + (c ? ' ' + c : '') + '" type="button" data-rpacc="' + k + '" data-rid="' + id + '">' + t + '</button>';
  if (p === 0) return b('PEDIDO', 'Ya se pidió', 'p');
  if (p === 1) return '<button class="btn s p" type="button" data-recib="' + id + '">Recibido</button>';
  const selQ = (def) => { const per = rpPersonas(it); if (def && !per.includes(def)) per.unshift(def);
    return '<select data-rpentsel="' + id + '" aria-label="¿A quién se entrega?"><option value="">¿A quién?</option>' + per.map(n => '<option' + (n === def ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '<option value="OTRO">Otro…</option></select>'; };
  if (p === 2) return '<span class="rpent">' + selQ(rpPersonas(it)[0]) + b('ENTREGADO', 'Entregar al taller', 'p') + '</span>' + b('CAMBIAR', 'Llegó mal', 'lnkb');
  // ya entregado: se puede poner o cambiar a quién (con la fecha de entrega en «Editar»)
  if (p === 3) return '<span class="rpent">' + selQ(it.entregadoA || '') + b('ASIGNAR', it.entregadoA ? 'Cambiar' : 'Guardar a quién', it.entregadoA ? '' : 'p') + '</span>' + b('INSTALADO', 'Instalado', 'p') + b('CAMBIAR', 'Llegó mal', 'lnkb');
  // instalado por error: volver a «Entregado al taller»
  if (p === 4) return b('DESHACER', '↩ No está instalado', 'lnkb');
  if (it.estado === 'CAMBIAR') return b('PEDIDO', 'Se pidió de nuevo', 'p');
  return '';
}
async function rpAccion(id, est, btn) {
  const it = S.repRows.get(String(id)); if (!it) return;
  const up = {estado:est, updated_at:new Date().toISOString()}, hoy = hoyS();
  if (est === 'DESHACER') { if (!confirm('¿Volver «' + (it.descr || 'el repuesto') + '» a «Entregado al taller»?')) return; est = up.estado = 'ENTREGADO'; }
  else if (est === 'ASIGNAR') {
    const sel = document.querySelector('[data-rpentsel="' + id + '"]'); let a = sel ? sel.value : '';
    if (a === 'OTRO') a = (prompt('¿A quién se entregó el repuesto?') || '').trim().toUpperCase();
    if (!a) { toast('Elige a quién se entregó.'); if (sel) sel.focus(); return; }
    est = up.estado = it.estado; up.entregado_a = a; if (!it.fEntrega) up.f_entrega = hoy;
  }
  else if (est === 'ENTREGADO') {
    const sel = document.querySelector('[data-rpentsel="' + id + '"]'); let a = sel ? sel.value : '';
    if (a === 'OTRO') a = (prompt('¿A quién se entregó el repuesto?') || '').trim().toUpperCase();
    if (!a) { toast('Elige a quién se entrega el repuesto.'); if (sel) sel.focus(); return; }
    up.entregado_a = a; up.f_entrega = hoy;
  }
  if (est === 'CAMBIAR') { const m = prompt('¿Qué pasó con el repuesto? (dañado, equivocado, incompleto…)'); if (m === null) return; if (m.trim()) up.obs = ('LLEGÓ MAL: ' + m.trim().toUpperCase() + (it.obs ? ' · ' + it.obs : '')).slice(0, 200); }
  if (est === 'PEDIDO' && it.estado === 'CAMBIAR') { up.f_llegada = null; up.recibido_por = null; up.entregado_a = null; up.f_entrega = null; }
  await guard(async () => {
    const r = (await q(sb.from('repuestos').update(up).eq('id', id).select()))[0];
    S.repRows.set(String(id), r ? fromRow(r) : Object.assign({}, it, {estado:est})); groupReps();
    const o = abiertas().find(x => norm(x.placa) === (it.placaN || norm(it.placa)));
    if (o) await addHist(o, 'repuesto', it.estado, est + (up.entregado_a ? ' · a ' + up.entregado_a : ''), it.descr);
    saved(up.entregado_a && est !== 'ENTREGADO' ? 'Entregado a ' + up.entregado_a + '. La fecha se cambia en «Editar».' : {PEDIDO:'Repuesto marcado como pedido. Pon la fecha que llega en «Editar».', ENTREGADO:up.entregado_a ? 'Repuesto entregado a ' + up.entregado_a + '.' : 'Volvió a «Entregado al taller».', INSTALADO:'Repuesto instalado.', CAMBIAR:'Marcado: llegó mal, hay que cambiarlo.'}[est] || 'Listo.');
  });
}
async function marcarRecibido(id) {
  const it = S.repRows.get(String(id)); if (!it) return;
  await guard(async () => {
    const prev = it.estado, hoy = hoyS();
    await q(sb.from('repuestos').update({estado:'ALMACEN', f_llegada:hoy, recibido_por:S.myName}).eq('id', id));
    S.repRows.set(String(id), Object.assign({}, it, {estado:'ALMACEN', fLlegada:hoy, recibidoPor:S.myName})); groupReps();
    const o = abiertas().find(x => norm(x.placa) === (it.placaN || norm(it.placa)));
    if (o) { await addHist(o, 'repuesto', prev, 'ALMACEN', it.descr); await updOrden(o._id, {ultimaAct:new Date().toISOString(), ultimoUid:S.me}); }
    saved('Repuesto marcado como recibido.');
  });
}
function nuevoForm() {
  if (!can('reg')) return toast('Tu rol no registra vehículos.');
  const sel = (n, arr) => '<select name="' + n + '">' + opts(arr, '', '—') + '</select>';
  $('#drIn').innerHTML = '<div class="dhead fx"><h1 class="sp">Registrar vehículo</h1><button class="btn" id="fClose">← Volver</button></div><p class="sub">Cada OT es una ficha propia. Si la placa ya tiene otra OT, se crean por separado. Si el carro solo llegó y aún no tiene OT, usa "Llegadas y salidas".</p><form class="f" id="fNew">' +
  '<label>Placa *<input name="placa" required></label><label>OT *<input name="ot" required></label><label>PC<input name="pc"></label><label class="ck"><input type="checkbox" name="otProvisional"> OT provisional</label><label>Marca<input name="marca"></label><label>Modelo<input name="modelo" list="lMod"></label><label>Color<input name="color"></label>' +
  '<label>Sede' + sel('sede', [...new Set([...uniq('sede'), ...catL('SEDE')])].sort()) + '</label><label>Aseguradora' + sel('cia', [...new Set(['PACIFICO','RIMAC','MAPFRE','QUALITAS','LA POSITIVA','INTERSEGURO','PARTICULAR','EXPRESS','INTERNO','RECLAMO','INCIDENTE TALLER', ...catL('CIA SEGURO')])]) + '</label><label>Asesor AGP<input name="asesorAgp"></label><label>Asesor Lenoir<input name="asesorLenoir"></label>' +
  '<label>Fecha de ingreso<input type="date" name="fIngreso" value="' + hoyS() + '"></label><label>Fin de trabajos (programado)<input type="date" name="fTerm"></label><label>F. GILDE (entrega)<input type="date" name="fGilde"></label>' +
  '<label>Planchador<input name="planchador"></label><label>Horas<input type="number" step="0.25" name="horas"></label><label>Pintor<input name="pintor"></label><label>Paños<input type="number" step="0.25" name="panos"></label><label>Nivel de daños' + sel('nivel', ['LEVE','MODERADO','SEVERO']) + '</label>' +
  '<label>Etapa<select name="etapa">' + opts((S.cfg.etapas || DEF_ET).map(x => x.n), 'POR INICIAR') + '</select></label><label>Estado<select name="estado">' + opts(ESTADOS, 'EN PROCESO') + '</select></label><div class="w"><button class="btn p">Registrar</button></div></form><datalist id="lMod">' + uniq('modelo').map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>';
  $('#dr').classList.add('on'); S.ficha = null;
}
async function registrar(form) {
  const fd = new FormData(form), o = {}; for (const [k, v] of fd) o[k] = String(v).trim();
  o.placa = o.placa.toUpperCase(); o.ot = o.ot.toUpperCase(); o.horas = o.horas ? +o.horas : null; o.panos = o.panos ? +o.panos : null;
  o.otProvisional = fd.has('otProvisional'); o.pcPendiente = !o.pc;
  for (const k of ['fIngreso','fTerm','fGilde','sede','cia','nivel','pc']) o[k] = o[k] || null;
  const id = norm(o.placa) + '-' + norm(o.ot); if (S.ord.has(id)) return toast('Esa placa ya tiene esa OT registrada.');
  Object.assign(o, {id, etapaDesde:hoyS(), ultimaAct:new Date().toISOString(), ultimoUid:S.me, creadoPor:S.me, origen:'App'});
  await guard(async () => { await q(sb.from('ordenes').insert(toRow(o))); o._id = id; S.ord.set(id, o); await addHist(o, 'registro', '', 'Ingreso: ' + o.etapa + ' / ' + o.estado, ''); closeF(); saved('Vehículo registrado.'); });
}
async function guardarCfg() {
  if (!can('cfg')) return;
  const et = (S.cfg.etapas || DEF_ET).map(e => Object.assign({}, e));
  document.querySelectorAll('#cEt [data-ei]').forEach(el => { const e = et[+el.dataset.ei], k = el.dataset.k; e[k] = k === 'resta' || k === 'max' ? (el.value === '' ? null : +el.value) : el.value; });
  const fer = $('#cFer').value.split(',').map(s => s.trim()).filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s));
  await guard(async () => { const data = Object.assign({}, S.cfg, {etapas:et, sinAct:Math.max(1, +$('#cSinAct').value || 3), feriados:fer}); await q(sb.from('config').upsert({id:'app', data, editado:new Date().toISOString()})); S.cfg = data; saved('Configuración guardada.'); });
}
async function setPerf(id, patch, msg) { await guard(async () => { await q(sb.from('perfiles').update(patch).eq('id', id)); const p = S.perf.get(id); if (p) S.perf.set(id, Object.assign({}, p, patch)); saved(msg); }); }

/* ---------- llegada / salida con fotos (chofer y supervisión) ---------- */
// íconos del formulario del chofer (trazo simple, heredan el color)
const ICO = {
  recojo:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>',
  llegada:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5V20H3z"/><path d="M8 14h8M13 11l3 3-3 3"/></svg>',
  salida:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 4l9 6.5V20H3z"/><path d="M16 14H8M11 11l-3 3 3 3"/></svg>',
  cam:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  gal:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.5"/></svg>'};
// qué pasó con el carro: título y explicación corta, para que no se confundan recojo / llegada / salida
const MVT = {RECOJO:['Recogí en sede', 'Lo recogí de la sede o del cliente. Todavía no llega al taller.', 'recojo'],
  LLEGADA:['Llegó al taller', 'El carro ya está dentro del taller.', 'llegada'],
  SALIDA:['Salió del taller', 'Me lo llevo del taller a la sede o al cliente.', 'salida']};
function movFormHTML(placa) {
  const ch = catL('CHOFER'), me = (S.persona || '').toUpperCase();
  if (me && !ch.includes(me) && (S.role === 'CHOFER' || S.esChofer)) ch.unshift(me);
  S.movTipo = null; S.mvEst = null; S.mvForzar = false;
  return '<form id="fMov" class="mvform" autocomplete="off">' +
    '<div class="stp"><b>1</b> Placa del carro</div><input class="big" name="placa" id="mvPlaca" value="' + esc(placa || '') + '" placeholder="ABC-123" required autocapitalize="characters" aria-label="Placa"><div class="sugg" id="mvSugg"></div><div id="mvEstado"></div>' +
    '<div class="stp"><b>2</b> ¿Qué pasó con el carro?</div><div class="mvtipos" role="group" aria-label="Tipo de registro">' +
      Object.entries(MVT).map(([k, [t, d, ic]]) => '<button type="button" class="mvtp" data-tipo="' + k + '" aria-pressed="false"><i>' + ICO[ic] + '</i><span><b>' + t + '</b><small>' + d + '</small></span><em class="mvlock"></em></button>').join('') +
    '</div><div id="mvOjo" style="margin-top:8px"></div><div id="mvInfo" style="margin-top:8px"></div>' +
    '<div class="stp"><b>3</b> Chofer</div><select name="chofer" style="width:100%" aria-label="Chofer">' + opts(ch, ch.includes(me) ? me : '', 'Elige el chofer') + '</select>' +
    '<div class="stp"><b>4</b> Fotos del carro <span class="mvreq" id="mvReq"></span></div><div class="foto-dos"><label class="foto-in"><input type="file" accept="image/*" capture="environment" id="mvFotos"><i>' + ICO.cam + '</i><span>Tomar foto</span></label><label class="foto-in"><input type="file" accept="image/*" multiple id="mvFotosG"><i>' + ICO.gal + '</i><span>Elegir de la galería</span></label></div><div class="mvcnt" id="mvCnt"></div><div class="mvthumbs" id="mvPrev"></div>' +
    '<div class="stp">Observación <span class="mvreq">opcional</span></div><textarea name="obs" placeholder="Ej. llegó en grúa, rayón en la puerta"></textarea>' +
    '<button class="btn p mvgo" id="mvBtn" disabled>Escribe la placa y elige qué pasó</button><div id="mvMsg"></div></form>';
}
function movPrev() {
  const cn = $('#mvCnt'); if (cn) cn.textContent = S.movFiles.length ? S.movFiles.length + (S.movFiles.length === 1 ? ' foto lista' : ' fotos listas') + ' · toca una para verla, × para quitarla' : '';
  const el = $('#mvPrev'); if (!el) return; el.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
  el.innerHTML = S.movFiles.map((f, i) => { const u = URL.createObjectURL(f); return '<span class="mvth"><img src="' + u + '" data-zoom="' + u + '" alt="Foto ' + (i + 1) + '"><b>' + (i + 1) + '</b><button type="button" data-rmf="' + i + '" aria-label="Quitar foto ' + (i + 1) + '">×</button></span>'; }).join('');
  movBoton();
}
// estado del carro según sus órdenes abiertas: dentro del taller, en camino (ya recogido), esperando que llegue o fuera
function mvEstado(ab) {
  const llego = x => x.llegada_ts || x.f_ingreso, salio = x => x.salida_ts || x.f_salida;
  const den = ab.find(x => llego(x) && !salio(x)); if (den) return {k:'dentro', o:den};
  const cam = ab.find(x => x.origen === 'Chofer' && !llego(x)); if (cam) return {k:'camino', o:cam};
  const esp = ab.find(x => x.ot && !llego(x)); if (esp) return {k:'espera', o:esp};
  return {k:'fuera', o:ab[0] || null};
}
// qué tipos tienen sentido para ese estado (el resto queda bloqueado, con el motivo)
function mvPermitidos(e) {
  const f = e && e.o ? e.o : {}, cuando = f.llegada_ts ? fmtTs(f.llegada_ts) : f.f_ingreso ? fmt(f.f_ingreso) : '';
  if (!e) return {};
  if (e.k === 'dentro') return {sug:'SALIDA', no:{RECOJO:'Ya está en el taller', LLEGADA:'Ya llegó' + (cuando ? ' (' + cuando + ')' : '')}};
  // la SALIDA nunca se bloquea: si la app no lo tiene dentro del taller solo se avisa (puede faltar su llegada o ya estar ENTREGADO)
  if (e.k === 'camino') return {sug:'LLEGADA', no:{RECOJO:'Ya registraste el recojo'}, ojo:{SALIDA:'No figura su llegada'}};
  return {sug:null, no:{}, ojo:{SALIDA:e.k === 'espera' ? 'No figura su llegada' : 'No figura en el taller'}};
}
function mvPintar() {
  const e = S.mvEst, P = S.mvForzar ? {} : mvPermitidos(e), no = P.no || {};
  document.querySelectorAll('#fMov [data-tipo]').forEach(b => { const k = b.dataset.tipo, bl = !!no[k], on = S.movTipo === k;
    b.classList.toggle('on', on); b.classList.toggle('bl', bl); b.setAttribute('aria-pressed', on); b.setAttribute('aria-disabled', bl);
    const oj = (P.ojo || {})[k]; b.querySelector('.mvlock').textContent = bl ? no[k] : oj ? '⚠ ' + oj : (P.sug === k && !on ? 'Sugerido' : ''); b.classList.toggle('sug', P.sug === k); });
  const av = $('#mvOjo'); if (av) { const oj = (P.ojo || {})[S.movTipo]; av.innerHTML = oj && S.movTipo === 'SALIDA' ? '<div class="note warn" style="margin:0"><b>' + esc(oj) + ' en la app.</b> Si el carro de verdad sale, regístralo igual: la salida queda guardada y la oficina lo revisa.</div>' : ''; }
  const r = $('#mvReq'); if (r) r.textContent = S.movTipo === 'LLEGADA' ? 'obligatorio: al menos 1' : 'opcional';
  movBoton();
}
const plFmt = v => { const n = norm(v); return n.length === 6 ? n.slice(0, 3) + '-' + n.slice(3) : String(v || '').toUpperCase(); };
function movBoton() {
  const b = $('#mvBtn'); if (!b || movBusy) return; const pl = ($('#mvPlaca') || {}).value || '', ok = norm(pl).length >= 5 && S.movTipo;
  b.disabled = !ok; b.innerHTML = !norm(pl) || norm(pl).length < 5 ? 'Escribe la placa del carro' : !S.movTipo ? 'Elige qué pasó con el carro' :
    '<span>Registrar <b>' + MVT[S.movTipo][0].toUpperCase() + '</b> · ' + esc(plFmt(pl)) + '</span>' + (S.movTipo === 'LLEGADA' && !S.movFiles.length ? '<small>falta tomar al menos una foto</small>' : '');
}
function setTipo(t) {
  const no = (S.mvForzar ? {} : mvPermitidos(S.mvEst).no) || {};
  if (no[t]) return toast(no[t] + '. Revisa qué pasó con el carro.');
  S.movTipo = t; mvPintar(); movSugg(true);
}
let mvT = 0;
function movSugg(now) {
  clearTimeout(mvT); const inp = $('#mvPlaca'); if (!inp) return; const v = inp.value, n = norm(v);
  if (n.length < 5) { S.mvEst = null; S.mvForzar = false; $('#mvEstado').innerHTML = ''; $('#mvInfo').innerHTML = ''; mvPintar(); }
  if (n.length < 2) { $('#mvSugg').innerHTML = ''; return; }
  mvT = setTimeout(async () => { try { const d = await q(sb.rpc('buscar_placa', {p_placa:v})); if (!$('#mvPlaca') || $('#mvPlaca').value !== v) return;
    const ab = d.filter(x => norm(x.placa) === n), exact = ab[0];
    $('#mvSugg').innerHTML = exact ? '' : d.slice(0, 5).map(x => '<button type="button" data-pick="' + esc(x.placa) + '"><b>' + esc(x.placa) + '</b> · ' + esc([x.modelo, x.color].filter(Boolean).join(' ') || 'sin modelo') + ' · ' + esc(x.etapa || x.estado || '') + '</button>').join('');
    if (n.length < 5) return;
    const e = mvEstado(ab), cambio = !S.mvEst || S.mvEst.k !== e.k || (S.mvEst.o || {}).orden_id !== (e.o || {}).orden_id; S.mvEst = e;
    if (cambio) { S.mvForzar = false; const P = mvPermitidos(e); if ((P.no || {})[S.movTipo]) S.movTipo = null; if (P.sug && !S.movTipo) S.movTipo = P.sug; }
    const o = e.o, auto = o ? [o.marca, o.modelo, o.color].filter(Boolean).join(' · ') : '';
    const TX = {dentro:['En el taller', 'Llegó ' + (o && o.llegada_ts ? fmtTs(o.llegada_ts) : o && o.f_ingreso ? fmt(o.f_ingreso) : '') + (o && o.ot ? ' · OT ' + o.ot : '') + (o && o.etapa ? ' · ' + o.etapa : '')],
      camino:['En camino al taller', 'Ya se registró el recojo. Falta la llegada.'], espera:['Esperando que llegue', 'Tiene la OT ' + (o ? o.ot : '') + ' abierta, todavía no llega.'], fuera:['No está en el taller', 'No tiene una orden abierta en el taller.']};
    $('#mvEstado').innerHTML = '<div class="mvcar ' + e.k + '"><div><b class="pl">' + esc(n.length === 6 ? n.slice(0, 3) + '-' + n.slice(3) : v.toUpperCase()) + '</b>' + (auto ? '<span>' + esc(auto) + '</span>' : '') + '</div><div class="st"><b>' + TX[e.k][0] + '</b><span>' + esc(TX[e.k][1]) + '</span></div>' +
      (e.k === 'dentro' || e.k === 'camino' ? '<button type="button" class="lnk" data-mvforzar>' + (S.mvForzar ? 'Volver a lo sugerido' : '¿No es así? Elegir otro') + '</button>' : '') + '</div>' +
      (ab.some(esPieza) ? '<div class="note warn mvpz">' + pzTag({tipoTrabajo:'PIEZA SUELTA'}) + ' Son <b>piezas sueltas</b>, no el vehículo. Registra igual la llegada o la salida de las piezas.</div>' : '');
    $('#mvInfo').innerHTML = S.movTipo && S.movTipo !== 'SALIDA' ? movOpciones(ab) : '';
    mvPintar();
  } catch (e) { $('#mvEstado').innerHTML = ''; } }, now ? 0 : 300);
}
// llegada/recojo: un carro que llega es un INGRESO NUEVO sin OT, salvo que la persona elija una orden que sigue abierta
function movOpciones(abiertas) {
  const ing = abiertas.find(x => !x.ot && x.origen === 'Chofer');
  if (ing) return '<div class="note ok" style="margin:0">Ya tiene un <b>ingreso sin OT</b> abierto' + (ing.llegada_ts ? ' (llegó ' + fmtTs(ing.llegada_ts) + ')' : '') + '. Se registra en ese mismo ingreso.</div>';
  const otras = abiertas.filter(x => x.ot);
  if (!otras.length) return '<div class="note ok" style="margin:0">Se registra como <b>ingreso nuevo, sin OT</b>. El asesor abre la orden de trabajo.</div>';
  // una OT abierta antes (por repuestos) que todavía no llega: es la que el chofer está trayendo
  const esp = S.movTipo !== 'SALIDA' ? otras.find(x => !x.llegada_ts && !x.f_ingreso) : null;
  if (esp && otras.length === 1) return '<div class="note ok" style="margin:0">Su orden ya está abierta: <b>OT ' + esc(esp.ot) + '</b> (esperando que llegue). Se registra en esa orden.<input type="hidden" name="mvOrden" value="' + esc(esp.orden_id) + '"></div>';
  return '<div class="note warn" style="margin:0"><b>Esta placa tiene ' + (otras.length > 1 ? otras.length + ' órdenes abiertas' : 'una orden abierta') + '.</b> ¿El carro viene por un trabajo nuevo o sigue en esa orden?' +
    '<label class="mvop"><input type="radio" name="mvOrden" value=""' + (esp ? '' : ' checked') + '><span><b>Ingreso nuevo</b> · sin OT, el asesor abre la orden</span></label>' +
    otras.slice(0, 3).map(x => '<label class="mvop"><input type="radio" name="mvOrden" value="' + esc(x.orden_id) + '"' + (esp && x === esp ? ' checked' : '') + '><span>Sigue en la <b>OT ' + esc(x.ot) + '</b> · ' + esc(x.etapa || x.estado || '') + (x.f_ingreso || x.llegada_ts ? ' · ingresó ' + fmt(x.f_ingreso || dOf(x.llegada_ts)) : ' · <b>esperando que llegue</b>') + '</span></label>').join('') + '</div>';
}
const abrirOtBtn = (id, placa, txt) => can('erp') ? '<button type="button" class="btn ' + (txt ? '' : 's ') + 'p" data-abrirot="' + esc(id) + '" data-placa="' + esc(placa || '') + '">' + (txt || 'Abrir orden de trabajo') + '</button>' : '';
async function abrirOtDe(id, placa) {
  try { const r = await q(sb.from('ordenes').select('*').eq('id', id)); if (r[0]) S.ord.set(id, fromRow(r[0])); } catch (e) {}
  if (!S.ord.has(id) && placa) S.ord.set(id, {_id:id, placa, ot:''});
  document.querySelectorAll('.modal.on').forEach(m => m.classList.remove('on'));
  S.ot = null; otAbrir(id);
}
const FOTOS_MAX = 80;
async function comprimir(file, max, qual) {
  max = max || 1280; qual = qual || 0.62;
  let src, w, h;
  try { src = await createImageBitmap(file, {imageOrientation:'from-image'}); w = src.width; h = src.height; }
  catch (e) { src = new Image(); src.src = URL.createObjectURL(file); await src.decode(); w = src.naturalWidth; h = src.naturalHeight; }
  const s = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, 'image/jpeg', qual));
}
let movBusy = false;
async function registrarMov(form) {
  if (movBusy) return;
  const fd = new FormData(form), placa = (fd.get('placa') || '').trim().toUpperCase(), chofer = fd.get('chofer'), obs = (fd.get('obs') || '').trim() || null, tipo = S.movTipo;
  if (norm(placa).length < 5) return toast('Escribe la placa completa.');
  if (!tipo) return toast('Elige qué pasó con el carro: recogí, llegó o salió.');
  if (!chofer) return toast('Elige el chofer.');
  if (tipo === 'LLEGADA' && !S.movFiles.length) return toast('Toma al menos una foto del carro al llegar.');
  movBusy = true; const btn = $('#mvBtn'); btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    const r = (await q(sb.rpc('registrar_movimiento', {p_placa:placa, p_tipo:tipo, p_chofer:chofer, p_obs:obs, p_orden:tipo === 'SALIDA' ? null : (fd.get('mvOrden') || null)})))[0];
    let ok = 0, fail = 0;
    const files = S.movFiles.slice(), tot = files.length; let next = 0;
    const subir = async () => { while (next < tot) { const i = next++;
      try { const blob = await comprimir(files[i]), path = r.orden_id + '/' + r.movimiento_id + '-' + (i + 1) + '-' + Date.now() + '.jpg';
        const {error} = await sb.storage.from('fotos').upload(path, blob, {contentType:'image/jpeg'}); if (error) throw error;
        await q(sb.from('fotos').insert({orden_id:r.orden_id, movimiento_id:r.movimiento_id, ruta:path, tipo})); ok++; } catch (e) { fail++; }
      btn.textContent = 'Subiendo fotos… ' + (ok + fail) + ' de ' + tot; } };
    if (tot) { btn.textContent = 'Subiendo fotos… 0 de ' + tot; await Promise.all([subir(), subir(), subir()]); }
    const o = S.ord.get(r.orden_id) || {_id:r.orden_id, placa, ot:''};
    try { await addHist(o, 'movimiento', '', tipo + ' · chofer ' + chofer + (ok ? ' · ' + ok + ' foto(s)' : ''), obs || ''); } catch (e) {}
    const hora = fmtTs(new Date().toISOString()).slice(11);
    S.movFiles = []; form.reset(); S.movTipo = null; S.mvEst = null; S.mvForzar = false; movPrev(); $('#mvSugg').innerHTML = ''; $('#mvInfo').innerHTML = ''; $('#mvEstado').innerHTML = ''; mvPintar();
    if (S.persona) { const sel = form.elements.chofer; if (sel && [...sel.options].some(x => x.value === S.persona)) sel.value = S.persona; }
    if (tipo === 'SALIDA') fiesta();
    $('#mvMsg').innerHTML = '<div class="note ok"><b>' + ({RECOJO:'Recojo en sede registrado', LLEGADA:'Llegada registrada', SALIDA:'Salida registrada · el carro pasó a ENTREGADO'})[tipo] + ' a las ' + hora + '</b> · ' + esc(placa) + (r.nuevo ? '<br>Ingreso nuevo <b>sin OT</b>: ' + (can('erp') ? 'ábrele su orden de trabajo.' : 'el asesor abrirá la orden de trabajo.') : '') + (ok ? '<br>' + ok + ' foto(s) guardada(s).' : '') + (fail ? '<br><b style="color:var(--nara)">' + fail + ' foto(s) no se subieron.</b> Revisa la señal e inténtalo desde la ficha del carro.' : '') + '</div>';
    if (r.nuevo && can('erp')) $('#mvMsg').insertAdjacentHTML('beforeend', '<div style="margin-top:8px">' + abrirOtBtn(r.orden_id, placa) + '</div>');
    await loadMovs(); schedule();
  } catch (e) { const m = (e && e.message) || String(e); $('#mvMsg').innerHTML = '<div class="note warn">' + esc(/Tu rol|No hay una orden|Placa|chofer/i.test(m) ? m : 'No se pudo registrar: ' + m) + '</div>'; }
  finally { movBusy = false; movBoton(); if ($('#mvHoy')) mvHoyRender(); }
}
function openMov(placa) {
  S.movFiles = []; S.movTipo = null; S.ficha = null; S.movDrawer = true;
  $('#drIn').innerHTML = '<div class="dhead fx"><h1 class="sp">Registrar recojo, llegada o salida</h1><button class="btn" id="fClose">← Volver</button></div><div class="chofer">' + movFormHTML(placa) + mvHoyHTML() + '</div>'; mvHoyRender(); mvPintar();
  $('#dr').classList.add('on'); if (placa) movSugg(true);
}
// lo que registró hoy quien está usando la app, con la hora: para no repetir y revisar las fotos
const mvHoyHTML = () => '<div class="mvhoy"><h3>Hoy registraste <span id="mvHoyN"></span></h3><div id="mvHoy"></div></div>';
function mvHoyRender() {
  const el = $('#mvHoy'); if (!el) return; const h = hoyS();
  const L = (S.movs || []).filter(m => m.uid === S.me && dOf(m.ts) === h);
  $('#mvHoyN').textContent = L.length ? '(' + L.length + ')' : '';
  el.innerHTML = L.length ? L.map(m => { const t = MVT[m.tipo] || [m.tipo, '', 'llegada'];
    return '<div class="mvrow ' + String(m.tipo).toLowerCase() + '"><span class="hr">' + esc(fmtTs(m.ts).slice(11)) + '</span><i>' + ICO[t[2]] + '</i><div class="mi"><b>' + esc(m.placa || '') + '</b><span>' + esc(t[0]) + ' · ' + esc(m.chofer || '') + (m.obs ? ' · ' + esc(m.obs) : '') + '</span></div>' +
      '<span class="mvbt"><button type="button" class="btn s" data-movfotos="' + esc(m._id) + '">Fotos</button>' + (puedeFotos() ? '<button type="button" class="btn s" data-movmas="' + esc(m._id) + '">+ Fotos</button>' : '') + '</span></div>'; }).join('')
    : '<div class="motivo" style="text-align:center">Todavía no registraste nada hoy.</div>';
}
// subir fotos después, desde la galería, a un registro ya hecho (p. ej. las del recojo que no se subieron)
const puedeFotos = () => ['DEVELOPER','JEFE','ADMINISTRADOR','ASESOR','SUPERVISOR','CONTROL DE CALIDAD','CHOFER'].includes(S.role) || !!S.esChofer;
let fotosBusy = false;
function agregarFotosMov(id) {
  const m = (S.movs || []).find(x => String(x._id) === String(id)); if (!m) return toast('No se encontró el registro.');
  if (fotosBusy) return toast('Espera, se están subiendo fotos.');
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = async () => {
    const files = [...inp.files].slice(0, FOTOS_MAX), tot = files.length; if (!tot) return;
    fotosBusy = true; let ok = 0, fail = 0, next = 0; const base = Date.now();
    toast('Subiendo fotos… 0 de ' + tot);
    const subir = async () => { while (next < tot) { const i = next++;
      try { const blob = await comprimir(files[i]), path = m.ordenId + '/' + m._id + '-x' + (i + 1) + '-' + base + '.jpg';
        const {error} = await sb.storage.from('fotos').upload(path, blob, {contentType:'image/jpeg'}); if (error) throw error;
        await q(sb.from('fotos').insert({orden_id:m.ordenId, movimiento_id:m._id, ruta:path, tipo:m.tipo})); ok++; } catch (e) { fail++; }
      toast('Subiendo fotos… ' + (ok + fail) + ' de ' + tot); } };
    try { await Promise.all([subir(), subir(), subir()]);
      const o = S.ord.get(m.ordenId); if (o && ok) { try { await addHist(o, 'movimiento', '', 'Fotos agregadas después a ' + m.tipo + ' · ' + ok + ' foto(s)', ''); } catch (e) {} }
      toast(ok + ' foto(s) agregada(s) a ' + (m.placa || '') + (fail ? ' · ' + fail + ' no se subieron, inténtalo otra vez' : '') + '.');
      if (S.ficha === m.ordenId) { loadFotos(m.ordenId); loadFichaHist(m.ordenId); }
    } finally { fotosBusy = false; }
  };
  inp.click();
}
async function verFotosMov(id) {
  try { const d = await q(sb.from('fotos').select('ruta,tipo,ts').eq('movimiento_id', id).order('id'));
    if (!d.length) return toast('Este registro no tiene fotos.');
    const {data} = await sb.storage.from('fotos').createSignedUrls(d.map(f => f.ruta), 3600);
    visor((data || []).map(x => x.signedUrl).filter(Boolean), 0);
  } catch (e) { toast('No se pudieron abrir las fotos.'); }
}
function choferView() {
  if (!$('#fMov')) { $('#chWrap').innerHTML = '<div class="mvtit"><h1>Registrar recojo, llegada o salida</h1><div class="sub">Queda con la fecha, la hora y tu nombre. No se puede borrar.</div></div>' + movFormHTML('') + mvHoyHTML(); mvPintar(); }
  mvHoyRender();
}

/* ---------- VISOR DE FOTOS: lupa, acercar con la rueda o con dos dedos, arrastrar y pasar a la siguiente ---------- */
const VZ = {urls:[], i:0, z:1, x:0, y:0};
function visor(urls, i) { VZ.urls = urls; VZ.i = i || 0; visorIr(0); $('#zoom').classList.add('on'); }
function visorIr(d) { VZ.i = (VZ.i + d + VZ.urls.length) % VZ.urls.length; VZ.z = 1; VZ.x = VZ.y = 0; const im = $('#zoomImg'); im.src = VZ.urls[VZ.i]; visorAplicar();
  $('#zCnt').textContent = VZ.urls.length > 1 ? (VZ.i + 1) + ' de ' + VZ.urls.length : ''; document.querySelectorAll('#zoom .znav').forEach(b => b.style.display = VZ.urls.length > 1 ? '' : 'none'); }
function visorAplicar() { VZ.z = Math.min(6, Math.max(1, VZ.z)); if (VZ.z === 1) VZ.x = VZ.y = 0; $('#zoomImg').style.transform = 'translate(' + VZ.x + 'px,' + VZ.y + 'px) scale(' + VZ.z + ')'; $('#zPct').textContent = Math.round(VZ.z * 100) + '%'; $('#zoom').classList.toggle('zin', VZ.z > 1); }
function visorZoom(f, cx, cy) { const im = $('#zoomImg'), r = im.getBoundingClientRect(), z0 = VZ.z; VZ.z = Math.min(6, Math.max(1, VZ.z * f));
  if (cx != null && VZ.z !== z0) { const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2), k = VZ.z / z0; VZ.x = VZ.x * k - ox * (k - 1); VZ.y = VZ.y * k - oy * (k - 1); } visorAplicar(); }
function visorCerrar() { $('#zoom').classList.remove('on'); $('#zoomImg').removeAttribute('src'); }
(function visorEventos() {
  const box = $('#zoom'); if (!box) return; let drag = null, pinch = null;
  box.addEventListener('wheel', e => { e.preventDefault(); visorZoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }, {passive:false});
  box.addEventListener('dblclick', e => { if (e.target.id === 'zoomImg') { if (VZ.z > 1) { VZ.z = 1; visorAplicar(); } else visorZoom(2.5, e.clientX, e.clientY); } });
  box.addEventListener('pointerdown', e => { if (e.target.id !== 'zoomImg' || VZ.z === 1 || e.pointerType === 'touch') return; drag = {x:e.clientX - VZ.x, y:e.clientY - VZ.y}; e.target.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => { if (!drag) return; VZ.x = e.clientX - drag.x; VZ.y = e.clientY - drag.y; visorAplicar(); });
  box.addEventListener('pointerup', () => { drag = null; });
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  box.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = {d:dist(e.touches), z:VZ.z}; else if (e.touches.length === 1 && VZ.z > 1) drag = {x:e.touches[0].clientX - VZ.x, y:e.touches[0].clientY - VZ.y, t:1}; else if (e.touches.length === 1) drag = {sx:e.touches[0].clientX, t:2}; }, {passive:true});
  box.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); VZ.z = pinch.z * dist(e.touches) / pinch.d; visorAplicar(); } else if (drag && drag.t === 1) { e.preventDefault(); VZ.x = e.touches[0].clientX - drag.x; VZ.y = e.touches[0].clientY - drag.y; visorAplicar(); } }, {passive:false});
  box.addEventListener('touchend', e => { if (drag && drag.t === 2 && e.changedTouches[0] && VZ.urls.length > 1) { const dx = e.changedTouches[0].clientX - drag.sx; if (Math.abs(dx) > 60) visorIr(dx < 0 ? 1 : -1); } if (e.touches.length < 2) pinch = null; if (!e.touches.length) drag = null; });
  box.addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) { e.stopPropagation(); const a = b.dataset.z; if (a === 'mas') visorZoom(1.5); else if (a === 'menos') visorZoom(1 / 1.5); else if (a === 'fit') { VZ.z = 1; visorAplicar(); } else if (a === 'sig') visorIr(1); else if (a === 'ant') visorIr(-1); else if (a === 'cerrar') visorCerrar(); return; }
    if (e.target === box && VZ.z === 1) visorCerrar(); });
  document.addEventListener('keydown', e => { if (!box.classList.contains('on')) return; if (e.key === 'Escape') visorCerrar(); else if (e.key === 'ArrowRight') visorIr(1); else if (e.key === 'ArrowLeft') visorIr(-1); else if (e.key === '+' || e.key === '=') visorZoom(1.5); else if (e.key === '-') visorZoom(1 / 1.5); });
})();

/* ---------- ORDEN DE TRABAJO (abrir órdenes en la app: datos generales, mano de obra, personal asignado) ---------- */
const otTit = c => ((OT_COD[c] || ['Otro'])[0]).toUpperCase();
// al cambiar el código: si la descripción está vacía o solo tiene el título, se cambia el título
const otCambiaTit = l => { const ls = String(l.descripcion || '').split(/\r?\n/); if (!String(l.descripcion || '').trim() || esTit(ls[0])) { ls[0] = otTit(l.codigo); l.descripcion = ls.length > 1 ? ls.join('\n') : ls[0] + '\n'; } };
const OT_COD = {'01':['Planchado','var(--c01)'], '02':['Pintura','var(--c02)'], '03':['Terceros','#785c34'], '04':['Mecánica','#4a6a8a'], '05':['Repuestos','var(--mute)']};
const OT_TIPOS = ['PLANCHADO Y PINTURA','PLANCHADO','PINTURA','MECANICA','PLANCHADO, PINTURA Y MECANICA','REPUESTOS','TERCEROS'];
const IGV = 0.18;
// cliente por defecto de toda orden de trabajo (Gildemeister): se pone cuando el campo está vacío
const OT_CLIENTE = {doc:'20503258901', nombre:'MAQUINARIA NACIONAL S.A.', tel:'016127777', dir:'AV. CRISTOBAL DE PERALTA NORTE 968'};
const otNum = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
const otLinea = l => { const f = 1 - otNum(l.dscto) / 100, calc = otNum(l.cantidad) * otNum(l.precio) * f, ct = otNum(l.costo_total), sub = ct > 0 && Math.abs(ct - calc) <= Math.max(0.005, otNum(l.precio) * f * 0.00005) ? ct : calc; return {sub, igv:sub * IGV, tot:sub * (1 + IGV), dsc:otNum(l.cantidad) * otNum(l.precio) * otNum(l.dscto) / 100}; };
const s2 = v => (Math.round(v * 100) / 100).toLocaleString('es-PE', {minimumFractionDigits:2, maximumFractionDigits:2});
const dtLocal = v => { if (!v) return ''; const d = new Date(v); if (isNaN(d)) return String(v).slice(0, 16); const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); };
async function otCorrelativo() {
  const r = await soft(q(sb.from('ot_correlativo').select('*')));
  S.otCorr = r; const c = r.find(x => x.serie === 'CHORRILLOS') || r[0]; S.otSig = c ? String(c.siguiente) : '';
  otCfgPanel();
}
function otCfgPanel() {
  const el = $('#otCfgBox'); if (!el) return;
  const c = (S.otCorr || []).find(x => x.serie === 'CHORRILLOS') || (S.otCorr || [])[0];
  if (!S.otCfgOpen) { el.innerHTML = S.otSig ? '' : (can('cfg') ? '<div class="card motivo otaviso">Aún no está configurado el número de orden: toca <b>⚙ N° de orden</b> para elegir con qué número empezar.</div>' : '<div class="card motivo otaviso">Aún no está configurado el número de orden. Pídele a Candy o al jefe que lo configure.</div>'); return; }
  el.innerHTML = '<form class="card otcfg" id="fOtCorr"><h3>Número de orden automático</h3>' +
    '<p class="motivo">Cada orden nueva toma el siguiente número al guardarse. Si un número ya existe en la app, lo salta.</p><div class="f2">' +
    '<label>Serie<input name="serie" value="' + esc(c ? c.serie : 'CHORRILLOS') + '" list="lOtSerie2"></label>' +
    '<label>Siguiente número<input name="siguiente" type="number" min="1" step="1" required value="' + esc(c ? c.siguiente : '') + '" placeholder="Ej. 21419"></label>' +
    '<div class="otcierre fx"><button class="btn p">Guardar</button><button class="btn" type="button" id="otCfgX">Cerrar</button></div></div>' +
    (c ? '<p class="motivo">La próxima orden será la <b>' + esc(c.siguiente) + '</b>.</p>' : '') + '<datalist id="lOtSerie2"><option value="CHORRILLOS"></datalist></form>';
}
async function guardarCorrelativo(f) {
  const serie = (f.serie.value || 'CHORRILLOS').trim().toUpperCase(), n = parseInt(f.siguiente.value, 10);
  if (!(n > 0)) return toast('Pon un número válido.');
  try { await q(sb.rpc('ot_config_correlativo', {p_serie:serie, p_siguiente:n})); S.otCfgOpen = false; await otCorrelativo(); toast('Listo: la próxima orden será la ' + n + '.'); if (S.ot) otEditor(); }
  catch (e) { toast('No se pudo guardar: ' + (e.message || e)); }
}
async function otView() {
  if (!can('erp')) return;
  $('#otCfgBtn').classList.toggle('hide', !can('cfg'));
  otCorrelativo();
  if (S.ot) return otEditor();
  if (S.otModo === 'cierre') { S.cqKey = null; return cierreView(); }
  $('#otSub').textContent = 'Abre la orden aquí: aparece sola en Carros en taller y a cada trabajador le sale en Mis trabajos.';
  $('#otBox').innerHTML = '<div class="card motivo">Cargando órdenes…</div>';
  S.otCargando = true; const L = await soft(q(sb.from('ot_ordenes').select('orden_id,serie,fecha,tipo,marca,recepcionista,estado,cliente_nombre,creado_por,created_at,updated_at').order('updated_at', {ascending:false}).limit(200)));
  S.otLista = L; S.otCargando = false; otLista();
}
const OT_FIL = [['todas','Todas'], ['hoy','Hoy'], ['semana','Esta semana'], ['abiertas','Abiertas'], ['cerradas','Cerradas'], ['mias','Mías']];
function otLista() {
  const qv = $('#otQ') ? $('#otQ').value : '', qn = norm(qv), hoy = hoyS(), fil = S.otFil || 'todas';
  const lunes = (() => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
  const yo = norm(String(S.persona || S.myName || '').split(/\s/)[0]);
  const pasa = {todas:() => true, hoy:r => r.fecha === hoy, semana:r => (r.fecha || '') >= lunes, abiertas:r => r.estado !== 'CERRADA', cerradas:r => r.estado === 'CERRADA',
    mias:r => r.creado_por === S.me || (yo && norm(r.recepcionista).startsWith(yo))};
  const enApp = new Set((S.otLista || []).map(r => r.orden_id));
  const base = (S.otLista || []).map(r => Object.assign({}, r, {o:S.ord.get(r.orden_id) || {placa:String(r.orden_id).split('-')[0].replace(/^([A-Z0-9]{3})([A-Z0-9]{3})$/, '$1-$2'), ot:/-\d+$/.test(r.orden_id) ? r.orden_id.split('-').pop() : '', marca:r.marca}}))
    .filter(r => !qn || norm(r.o.placa).includes(qn) || norm(r.o.ot).includes(qn) || norm(r.cliente_nombre).includes(qn))
    .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const L = base.filter(pasa[fil] || pasa.todas);
  // órdenes del taller todavía no abiertas aquí: solo al buscar
  const X = qn.length >= 3 ? [...S.ord.values()].filter(o => !enApp.has(o._id) && (norm(o.placa).includes(qn) || norm(o.ot).includes(qn)))
    .sort((a, b) => (norm(b.ot) === qn) - (norm(a.ot) === qn) || String(b.fIngreso || '').localeCompare(String(a.fIngreso || ''))).slice(0, 30) : [];
  let h = '<div class="filters"><input type="search" id="otQ" placeholder="Buscar placa, N° de orden o cliente" value="' + esc(qv) + '"></div>';
  if ((S.otLista || []).length) h += '<div class="otfil" role="group" aria-label="Filtrar órdenes">' + OT_FIL.map(([k, t]) => { const n = base.filter(pasa[k]).length;
    return '<button type="button" class="chipal' + (fil === k ? ' on' : '') + (n ? '' : ' zero') + '" data-otfil="' + k + '" aria-pressed="' + (fil === k) + '">' + t + ' <b>' + n + '</b></button>'; }).join('') + '</div>';
  if (L.length) h += '<div class="otrows">' + L.map(r => { const o = r.o, cer = r.estado === 'CERRADA';
    return '<button type="button" class="otr" data-otabrir="' + esc(r.orden_id) + '" style="--k:' + (cer ? 'var(--mute)' : 'var(--cel)') + '">' +
      '<b class="pl">' + esc(o.placa || r.orden_id) + '</b><span class="n">' + (o.ot ? 'OT ' + esc(o.ot) : '<i>sin N°</i>') + '</span>' +
      '<span class="m">' + esc([o.marca || r.marca, o.modelo].filter(Boolean).join(' ') || '—') + '</span><span class="rc">' + esc(r.recepcionista || '—') + '</span>' +
      '<span class="f">' + esc(fmt(r.fecha) || '') + '</span><span class="pill" style="background:' + (cer ? 'var(--mute)' : 'var(--verde)') + '">' + esc(r.estado || 'ABIERTA') + '</span></button>'; }).join('') + '</div>';
  else if ((S.otLista || []).length && !X.length) h += '<div class="card motivo" style="text-align:center">' + (qn ? 'Ninguna orden de la app coincide con «' + esc(qv) + '».' : 'No hay órdenes en este filtro.') + '</div>';
  if (X.length) h += '<h3 class="otsep">Órdenes del taller</h3><p class="motivo">Tócala para abrirla aquí con sus datos y su mano de obra.</p><div class="otlist">' +
      X.map(o => '<button type="button" class="otc" data-otabrir="' + esc(o._id) + '" style="--k:var(--para)"><div class="r"><b class="pl">' + esc(o.placa || o._id) + '</b><span class="pill" style="background:var(--para)">DEL TALLER</span></div>' +
        '<div>' + (o.ot ? 'OT ' + esc(o.ot) : '<i>OT por asignar</i>') + ' · ' + esc([o.marca, o.modelo, o.color].filter(Boolean).join(' ')) + '</div>' +
        '<div class="mu">' + esc([o.etapa, o.estado].filter(Boolean).join(' · ')) + (o.fIngreso ? ' · ingresó ' + esc(fmt(o.fIngreso)) : '') + '</div></button>').join('') + '</div>';
  if (!(S.otLista || []).length && !X.length) h += '<div class="card motivo" style="text-align:center">' + (qn ? (qn.length < 3 ? 'Escribe al menos 3 letras o números.' : 'No se encontró ninguna orden con «' + esc(qv) + '».')
      : 'Todavía no hay órdenes abiertas en la app. Toca «+ Nueva orden» o busca una placa o N° de orden del taller.') + '</div>';
  $('#otBox').innerHTML = h;
  const i = $('#otQ'); i.oninput = () => { const p = i.selectionStart; otLista(); const j = $('#otQ'); j.focus(); j.setSelectionRange(p, p); };
}
async function otAbrir(id) {
  const o = id ? S.ord.get(id) || {} : {};
  let cab = null, lin = [];
  if (id) { const r = await soft(q(sb.from('ot_ordenes').select('*').eq('orden_id', id))); cab = r[0] || null;
    if (cab) lin = await soft(q(sb.from('ot_mano_obra').select('*').eq('orden_id', id).order('item'))); }
  if (!S.tarifas || !S.tarifas.length) S.tarifas = await soft(q(sb.from('tarifas').select('*')));
  const hoy = hoyS();
  S.ot = {id:id || null, tab:'gen', dirty:false, vehPlaca:norm(o.placa || ''), gen:{
    serie:cab?.serie || 'CHORRILLOS', ot:o.otProvisional ? '' : (o.ot || ''), fecha:cab?.fecha || o.fIngreso || hoy, tipo:cab?.tipo || 'PLANCHADO Y PINTURA', pc:o.pc || '',
    placa:o.placa || '', marca:cab?.marca || o.marca || '', modelo:o.modelo || '', color:o.color || '', vin:cab?.vin || '', motor:cab?.motor || '',
    anio_fab:cab?.anio_mod ?? cab?.anio_fab ?? '', anio_mod:cab?.anio_mod ?? cab?.anio_fab ?? '', km:cab ? (cab.km ?? '') : 5000, horometro:cab?.horometro ?? '',
    cliente_doc:cab?.cliente_doc || OT_CLIENTE.doc, cliente_nombre:cab?.cliente_nombre || OT_CLIENTE.nombre, telefono:cab?.telefono || OT_CLIENTE.tel,  // en toda orden, si está vacío celular:cab?.celular || '', email:cab?.email || '', contacto:cab?.contacto || '',
    recepcionista:cab?.recepcionista || o.asesorLenoir || (catL('ASESOR LENOIR').find(n => norm(n).startsWith(norm(String(S.persona || S.myName).split(/\s/)[0]))) || ''),
    f_ingreso:o.fIngreso || (o.llegadaTs ? dOf(o.llegadaTs) : ''),  // vacío = el carro todavía no llega (no sale en Carros en taller ni en la Ronda)
    asesor_gm:o.asesorAgp || '', sede:o.sede || '', f_est_entrega:cab?.f_est_entrega ? dtLocal(cab.f_est_entrega) : (o.fGilde ? o.fGilde + 'T12:00' : ''),
    tipo_trabajo:esPieza(o) ? 'PIEZA SUELTA' : 'UNIDAD', t_cambio:cab?.t_cambio ?? '', f_salida:cab?.f_salida || '', seguro:cab?.seguro || o.cia || '', siniestro:cab?.siniestro || '', poliza:cab?.poliza || '',
    mon_franq:cab?.mon_franq || '', franquicia:cab?.franquicia ?? '', descuento:cab?.descuento ?? 0, observaciones:cab?.observaciones || o.obs || '', f_cierre:cab?.f_cierre || '', estado:cab?.estado || 'ABIERTA'},
    lin:lin.map(l => ({codigo:l.codigo, descripcion:l.descripcion || '', moneda:l.moneda || 'S', costo_total:l.costo_total ?? 0, cantidad:l.cantidad ?? 0, precio:l.precio ?? 0, dscto:l.dscto ?? 0,
      trabajador:l.trabajador || '', costo_hora:l.costo_hora ?? '', horas:l.horas ?? 0, minutos:l.minutos ?? 0, pago:l.pago ?? ''}))};
  const T = S.ot;  // esta apertura; si se abre otra orden (o la misma otra vez) mientras carga, no se mezclan las líneas
  if ((!cab || !lin.length) && id) { // orden que vino del Excel/ERP (o solo marcada como cerrada, sin líneas): mano de obra desde el detalle del ERP (o, si no hay, su planchador y pintor)
    const E = o.ot ? (await soft(q(sb.rpc('erp_detalle_de', {p_placas:[norm(o.placa)], p_ots:[String(o.ot)]})))).filter(e => String(e.ot) === String(o.ot)).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)) || a.seq - b.seq) : [];
    if (S.ot !== T) return;
    T.lin = [];
    if (E.length) E.forEach(e => T.lin.push(otNueva(e.codigo, {descripcion:e.descripcion || '', cantidad:e.cantidad ?? (e.codigo === '03' || e.codigo === '05' ? 1 : 0),
      trabajador:e.codigo === '01' ? o.planchador || '' : e.codigo === '02' ? o.pintor || '' : ''})));
    else {
      if (o.horas || o.planchador) T.lin.push(otNueva('01', {cantidad:o.horas || 0, trabajador:o.planchador || ''}));
      if (o.panos || o.pintor) T.lin.push(otNueva('02', {cantidad:o.panos || 0, trabajador:o.pintor || ''}));
    }
    // lo que se paga sale de las horas y paños que el trabajador ya tiene (no de lo que se cobra en el ERP)
    { let p1 = true, p2 = true; T.lin.forEach(l => { if (l.codigo === '01') { l.pago = p1 ? (+o.horas || 0) : 0; p1 = false; } else if (l.codigo === '02') { l.pago = p2 ? (+o.panos || 0) : 0; p2 = false; } }); }
  }
  if (S.ot !== T) return;
  if (S.view !== 'ot') location.hash = '#ot'; else otEditor();
  otRellenarGuardado();
}
// costo x hora por defecto que se paga al trabajador (tarifas de administración, sin IGV); se puede cambiar en cada orden
// HYUNDAI y demás: planchado 15 / pintura 80.51 · LA MOLINA (Land Rover, Volvo): 16.95 / 84.75
const OT_COSTO = {'HYUNDAI':{'01':15, '02':80.51}, 'LA MOLINA':{'01':16.95, '02':84.75}};
const otGrupo = sede => { const s = String(sede || '').toUpperCase().trim(); const g = (S.sedeGrupo || []).find(x => String(x.sede).toUpperCase() === s); return g ? g.grupo : (s.includes('MOLINA') ? 'LA MOLINA' : 'HYUNDAI'); };
function otTarifa(cod, sede) {
  const gr = otGrupo(sede !== undefined ? sede : (S.ot && S.ot.gen ? S.ot.gen.sede : '')), tipo = cod === '01' ? 'PLANCHADO' : cod === '02' ? 'PINTURA' : '';
  const t = tipo && (S.tarifas || []).filter(x => x.grupo === gr && x.tipo === tipo).sort((a, b) => String(b.vigente_desde).localeCompare(String(a.vigente_desde)))[0];
  return t ? +t.base : ((OT_COSTO[gr] || OT_COSTO.HYUNDAI)[cod] ?? '');
}
const otEsTarifa = v => Object.values(OT_COSTO).some(x => Object.values(x).includes(+v)) || +v === 12.51;  // el 12.51 era el valor por defecto equivocado
const otNueva = (cod, extra) => Object.assign({codigo:cod || '01', descripcion:otTit(cod || '01') + '\n', moneda:'S', costo_total:0, cantidad:cod === '03' || cod === '05' ? 1 : 0, precio:0, dscto:0, trabajador:'', pago:'', costo_hora:otTarifa(cod || '01'), horas:0, minutos:0}, extra || {});
// entrega sugerida para la orden abierta (todas las OT abiertas del carro, más esta)
function otSugHTML() {
  const T = S.ot; if (!T) return ''; if (!S.estTab) { estCargar().then(() => { if (S.ot === T && T.tab === 'gen' && $('#otGen')) { otLeerGen(); otEditor(); } }); return ''; }
  // con lo que se PAGA a los trabajadores (Personal asignado), no con lo que se cobra: es el trabajo real del taller
  const h = T.lin.filter(l => l.codigo === '01').reduce((a, l) => a + otPago(l), 0), p = T.lin.filter(l => l.codigo === '02').reduce((a, l) => a + otPago(l), 0);
  const pn = norm(T.gen.placa), otras = [...S.ord.values()].filter(o => norm(o.placa) === pn && o._id !== T.id && !CERR.includes(o.estado));
  const yo = Object.assign({}, S.ord.get(T.id) || {}, {horas:h, panos:p, fIngreso:(S.ord.get(T.id) || {}).fIngreso || T.gen.fecha || hoyS(), fGilde:(T.gen.f_est_entrega || '').slice(0, 10)});
  const e = estEntrega([yo, ...otras]); if (!e) return '<div class="motivo otsug">Pon en Personal asignado las horas (01) y paños (02) que se pagan para sugerir la fecha de entrega.</div>';
  // de dónde salen las horas y paños: esta orden y, si el carro tiene otras OT abiertas, también esas (el carro sale cuando termina todo)
  const hp = (hh, pp) => [+hh ? nfmt(hh) + ' h' : '', +pp ? nfmt(pp) + (+pp === 1 ? ' paño' : ' paños') : ''].filter(Boolean).join(' y ') || 'sin horas ni paños';
  const det = 'Esta orden (lo que se paga): ' + hp(h, p) + (otras.length ? ' · otras OT abiertas del carro: ' + otras.map(o => (o.ot ? 'OT ' + esc(o.ot) : 'sin OT') + ' (' + hp(o.horas, o.panos) + ')').join(', ') : '');
  return '<div class="motivo otsug"' + (e.tarde ? ' style="color:var(--rojo)"' : '') + '><span>Entrega sugerida: <b>' + fmt(e.f) + '</b> — los carros con ese trabajo suelen tardar ' + e.dias + ' días' + (e.re ? ' (recalculada desde hoy según su etapa)' : '') + (e.tarde ? '. <b>La F. Gilde es más corta de lo que suele tardar.</b>' : '.') +
    '<br><small>' + det + '.</small></span> <button type="button" class="btn s" data-otsug="' + e.f + '">Usar esta fecha</button></div>';
}
function otEditor() {
  const T = S.ot, g = T.gen, ro = g.estado === 'CERRADA';
  $('#otSub').textContent = T.id ? 'Editando la orden. Los cambios se guardan al tocar «Guardar».' : 'Orden nueva. Llena los datos y toca «Guardar».';
  const F = (lbl, name, type, extra, w) => '<label' + (w ? ' class="w"' : '') + '>' + lbl + (type === 'textarea' ? '<textarea name="' + name + '" rows="3"' + (ro ? ' disabled' : '') + '>' + esc(g[name] ?? '') + '</textarea>'
    : type === 'select' ? '<select name="' + name + '"' + (ro ? ' disabled' : '') + '>' + extra + '</select>'
    : '<input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(g[name] ?? '') + '"' + (extra || '') + (ro ? ' disabled' : '') + '>') + '</label>';
  const dl = (id, arr) => '<datalist id="' + id + '">' + [...new Set(arr)].filter(Boolean).sort().map(v => '<option value="' + esc(v) + '">').join('') + '</datalist>';
  const tit = [g.marca, g.modelo, g.color].filter(Boolean).join(' ');
  let h = '<div class="othead"><div class="otid"><b class="pl">' + esc(g.placa || 'PLACA') + '</b><span class="rec">' + esc(g.recepcionista || '') + '</span><span class="veh">' + esc(tit) + '</span></div>' +
    '<div class="fx"><button class="btn" type="button" id="otVolver">← Órdenes</button>' + (T.id ? '<button class="btn" type="button" id="otPrint" title="Hoja para el taller, sin montos">🖨 Imprimir</button>' : '') + (ro ? '' : '<button class="btn p" type="button" id="otGuardar">Guardar</button>') + '</div></div>' +
    '<div class="otnum"><span>Serie <b>' + esc(g.serie || '—') + '</b></span><span>N° orden <b>' + esc(g.ot || (S.otSig ? 'se genera al guardar (' + S.otSig + ')' : 'por asignar')) + '</b></span><span>Fecha <b>' + esc(fmt(g.fecha) || '—') + '</b></span><span>Tipo <b>' + esc(g.tipo || '—') + '</b></span>' +
    '<span class="pill" style="background:' + (ro ? 'var(--mute)' : 'var(--verde)') + '">' + esc(g.estado) + '</span>' +
    '<div class="othd"><label class="othpc"><span>N° PC / Proforma</span><input name="pc" value="' + esc(g.pc || '') + '" autocomplete="off"' + (ro ? ' disabled' : '') + '></label>' + otPiezaHTML(g, ro) + '</div></div>' +
    '<div class="segm vtab" role="tablist" aria-label="Partes de la orden">' + [['gen','Datos generales'], ['mo','Mano de obra'], ['per','Personal asignado']].map(([k, t]) =>
      '<button type="button" role="tab" data-ottab="' + k + '" aria-selected="' + (T.tab === k) + '"' + (T.tab === k ? ' class="on"' : '') + '>' + t + (k === 'mo' && T.lin.length ? ' <b>' + T.lin.length + '</b>' : '') + '</button>').join('') + '</div>';
  if (T.tab === 'gen') {
    const sn = T.sunarp;
    if (sn) h += '<div class="card otsun' + (sn.robo ? ' robo' : '') + '"><b>SUNARP</b>' + (sn.robo ? '<span class="rb">⚠ ALERTA DE ROBO: ' + esc(sn.robo) + '</span>' : '') +
      '<span>Estado <b>' + esc(sn.estado || '—') + '</b></span>' + (sn.anterior ? '<span>Placa anterior <b>' + esc(sn.anterior) + '</b></span>' : '') +
      (sn.anot && sn.anot !== 'NINGUNA' ? '<span>Anotaciones <b>' + esc(sn.anot) + '</b></span>' : '') + (sn.sede ? '<span>Sede registral <b>' + esc(sn.sede) + '</b></span>' : '') +
      '<span class="mu">' + (sn.cache ? 'Consulta guardada' : 'Consultado') + (sn.fecha ? ' ' + esc(sn.fecha) : '') + '</span></div>';
    h += '<form class="otgen" id="otGen" autocomplete="off">' +
      '<div class="card"><h3>Orden</h3><div class="f2">' + F('Serie', 'serie', 'text', ' list="lOtSerie"') + '<label>N° orden de trabajo<input name="ot" value="' + esc(g.ot || '') + '" readonly class="ro" placeholder="Se genera al guardar' + (S.otSig ? ' (' + esc(S.otSig) + ')' : '') + '"></label>' + F('Fecha', 'fecha', 'date') +
        F('Tipo', 'tipo', 'select', opts(OT_TIPOS, g.tipo)) + '</div></div>' +
      '<div class="card"><h3>Vehículo</h3><div class="f2"><label>Placa<span class="inb"><input name="placa" value="' + esc(g.placa) + '" placeholder="ABC-123" style="text-transform:uppercase"' + (ro ? ' disabled' : '') + '>' + (ro ? '' : '<button class="btn s" type="button" id="otBusca" title="Busca en el registro de autos y, si no está, en SUNARP">' + otBtnTxt() + '</button>') + '</span></label>' +
        F('Marca', 'marca', 'text', ' list="lOtMarca"') + F('Modelo', 'modelo', 'text', ' list="lOtModelo"') + F('Color', 'color', 'text') + F('Serie (VIN)', 'vin', 'text') + F('N° motor', 'motor', 'text') +
        F('Año fabricación', 'anio_fab', 'number') + F('Año modelo', 'anio_mod', 'number') + F('Kilometraje', 'km', 'number') + F('Horómetro', 'horometro', 'number', ' step="0.01"') + '</div></div>' +
      '<div class="card"><h3>Cliente</h3><div class="f2">' + F('RUC / DNI', 'cliente_doc', 'text', ' inputmode="numeric"') + F('Razón social / nombre', 'cliente_nombre', 'text', '', 1) + F('Teléfono', 'telefono', 'tel') + F('Celular', 'celular', 'tel') +
        F('Email', 'email', 'email') + F('Contacto', 'contacto', 'text') + '</div></div>' +
      '<div class="card"><h3>Recepción y entrega</h3>' + otIngHTML(g) + '<div class="f2">' + F('Recepcionista', 'recepcionista', 'select', opts(catL('ASESOR LENOIR'), g.recepcionista, '—')) + F('Asesor Gildemeister', 'asesor_gm', 'text', ' list="lOtAse"') +
        F('Sede', 'sede', 'select', opts(catL('SEDE'), g.sede, '—')) + F('F. y hora est. de entrega (F. GILDE)', 'f_est_entrega', 'datetime-local') + otSugHTML() + F('F. salida', 'f_salida', 'date') + F('Tipo de cambio', 't_cambio', 'number', ' step="0.0001"') + '</div></div>' +
      '<div class="card"><h3>Seguro</h3><div class="f2">' + F('Seguro', 'seguro', 'select', opts(catL('CIA SEGURO'), g.seguro, '—')) + F('N° siniestro', 'siniestro', 'text') + F('N° póliza', 'poliza', 'text') +
        F('Moneda franquicia', 'mon_franq', 'select', opts(['SOLES','DOLARES'], g.mon_franq, '—')) + F('Franquicia', 'franquicia', 'number', ' step="0.01"') + '</div></div>' +
      '<div class="card"><h3>Observaciones y cierre</h3><div class="f2">' + F('Observaciones', 'observaciones', 'textarea', '', 1) + F('% descuento para toda la orden', 'descuento', 'number', ' step="0.01" min="0" max="100"') + F('F. cierre', 'f_cierre', 'date') +
        '<div class="otcierre">' + (T.id ? (ro ? '<button class="btn" type="button" id="otEstado" data-e="ABIERTA">Abrir orden</button>' : '<button class="btn" type="button" id="otEstado" data-e="CERRADA">Cerrar orden</button>') : '') + '</div></div></div>' +
      dl('lOtSerie', ['CHORRILLOS']) + dl('lOtMarca', ['HYUNDAI','GEELY','VOLVO','MAHINDRA','JAC','BAIC','MITSUBISHI', ...uniqOrd('marca')]) + dl('lOtModelo', catL('MODELO')) + dl('lOtAse', asesoresGilde()) + '</form>';
  } else if (T.tab === 'mo') {
    // líneas con costo total y precio pero sin cantidad (vienen así del ERP): la cantidad se calcula sola
    if (!ro) T.lin.forEach(l => { const f = 1 - otNum(l.dscto) / 100; if (!otNum(l.cantidad) && otNum(l.costo_total) > 0 && otNum(l.precio) > 0 && f > 0) { l.cantidad = Math.round(otNum(l.costo_total) / (otNum(l.precio) * f) * 10000) / 10000; T.dirty = true; } });
    let sub = 0, igv = 0, dsc = 0;
    h += '<div class="otlin">' + (T.lin.length ? T.lin.map((l, i) => { const c = otLinea(l), k = OT_COD[l.codigo] || ['Otro', 'var(--mute)']; sub += c.sub; igv += c.igv; dsc += c.dsc;
      return '<div class="otl" style="--k:' + k[1] + '" data-i="' + i + '"><div class="r"><span class="it">' + (i + 1) + '</span><select data-f="codigo" aria-label="Código"' + (ro ? ' disabled' : '') + '>' + Object.entries(OT_COD).map(([cv, [n]]) => '<option value="' + cv + '"' + (cv === l.codigo ? ' selected' : '') + '>' + cv + ' · ' + n + '</option>').join('') + '</select>' +
        (ro ? '' : '<button type="button" class="btn s otdel" aria-label="Eliminar línea ' + (i + 1) + '">Eliminar</button>') + '</div>' +
        '<label class="w">Descripción<textarea data-f="descripcion" rows="3" placeholder="Ej. PLANCHADO DM FUNDA DELT + ACC Y CUADRAR…"' + (ro ? ' disabled' : '') + '>' + esc(l.descripcion) + '</textarea></label>' +
        '<div class="f3"><label>Moneda<select data-f="moneda"' + (ro ? ' disabled' : '') + '>' + opts(['S','D'], l.moneda) + '</select></label>' +
        '<label>' + (l.codigo === '01' ? 'Horas que se cobran' : l.codigo === '02' ? 'Paños que se cobran' : 'Cantidad') + '<input data-f="cantidad" type="number" step="any" value="' + esc(l.cantidad) + '"' + (ro ? ' disabled' : '') + '>' + (['01','02','04'].includes(l.codigo) && l.pago !== '' && l.pago != null ? '<small class="otpgn"' + (otNum(l.pago) === otNum(l.cantidad) ? ' hidden' : '') + '>Al trabajador se le paga ' + n4(otPago(l)) + (l.codigo === '02' ? ' paños' : ' h') + ' (se cambia en Personal)</small>' : '') + '</label>' +
        '<label>Precio unit. (sin IGV)<input data-f="precio" type="number" step="0.01" value="' + esc(l.precio) + '"' + (ro ? ' disabled' : '') + '></label>' +
        '<label>% Dscto.<input data-f="dscto" type="number" step="any" value="' + esc(l.dscto) + '"' + (ro ? ' disabled' : '') + '></label>' +
        '<label>Costo total<input data-f="costo_total" type="number" step="0.01" value="' + esc(l.costo_total) + '"' + (ro ? ' disabled' : '') + '></label></div>' +
        '<div class="otsum"><span>Precio con IGV <b>' + s2(otNum(l.precio) * (1 + IGV)) + '</b></span><span>Subtotal <b>' + s2(c.sub) + '</b></span><span>IGV <b>' + s2(c.igv) + '</b></span><span class="tt">Total <b>S/ ' + s2(c.tot) + '</b></span></div></div>'; }).join('')
      : '<div class="card motivo" style="text-align:center">Sin mano de obra todavía.</div>') + '</div>';
    if (!ro) h += '<div class="otadd">' + Object.entries(OT_COD).map(([cv, [n, col]]) => '<button type="button" class="chipal" data-otadd="' + cv + '"><i style="background:' + col + '"></i>+ ' + n + '</button>').join('') + '</div>';
    h += '<div class="card ottot">' + otTotMO() + '</div>';
  } else {
    if (!ro) T.lin.forEach(l => { if (['01','02'].includes(l.codigo) && (!otNum(l.costo_hora) || (otEsTarifa(l.costo_hora) && +l.costo_hora !== otTarifa(l.codigo)))) l.costo_hora = otTarifa(l.codigo); });  // costo por defecto si está vacío o quedó con la tarifa de otra sede
    const per = T.lin.map((l, i) => ({l, i})).filter(x => ['01','02','04'].includes(x.l.codigo) && (x.l.descripcion || x.l.cantidad));  // como el ERP: personal solo en planchado, pintura y mecánica
    h += per.length ? '<div class="otlin">' + per.map(({l, i}) => { const k = OT_COD[l.codigo] || ['Otro', 'var(--mute)'], lista = l.codigo === '01' ? 'lOtPl' : l.codigo === '02' ? 'lOtPt' : 'lOtTodos';
      const tc = otNum(l.costo_hora) * otPago(l), un = l.codigo === '01' ? 'h' : l.codigo === '02' ? 'paños' : 'h', difiere = l.pago !== '' && l.pago != null && otNum(l.pago) !== otNum(l.cantidad);
      return '<div class="otl" style="--k:' + k[1] + '" data-i="' + i + '"><div class="r"><span class="it">' + (i + 1) + '</span><b>' + l.codigo + ' · ' + k[0] + '</b><span class="mu">se cobra ' + n4(otNum(l.cantidad)) + ' ' + un + (difiere ? ' · <b class="otpg">se paga ' + nfmt(otPago(l)) + ' ' + un + '</b>' : '') + '</span></div>' +
        '<div class="f3"><label class="w2">Trabajador<input data-f="trabajador" list="' + lista + '" value="' + esc(l.trabajador) + '" placeholder="Nombre"' + (ro ? ' disabled' : '') + '></label>' +
        '<label>' + (l.codigo === '02' ? 'Paños' : 'Horas') + ' que se pagan<input data-f="pago" type="number" step="any" min="0" value="' + esc(l.pago ?? '') + '" placeholder="' + esc(n4(otNum(l.cantidad))) + '"' + (ro ? ' disabled' : '') + '></label>' +
        '<label>Costo x hora<input data-f="costo_hora" type="number" step="0.01" value="' + esc(l.costo_hora) + '"' + (ro ? ' disabled' : '') + '></label>' +
        '<label>Horas<input data-f="horas" type="number" min="0" value="' + esc(l.horas) + '"' + (ro ? ' disabled' : '') + '></label>' +
        '<label>Minutos<input data-f="minutos" type="number" min="0" max="59" value="' + esc(l.minutos) + '"' + (ro ? ' disabled' : '') + '></label></div>' +
        '<div class="otsum"><span class="tt">Total costo <b>S/ ' + s2(tc) + '</b></span></div></div>'; }).join('') + '</div>' +
      '<div class="card ottot">' + otTotPer() + '</div>'
      : '<div class="card motivo" style="text-align:center">Primero agrega la mano de obra; aquí asignas quién hace cada trabajo.</div>';
    h += dl('lOtPl', [...catL('PLANCHADOR'), ...uniqOrd('planchador')]) + dl('lOtPt', [...catL('PINTOR'), ...uniqOrd('pintor')]) + dl('lOtTodos', [...catL('PLANCHADOR'), ...catL('PINTOR')]) +
      '<p class="motivo">El planchador de las líneas 01 y el pintor de las 02 pasan solos a la ficha del carro y a «Mis trabajos» con sus horas y paños.</p>';
  }
  $('#otBox').innerHTML = h;
}
function otTotMO() {
  const dg = otNum(S.ot.gen.descuento), t = preTot(S.ot.lin, dg), sub = t.sub, dsc = t.dsc, subD = t.vv, igvD = t.igv;
  return '<div><span>Descuento de líneas</span><b>' + s2(dsc) + '</b></div><div><span>Subtotal</span><b>' + s2(sub) + '</b></div>' + (dg ? '<div><span>Descuento de la orden ' + dg + '%</span><b>− ' + s2(sub - subD) + '</b></div>' : '') +
    '<div><span>IGV 18%</span><b>' + s2(igvD) + '</b></div><div class="tt"><span>Total</span><b>S/ ' + s2(subD + igvD) + '</b></div>';
}
// lo que se paga al trabajador (puede ser distinto de lo que se cobra); si está vacío, es igual a la cantidad
const otPago = l => (l.pago === '' || l.pago == null) ? otNum(l.cantidad) : otNum(l.pago);
const otTotPer = () => '<div class="tt"><span>Costo total del personal</span><b>S/ ' + s2(S.ot.lin.filter(l => ['01','02','04'].includes(l.codigo)).reduce((s, l) => s + otNum(l.costo_hora) * otPago(l), 0)) + '</b></div>';
function otHead() { // actualiza la cabecera sin redibujar el formulario
  const g = S.ot.gen, hd = $('.othead'); if (!hd) return;
  hd.querySelector('.pl').textContent = g.placa || 'PLACA'; hd.querySelector('.rec').textContent = g.recepcionista || ''; hd.querySelector('.veh').textContent = [g.marca, g.modelo, g.color].filter(Boolean).join(' ');
  const n = $('.otnum'); if (n) { const b = n.querySelectorAll('b'); b[0].textContent = g.serie || '—'; b[1].textContent = g.ot || 'por asignar'; b[2].textContent = fmt(g.fecha) || '—'; b[3].textContent = g.tipo || '—'; }
}
const uniqOrd = k => { const s = new Set(); S.ord.forEach(o => { if (o[k]) s.add(String(o[k]).trim()); }); return [...s]; };
// fecha en que el carro llegó al taller: abrir la orden NO es que el carro llegó (se abre antes por los repuestos)
// ¿qué entra al taller? el vehículo o solo piezas sueltas
function otPiezaHTML(g, ro) { const v0 = g.tipo_trabajo === 'PIEZA SUELTA' ? 'PIEZA SUELTA' : 'UNIDAD';
  return '<div class="otpz' + (v0 !== 'UNIDAD' ? ' on' : '') + '" role="radiogroup" aria-label="¿Qué entra al taller?"><span>¿Qué entra al taller?</span><div class="seg2">' +
    [['UNIDAD', 'Vehículo'], ['PIEZA SUELTA', 'Piezas sueltas']].map(([v, t]) => '<label class="' + (v === v0 ? 'on' : '') + '"><input type="radio" name="tipo_trabajo" value="' + v + '"' + (v === v0 ? ' checked' : '') + (ro ? ' disabled' : '') + '>' + t + '</label>').join('') +
    '</div></div>'; }
function otIngHTML(g) {
  const v = g.f_ingreso || '';
  return '<div class="oting' + (v ? ' ok' : '') + '"><label><span>Fecha de ingreso del vehículo</span><input type="date" name="f_ingreso" value="' + esc(v) + '" max="' + hoyS() + '"></label>' +
    (v ? '' : '<button type="button" class="btn p" data-otllego>Llegó hoy</button>') +
    '<p>' + (v ? 'El carro está en el taller: sale en Carros en taller y en la Ronda.' : '<b>Todavía no llega.</b> No sale en Carros en taller ni en la Ronda hasta que pongas la fecha (o el chofer registre la llegada).') + '</p></div>';
}
function otLeerGen() { const f = $('#otGen'); if (!f) return; new FormData(f).forEach((v, k) => { S.ot.gen[k] = typeof v === 'string' ? v.trim() : v; }); if (S.ot.gen.placa) S.ot.gen.placa = S.ot.gen.placa.toUpperCase(); }
async function otGuardar() {
  otLeerGen(); const g = S.ot.gen;
  if (norm(g.placa).length < 5) { S.ot.tab = 'gen'; otEditor(); toast('Falta la placa.'); $('#otGen [name=placa]')?.focus(); return; }
  if (S.ot.lin.some(l => !l.codigo)) return toast('Cada línea necesita su código.');
  const b = $('#otGuardar'); if (b) { b.disabled = true; b.textContent = 'Guardando…'; }
  try {
    const gen = Object.assign({}, g, {f_est_entrega:g.f_est_entrega ? new Date(g.f_est_entrega).toISOString() : ''});
    // la primera vez que se guarda, lo que se paga queda igual a la cantidad; después ya no cambia si cambias lo que se cobra
    S.ot.lin.forEach(l => { if (['01','02','04'].includes(l.codigo) && (l.pago === '' || l.pago == null)) l.pago = otNum(l.cantidad); });
    S.ot.lin.forEach(l => { if (l.trabajador) l.trabajador = nomCorto(l.trabajador); });  // si escriben el nombre completo, se guarda el del taller
    const id = await q(sb.rpc('guardar_ot', {p:{orden_id:S.ot.id, gen, lineas:S.ot.lin.map((l, i) => Object.assign({}, l, {item:i + 1}))}}));
    S.ot.id = id; S.ot.dirty = false;
    const fr = await soft(q(sb.from('ordenes').select('*').eq('id', id))); if (fr[0]) { S.ord.set(id, fromRow(fr[0])); S.ot.gen.ot = fr[0].ot || ''; S.ot.vehPlaca = norm(fr[0].placa); }
    // los trabajos de la orden (planchador/pintor) también: si se cambió o quitó a alguien, sale de su lista al instante
    { const tr = await soft(q(sb.from('trabajos').select('*').eq('orden_id', id))); for (const [k, t] of [...S.trabRows]) if (t.ordenId === id) S.trabRows.delete(k); tr.forEach(t => S.trabRows.set(String(t.id), fromRow(t))); groupTrab(); }
    otCorrelativo();  // que se vea al instante en Carros en taller
    if (S.ot.fromPre) { try { await q(sb.rpc('proforma_estado', {p_id:S.ot.fromPre, p_estado:'APROBADO', p_orden:id})); S.preLista = null; } catch (e) {} S.ot.fromPre = null; }
    toast('Orden guardada. Ya está en Carros en taller.'); otEditor(); if (g.estado === 'CERRADA' && S.otFiesta) fiesta(); S.otFiesta = false;
  } catch (e) { toast('No se pudo guardar: ' + (e.message || e)); if (b) { b.disabled = false; b.textContent = 'Guardar'; } }
}
// llena la orden abierta con la respuesta de SUNARP (aunque la persona haya cambiado de pestaña mientras esperaba)
function otAplicarSunarp(d, pn) {
  const T = S.ot; if (!T || norm(T.gen.placa) !== pn) return false;
  if ($('#otGen')) otLeerGen();
  const g = T.gen, pon = (k, v) => { v = v == null ? '' : String(v).trim(); if (v && v !== 'NINGUNA' && !String(g[k] ?? '').trim()) g[k] = v; };
  const v = (x) => x && x !== 'NINGUNA' ? String(x).trim() : '';
  ['marca','modelo','color','motor'].forEach(k => { if (v(d[k])) g[k] = v(d[k]); });  // SUNARP manda sobre los datos del vehículo
  if (v(d.vin || d.serie)) g.vin = v(d.vin || d.serie); if (d.anio_modelo) { g.anio_mod = d.anio_modelo; g.anio_fab = d.anio_modelo; }  // año de fabricación = año de modelo
  pon('cliente_nombre', d.propietarios);
  if (pn.length === 6) g.placa = pn.slice(0, 3) + '-' + pn.slice(3);
  if (d.estado || d.fecha_consulta) T.sunarp = {anterior:d.placa_anterior && d.placa_anterior !== 'NINGUNA' ? d.placa_anterior : '', estado:d.estado || '', anot:d.anotaciones || '', robo:d.alerta_robo || '', sede:d.sede_registral || '', cache:!!d.desde_cache, fecha:d.fecha_consulta || ''};
  T.dirty = true; otEditor(); return true;
}
const otGuardado = async pn => pn.length >= 5 ? await q(sb.rpc('vehiculo_guardado', {p_placa:pn})).catch(() => null) : null;
async function otRellenarGuardado() {
  const T = S.ot; if (!T || String(T.gen.vin || '').trim()) return;
  const pn = norm(T.gen.placa), d = await otGuardado(pn); if (!d || S.ot !== T || norm(T.gen.placa) !== pn) return;
  if ($('#otGen')) otLeerGen();
  const g = T.gen, v = x => x && x !== 'NINGUNA' ? String(x).trim() : '', pon = (k, x) => { if (v(x) && !String(g[k] ?? '').trim()) g[k] = v(x); };
  ['marca','modelo','color','motor'].forEach(k => pon(k, d[k])); pon('vin', d.vin || d.serie); pon('anio_mod', d.anio_modelo); pon('anio_fab', d.anio_modelo);
  if (d.estado) T.sunarp = {anterior:v(d.placa_anterior), estado:d.estado || '', anot:d.anotaciones || '', robo:d.alerta_robo || '', sede:d.sede_registral || '', cache:true, fecha:d.fecha_consulta || ''};
  T.vehPlaca = pn; T.regSolo = !String(g.motor || '').trim() || !String(g.anio_mod || '').trim() ? pn : null;
  otEditor(); toast('Datos del vehículo que ya estaban guardados (sin costo).');
}
// texto del botón: si el auto vino del registro sin motor/año, el botón ofrece completar con SUNARP
const otBtnTxt = () => S.ot && S.ot.regSolo && S.ot.regSolo === norm(S.ot.gen.placa) ? 'Usar SUNARP' : 'Buscar auto';
async function otBuscarAuto() {
  otLeerGen(); const pn = norm(S.ot.gen.placa); if (pn.length < 5) return toast('Escribe la placa primero.');
  if (S.otBuscando === pn) return toast('Ya se está consultando esa placa…');
  const g = S.ot.gen;
  // placa distinta a la del vehículo cargado: se borran los datos del auto anterior
  if (S.ot.vehPlaca && pn !== S.ot.vehPlaca) { ['marca','modelo','color','vin','motor','anio_fab','anio_mod','horometro'].forEach(k => g[k] = ''); g.km = 5000; S.ot.sunarp = null; S.ot.regSolo = null; S.ot.vehPlaca = pn; otEditor(); }
  S.ot.vehPlaca = pn;
  // orden nueva para una placa que ya llegó al taller sin OT: se usa ese mismo ingreso (no se duplica el carro)
  // también un registro del Excel con OT provisional y sin trabajo («SIN INFO»): la orden se abre sobre él y la provisional pasa a «OT anterior»
  if (!S.ot.id) { const ing = [...S.ord.values()].find(o => norm(o.placa) === pn && !CERR.includes(o.estado) && ((!String(o.ot || '').trim() && o.origen === 'Chofer') || porAbrir([o])));
    if (ing) { S.ot.id = ing._id; toast('Este carro ya estaba en el taller ' + (ing.fIngreso ? 'desde el ' + fmt(ing.fIngreso) + ' ' : '') + (ing.ot ? 'con OT provisional ' + ing.ot : 'sin OT') + ': la orden se abre sobre ese registro, sin duplicar el carro.'); } }
  // 1) lo que ya sabemos del carro en la app (su última orden): sede, seguro, asesor
  const L = [...S.ord.values()].filter(o => norm(o.placa) === pn).sort((a, b) => String(b.fIngreso || b.createdAt || '').localeCompare(String(a.fIngreso || a.createdAt || '')));
  if (L[0]) { const o = L[0]; ['marca','modelo','color','sede'].forEach(k => { if (!g[k] && o[k]) g[k] = o[k]; }); if (!g.seguro && o.cia) g.seguro = o.cia; if (!g.asesor_gm && o.asesorAgp) g.asesor_gm = o.asesorAgp; g.placa = o.placa; otEditor(); }
  // 2) SUNARP (ApisTED) por la función segura de Supabase; la primera vez puede tardar ~20 s
  S.otBuscando = pn; const b = $('#otBusca'); if (b) { b.disabled = true; b.textContent = 'Buscando…'; }
  const forzar = S.ot.regSolo === pn;  // ya se cargó del registro y la persona pidió completar con SUNARP
  const gu = forzar ? null : await otGuardado(pn);
  if (gu && String(gu.vin || gu.serie || gu.marca || '').trim()) {
    otAplicarSunarp(gu, pn);
    const falta = !String(gu.motor || '').trim() || !gu.anio_modelo;
    if (S.ot && norm(S.ot.gen.placa) === pn) { S.ot.regSolo = falta ? pn : null; }
    S.otBuscando = null; const b3 = $('#otBusca'); if (b3) { b3.disabled = false; b3.textContent = otBtnTxt(); }
    return toast('Auto ya registrado: datos cargados sin costo' + (falta ? '. Faltan motor/año: escríbelos o toca «Usar SUNARP» (consulta pagada).' : '.'));
  }
  if (b) b.textContent = 'Consultando SUNARP…';
  toast('Consultando SUNARP… puede tardar hasta 30 segundos.');
  let msg = '';
  try {
    const {data, error} = await sb.functions.invoke('consulta-placa', {body:{placa:pn}});
    let d = data; if (error) { try { d = await error.context.json(); } catch (e) { d = {error:error.message}; } }
    if (d && d.error) msg = 'SUNARP: ' + d.error;
    else if (d && d.encontrado === false) msg = 'SUNARP no encontró esa placa.';
    else if (d) {
      const ok = otAplicarSunarp(d, pn);
      msg = ok ? 'Datos de SUNARP cargados' + (d.desde_cache ? ' (consulta guardada, sin costo).' : '.') + (d.alerta_robo ? ' ⚠ TIENE ALERTA DE ROBO.' : '')
               : 'Llegaron los datos de SUNARP de ' + pn + ', pero esa orden ya no está abierta. Ábrela y toca «Buscar auto» otra vez (sin costo).';
    }
  } catch (e) { msg = 'No se pudo consultar SUNARP: ' + (e.message || e); }
  finally { S.otBuscando = null; if (S.ot && S.ot.regSolo === pn) S.ot.regSolo = null; const b2 = $('#otBusca'); if (b2) { b2.disabled = false; b2.textContent = otBtnTxt(); } }
  toast(msg || 'Sin datos nuevos.');
}
$('#v-pre').addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest('#preNueva')) { S.pre = null; preAbrir(null); return; }
  if (t.closest('#preCfgBtn')) { S.preCfgOpen = !S.preCfgOpen; preCfgPanel(); return; }
  if (t.closest('#preCfgX')) { S.preCfgOpen = false; preCfgPanel(); return; }
  const fl = t.closest('[data-prefil]'); if (fl) { S.preFil = fl.dataset.prefil; preLista(); return; }
  const ab = t.closest('[data-preabrir]'); if (ab) { preAbrir(+ab.dataset.preabrir); return; }
  if (!S.pre) return;
  if (t.closest('#preVolver')) { preLeer(); if (S.pre.dirty && !confirm('Hay cambios sin guardar. ¿Salir igual?')) return; S.pre = null; preView(); return; }
  if (t.closest('#preGuardar')) { preGuardar(); return; }
  if (t.closest('#prePrint')) { prePDF(); return; }
  if (t.closest('#prePdf')) { prePDF(true); return; }
  if (t.closest('#preAOT')) { preAbrirOT(); return; }
  if (t.closest('#preBusca')) { preBuscarAuto(); return; }
  const ad = t.closest('[data-preadd]'); if (ad) { preLeer(); S.pre.lin.push(preLinea(ad.dataset.preadd)); S.pre.dirty = true; preEditor(); const ls = document.querySelectorAll('#preBox .otl'); { const ta = ls[ls.length - 1]?.querySelector('textarea'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } } return; }
  const dl = t.closest('.predel'); if (dl) { const i = +dl.closest('.otl').dataset.i; if (!confirm('¿Eliminar la línea ' + (i + 1) + '?')) return; preLeer(); S.pre.lin.splice(i, 1); S.pre.dirty = true; preEditor(); return; }
});
$('#v-pre').addEventListener('input', ev => {
  if (!S.pre) return; const el = ev.target; S.pre.dirty = true;
  if (el.id === 'preSinCod') return;
  const card = el.closest('.otl');
  if (el.id === 'preDg') S.pre.gen.dscto_global = el.value;
  else if (card && el.dataset.p) { const l = S.pre.lin[+card.dataset.i]; l[el.dataset.p] = el.value;
    if (el.dataset.p === 'codigo') { otCambiaTit(l); preLeer(); preEditor(); return; }
    const c = otLinea(l), sm = card.querySelector('.otsum'); if (sm) sm.innerHTML = '<span>Subtotal <b>' + s2(c.sub) + '</b></span><span>IGV <b>' + s2(c.igv) + '</b></span><span class="tt">Total <b>S/ ' + s2(c.tot) + '</b></span>'; }
  const tt = $('#preTot'); if (tt && el.id !== 'preDg') { tt.innerHTML = preTotHTML(preTot(S.pre.lin, S.pre.gen.dscto_global), S.pre.gen); }
  else if (tt) { const t = preTot(S.pre.lin, S.pre.gen.dscto_global), keep = el.selectionStart; tt.innerHTML = preTotHTML(t, S.pre.gen); const d = $('#preDg'); d.focus(); try { d.setSelectionRange(keep, keep); } catch (e) {} }
});
$('#v-pre').addEventListener('change', ev => {
  if (!S.pre) return; const el = ev.target;
  if (el.id === 'preSinCod') { S.pre.sinCod = el.checked; return; }
  if (!el.closest('#preGen')) return; preLeer();
  if (el.name === 'placa') { const pn = norm(el.value); if (pn.length === 6 && pn !== S.pre.vehPlaca && S.preBuscando !== pn) preBuscarAuto(); return; }
  if (['tipo','estado','fecha','validez_dias'].includes(el.name)) preEditor();
});
$('#v-pre').addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.name === 'placa' && ev.target.closest('#preGen')) { ev.preventDefault(); ev.target.blur(); } });
$('#v-ot').addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest('#otNueva')) { S.ot = null; otAbrir(null); return; }
  if (t.closest('#otCfgBtn')) { S.otCfgOpen = !S.otCfgOpen; otCfgPanel(); return; }
  const fl = t.closest('[data-otfil]'); if (fl) { S.otFil = fl.dataset.otfil; otLista(); return; }
  if (t.closest('#otCfgX')) { S.otCfgOpen = false; otCfgPanel(); return; }
  const ab = t.closest('[data-otabrir]'); if (ab) { otAbrir(ab.dataset.otabrir); return; }
  if (!S.ot) return;
  if (t.closest('#otPrint')) { otPDF(); return; }
  if (t.closest('[data-otllego]')) { otLeerGen(); S.ot.gen.f_ingreso = hoyS(); S.ot.dirty = true; otEditor(); return toast('Fecha de ingreso: hoy. Toca «Guardar» para registrarla.'); }
  const sg = t.closest('[data-otsug]'); if (sg) { otLeerGen(); S.ot.gen.f_est_entrega = sg.dataset.otsug + 'T17:00'; S.ot.dirty = true; otEditor(); toast('Fecha de entrega puesta: ' + fmt(sg.dataset.otsug) + '. Toca «Guardar».'); return; }
  if (t.closest('#otVolver')) { if (S.ot.dirty && !confirm('Hay cambios sin guardar. ¿Salir igual?')) return; S.ot = null; otView(); return; }
  if (t.closest('#otGuardar')) return otGuardar();
  if (t.closest('#otBusca')) return otBuscarAuto();
  const es = t.closest('#otEstado'); if (es) { otLeerGen(); S.ot.gen.estado = es.dataset.e; if (es.dataset.e === 'CERRADA') S.otFiesta = true; if (es.dataset.e === 'CERRADA' && !S.ot.gen.f_cierre) S.ot.gen.f_cierre = hoyS(); if (es.dataset.e === 'ABIERTA') S.ot.gen.f_cierre = ''; return otGuardar(); }
  const tb = t.closest('[data-ottab]'); if (tb) { otLeerGen(); S.ot.tab = tb.dataset.ottab; otEditor(); return; }
  const ad = t.closest('[data-otadd]'); if (ad) { S.ot.lin.push(otNueva(ad.dataset.otadd)); S.ot.dirty = true; otEditor(); const ls = document.querySelectorAll('.otl'); { const ta = ls[ls.length - 1]?.querySelector('textarea'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } } return; }
  const dl = t.closest('.otdel'); if (dl) { const i = +dl.closest('.otl').dataset.i; if (S.ot.lin[i].descripcion && !confirm('¿Eliminar la línea ' + (i + 1) + '?')) return; S.ot.lin.splice(i, 1); S.ot.dirty = true; otEditor(); }
});
$('#v-ot').addEventListener('input', ev => {
  if (!S.ot) return; S.ot.dirty = true;
  const el = ev.target, card = el.closest('.otl');
  if (el.closest('.othd') && el.name === 'pc') S.ot.gen.pc = el.value.trim();
  if (el.name === 'anio_mod' || el.name === 'anio_fab') { const o = $('#otGen [name=' + (el.name === 'anio_mod' ? 'anio_fab' : 'anio_mod') + ']'); if (o) o.value = el.value; }  // los dos años siempre iguales
  if (card && el.dataset.f) { const l = S.ot.lin[+card.dataset.i]; l[el.dataset.f] = el.value;
    if (el.dataset.f === 'codigo') { otCambiaTit(l); if (!otNum(l.costo_hora)) l.costo_hora = otTarifa(l.codigo); otEditor(); return; }
    // costo total ⇄ cantidad: con el costo total (sin IGV) y el precio, la cantidad sale sola; y al revés
    if (S.ot.tab === 'mo' && ['costo_total','cantidad','precio','dscto'].includes(el.dataset.f)) {
      const f = 1 - otNum(l.dscto) / 100, pon = (k, v) => { l[k] = v; const x = card.querySelector('[data-f="' + k + '"]'); if (x && x !== el) x.value = v; };
      if (el.dataset.f === 'costo_total') {
        const ct = otNum(l.costo_total);
        if (otNum(l.precio) > 0 && f > 0) pon('cantidad', Math.round(ct / (otNum(l.precio) * f) * 10000) / 10000);
        else if (otNum(l.cantidad) > 0 && f > 0) pon('precio', Math.round(ct / (otNum(l.cantidad) * f) * 100) / 100);
      } else pon('costo_total', Math.round(otNum(l.cantidad) * otNum(l.precio) * f * 100) / 100);
      const nt = card.querySelector('.otpgn'); if (nt) nt.hidden = otNum(l.pago) === otNum(l.cantidad);
    }
    // actualiza los montos de la tarjeta sin perder el foco
    if (el.dataset.f === 'cantidad') { const nt = card.querySelector('.otpgn'); if (nt) nt.hidden = otNum(l.pago) === otNum(l.cantidad); }
    const c = otLinea(l), sm = card.querySelector('.otsum');
    if (sm && S.ot.tab === 'mo') sm.innerHTML = '<span>Precio con IGV <b>' + s2(otNum(l.precio) * (1 + IGV)) + '</b></span><span>Subtotal <b>' + s2(c.sub) + '</b></span><span>IGV <b>' + s2(c.igv) + '</b></span><span class="tt">Total <b>S/ ' + s2(c.tot) + '</b></span>';
    if (sm && S.ot.tab === 'per') sm.innerHTML = '<span class="tt">Total costo <b>S/ ' + s2(otNum(l.costo_hora) * otPago(l)) + '</b></span>';
    const tt = $('.ottot'); if (tt) tt.innerHTML = S.ot.tab === 'mo' ? otTotMO() : otTotPer();
  }
});
$('#v-ot').addEventListener('change', ev => { const hd = ev.target.closest('.othd');
  if (S.ot && hd) { S.ot.gen[ev.target.name] = String(ev.target.value).trim(); S.ot.dirty = true; if (ev.target.name === 'tipo_trabajo') { const b = hd.querySelector('.otpz'); if (b) b.outerHTML = otPiezaHTML(S.ot.gen); } return; }
  if (S.ot && ev.target.closest('#otGen')) { otLeerGen(); otHead();
  // placa nueva y completa (6 caracteres): se buscan los datos del auto solos
  if (ev.target.name === 'placa' && !ev.target.disabled) { const pn = norm(ev.target.value); if (pn.length === 6 && pn !== S.ot.vehPlaca && S.otBuscando !== pn) otBuscarAuto(); } } });
$('#v-ot').addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.name === 'placa' && ev.target.closest('#otGen')) { ev.preventDefault(); ev.target.blur(); } });

/* ---------- avisos: parpadean siempre; suenan solo si la persona activó 🔔 ---------- */
// qué avisos recibe cada rol: atr atrasados · hoy salen hoy · llego llegó un carro · rep llegó un repuesto · fecha cambio de fecha · cc pasa a control de calidad
const AVISOS = {DEVELOPER:'atr hoy llego rep fecha cc', JEFE:'atr hoy llego rep fecha cc', ASESOR:'atr hoy llego rep fecha', 'CONTROL DE CALIDAD':'atr hoy rep fecha cc',
  SUPERVISOR:'atr hoy llego', ADMINISTRADOR:'fecha', TRABAJADOR:'atr hoy', CHOFER:'hoy'};
const recibe = k => (AVISOS[S.role] || '').split(' ').includes(k);
const AVC = {atr:['var(--rojo)', 1, '⚠'], hoy:['var(--nara)', 1, '⏰'], llego:['var(--cel)', 0, '🚗'], rep:['var(--verde)', 0, '📦'], fecha:['var(--para)', 0, '📅'], cc:['var(--cel)', 0, '✔']};
const sonidoOn = () => { try { return localStorage.getItem('lenoir.sonido') === '1'; } catch (e) { return false; } };
let actx = null, ultSon = 0;
function sonar(urg, forzar) {
  if (!forzar && (!sonidoOn() || Date.now() - ultSon < 2500)) return; ultSon = Date.now();
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime + .02;
    if (esNavidad() && !urg) { [[1318.5, 0], [1568, .16], [2093, .32]].forEach(([f, d]) => [1, 2.76].forEach((k, j) => { const o = actx.createOscillator(), g = actx.createGain(), a = t + d;
        o.type = 'sine'; o.frequency.value = f * k; g.gain.setValueAtTime(.0001, a); g.gain.exponentialRampToValueAtTime(j ? .05 : .22, a + .01); g.gain.exponentialRampToValueAtTime(.0001, a + (j ? .4 : 1.1));
        o.connect(g); g.connect(actx.destination); o.start(a); o.stop(a + 1.2); })); return; }  // campanita navideña
    (urg ? [880, 660, 880] : [660, 990]).forEach((f, i) => { const o = actx.createOscillator(), g = actx.createGain(), a = t + i * .2;
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, a); g.gain.exponentialRampToValueAtTime(.3, a + .02); g.gain.exponentialRampToValueAtTime(.0001, a + .18);
      o.connect(g); g.connect(actx.destination); o.start(a); o.stop(a + .19); });
  } catch (e) {}
}
/* ---------- centro de avisos con campana (v109): los avisos se guardan en la campana; solo los de en vivo salen un momento ---------- */
S.avs = []; S.avNo = 0;
function avBell() {
  let b = $('#avBell'); if (!b) { document.body.insertAdjacentHTML('beforeend', '<button type="button" id="avBell" aria-label="Avisos" aria-expanded="false"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 15.4a1 1 0 0 0 .9 1.6h13.6a1 1 0 0 0 .9-1.6L18 12.6V9a6 6 0 0 0-6-6Z M9.8 19a2.3 2.3 0 0 0 4.4 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg><span class="avn"></span></button><div id="avPanel" role="dialog" aria-label="Avisos" hidden></div>'); b = $('#avBell'); }
  b.classList.toggle('hide', document.body.classList.contains('tvmode') || !S.started && !S.avs.length);
  const n = b.querySelector('.avn'); n.textContent = S.avNo > 9 ? '9+' : S.avNo || ''; n.classList.toggle('on', S.avNo > 0);
  b.setAttribute('aria-label', S.avNo ? 'Avisos: ' + S.avNo + ' sin ver' : 'Avisos');
  if (!$('#avPanel').hidden) avPanel();
}
function avPanel() {
  const P = $('#avPanel'), hoyTxt = hoyS();
  P.innerHTML = '<div class="avph"><b>Avisos de hoy</b>' + (S.avs.length ? '<button type="button" class="lnk" data-avlimpiar>Limpiar</button>' : '') + '</div>' +
    (S.avs.length ? '<div class="avpl">' + S.avs.map((a, i) => { const c = AVC[a.tipo] || ['var(--mute)', 0, '•'];
      return '<div class="avpi' + (a.nuevo ? ' nuevo' : '') + '" style="--k:' + c[0] + '"><i aria-hidden="true">' + c[2] + '</i><div><b>' + esc(a.titulo) + '</b>' +
        (a.placas && a.placas.length ? '<div class="avch">' + a.placas.slice(0, 12).map(p => '<button type="button" class="avc"' + (p.oid ? ' data-avoid="' + esc(p.oid) + '"' : ' disabled') + '>' + esc(p.placa) + '</button>').join('') + (a.placas.length > 12 ? '<span class="avmas">y ' + (a.placas.length - 12) + ' más</span>' : '') + '</div>' : '<span>' + esc(a.texto) + '</span>') +
        '<small>' + a.hora + (a.oid && !(a.placas && a.placas.length) ? ' · <button type="button" class="lnk" data-avoid="' + esc(a.oid) + '">Ver ficha ›</button>' : '') + (a.placas && a.placas.length > 2 && isEd() ? ' · <button type="button" class="lnk" data-avronda>Ver en la Ronda ›</button>' : '') + '</small></div>' +
        '<button type="button" class="avx" data-avdel="' + i + '" aria-label="Quitar aviso">×</button></div>'; }).join('') + '</div>'
      : '<div class="avvac">No hay avisos por ahora.</div>');
}
function avAbrir(on) { const P = $('#avPanel'), b = $('#avBell'); if (!P) return; P.hidden = !on; b.setAttribute('aria-expanded', on);
  if (on) { avPanel(); S.avNo = 0; avBell(); setTimeout(() => S.avs.forEach(a => a.nuevo = false), 3000); } }
document.addEventListener('click', ev => { const t = ev.target;
  if (t.closest('#avBell')) { avAbrir($('#avPanel').hidden); return; }
  const P = $('#avPanel'); if (!P || P.hidden) return;
  const o = t.closest('[data-avoid]'); if (o) { avAbrir(false); if (S.ord.has(o.dataset.avoid)) ficha(o.dataset.avoid); return; }
  if (t.closest('[data-avronda]')) { avAbrir(false); location.hash = '#ronda'; return; }
  const d = t.closest('[data-avdel]'); if (d) { S.avs.splice(+d.dataset.avdel, 1); avPanel(); avBell(); return; }
  if (t.closest('[data-avlimpiar]')) { S.avs = []; S.avNo = 0; avPanel(); avBell(); return; }
  if (!t.closest('#avPanel')) avAbrir(false); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && $('#avPanel') && !$('#avPanel').hidden) { avAbrir(false); $('#avBell').focus(); } });
function aviso(tipo, titulo, texto, oid, placas, quieto) {
  const c = AVC[tipo]; if (!c) return;
  S.avs.unshift({tipo, titulo, texto, oid, placas, nuevo:true, hora:new Date().toLocaleTimeString('es-PE', {hour:'2-digit', minute:'2-digit'})}); S.avs.length = Math.min(S.avs.length, 30); S.avNo++;
  avBell(); const b = $('#avBell'); b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring');
  sonar(c[1]);
  if (quieto) return;  // el resumen al entrar va solo a la campana
  const box = $('#avisos'); if (!box) return;
  const d = document.createElement('div'); d.className = 'aviso' + (c[1] ? ' urg' : '') + (oid ? ' link' : ''); d.style.setProperty('--k', c[0]); d.setAttribute('role', 'status');
  if (oid) d.dataset.oid = oid;
  d.innerHTML = '<i aria-hidden="true">' + c[2] + '</i><div><b>' + esc(titulo) + '</b><span>' + esc(texto) + '</span></div><button type="button" class="avx" aria-label="Cerrar aviso">×</button>';
  box.prepend(d); while (box.children.length > 3) box.lastChild.remove();
  setTimeout(() => d.remove(), 7000);
}
const avPlacas = L => { const m = new Map(); L.forEach(x => { const k = norm(x.placa); if (k && !m.has(k)) m.set(k, {placa:x.placa, oid:x._id || x.orden_id || x.id || null}); }); return [...m.values()]; };
const placasTxt = L => { const p = [...new Set(L.map(x => x.placa).filter(Boolean))]; return p.slice(0, 8).join(', ') + (p.length > 8 ? ' y ' + (p.length - 8) + ' más' : ''); };
// al abrir la app: resumen de lo urgente según el rol
async function resumenAvisos() {
  if (S.resumenOk) return; S.resumenOk = true;
  const hoy = hoyS(); let act = [];
  if (isEd()) act = activos(); else if (S.role === 'TRABAJADOR') act = (S.mis || []).filter(x => !CERR.includes(x.estado));
  else if (S.role === 'CHOFER') { const L = await soft(q(sb.rpc('salen_hoy'))); const n = new Set(L.map(x => norm(x.placa))).size; if (n) aviso('hoy', (n === 1 ? 'Hoy sale 1 carro' : 'Hoy salen ' + n + ' carros'), placasTxt(L), null, avPlacas(L).map(p => ({placa:p.placa})), true); return; }
  const H = act.filter(x => x.fGilde === hoy), A = act.filter(x => x.fGilde && x.fGilde < hoy);
  const mios = S.role === 'TRABAJADOR' ? ' tuyo' : '', car = n => n + (n === 1 ? ' carro' + mios : ' carros' + (mios ? mios + 's' : ''));
  if (recibe('atr') && A.length) { const n = new Set(A.map(x => norm(x.placa))).size; aviso('atr', car(n) + (n === 1 ? ' atrasado' : ' atrasados'), 'Ya pasó su F. GILDE: ' + placasTxt(A), null, avPlacas(A), true); }
  if (recibe('hoy') && H.length) { const n = new Set(H.map(x => norm(x.placa))).size; aviso('hoy', (n === 1 ? 'Hoy sale ' : 'Hoy salen ') + car(n), placasTxt(H), null, avPlacas(H), true); }
}
const areaDe = et => (etCfg(et) || {}).area || '';
// cambios en vivo que hizo otra persona
function avisoOrden(a, b) {
  if (!a || !b || CERR.includes(b.estado) || (b.ultimoUid && b.ultimoUid === S.me)) return;
  if (recibe('fecha') && b.fGilde && a.fGilde !== b.fGilde) aviso('fecha', 'Cambio de fecha · ' + b.placa, 'F. GILDE ' + (fmt(a.fGilde) || '—') + ' → ' + fmt(b.fGilde), b._id);
  if (recibe('cc') && a.etapa !== b.etapa && areaDe(b.etapa) === 'CONTROL DE CALIDAD' && areaDe(a.etapa) !== 'CONTROL DE CALIDAD') aviso('cc', 'Pasa a control de calidad · ' + b.placa, 'Etapa ' + b.etapa + (b.ot ? ' · OT ' + b.ot : ''), b._id);
}
function avisoRep(a, b) {
  if (!recibe('rep') || !a || !b || REC.includes(a.estado) || !['ALMACEN','EN ALMACEN','EN ALMACÉN'].includes(b.estado) || (b.recibidoPor && b.recibidoPor === S.myName)) return;
  const o = abiertas().find(x => norm(x.placa) === (b.placaN || norm(b.placa))); if (!o) return;
  aviso('rep', 'Llegó un repuesto · ' + o.placa, (b.descr || 'Repuesto') + (b.cant ? ' (' + b.cant + ')' : ''), o._id);
}
function avisoMov(m) {
  if (!recibe('llego') || !m || m.tipo !== 'LLEGADA' || m.uid === S.me) return;
  aviso('llego', 'Llegó un carro · ' + (m.placa || ''), 'Lo registró ' + (m.chofer || 'el chofer') + ' a las ' + new Date(m.ts || Date.now()).toLocaleTimeString('es-PE', {hour:'2-digit', minute:'2-digit'}), m.ordenId);
}

/* ---------- carga y tiempo real ---------- */
function groupReps() { const m = new Map(); for (const r of S.repRows.values()) { const k = r.placaN || norm(r.placa); if (!m.has(k)) m.set(k, []); m.get(k).push(r); } S.rep = m; }
function groupTrab() { const m = new Map(); for (const t of S.trabRows.values()) { if (!m.has(t.ordenId)) m.set(t.ordenId, []); m.get(t.ordenId).push(t); } S.trab = m; }
function applyCfg(row) { if (!row) return; if (row.id === 'app') S.cfg = Object.assign({etapas:DEF_ET, sinAct:3, feriados:[]}, row.data || {}); if (row.id === 'stats') S.stats = row.data; }
function setCat(rows) { rows = rows.map(fromCat); S.catRows = rows; const c = {}; rows.forEach(r => { if (r.activo === false) return; (c[r.lista] = c[r.lista] || []).push(r.valor); }); S.cat = c; }
async function loadMovs() { const d = await soft(q(sb.from('movimientos').select('*').order('id', {ascending:false}).limit(3000))); S.movs = d.map(fromRow); }
async function loadConteo() { try { await sb.rpc('guardar_conteo'); } catch (e) {} S.conteo = await soft(q(sb.from('conteo_diario').select('*').order('dia'))); }
async function loadAll() {
  $('#conn').textContent = 'Cargando datos…'; $('#conn').classList.remove('hide');
  try {
    const money = can('money');
    const [ords, reps, hist, sol, cfg, perf, trab, mont, repro, cat, , , metas, sg, tarifas, ajustes, liqs] = await Promise.all([fetchAll('ordenes'), fetchAll('repuestos', b => b.not('estado', 'in', '("ENTREGADO","ENTREGADA","INSTALADO","DEVUELTO","NO REQUIERE","NO APROBADO","EN ALMACÉN","EN ALMACEN","PRESTADO")')),
      q(sb.from('historial').select('*').order('ts', {ascending:false}).limit(800)), q(sb.from('solicitudes').select('*').order('ts', {ascending:false}).limit(300)),
      q(sb.from('config').select('*')), q(sb.from('perfiles').select('*')), soft(fetchAll('trabajos')), money ? soft(fetchAll('trabajos_montos', null, 'trabajo_id')) : Promise.resolve([]),
      soft(q(sb.from('reprocesos').select('*').order('id', {ascending:false}).limit(2000))), soft(q(sb.from('catalogos').select('*').order('orden').limit(2000))), loadMovs(), loadConteo(),
      soft(q(sb.from('metas').select('*').order('mes'))), soft(q(sb.from('sede_grupo').select('*'))), can('liq') ? soft(q(sb.from('tarifas').select('*'))) : [], can('liq') ? soft(q(sb.from('ajustes').select('*').order('id', {ascending:false}).limit(2000))) : [], can('liq') ? soft(q(sb.from('liquidaciones').select('*').order('id', {ascending:false}).limit(2000))) : []]);
    S.ord = new Map(ords.map(r => [r.id, fromRow(r)]));
    // de los carros con orden abierta también se cargan los repuestos ya entregados / instalados (para ver el recorrido completo)
    { const ab = ords.filter(o => !CERR.includes(o.estado)).map(o => o.id), ya = new Set(reps.map(r => r.id));
      for (let i = 0; i < ab.length; i += 150) { const d = await soft(q(sb.from('repuestos').select('*').in('orden_id', ab.slice(i, i + 150)).in('estado', ['ENTREGADO','ENTREGADA','INSTALADO','DEVUELTO','NO REQUIERE','NO APROBADO','EN ALMACÉN','EN ALMACEN','PRESTADO'])));
        d.forEach(r => { if (!ya.has(r.id)) { ya.add(r.id); reps.push(r); } }); } }
    S.repRows = new Map(reps.map(r => [String(r.id), fromRow(r)])); groupReps();
    S.trabRows = new Map(trab.map(r => [String(r.id), fromRow(r)])); groupTrab();
    S.montos = new Map(mont.map(r => [r.trabajo_id, r]));
    S.hist = hist.map(fromRow); S.sol = sol.map(fromRow); S.repro = repro.map(fromRow); setCat(cat);
    S.metas = metas; S.sedeGrupo = sg; S.tarifas = tarifas; S.ajustes = ajustes; S.liqs = liqs; if (S.metaDia) S.metaDia = {};
    cfg.forEach(applyCfg); S.perf = new Map(perf.map(p => [p.id, p]));
    S.loaded = true; $('#conn').classList.add('hide'); renderAll(); resumenAvisos();
  } catch (e) { $('#conn').textContent = 'No se pudieron cargar los datos: ' + ((e && e.message) || e); }
}
async function loadMis() {
  $('#conn').classList.add('hide');
  try { S.mis = (await q(sb.rpc('mis_trabajos'))).map(fromRow); { const ac = S.mis.filter(x => !CERR.includes(x.estado)); await erpLoad(ac.map(x => x.placa), ac.map(x => x.ot)); } } catch (e) { toast('No se pudieron cargar tus trabajos: ' + ((e && e.message) || e)); }
  S.loaded = true; renderAll(); resumenAvisos();
}
async function loadChofer() {
  $('#conn').classList.add('hide');
  setCat(await soft(q(sb.from('catalogos').select('lista,valor,orden,activo').eq('lista', 'CHOFER').order('orden'))));
  await loadMovs(); S.loaded = true; renderAll(); resumenAvisos();
}
function subscribe() {
  if (S.channel) return;
  S.channel = sb.channel('lenoir-db').on('postgres_changes', {event:'*', schema:'public'}, p => {
    const n = p.new || {}, o = p.old || {}, del = p.eventType === 'DELETE';
    switch (p.table) {
      case 'ordenes': if (del) S.ord.delete(o.id); else { const a = S.ord.get(n.id); S.ord.set(n.id, fromRow(n)); avisoOrden(a, S.ord.get(n.id)); } break;
      case 'repuestos': if (del) S.repRows.delete(String(o.id)); else { const a = S.repRows.get(String(n.id)); S.repRows.set(String(n.id), fromRow(n)); avisoRep(a, S.repRows.get(String(n.id))); } groupReps(); break;
      case 'trabajos': if (del) S.trabRows.delete(String(o.id)); else S.trabRows.set(String(n.id), fromRow(n)); groupTrab(); break;
      case 'trabajos_montos': if (del) S.montos.delete(o.trabajo_id); else S.montos.set(n.trabajo_id, n); break;
      case 'movimientos': if (!del && !S.movs.some(x => x._id === n.id)) { S.movs.unshift(fromRow(n)); avisoMov(S.movs[0]); } break;
      case 'reprocesos': if (!del && !S.repro.some(x => x._id === n.id)) S.repro.unshift(fromRow(n)); break;
      case 'conteo_diario': if (!del) { const i = S.conteo.findIndex(c => c.dia === n.dia); if (i >= 0) S.conteo[i] = n; else S.conteo.push(n); } break;
      case 'historial': if (!del) { const h = fromRow(n); if (!S.hist.some(x => x._id === h._id)) S.hist.unshift(h); if (S.ficha && h.oid === S.ficha && !S.fichaHist.some(x => x._id === h._id)) { S.fichaHist.unshift(h); } } break;
      case 'solicitudes': { const id = del ? o.id : n.id; S.sol = S.sol.filter(x => x._id !== id); if (!del) S.sol.unshift(fromRow(n)); break; }
      case 'config': if (!del) applyCfg(n); break;
      case 'perfiles': if (!del) { S.perf.set(n.id, n); if (n.id === S.me) setPerfil(n); } break;
      case 'fotos': if (!del && S.ficha && n.orden_id === S.ficha) loadFotos(S.ficha); break;
      case 'tarifas': S.tarifas = S.tarifas.filter(x => x.id !== (n.id || o.id)); if (!del) S.tarifas.push(n); break;
      case 'ajustes': S.ajustes = S.ajustes.filter(x => x.id !== (n.id || o.id)); if (!del) S.ajustes.push(n); break;
      case 'liquidaciones': S.liqs = S.liqs.filter(x => x.id !== (n.id || o.id)); if (!del) S.liqs.push(n); break;
      case 'sede_grupo': S.sedeGrupo = S.sedeGrupo.filter(x => x.sede !== (n.sede || o.sede)); if (!del) S.sedeGrupo.push(n); break;
      case 'metas': if (!del) { S.metas = S.metas.filter(x => x.mes !== n.mes); S.metas.push(n); } break;
      case 'catalogos': if (!del) { S.catRows = S.catRows.filter(x => x.id !== n.id); S.catRows.push(fromCat(n)); setCat(S.catRows); } break;
      default: return;
    }
    schedule();
  }).subscribe();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' || !S.loaded || !sb) return; if (isEd()) loadAll(); else if (S.role === 'TRABAJADOR') loadMis(); else if (S.role === 'CHOFER') loadMovs().then(schedule); else if (S.role === 'PANTALLA') loadTV(true); });

/* ---------- navegación por rol ---------- */
function navRole() {
  const al = viewsOf(S.role);
  document.querySelectorAll('#navl a[data-v]').forEach(a => a.classList.toggle('hide', !al.includes(a.dataset.v)));
  // títulos de área: solo si el área tiene alguna pestaña visible
  document.querySelectorAll('#navl .ngr').forEach(g => { let n = g.nextElementSibling, ok = false; while (n && !n.classList.contains('ngr')) { if (!n.classList.contains('hide')) ok = true; n = n.nextElementSibling; } g.classList.toggle('hide', !ok); });
  if (!al.includes(S.view) && al.length) S.view = al[0];
  document.querySelectorAll('main>section').forEach(s => s.classList.toggle('hide', s.id !== 'v-' + S.view));
  document.querySelectorAll('#navl a[data-v]').forEach(a => { const on = a.dataset.v === S.view || (S.view === 'atencion' && a.dataset.v === 'tablero'); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
// ===== Producción y pintura (preparación → pintura → pulido, con meta diaria) =====
// orden del taller (v116): espera preparación → preparación → espera pintura → pintado → espera pulido → pulido → espera armado
// cada columna tiene 2 pasos con «Pasar a … ›»; los carros que quedaron en masillado, base, lijado o pintura siguen saliendo en su columna
const PR_PASOS = {PREPARACION:['ESPERA PREPARACION','PREPARACION'], PINTURA:['ESPERA PINTURA','PINTADO'], PULIDO:['ESPERA PULIDO','PULIDO']};
const PREP_PASOS = ['ESPERA PREPARACION','PREPARACION','MASILLADO','EN BASE','LIJADO'];
const PR_ET = [['PREPARACION','Preparación',PREP_PASOS,'ESPERA PINTURA'],['PINTURA','Pintura',['ESPERA PINTURA','PINTADO','PINTURA'],'ESPERA PULIDO'],['PULIDO','Pulido',['ESPERA PULIDO','PULIDO'],'ESPERA ARMADO']];
const prPasoHTML = (os, e) => { const P = PR_PASOS[e]; if (!P) return ''; const et = os[0].etapa, i = P.indexOf(et), sig = i >= 0 ? P[i + 1] : '';
  return '<div class="prpaso"><span class="prpet">' + esc(et === 'EN BASE' ? 'BASE' : et) + '</span>' + (sig && isEd() ? '<button class="btn s" type="button" data-prpaso="' + esc(os.map(x => x._id).join(',')) + '" data-sig="' + esc(sig) + '">Pasar a ' + ({PREPARACION:'preparación'}[sig] || sig.toLowerCase()) + ' ›</button>' : '') + '</div>'; };
async function prPasar(ids, sig) {
  await guard(async () => { const now = new Date().toISOString(), hoy = hoyS(); let pl = '';
    for (const id of ids.split(',')) { const o = S.ord.get(id); if (!o || o.etapa === sig) continue; pl = o.placa;
      await updOrden(id, {etapa:sig, etapaDesde:hoy, ultimaAct:now, ultimoUid:S.me});
      await addHist(o, 'cambio', [o.estado, o.etapa].join(' / '), [o.estado, sig].join(' / '), 'Producción: siguiente paso', {estadoAnt:o.estado, estadoNuevo:o.estado, etapaAnt:o.etapa, etapaNueva:sig}); }
    saved((pl ? pl + ': ' : '') + 'pasó a ' + sig + '.'); });
  if (S.view === 'tv') tvView(); else prodRender();
}
const prNom = e => (PR_ET.find(x => x[0] === e) || [e, e])[1];
const prMetaEd = () => can('cfg') || S.role === 'SUPERVISOR' || S.role === 'ASESOR';  // asignar y metas (v117: también ASESOR)
// asignación: quién hará cada etapa del carro (se borra sola al marcar «Terminó» y avanzar). Una asignación más antigua que el ingreso del carro no cuenta.
const prAsig = (os, e) => { if (!S.prod || !S.prod.asig) return ''; const a = S.prod.asig.get(norm(os[0].placa) + '|' + e); if (!a) return '';
  const ing = os.map(x => x.fIngreso).filter(Boolean).sort()[0]; return ing && String(a.fecha) < String(ing).slice(0, 10) ? '' : a.persona; };
const prAsigHTML = (os, e) => { const a = prAsig(os, e);
  if (!prMetaEd()) return a ? '<div class="prasig">👤 <b>' + esc(a) + '</b></div>' : '';
  const per = S.prod.per.filter(p => p.etapa === e && p.activo).map(p => p.nombre); if (a && !per.includes(a)) per.push(a);
  return '<label class="prasig">👤 <select data-prasig="' + esc(os[0]._id) + '" data-pret="' + e + '"><option value="">Sin asignar</option>' + per.map(p => '<option' + (p === a ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select></label>'; };
async function prodLoad(force) {
  const dia = $('#prDia').value || hoyS(), mes = dia.slice(0, 7);
  if (!force && S.prod && S.prod.mes === mes) return;
  const desde = mes + '-01', h = pd(desde); h.setMonth(h.getMonth() + 1);
  const [metas, per, av] = await Promise.all([soft(q(sb.from('prod_metas').select('*'))), soft(q(sb.from('prod_personal').select('*').order('nombre'))),
    soft(q(sb.from('prod_avance').select('*').gte('fecha', desde).lt('fecha', ymd(h)).order('ts', {ascending:false}).limit(5000)))]);
  const asig = await soft(q(sb.from('prod_asignacion').select('*')));
  S.prod = {mes, metas:Object.fromEntries(metas.map(m => [m.etapa, m])), per, av, asig:new Map((asig || []).map(a => [a.placa_n + '|' + a.etapa, a]))};
}
async function prodView(force) {
  if (!$('#prDia').value) $('#prDia').value = hoyS();
  $('#prCfgBtn').classList.toggle('hide', !isEd());
  if (!S.prod || force) { if (!S.prod) $('#prBox').innerHTML = '<div class="card motivo">Cargando producción…</div>'; await prodLoad(force); }
  else await prodLoad(false);
  prodRender();
}
function prBar(v, m) {
  const meta = +m.meta || 1, min = +m.minimo || 0, pct = Math.min(100, Math.round(v / meta * 100));
  const k = v >= meta ? 'var(--verde)' : v >= min ? 'var(--nara)' : 'var(--rojo)';
  return {k, html:'<div class="prbar"><i style="width:' + pct + '%;background:' + k + '"></i><b style="left:' + Math.min(100, min / meta * 100) + '%"></b></div>'};
}
function prodRender() {
  const P = S.prod, dia = $('#prDia').value || hoyS(), esHoy = dia === hoyS();
  $('#prSub').textContent = 'Preparación → pintura → pulido. El jefe de pintura marca «Terminó» y el carro pasa solo a la siguiente etapa. Meta en paños por persona al día.';
  const avDia = P.av.filter(a => a.fecha === dia && +a.panos > 0), abiertos = enTaller(hoyS());
  let h = '';
  // Avance del día por persona
  h += '<div class="prsec"><h2>Avance del ' + (esHoy ? 'día (hoy)' : fmt(dia)) + '</h2><div class="prgrid">';
  for (const [e, n] of PR_ET) {
    const m = P.metas[e] || {meta:12, minimo:8}, gente = [...new Set([...P.per.filter(p => p.etapa === e && p.activo).map(p => p.nombre), ...avDia.filter(a => a.etapa === e).map(a => a.persona)])];
    const tot = avDia.filter(a => a.etapa === e).reduce((s, a) => s + +a.panos, 0);
    h += '<div class="card prcol"><div class="prh"><b>' + n + '</b><span class="motivo">meta ' + num(m.meta) + ' · mínimo ' + num(m.minimo) + ' paños</span></div>';
    if (!gente.length) h += '<div class="motivo">Sin trabajadores. Agrégalos en «⚙ Personal y metas».</div>';
    for (const g of gente) {
      const v = avDia.filter(a => a.etapa === e && a.persona === g).reduce((s, a) => s + +a.panos, 0), b = prBar(v, m);
      h += '<div class="prper"><div class="prn"><span>' + esc(g) + '</span><b style="color:' + b.k + '">' + num(v) + ' / ' + num(m.meta) + '</b></div>' + b.html + '</div>';
    }
    h += '<div class="prtot">Total del área: <b>' + num(tot) + ' paños</b></div></div>';
  }
  h += '</div></div>';
  // Carros por etapa
  h += '<div class="prsec"><h2>Carros por etapa</h2><div class="prgrid">';
  for (const [e, n, grupo] of PR_ET) {
    const G = new Map(); abiertos.filter(o => grupo.includes(o.etapa)).forEach(o => { const k = norm(o.placa) || o._id; (G.get(k) || G.set(k, []).get(k)).push(o); });
    const L = [...G.values()].map(os => ({os, o:os[0], panos:os.reduce((s, x) => s + (+x.panos || 0), 0), desde:os.map(x => x.etapaDesde).filter(Boolean).sort()[0], fg:os.map(x => x.fGilde).filter(Boolean).sort()[0]}))
      .sort((a, b) => String(a.desde || '9').localeCompare(String(b.desde || '9')));
    h += '<div class="card prcol"><div class="prh"><b>' + n + '</b><span class="pill" style="background:var(--cel)">' + L.length + '</span></div>';
    if (!L.length) h += '<div class="motivo">No hay carros en esta etapa.</div>';
    for (const c of L) {
      const o = c.o, de = c.desde ? hab(dOf(c.desde), hoyS()) : null, tarde = c.fg && c.fg < hoyS();
      h += '<div class="prcar"><div><div class="prpl">' + esc(o.placa) + pzTag(c.os) + '</div><div class="motivo">' + esc([o.modelo, o.color].filter(Boolean).join(' · ')) + '</div>' +
        '<div class="motivo">' + (c.panos ? '<b>' + num(c.panos) + ' paños</b> · ' : '') + (de != null ? (de === 0 ? 'entró hoy' : de + ' día(s) aquí') : '') + (c.fg ? ' · <span style="color:' + (tarde ? 'var(--rojo)' : 'inherit') + '">entrega ' + fmt(c.fg) + '</span>' : '') + '</div>' + prPasoHTML(c.os, e) + prAsigHTML(c.os, e) + '</div>' +
        '<button class="btn s p prfin" type="button" data-prfin="' + esc(c.os.map(x => x._id).join(',')) + '" data-pret="' + e + '">Terminó ✓</button></div>';
    }
    h += '</div>';
  }
  h += '</div></div>';
  // Registrado el día
  h += '<div class="prsec"><h2>Registrado ' + (esHoy ? 'hoy' : 'el ' + fmt(dia)) + ' (' + avDia.length + ')</h2><div class="card">';
  h += avDia.length ? avDia.map(a => '<div class="prreg"><span class="prpl">' + esc(a.placa) + '</span><span>' + prNom(a.etapa) + '</span><span>' + esc(a.persona) + '</span><b>' + num(a.panos) + ' paños</b><span class="motivo">' + (a.ts ? fmtTs(a.ts).slice(-5) : '') + (a.usuario ? ' · ' + esc(a.usuario) : '') + '</span>' +
    '<button class="btn s" type="button" data-prdel="' + a.id + '" title="Borrar este registro">Borrar</button></div>').join('') : '<div class="motivo">Todavía no hay avances registrados este día.</div>';
  h += '</div></div>';
  // Resumen del mes
  const dias = [...new Set(P.av.map(a => a.fecha))].length;
  h += '<div class="prsec"><h2>Resumen del mes · ' + mesTxt(P.mes) + '</h2><div class="prgrid">';
  for (const [e, n] of PR_ET) {
    const m = P.metas[e] || {meta:12, minimo:8}, A = P.av.filter(a => a.etapa === e && +a.panos > 0), gente = [...new Set(A.map(a => a.persona))].sort();
    h += '<div class="card prcol"><div class="prh"><b>' + n + '</b><span class="motivo">' + num(A.reduce((s, a) => s + +a.panos, 0)) + ' paños</span></div>';
    if (!gente.length) h += '<div class="motivo">Sin avances este mes.</div>';
    for (const g of gente) {
      const X = A.filter(a => a.persona === g), t = X.reduce((s, a) => s + +a.panos, 0), d = new Set(X.map(a => a.fecha)).size, pr = d ? t / d : 0, b = prBar(pr, m);
      h += '<div class="prper"><div class="prn"><span>' + esc(g) + '</span><b style="color:' + b.k + '">' + num(pr) + ' / día</b></div>' + b.html + '<div class="motivo">' + num(t) + ' paños en ' + d + ' día(s)</div></div>';
    }
    h += '</div>';
  }
  h += '</div><p class="motivo">Promedio = paños del mes ÷ días que trabajó. Verde: llegó a la meta · amarillo: pasó el mínimo · rojo: debajo del mínimo.' + (dias ? '' : '') + '</p></div>';
  $('#prBox').innerHTML = h;
}
function prodCfg() {
  const P = S.prod, box = $('#prCfgBox');
  if (box.innerHTML) { box.innerHTML = ''; return; }
  let h = '<div class="card prcfg"><div class="mhead"><h2>Personal y metas</h2><button class="btn s" type="button" id="prCfgCerrar">Cerrar</button></div>';
  h += '<h3>Meta diaria por persona (paños)</h3><div class="prgrid">' + PR_ET.map(([e, n]) => { const m = P.metas[e] || {meta:12, minimo:8};
    return '<form class="f prmeta" data-prmeta="' + e + '"><b>' + n + '</b><label>Meta<input name="meta" type="number" step="0.5" min="1" value="' + num(m.meta) + '"' + (prMetaEd() ? '' : ' disabled') + '></label><label>Mínimo<input name="minimo" type="number" step="0.5" min="0" value="' + num(m.minimo) + '"' + (prMetaEd() ? '' : ' disabled') + '></label>' + (prMetaEd() ? '<button class="btn s" type="submit">Guardar</button>' : '') + '</form>'; }).join('') + '</div>';
  h += '<h3>Trabajadores</h3><div class="prgrid">' + PR_ET.map(([e, n]) => '<div><b>' + n + '</b>' + (P.per.filter(p => p.etapa === e).map(p => '<div class="prwk' + (p.activo ? '' : ' off') + '"><span>' + esc(p.nombre) + '</span><button class="btn s" type="button" data-prper="' + p.id + '">' + (p.activo ? 'Quitar' : 'Volver a activar') + '</button></div>').join('') || '<div class="motivo">Nadie todavía.</div>') + '</div>').join('') + '</div>';
  h += '<form class="f prnew" id="fProdPer"><label>Nombre<input name="nombre" required placeholder="Nombre y apellido" list="lPers2"></label><label>Etapa<select name="etapa">' + PR_ET.map(([e, n]) => '<option value="' + e + '">' + n + '</option>').join('') + '</select></label><button class="btn p" type="submit">+ Agregar trabajador</button></form></div>';
  box.innerHTML = h;
}
function prodFin(ids, e) {
  const os = ids.split(',').map(i => S.ord.get(i)).filter(Boolean), o = os[0]; if (!o) return; const id = ids, tp = os.reduce((s, x) => s + (+x.panos || 0), 0);
  const per = S.prod.per.filter(p => p.etapa === e && p.activo).map(p => p.nombre);
  $('#mdProdT').textContent = prNom(e) + ' terminada · ' + o.placa;
  $('#mdProdB').innerHTML = '<form class="f" id="fProd"><input type="hidden" name="orden" value="' + esc(id) + '"><input type="hidden" name="etapa" value="' + e + '">' +
    '<p class="motivo" style="margin-top:0">' + esc([o.modelo, o.color].filter(Boolean).join(' · ')) + (os.some(x => x.ot) ? ' · OT ' + os.map(x => x.ot).filter(Boolean).map(esc).join(', ') : '') + ' · etapa actual: <b>' + esc(o.etapa) + '</b></p>' +
    '<label>Quién lo hizo<select name="persona" required><option value="">Elige…</option>' + per.map(p => '<option>' + esc(p) + '</option>').join('') + '</select></label>' +
    (per.length ? '' : '<p class="motivo">No hay trabajadores de ' + prNom(e).toLowerCase() + '. Agrégalos en «⚙ Personal y metas».</p>') +
    '<label>Paños<input name="panos" type="number" step="0.5" min="0" max="60" required value="' + (tp ? num(tp) : '') + '"></label>' +
    '<label>Observación (opcional)<input name="obs" maxlength="200"></label>' +
    '<label class="chk"><input type="checkbox" name="avanzar" checked> Pasar el carro a <b>' + (PR_ET.find(x => x[0] === e) || [])[3] + '</b></label>' +
    '<div class="fx"><button class="btn" type="button" data-close>Cancelar</button><button class="btn p" type="submit">Guardar</button></div></form>';
  const asg = prAsig(os, e), sel = $('#fProd [name=persona]'); if (asg && sel) { if (![...sel.options].some(x => x.value === asg || x.text === asg)) sel.add(new Option(asg, asg)); sel.value = asg; }
  $('#mdProd').classList.add('on');
}
async function guardarProd(f) {
  const fd = new FormData(f), dia = $('#prDia').value || hoyS();
  if (!fd.get('persona')) return toast('Elige quién lo hizo.');
  await guard(async () => {
    const ids = String(fd.get('orden')).split(','), av = !!fd.get('avanzar'); let r = null;
    for (let i = 0; i < ids.length; i++) { // el primero lleva los paños; las otras OT del mismo carro solo avanzan de etapa
      if (i > 0 && !av) break;
      const ri = await q(sb.rpc('prod_registrar', {p_orden:ids[i], p_etapa:fd.get('etapa'), p_persona:fd.get('persona'), p_panos:i ? 0 : +fd.get('panos'), p_obs:fd.get('obs') || null, p_fecha:dia, p_avanzar:av}));
      if (!i) r = ri; const o = S.ord.get(ids[i]); if (o && ri && ri.etapa && ri.etapa !== o.etapa) S.ord.set(o._id, Object.assign({}, o, {etapa:ri.etapa, etapaDesde:hoyS()})); }
    $('#mdProd').classList.remove('on'); await prodLoad(true); prodRender(); if (S.view === 'tv') tvView(); toast('Guardado.' + (r && r.etapa ? ' El carro ahora está en ' + r.etapa + '.' : ''));
  });
}
async function guardarProdPer(f) {
  const fd = new FormData(f);
  await guard(async () => { await q(sb.rpc('prod_guardar_personal', {p_id:null, p_nombre:fd.get('nombre'), p_etapa:fd.get('etapa'), p_activo:true})); await prodLoad(true); $('#prCfgBox').innerHTML = ''; prodCfg(); prodRender(); toast('Trabajador agregado.'); });
}
$('#v-prod').addEventListener('click', async ev => {
  const t = ev.target;
  if (t.closest('#prCfgBtn')) return prodCfg();
  if (t.closest('#prCfgCerrar')) { $('#prCfgBox').innerHTML = ''; return; }
  if (t.closest('#prHoy')) { $('#prDia').value = hoyS(); return prodView(); }
  const fin = t.closest('[data-prfin]'); if (fin) return prodFin(fin.dataset.prfin, fin.dataset.pret);
  const pas = t.closest('[data-prpaso]'); if (pas) return prPasar(pas.dataset.prpaso, pas.dataset.sig);
  const del = t.closest('[data-prdel]'); if (del) { if (!confirm('¿Borrar este registro? El carro no regresa de etapa; si hace falta, cámbiala en su cuadro.')) return;
    return guard(async () => { await q(sb.rpc('prod_borrar', {p_id:+del.dataset.prdel})); await prodLoad(true); prodRender(); toast('Registro borrado.'); }); }
  const pp = t.closest('[data-prper]'); if (pp) { const p = S.prod.per.find(x => String(x.id) === pp.dataset.prper); if (!p) return;
    return guard(async () => { await q(sb.rpc('prod_guardar_personal', {p_id:p.id, p_nombre:p.nombre, p_etapa:p.etapa, p_activo:!p.activo})); await prodLoad(true); $('#prCfgBox').innerHTML = ''; prodCfg(); prodRender(); }); }
});
$('#v-prod').addEventListener('submit', ev => { const f = ev.target.closest('[data-prmeta]'); if (!f) return; ev.preventDefault(); ev.stopPropagation(); const fd = new FormData(f);
  guard(async () => { await q(sb.rpc('prod_guardar_meta', {p_etapa:f.dataset.prmeta, p_meta:+fd.get('meta'), p_minimo:+fd.get('minimo')})); await prodLoad(true); prodRender(); toast('Meta guardada.'); }); });
$('#prDia').addEventListener('change', () => prodView());
document.addEventListener('change', ev => { const t = ev.target.closest('[data-prasig]'); if (!t) return;
  guard(async () => { await q(sb.rpc('prod_asignar', {p_orden:t.dataset.prasig, p_etapa:t.dataset.pret, p_persona:t.value || null})); await prodLoad(true); prodRender();
    toast(t.value ? prNom(t.dataset.pret) + ' asignada a ' + t.value + '.' : 'Se quitó la asignación.'); }); });
document.body.appendChild($('#mdProd'));
// ===== TV del taller (rol PANTALLA): sin montos ni fecha de Gildemeister =====
// fecha de trabajo = FIN TRAB.; si falta, la SUGERIDA
const tvFecha = os => { const ft = os.map(o => o.fTerm).filter(Boolean).sort().pop(); if (ft) return {f:ft, sug:false}; const e = estEntrega(os, hoyS()); return e ? {f:e.f, sug:true} : null; };
const TV_SEC = [['atr', 'ATRASADOS', 'var(--rojo)'], ['hoy', 'TERMINAN HOY', 'var(--nara)'], ['man', 'TERMINAN MAÑANA', 'var(--amar)'], ['pro', 'EN PROCESO', 'var(--cel)'], ['sin', 'SIN FECHA', 'var(--mute)']];
async function loadTV(silencio) {
  $('#conn').classList.add('hide');
  try { const L = await q(sb.rpc('pantalla_tablero')); S.ord = new Map(L.filter(r => r.f_ingreso || r.llegada_ts).map(r => [r.id, fromRow(r)])); await estCargar(); S.tvAt = new Date();
    if ((S.tvArea || 'gen') === 'pin') await prodLoad(true); }
  catch (e) { if (!silencio) toast('No se pudo cargar el tablero: ' + ((e && e.message) || e)); }
  S.loaded = true; renderAll();
  if (!S.tvTimer) S.tvTimer = setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('.modal.on')) loadTV(true); }, 60000);
}
function tvGrupos() {
  const hoy = hoyS(), m = pd(hoy); m.setDate(m.getDate() + 1); const man = ymd(m), G = new Map();
  for (const o of S.ord.values()) { const k = norm(o.placa) || o._id; if (!G.has(k)) G.set(k, []); G.get(k).push(o); }
  return [...G.values()].map(os => { const o = os[0], fe = tvFecha(os), f = fe && fe.f;
    const sec = !f ? 'sin' : f < hoy ? 'atr' : f === hoy ? 'hoy' : f === man ? 'man' : 'pro';
    const pl = [...new Set(os.map(x => (x.planchador || '').trim()).filter(x => x && !NOPERS.includes(x.toUpperCase())))], pi = [...new Set(os.map(x => (x.pintor || '').trim()).filter(x => x && !NOPERS.includes(x.toUpperCase())))];
    return {os, o, fe, sec, pl, pi, h:os.reduce((a, x) => a + (+x.horas || 0), 0), p:os.reduce((a, x) => a + (+x.panos || 0), 0), fi:os.map(x => x.fIngreso).filter(Boolean).sort()[0] || '',
      et:[...new Set(os.map(x => x.etapa).filter(Boolean))].join(' / ')}; });
}
function tvView() {
  const area = S.tvArea || 'gen', ahora = new Date();
  $('#tvReloj').innerHTML = '<b>' + ahora.toLocaleTimeString('es-PE', {hour:'2-digit', minute:'2-digit'}) + '</b><span>' + ahora.toLocaleDateString('es-PE', {weekday:'long', day:'numeric', month:'long'}) + '</span>';
  $('#tvSeg').innerHTML = [['gen', 'Tablero general'], ['pin', 'Pintura']].map(([k, t]) => '<button type="button" role="tab" data-tvarea="' + k + '" aria-selected="' + (area === k) + '"' + (area === k ? ' class="on"' : '') + '>' + t + '</button>').join('');
  $('#tvAct').textContent = S.tvAt ? 'Actualizado ' + S.tvAt.toLocaleTimeString('es-PE', {hour:'2-digit', minute:'2-digit'}) + ' · se actualiza solo cada minuto' : '';
  $('#tvBuscaW').classList.toggle('hide', area !== 'gen');
  if (area === 'pin') return tvPintura();
  const qn = norm($('#tvQ').value), hoy = hoyS(), G = tvGrupos();
  const fila = g => { const d = g.fe ? hab(hoy, g.fe.f) : null;
    return '<div class="tvrow" style="--k:' + (TV_SEC.find(s => s[0] === g.sec) || [])[2] + '"><div class="tvpl"><b>' + esc(g.o.placa) + '</b>' + pzTag(g.os) + '<span>' + esc([g.o.modelo, g.o.color].filter(Boolean).join(' · ')) + '</span></div>' +
      '<div class="tvw"><small>Planchado</small><b>' + (g.pl.length ? esc(g.pl.join(', ')) : '—') + '</b>' + (g.h ? '<span>' + nfmt(g.h) + ' h</span>' : '') + '</div>' +
      '<div class="tvw"><small>Pintura</small><b>' + (g.pi.length ? esc(g.pi.join(', ')) : '—') + '</b>' + (g.p ? '<span>' + nfmt(g.p) + ' paños</span>' : '') + '</div>' +
      '<div class="tvet">' + esc(g.et || '—') + '</div>' +
      '<div class="tvf">' + (g.fe ? '<b>' + fmt(g.fe.f) + '</b><span>' + (g.fe.sug ? 'sugerida · ' : '') + (d < 0 ? (-d) + ' día(s) de atraso' : d === 0 ? 'hoy' : 'en ' + d + ' día(s)') + '</span>' : '<b>—</b><span>sin fecha</span>') + '</div></div>'; };
  let h = '';
  if (qn) { const R = G.filter(g => norm(g.o.placa).includes(qn));
    h += '<div class="tvres">' + (R.length ? R.map(fila).join('') : '<div class="empty">La placa «' + esc($('#tvQ').value) + '» no está en el taller.</div>') + '</div>'; }
  else for (const [k, t, c] of TV_SEC) { const L = G.filter(g => g.sec === k).sort((a, b) => String(a.fe ? a.fe.f : '9').localeCompare(String(b.fe ? b.fe.f : '9')) || a.fi.localeCompare(b.fi));
    if (!L.length) continue; h += '<h2 class="tvsec" style="--k:' + c + '">' + t + ' <span>' + L.length + '</span></h2>' + L.map(fila).join(''); }
  $('#tvBox').innerHTML = '<div class="tvhead"><span>Placa</span><span>Planchado</span><span>Pintura</span><span>Etapa</span><span>Fin de trabajo</span></div>' + (h || '<div class="empty">No hay carros en el taller.</div>');
}
function tvPintura() {
  if (!S.prod) { $('#tvBox').innerHTML = '<div class="empty">Cargando pintura…</div>'; prodLoad(true).then(() => S.view === 'tv' && tvView()); return; }
  const P = S.prod, hoy = hoyS(), avDia = P.av.filter(a => a.fecha === hoy && +a.panos > 0), fp = S.tvPintor || '';
  const pintores = [...new Set([...P.per.filter(p => p.activo).map(p => p.nombre), ...[...S.ord.values()].map(o => (o.pintor || '').trim().toUpperCase()).filter(x => x && !NOPERS.includes(x))])].sort();
  let h = '<div class="tvchips">' + [''].concat(pintores).map(p => '<button type="button" class="chipal' + (fp === p ? ' on' : '') + '" data-tvpin="' + esc(p) + '">' + (p ? esc(p) : 'Todos') + '</button>').join('') + '</div>';
  h += '<div class="prgrid tvmeta">' + PR_ET.map(([e, n]) => { const m = P.metas[e] || {meta:12, minimo:8}, gente = [...new Set([...P.per.filter(p => p.etapa === e && p.activo).map(p => p.nombre), ...avDia.filter(a => a.etapa === e).map(a => a.persona)])];
    return '<div class="card prcol"><div class="prh"><b>' + n + ' · hoy</b><span class="motivo">meta ' + num(m.meta) + ' paños</span></div>' + (gente.length ? gente.map(g => { const v = avDia.filter(a => a.etapa === e && a.persona === g).reduce((s, a) => s + +a.panos, 0), b = prBar(v, m);
      return '<div class="prper"><div class="prn"><span>' + esc(g) + '</span><b style="color:' + b.k + '">' + num(v) + ' / ' + num(m.meta) + '</b></div>' + b.html + '</div>'; }).join('') : '<div class="motivo">Sin trabajadores cargados.</div>') + '</div>'; }).join('') + '</div>';
  h += '<div class="prgrid">' + PR_ET.map(([e, n, grupo]) => { const Gm = new Map();
    [...S.ord.values()].filter(o => grupo.includes(o.etapa)).forEach(o => { const k = norm(o.placa) || o._id; (Gm.get(k) || Gm.set(k, []).get(k)).push(o); });
    const L = [...Gm.values()].filter(os => !fp || prAsig(os, e) === fp || (!prAsig(os, e) && os.some(o => (o.pintor || '').trim().toUpperCase() === fp))).sort((a, b) => String(a[0].etapaDesde || '9').localeCompare(String(b[0].etapaDesde || '9')));
    return '<div class="card prcol"><div class="prh"><b>' + n + '</b><span class="pill" style="background:var(--cel)">' + L.length + '</span></div>' + (L.length ? L.map(os => { const o = os[0], pa = os.reduce((s, x) => s + (+x.panos || 0), 0), fe = tvFecha(os);
      return '<div class="prcar"><div><div class="prpl">' + esc(o.placa) + pzTag(os) + '</div><div class="motivo">' + esc([o.modelo, o.color].filter(Boolean).join(' · ')) + '</div><div class="motivo">' + (pa ? '<b>' + num(pa) + ' paños</b>' : '') + (o.pintor ? ' · ' + esc(o.pintor) : '') + (fe ? ' · termina ' + fmt(fe.f) : '') + '</div>' + prPasoHTML(os, e) + (prAsig(os, e) ? '<div class="prasig tvas">👤 <b>' + esc(prAsig(os, e)) + '</b></div>' : '') + '</div>' +
        '<button class="btn p prfin" type="button" data-prfin="' + esc(os.map(x => x._id).join(',')) + '" data-pret="' + e + '">Terminó ✓</button></div>'; }).join('') : '<div class="motivo">No hay carros en esta etapa.</div>') + '</div>'; }).join('') + '</div>';
  $('#tvBox').innerHTML = h;
}
// ===== Trabajos por persona (jefe) =====
function tperView() {
  const esp = S.tpEsp || 'PLANCHADO', E = ESP[esp], hoy = hoyS(), mes = hoy.slice(0, 7), abiertos = new Set(enTaller(hoy).map(o => o._id));
  const per = new Map(); trabBase().forEach(({t, o}) => { const n = (t[E.campo] || '').toUpperCase().trim(), c = +t[E.cant] || 0; if (!n || NOPERS.includes(n)) return;
    const ab = abiertos.has(o._id), en = !ab && o.estado === 'ENTREGADO' && String(o.fSalida || '').slice(0, 7) === mes; if (!ab && !en) return;
    if (!per.has(n)) per.set(n, {ab:[], en:[]}); per.get(n)[ab ? 'ab' : 'en'].push({t, o, c}); });
  const L = [...per].sort((a, b) => a[0].localeCompare(b[0])); let sel = S.tpPer && per.has(S.tpPer) ? S.tpPer : (L[0] || [''])[0]; S.tpPer = sel;
  $('#tpSeg').innerHTML = [['PLANCHADO', 'Planchadores (horas)'], ['PINTURA', 'Pintores (paños)']].map(([k, t]) => '<button type="button" role="tab" data-tpesp="' + k + '" aria-selected="' + (esp === k) + '"' + (esp === k ? ' class="on"' : '') + '>' + t + '</button>').join('');
  $('#tpPers').innerHTML = L.length ? L.map(([n, r]) => '<button type="button" class="chipal' + (n === sel ? ' on' : '') + '" data-tpper="' + esc(n) + '">' + esc(n) + ' <b>' + r.ab.length + '</b></button>').join('') : '<div class="motivo">No hay trabajos asignados.</div>';
  if (!sel) { $('#tpBox').innerHTML = ''; return; }
  const r = per.get(sel), sm = a => a.reduce((s, x) => s + x.c, 0);
  const card = x => { const o = x.o, fe = tvFecha([o]), d = fe ? hab(hoy, fe.f) : null;
    return '<div class="tpc" data-id="' + esc(o._id) + '"><div class="tpl"><b>' + esc(o.placa) + '</b><span>' + esc([o.modelo, o.color].filter(Boolean).join(' · ')) + (o.ot ? ' · OT ' + esc(o.ot) : '') + '</span></div>' +
      '<div class="tpn"><b>' + nfmt(x.c) + ' ' + E.u + '</b>' + (x.t.tipo && x.t.tipo !== 'ORIGINAL' ? '<span>' + esc(x.t.tipo) + (x.t.sinPago ? ' · sin pago' : '') + '</span>' : '') + '</div>' +
      '<div class="tpe">' + esc(o.etapa || '—') + '<span>ingresó ' + (fmt(o.fIngreso) || '—') + '</span></div>' +
      '<div class="tpf">' + (o.estado === 'ENTREGADO' ? '<b>' + fmt(o.fSalida) + '</b><span>entregado</span>' : fe ? '<b>' + fmt(fe.f) + '</b><span>' + (fe.sug ? 'sugerida · ' : 'fin de trabajo · ') + (d < 0 ? (-d) + ' d de atraso' : d === 0 ? 'hoy' : 'en ' + d + ' d') + '</span>' : '<b>—</b><span>sin fecha</span>') + '</div></div>'; };
  const ord = a => a.sort((x, y) => String((tvFecha([x.o]) || {}).f || '9').localeCompare(String((tvFecha([y.o]) || {}).f || '9')));
  $('#tpBox').innerHTML = '<div class="tphero"><div><b>' + esc(sel) + '</b><span>' + (esp === 'PLANCHADO' ? 'Planchador' : 'Pintor') + '</span></div>' +
    '<div><b>' + r.ab.length + '</b><span>carros en el taller</span></div><div><b>' + nfmt(sm(r.ab)) + ' ' + E.u + '</b><span>por hacer</span></div><div><b>' + nfmt(sm(r.en)) + ' ' + E.u + '</b><span>entregado este mes (' + r.en.length + ')</span></div></div>' +
    '<h3 class="rph">En el taller (' + r.ab.length + ')</h3>' + (r.ab.length ? ord(r.ab).map(card).join('') : '<div class="motivo">Sin carros en el taller.</div>') +
    (r.en.length ? '<details class="rprec"><summary>Entregados este mes (' + r.en.length + ')</summary>' + r.en.sort((a, b) => String(b.o.fSalida).localeCompare(String(a.o.fSalida))).map(card).join('') + '</details>' : '');
}
document.addEventListener('click', ev => { const t = ev.target;
  const ta = t.closest('[data-tvarea]'); if (ta) { S.tvArea = ta.dataset.tvarea; try { localStorage.setItem('lenoirTvArea', S.tvArea); } catch (e) {} if (S.tvArea === 'pin' && !S.prod) prodLoad(true).then(tvView); tvView(); return; }
  const tp = t.closest('[data-tvpin]'); if (tp) { S.tvPintor = tp.dataset.tvpin; tvView(); return; }
  if (t.closest('#tvFull')) { const d = document.documentElement; if (!document.fullscreenElement) { (d.requestFullscreen || d.webkitRequestFullscreen || (() => {})).call(d); } else (document.exitFullscreen || (() => {})).call(document); return; }
  const pas = t.closest('#v-tv [data-prpaso]'); if (pas) return prPasar(pas.dataset.prpaso, pas.dataset.sig);
  const fin = t.closest('#v-tv [data-prfin]'); if (fin) { if (!S.prod) return; prodFin(fin.dataset.prfin, fin.dataset.pret); return; }
  const te = t.closest('[data-tpesp]'); if (te) { S.tpEsp = te.dataset.tpesp; S.tpPer = null; tperView(); return; }
  const tpp = t.closest('[data-tpper]'); if (tpp) { S.tpPer = tpp.dataset.tpper; tperView(); return; }
  const tc = t.closest('#v-tper .tpc[data-id]'); if (tc && S.ord.has(tc.dataset.id)) { ficha(tc.dataset.id); return; }
});
document.addEventListener('input', ev => { if (ev.target.id === 'tvQ') tvView(); if (ev.target.id === 'corPl') corBuscar(); });
setInterval(() => { if (S.view === 'tv' && S.loaded) { const r = $('#tvReloj'); if (r) { const a = new Date(); r.querySelector('b').textContent = a.toLocaleTimeString('es-PE', {hour:'2-digit', minute:'2-digit'}); } } }, 20000);
// ===== Cierre de quincena: carros que salieron en un rango de fechas, para cerrar sus órdenes =====
const qnaRango = (y, m, mitad) => { const mm = String(m).padStart(2, '0'), fin = new Date(y, m, 0).getDate(); return mitad === 1 ? [y + '-' + mm + '-01', y + '-' + mm + '-15'] : [y + '-' + mm + '-16', y + '-' + mm + '-' + fin]; };
function qnaOpciones() { const h = pd(hoyS()), y = h.getFullYear(), m = h.getMonth() + 1, d = h.getDate(), MES = ['ene','feb','mar','abr','may','jun','jul','ago','set','oct','nov','dic'], R = [];
  let yy = y, mm = m, mit = d <= 15 ? 1 : 2;
  for (let i = 0; i < 4; i++) { const [a, b] = qnaRango(yy, mm, mit); R.push([a, b, (mit === 1 ? '1–15' : '16–' + b.slice(8)) + ' ' + MES[mm - 1]]); if (mit === 2) mit = 1; else { mit = 2; mm--; if (!mm) { mm = 12; yy--; } } }
  return R; }
async function cierreView() {
  if (!S.cq) { const [a, b] = qnaOpciones()[0]; S.cq = {desde:a, hasta:b}; }
  const {desde, hasta} = S.cq, OS = [...S.ord.values()].filter(o => { const s = salD(o); return s && s >= desde && s <= hasta; });
  $('#otSub').textContent = 'Carros que salieron entre dos fechas: revisa lo que se cobra y cierra cada orden.';
  const ids = OS.map(o => o._id), key = desde + '|' + hasta + '|' + ids.length;
  if (S.cqKey !== key) { S.cqKey = key; $('#otBox').innerHTML = '<div class="card motivo">Cargando…</div>';
    const [cab, lin] = ids.length ? await Promise.all([soft(q(sb.from('ot_ordenes').select('orden_id,estado,f_cierre').in('orden_id', ids))), soft(q(sb.from('ot_mano_obra').select('orden_id,codigo,cantidad,pago,precio,dscto,costo_total').in('orden_id', ids)))]) : [[], []];
    S.cqCab = new Map(cab.map(r => [r.orden_id, r])); S.cqLin = new Map(); lin.forEach(l => { (S.cqLin.get(l.orden_id) || S.cqLin.set(l.orden_id, []).get(l.orden_id)).push(l); });
    if (S.cq.desde !== desde || S.cq.hasta !== hasta) return; }
  const money = can('money'), Q = qnaOpciones();
  const rows0 = OS.map(o => { const c = S.cqCab.get(o._id), L = S.cqLin.get(o._id) || [], ts = (S.trab && S.trab.get(o._id)) || [];
    let ch, cp, monto = null;
    if (L.length) { ch = Math.round(L.filter(l => l.codigo === '01').reduce((s, l) => s + otNum(l.cantidad), 0) * 10000) / 10000; cp = Math.round(L.filter(l => l.codigo === '02').reduce((s, l) => s + otNum(l.cantidad), 0) * 10000) / 10000; monto = L.reduce((s, l) => s + otLinea(l).sub, 0); }
    else { const ms = ts.map(t => S.montos && S.montos.get(t._id)).filter(Boolean); ch = ms.length ? ms.reduce((s, m) => s + (+m.h_cobro || 0), 0) : null; cp = ms.length ? ms.reduce((s, m) => s + (+m.p_cobro || 0), 0) : null; monto = ms.length ? ms.reduce((s, m) => s + (+m.valor || 0), 0) : null; }
    const cerr = c && c.estado === 'CERRADA', falta = [!o.pc && 'sin PC', !String(o.ot || '').trim() && 'sin OT'].filter(Boolean);
    return {o, c, cerr, falta, ch, cp, monto, s:salD(o), app:!!c}; }).sort((a, b) => String(a.s).localeCompare(String(b.s)) || norm(a.o.placa).localeCompare(norm(b.o.placa)));
  // filtro por sede (una o varias): cuenta, lista y Excel usan solo las sedes elegidas
  const sedeDe = o => String(o.sede || '').trim().toUpperCase() || 'SIN SEDE', cntS = {};
  rows0.forEach(r => { const k = sedeDe(r.o); cntS[k] = (cntS[k] || 0) + 1; });
  S.cqSede = (S.cqSede || []).filter(k => cntS[k]);
  const rowsS = S.cqSede.length ? rows0.filter(r => S.cqSede.includes(sedeDe(r.o))) : rows0;
  // vehículo o piezas sueltas
  const nPz = rowsS.filter(r => esPieza(r.o)).length; if (!nPz && S.cqTipo === 'P') S.cqTipo = '';
  const rows = S.cqTipo === 'P' ? rowsS.filter(r => esPieza(r.o)) : S.cqTipo === 'U' ? rowsS.filter(r => !esPieza(r.o)) : rowsS;
  S.cqRows = rows; const nC = rows.filter(r => r.cerr).length, nPC = rows.filter(r => r.falta.length).length, tot = rows.reduce((s, r) => s + (r.monto || 0), 0);
  let h = '<div class="cqtop"><button class="btn" type="button" id="cqVolver">← Órdenes</button><div class="otfil">' + Q.map(([a, b, t]) => '<button type="button" class="chipal' + (a === desde && b === hasta ? ' on' : '') + '" data-cqq="' + a + '|' + b + '">' + t + '</button>').join('') + '</div>' +
    '<label class="cqr">Desde<input type="date" id="cqD" value="' + desde + '"></label><label class="cqr">Hasta<input type="date" id="cqH" value="' + hasta + '"></label><button class="btn" type="button" id="cqXls">Exportar a Excel</button></div>';
  const sedes = Object.keys(cntS).sort((a, b) => cntS[b] - cntS[a] || a.localeCompare(b));
  if (sedes.length > 1 || S.cqSede.length) h += '<div class="otfil cqsedes"><span class="cqsl">Sede</span><button type="button" class="chipal' + (S.cqSede.length ? '' : ' on') + '" data-cqsede="">Todas <b>' + rows0.length + '</b></button>' +
    sedes.map(k => '<button type="button" class="chipal' + (S.cqSede.includes(k) ? ' on' : '') + '" data-cqsede="' + esc(k) + '">' + esc(k) + ' <b>' + cntS[k] + '</b></button>').join('') + '</div>';
  if (nPz) h += '<div class="otfil cqsedes"><span class="cqsl">Tipo</span>' + [['', 'Todo', rowsS.length], ['U', 'Vehículos', rowsS.length - nPz], ['P', 'Piezas sueltas', nPz]].map(([k, t, n]) => '<button type="button" class="chipal' + ((S.cqTipo || '') === k ? ' on' : '') + '" data-cqtipo="' + k + '">' + t + ' <b>' + n + '</b></button>').join('') + '</div>';
  h += '<div class="cqhero"><div><b>' + rows.length + '</b><span>carros salieron</span></div><div class="cqok"><b>' + nC + '</b><span>cerradas</span></div><div class="cqno"><b>' + (rows.length - nC) + '</b><span>por cerrar</span></div><div class="' + (nPC ? 'cqno' : '') + '"><b>' + nPC + '</b><span>sin PC u OT</span></div>' + (money ? '<div><b>S/ ' + s2(tot) + '</b><span>se cobra (sin IGV)</span></div>' : '') + '</div>';
  if (rows.length) h += '<div class="cqley"><span><i style="background:var(--rojo)"></i>Falta PC u OT</span><span><i style="background:var(--nara)"></i>Por cerrar</span><span><i style="background:var(--verde)"></i>Cerrada</span></div>';
  h += rows.length ? '<div class="cqlist">' + rows.map(r => { const o = r.o;
    return '<div class="cqrow' + (r.falta.length ? ' bad' : r.cerr ? ' ok' : '') + '"><div class="cqpl"><b>' + esc(o.placa) + '</b><span>' + esc([o.modelo, o.color].filter(Boolean).join(' · ')) + '</span>' + (o.sede ? '<i class="cqsede">' + esc(o.sede) + '</i>' : '') + pzTag(o) + '</div>' +
      '<div class="cqot"><b>' + (o.ot ? 'OT ' + esc(o.ot) : '<span class="cqbad">sin OT</span>') + '</b><span>' + (o.pc ? 'PC ' + esc(o.pc) : '<span class="cqbad">sin PC</span>') + '</span></div>' +
      '<div class="cqs"><b>' + fmt(r.s) + '</b><span>salió</span></div>' +
      '<div class="cqw"><span>Se paga</span><b>' + esc(o.planchador || '—') + ' · ' + nfmt(+o.horas || 0) + ' h</b><b>' + esc(o.pintor || '—') + ' · ' + nfmt(+o.panos || 0) + ' paños</b></div>' +
      '<div class="cqw"><span>Se cobra</span>' + (r.ch == null ? '<b class="mu">—</b>' : '<b>' + n4(r.ch) + ' h · ' + n4(r.cp) + ' paños</b>') + (money && r.monto != null ? '<b>S/ ' + s2(r.monto) + '</b>' : '') + '</div>' +
      '<div class="cqe">' + (r.cerr ? '<span class="pill" style="background:var(--verde)">CERRADA</span>' + (r.c.f_cierre ? '<span>' + fmt(r.c.f_cierre) + '</span>' : '') : '<span class="pill cqpor" style="background:var(--nara)">POR CERRAR</span>') +
        '<button class="btn s' + (r.cerr ? '' : ' p') + '" type="button" data-cqabrir="' + esc(o._id) + '">' + (r.cerr ? 'Ver orden' : 'Abrir y cerrar') + '</button></div></div>'; }).join('') + '</div>'
    : '<div class="card motivo" style="text-align:center">Ningún carro salió entre el ' + fmt(desde) + ' y el ' + fmt(hasta) + '.<br>Solo cuentan los carros con salida registrada por el chofer o con fecha de salida.</div>';
  h += '<p class="motivo">Para cerrar: «Abrir y cerrar» → corrige en Mano de obra lo que se cobra → «Guardar» → abajo, en Observaciones y cierre, «Cerrar orden». Lo que se paga a los trabajadores no cambia.</p>';
  $('#otBox').innerHTML = h;
}
function cierreXls() { const R = S.cqRows || [], money = can('money');
  xls('Cierre_' + S.cq.desde + '_al_' + S.cq.hasta + ((S.cqSede || []).length ? '_' + S.cqSede.join('-').replace(/[^A-Z0-9-]+/gi, '') : '') + (S.cqTipo === 'P' ? '_piezas' : S.cqTipo === 'U' ? '_vehiculos' : '') + '.xlsx', ['PLACA','TIPO','MODELO','SEDE','OT','PC','SALIDA','PLANCHADOR','HORAS PAGO','PINTOR','PAÑOS PAGO','HORAS COBRO','PAÑOS COBRO'].concat(money ? ['MONTO SIN IGV'] : []).concat(['ESTADO','F. CIERRE']),
    R.map(r => [r.o.placa, esPieza(r.o) ? 'PIEZAS SUELTAS' : 'VEHÍCULO', r.o.modelo || '', r.o.sede || '', r.o.ot || '', r.o.pc || '', fmt(r.s), r.o.planchador || '', +r.o.horas || 0, r.o.pintor || '', +r.o.panos || 0, r.ch ?? '', r.cp ?? ''].concat(money ? [r.monto != null ? Math.round(r.monto * 100) / 100 : ''] : []).concat([r.cerr ? 'CERRADA' : 'POR CERRAR', r.c && r.c.f_cierre ? fmt(r.c.f_cierre) : '']))); }
document.addEventListener('click', ev => { const t = ev.target; if (!t.closest('#v-ot')) return;
  if (t.closest('#otCierre')) { S.otModo = 'cierre'; S.ot = null; S.cqKey = null; cierreView(); return; }
  if (t.closest('#cqVolver')) { S.otModo = null; otView(); return; }
  const qq = t.closest('[data-cqq]'); if (qq) { const [a, b] = qq.dataset.cqq.split('|'); S.cq = {desde:a, hasta:b}; cierreView(); return; }
  if (t.closest('#cqXls')) { cierreXls(); return; }
  const tq = t.closest('[data-cqtipo]'); if (tq) { S.cqTipo = tq.dataset.cqtipo; cierreView(); return; }
  const sd = t.closest('[data-cqsede]'); if (sd) { const k = sd.dataset.cqsede, L = S.cqSede || []; S.cqSede = !k ? [] : L.includes(k) ? L.filter(x => x !== k) : L.concat(k); cierreView(); return; }
  const ab = t.closest('[data-cqabrir]'); if (ab) { S.ot = null; otAbrir(ab.dataset.cqabrir); return; }
});
document.addEventListener('change', ev => { const t = ev.target; if (t.id === 'cqD' || t.id === 'cqH') { const a = $('#cqD').value, b = $('#cqH').value; if (a && b && a <= b) { S.cq = {desde:a, hasta:b}; cierreView(); } } });
function renderAll() {
  if (!S.loaded) return; navRole();
  if (isEd()) { fillFilters(); tablero(); atencion(); config();
    if (S.view === 'mov') movView(); if (S.view === 'ronda') ronda(); if (S.view === 'meta') metaView(); if (S.view === 'asig') asigView(); if (S.view === 'liq') liqView(); if (S.view === 'config') catView(); if (S.view === 'repuestos') repuestos(); if (S.view === 'dashboard') dashboard(); if (S.view === 'historial') historial(); if (S.view === 'prod') { if (!S.prod) { if (!S.prodCargando) { S.prodCargando = true; prodView().finally(() => { S.prodCargando = false; }); } } else if (!document.querySelector('#mdProd.on')) prodRender(); } if (S.view === 'pre' && !S.pre && document.activeElement?.id !== 'preQ') preView();
    if (S.view === 'ot' && !S.ot && S.otModo !== 'cierre') { if (!S.otLista) { if (!S.otCargando) otView(); } else if (document.activeElement?.id !== 'otQ') otLista(); }
    if (S.ficha && !S.fDirty) ficha(S.ficha, true); }
  if (S.view === 'mis') misView(); if (S.view === 'chofer') choferView(); if (S.view === 'tv') tvView(); if (S.view === 'tper' && isEd()) tperView();
}
let rq = 0; const schedule = () => { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; renderAll(); }); };
function go(v) { closeF(); document.querySelectorAll('.modal.on').forEach(m => m.classList.remove('on')); S.view = v; renderAll(); if (v === 'ronda' && isEd()) loadRondas(); if (v === 'meta' && S.metaDia) delete S.metaDia[mesDe('#mtMes')]; if (v === 'buscar') { buscarPlaca(); $('#bqQ').focus(); } if (v === 'ot') otView(); if (v === 'pre') preView(); if (v === 'prod') prodView(true); window.scrollTo(0, 0); }
const ALLV = ['tablero','atencion','mov','ronda','prod','tv','tper','ot','pre','repuestos','meta','asig','liq','dashboard','historial','config','chofer','mis','buscar'];
document.addEventListener('click', ev => { const t = ev.target; if (t.closest('#bDni')) buscarDni();
  const cl = t.closest('[data-catl]'); if (cl) { S.catL = cl.dataset.catl; catView(); return; }
  const ce = t.closest('[data-catedit]'); if (ce) { editCompleto(ce.dataset.catedit); return; }
  const ct = t.closest('[data-cattog]'); if (ct) { const r = S.catRows.find(x => x.id === +ct.dataset.cattog); if (r) setCatActivo(r.id, !r.activo).then(catView); return; } });
document.addEventListener('input', ev => { const t = ev.target; if (t.name === 'dni' && t.closest('#fCat')) { const v = t.value.replace(/\D/g, '').slice(0, 8); if (v !== t.value) t.value = v; if (v.length === 8) buscarDni(); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.name === 'dni' && ev.target.closest('#fCat')) { ev.preventDefault(); buscarDni(); } });
document.addEventListener('click', ev => {
  if (ev.target.closest('#bAnio')) { anioAbrir(); return; }
  const nv = ev.target.closest('#bNieve');
  if (nv) { const on = !nieveOn(); try { localStorage.setItem('lenoir.nieve', on ? '1' : '0'); } catch (e) {} nv.setAttribute('aria-pressed', on); nv.innerHTML = '❄<span> Nieve ' + (on ? 'activada' : 'apagada') + '</span>'; nieve(); return; }
  const sn = ev.target.closest('#bSon');
  if (sn) { const on = !sonidoOn(); try { localStorage.setItem('lenoir.sonido', on ? '1' : '0'); } catch (e) {} sn.setAttribute('aria-pressed', on); sn.innerHTML = on ? '🔔<span> Sonido activado</span>' : '🔕<span> Sonido apagado</span>'; if (on) sonar(1, true); toast(on ? 'Sonido activado: los avisos van a sonar.' : 'Sonido apagado: los avisos solo parpadean.'); return; }
  const av = ev.target.closest('.aviso'); if (!av) return;
  if (ev.target.closest('.avx') || !av.dataset.oid) { av.remove(); return; }
  av.remove(); if (S.ord.has(av.dataset.oid)) ficha(av.dataset.oid);
});
document.addEventListener('click', ev => { const g = ev.target.closest('.vtab [data-go]'); if (g && !g.classList.contains('on')) location.hash = '#' + g.dataset.go; });
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (ALLV.includes(v)) go(v); });

/* ---------- nieve navideña en el menú: del 1 de diciembre al 6 de enero, se puede apagar ---------- */
const esNavidad = () => { const d = hoyS().slice(5); return d >= '12-01' || d <= '01-06'; };
const nieveOn = () => { try { return localStorage.getItem('lenoir.nieve') !== '0'; } catch (e) { return true; } };
function nieve() {
  const nav = $('#nav'); if (!nav) return; let L = nav.querySelector('.nieve');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!esNavidad() || !nieveOn() || document.body.classList.contains('tvmode')) { if (L) L.remove(); return; }
  if (L) return;
  L = document.createElement('div'); L.className = 'nieve'; L.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 34; i++) { const c = document.createElement('i'), z = 2 + Math.random() * 4;
    c.style.cssText = 'left:' + (Math.random() * 100).toFixed(1) + '%;width:' + z.toFixed(1) + 'px;height:' + z.toFixed(1) + 'px;opacity:' + (0.45 + Math.random() * 0.45).toFixed(2) + ';' +
      (quieto ? 'top:' + (Math.random() * 100).toFixed(1) + '%;animation:none' : 'animation-duration:' + (9 + Math.random() * 10).toFixed(1) + 's,' + (3 + Math.random() * 3).toFixed(1) + 's;animation-delay:-' + (Math.random() * 18).toFixed(1) + 's,-' + (Math.random() * 3).toFixed(1) + 's');
    L.appendChild(c); }
  nav.prepend(L);
}
/* ---------- más cosas de fiestas (mismas fechas que la nieve) ---------- */
// saludo con cuenta regresiva, gorrito en la pestaña y «Tu año en Lenoir» (v107: sin corona ni luces)
function fiestas() {
  const nav = $('#nav'), on = esNavidad() && !document.body.classList.contains('tvmode');
  document.body.classList.toggle('xmas', on);
  // cinta de regalo color vino en la esquina de arriba del menú
  if (nav && on && !nav.querySelector('.cinta')) nav.insertAdjacentHTML('afterbegin', '<svg class="cinta" viewBox="0 0 90 90" aria-hidden="true"><path d="M34 0 L90 56 L90 76 L14 0 Z" fill="#7a1f2b"/><path d="M34 0 L90 56 M14 0 L90 76" stroke="#c9a46a" stroke-width=".9"/>' +
    '<g transform="translate(62 30) rotate(45)"><path d="M0 0 C-17 -13 -25 -2 -13 6 Z" fill="#8e2633" stroke="#c9a46a" stroke-width=".9"/><path d="M0 0 C17 -13 25 -2 13 6 Z" fill="#8e2633" stroke="#c9a46a" stroke-width=".9"/><path d="M-2 3 L-8 16 M2 3 L8 16" stroke="#7a1f2b" stroke-width="5"/><path d="M-2 3 L-8 16 M2 3 L8 16" stroke="#c9a46a" stroke-width=".7" stroke-dasharray="0" fill="none" opacity=".0"/><circle r="4.2" fill="#7a1f2b" stroke="#c9a46a" stroke-width=".9"/></g></svg>');
  if (nav && !on) nav.querySelector('.cinta')?.remove();
  // saludo debajo del logo
  const br = nav && nav.querySelector('.brand'); let sg = br && br.querySelector('.saludo');
  if (br && on) { if (!sg) { sg = document.createElement('div'); sg.className = 'saludo'; br.appendChild(sg); } saludoTxt(); }
  else if (sg) sg.remove();
  // gorrito en el ícono de la pestaña
  const ic = document.querySelector('link[rel="icon"]');
  if (ic && on && !ic.dataset.xmas) { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(img, 6, 10, 54, 54);
      x.fillStyle = '#d23b3b'; x.beginPath(); x.moveTo(14, 22); x.quadraticCurveTo(30, -4, 52, 6); x.lineTo(46, 22); x.closePath(); x.fill();
      x.fillStyle = '#fff'; x.fillRect(11, 19, 39, 7); x.beginPath(); x.arc(53, 7, 5, 0, 7); x.fill();
      try { ic.dataset.orig = ic.href; ic.href = c.toDataURL('image/png'); ic.dataset.xmas = '1'; } catch (e) {} }; img.src = ic.href; }
  // botón «Tu año» y la tarjeta la primera vez (del 26 de diciembre al 6 de enero)
  const who = $('#who'), d = hoyS().slice(5), ver = on && (d >= '12-26' || d <= '01-06');
  if (who && ver && !$('#bAnio')) who.querySelector('#bOut')?.insertAdjacentHTML('beforebegin', '<button type="button" class="bson" id="bAnio" title="Tu año en Lenoir">🎁<span> Tu año ' + anioRes() + '</span></button>');
  if (ver) { let k = ''; try { k = localStorage.getItem('lenoir.anio' + anioRes()); } catch (e) {} if (!k) setTimeout(anioAbrir, 1500); }
}
const anioRes = () => { const h = hoyS(); return +h.slice(0, 4) - (h.slice(5) <= '01-06' ? 1 : 0); };
let saludoT = 0;
function saludoTxt() {
  const sg = document.querySelector('#nav .saludo'); if (!sg) return; clearTimeout(saludoT);
  const n = S.nom1 ? ', ' + esc(S.nom1) : '', h = hoyS(), d = h.slice(5), y = +h.slice(0, 4), ahora = new Date();
  let t;
  if (d >= '12-24' && d <= '12-25') t = '¡Feliz Navidad' + n + '! 🎄';
  else if (d === '12-31') { const fin = new Date(ahora.toLocaleString('en-US', {timeZone:'America/Lima'})), m = (24 * 60) - (fin.getHours() * 60 + fin.getMinutes()), hh = Math.floor(m / 60), mm = m % 60;
    t = 'Faltan ' + (hh ? hh + ' h ' : '') + mm + ' min para el ' + (y + 1) + ' 🎆'; saludoT = setTimeout(saludoTxt, 30000); }
  else if (d >= '12-26') { const k = Math.round((Date.UTC(y, 11, 31) - Date.UTC(y, +d.slice(0, 2) - 1, +d.slice(3))) / 864e5) + 1; t = 'Faltan ' + k + ' días para el ' + (y + 1) + ' 🎆'; }
  else if (d <= '01-06') t = '¡Feliz ' + y + n + '! 🎉';
  else t = 'Felices fiestas' + n + ' 🎄';
  sg.innerHTML = t;
}
// fuegos artificiales un momento (al cerrar una orden o registrar una salida)
function fiesta() {
  if (!esNavidad() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'), W = c.width = innerWidth, H = c.height = innerHeight, x = c.getContext('2d'); c.className = 'fuegos'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
  const col = ['#e04848', '#e8c35a', '#3fae6a', '#4f9be0', '#ffffff', '#b08d57'], P = [];
  [[.3, .35], [.7, .3], [.5, .22]].forEach(([fx, fy], k) => { const cx = W * fx, cy = H * fy; for (let i = 0; i < 46; i++) { const a = Math.PI * 2 * i / 46, v = 2.2 + Math.random() * 3.2; P.push({x:cx, y:cy, vx:Math.cos(a) * v, vy:Math.sin(a) * v, c:col[(i + k) % col.length], t:-k * 12}); } });
  let f = 0; (function paso() { x.clearRect(0, 0, W, H); P.forEach(p => { p.t++; if (p.t < 0) return; p.x += p.vx; p.y += p.vy; p.vy += .06; p.vx *= .985; p.vy *= .985; x.globalAlpha = Math.max(0, 1 - p.t / 80); x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, 2.6, 0, 7); x.fill(); });
    if (++f < 110) requestAnimationFrame(paso); else c.remove(); })();
}
// «Tu año en Lenoir»: resumen del año (sin montos), para todos
async function anioAbrir() {
  const yr = anioRes(); try { localStorage.setItem('lenoir.anio' + yr, '1'); } catch (e) {}
  let m = $('#mdAnio'); if (!m) { document.body.insertAdjacentHTML('beforeend', '<div class="modal" id="mdAnio" role="dialog" aria-modal="true" aria-labelledby="anioT"><div class="box anio"><button type="button" class="btn s anioX" data-close aria-label="Cerrar">×</button><div id="anioB"></div></div></div>'); m = $('#mdAnio'); m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) m.classList.remove('on'); }); }
  $('#anioB').innerHTML = '<p class="motivo">Preparando tu resumen…</p>'; m.classList.add('on');
  try {
    const r = await q(sb.rpc('lenoir_anio', {p_anio:yr})); if (!r) throw new Error('sin datos');
    const MES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'], N = v => (+v || 0).toLocaleString('es-PE', {maximumFractionDigits:1});
    const yo = r.yo && (+r.yo.horas || +r.yo.panos) ? r.yo : null, k = (n, t) => '<div class="anik"><b>' + n + '</b><span>' + t + '</span></div>';
    let h = '<div class="anih"><span>🎁</span><h2 id="anioT">Tu ' + yr + ' en Lenoir</h2><p>' + (S.nom1 ? esc(S.nom1) + ', así' : 'Así') + ' fue el año en el taller</p></div>';
    if (yo) h += '<div class="aniyo"><small>Tu año</small><div class="anig">' + (+yo.horas ? k(N(yo.horas), 'horas de planchado') : '') + (+yo.panos ? k(N(yo.panos), 'paños pintados') : '') + k(N(yo.carros), 'carros entregados') + '</div>' + (yo.mes_top ? '<p>Tu mes más fuerte fue <b>' + MES[yo.mes_top.mes - 1] + '</b>, con ' + yo.mes_top.carros + ' carros.</p>' : '') + '</div>';
    h += '<div class="anig">' + k(N(r.carros), 'carros entregados') + k(N(r.horas), 'horas de planchado') + k(N(r.panos), 'paños de pintura') + '</div>';
    if (r.meses && r.meses.length) { const mx = Math.max(...r.meses.map(x => x.carros)); h += '<div class="anibar" aria-label="Carros entregados por mes">' + r.meses.map(x => '<div><i style="height:' + Math.round(x.carros / mx * 100) + '%" title="' + MES[x.mes - 1] + ': ' + x.carros + '"></i><span>' + MES[x.mes - 1].slice(0, 3) + '</span></div>').join('') + '</div>'; }
    h += '<ul class="anil">' + (r.mes_top ? '<li>📅 El mes con más trabajo fue <b>' + MES[r.mes_top.mes - 1] + '</b>: ' + r.mes_top.carros + ' carros.</li>' : '') +
      (r.modelos && r.modelos[0] ? '<li>🚗 El modelo que más entró: <b>' + esc(r.modelos[0].modelo) + '</b> (' + r.modelos[0].carros + ')' + (r.modelos[1] ? ', luego ' + esc(r.modelos[1].modelo) + (r.modelos[2] ? ' y ' + esc(r.modelos[2].modelo) : '') : '') + '.</li>' : '') +
      (r.planchador_top ? '<li>🔨 Planchador con más horas: <b>' + esc(r.planchador_top.nombre) + '</b> (' + N(r.planchador_top.horas) + ' h).</li>' : '') +
      (r.pintor_top ? '<li>🎨 Pintor con más paños: <b>' + esc(r.pintor_top.nombre) + '</b> (' + N(r.pintor_top.panos) + ').</li>' : '') + '</ul>';
    h += '<p class="anifin">¡Gracias por este año! Felices fiestas 🎄</p>';
    $('#anioB').innerHTML = h;
  } catch (e) { $('#anioB').innerHTML = '<p class="motivo">No se pudo cargar el resumen: ' + esc(e.message || e) + '</p>'; }
}
/* ---------- autenticación ---------- */
function showAuth(which, msg) {
  $('#auth').classList.remove('hide'); $('#app').classList.add('hide');
  ['fLogin','fSignup','fForgot','fNewPass','pend'].forEach(id => $('#' + id).classList.toggle('hide', id !== which));
  $('#authMsg').textContent = msg || '';
}
function setPerfil(p) {
  const prev = S.role; S.role = p.rol; S.myName = p.nombre || p.email || 'Usuario'; S.persona = (p.persona || '').toUpperCase().trim();
  const nom1 = String(S.persona || S.myName).trim().split(/[\s@]+/)[0].toLowerCase().replace(/^./, c => c.toUpperCase());
  $('#who').innerHTML = '<span class="hola">Hola, ' + esc(nom1) + '</span><span class="rl">' + esc(S.role) + '</span><button type="button" class="bson" id="bSon" aria-pressed="' + sonidoOn() + '">' + (sonidoOn() ? '🔔<span> Sonido activado</span>' : '🔕<span> Sonido apagado</span>') + '</button>' + (esNavidad() ? '<button type="button" class="bson" id="bNieve" aria-pressed="' + nieveOn() + '" title="Nieve en el menú">❄<span> Nieve ' + (nieveOn() ? 'activada' : 'apagada') + '</span></button>' : '') + '<a href="#" id="bOut">Cerrar sesión</a>'; S.nom1 = nom1; nieve(); fiestas();
  if (!ROLES[p.rol]) { showAuth('pend', p.rol === 'INACTIVO' ? 'Tu cuenta está desactivada. Habla con administración.' : ''); return false; }
  $('#auth').classList.add('hide'); $('#app').classList.remove('hide');
  if (S.started && prev !== p.rol) location.reload(); // cambió el rol: recargar con sus permisos
  return true;
}
async function handleSession(session) {
  if (S.recovery) return;
  if (!session) { S.me = null; showAuth('fLogin'); return; }
  S.me = session.user.id;
  let p = null; try { const d = await q(sb.from('perfiles').select('*').eq('id', S.me).limit(1)); p = d[0]; } catch (e) {}
  if (!p) { showAuth('pend', 'No se encontró tu perfil. Si acabas de crear la cuenta, espera unos segundos y pulsa "Ya me aprobaron".'); return; }
  if (!setPerfil(p)) return;
  if (S.started) return; S.started = true; avBell();
  // un trabajador que también está en la lista de Choferes registra llegadas y salidas
  if (S.role === 'TRABAJADOR') { try { S.esChofer = (await q(sb.rpc('soy_chofer'))) === true; } catch (e) { S.esChofer = false; } }
  navRole();
  if (isEd()) { await loadAll(); subscribe(); }
  else if (S.role === 'TRABAJADOR') { await loadMis(); if (S.esChofer) { setCat(await soft(q(sb.from('catalogos').select('lista,valor,orden,activo').eq('lista', 'CHOFER').order('orden')))); await loadMovs(); renderAll(); } }
  else if (S.role === 'CHOFER') await loadChofer();
  else if (S.role === 'PANTALLA') { try { S.tvArea = localStorage.getItem('lenoirTvArea') || 'gen'; } catch (e) {} document.body.classList.add('tvmode'); await loadTV(); }
}
const redirect = () => location.origin + location.pathname;
async function authSubmit(f) {
  const d = Object.fromEntries(new FormData(f)); const btn = f.querySelector('button'); btn.disabled = true; $('#authMsg').textContent = 'Un momento…';
  try {
    if (f.id === 'fLogin') { const {error} = await sb.auth.signInWithPassword({email:d.email.trim(), password:d.password}); if (error) throw error; }
    if (f.id === 'fSignup') { const {data, error} = await sb.auth.signUp({email:d.email.trim(), password:d.password, options:{data:{nombre:d.nombre.trim()}, emailRedirectTo:redirect()}}); if (error) throw error;
      if (!data.session) showAuth('fLogin', 'Cuenta creada. Revisa tu correo y confirma tu cuenta; luego entra aquí. Administración debe aprobarte para ver los datos.'); }
    if (f.id === 'fForgot') { const {error} = await sb.auth.resetPasswordForEmail(d.email.trim(), {redirectTo:redirect()}); if (error) throw error; showAuth('fLogin', 'Te enviamos un correo con el enlace para cambiar tu contraseña.'); }
    if (f.id === 'fNewPass') { const {error} = await sb.auth.updateUser({password:d.password}); if (error) throw error; S.recovery = false; toast('Contraseña actualizada.'); const {data} = await sb.auth.getSession(); handleSession(data.session); }
    if (f.id !== 'fSignup' && f.id !== 'fForgot') $('#authMsg').textContent = '';
  } catch (e) { const m = (e && e.message) || String(e);
    $('#authMsg').textContent = /Invalid login/i.test(m) ? 'Correo o contraseña incorrectos.' : /not confirmed/i.test(m) ? 'Primero confirma tu correo con el enlace que te llegó.' : /already registered/i.test(m) ? 'Ese correo ya tiene cuenta. Entra o recupera tu contraseña.' : /Password should/i.test(m) ? 'La contraseña debe tener al menos 6 caracteres.' : m; }
  finally { btn.disabled = false; }
}

/* ---------- eventos ---------- */
document.addEventListener('click', ev => {
  const t = ev.target, b = t.closest('[data-tipo],[data-pick],[data-rmf],[data-zoom],[data-movfotos],[data-mvforzar],[data-tedit],[data-movp],[data-go],[data-at],[data-apr],[data-rec],[data-recib],[data-ldet],[data-lsave],[data-lclose],[data-ajdel],th[data-s]') || t;
  if (t.dataset.auth) { ev.preventDefault(); showAuth(t.dataset.auth); return; }
  if (t.id === 'bOut') { ev.preventDefault(); sb.auth.signOut().then(() => location.reload()); return; }
  if (t.id === 'bRecheck') { sb.auth.getSession().then(({data}) => handleSession(data.session)); return; }
  if (t.id === 'bOut2') { sb.auth.signOut().then(() => location.reload()); return; }
  if (t.id === 'bInstall' || t.id === 'bInstall2') { ev.preventDefault(); installApp(); return; }
  if (t.id === 'zoom' || t.id === 'zoomImg') { $('#zoom').classList.remove('on'); return; }
  if (b.dataset.zoom) { const g = [...(b.parentElement.closest('.thumbs,.mvthumbs') || b.parentElement).querySelectorAll('[data-zoom]')].map(x => x.dataset.zoom); visor(g.length ? g : [b.dataset.zoom], Math.max(0, g.indexOf(b.dataset.zoom))); return; }
  if (b.dataset.movfotos) { verFotosMov(b.dataset.movfotos); return; }
  if (b.dataset.movmas) { agregarFotosMov(b.dataset.movmas); return; }
  if (b.dataset.mvforzar != null) { S.mvForzar = !S.mvForzar; if (!S.mvForzar) { const P = mvPermitidos(S.mvEst); if ((P.no || {})[S.movTipo]) S.movTipo = P.sug || null; } movSugg(true); return; }
  if (b.dataset.tipo) { setTipo(b.dataset.tipo); return; }
  const aot = t.closest && t.closest('[data-abrirot]'); if (aot) { ev.preventDefault(); abrirOtDe(aot.dataset.abrirot, aot.dataset.placa); return; }
  if (b.dataset.pick) { $('#mvPlaca').value = b.dataset.pick; movSugg(true); return; }
  if (b.dataset.rmf != null) { S.movFiles.splice(+b.dataset.rmf, 1); movPrev(); return; }
  const ft = t.closest('[data-ftab]'); if (ft && S.ficha) { S.fTab = ft.dataset.ftab; S.fDirty = false; ficha(S.ficha, true); $('#drIn').scrollTop = 0; return; }
  if (b.dataset.tedit) { fillTrab(b.dataset.tedit); return; }
  if (b.dataset.movp) { openMov(b.dataset.movp); return; }
  if (b.dataset.go) { location.hash = b.dataset.go; return; }
  if (b.matches && b.matches('th[data-s]')) { const k = b.dataset.s; S.sort = S.sort && S.sort.k === k ? (S.sort.d > 0 ? {k, d:-1} : null) : {k, d:k === 'prio' ? -1 : 1}; tablero(); return; }
  const mvr = t.closest('tr[data-mvo]'); if (mvr && !t.closest('button')) { movDet(mvr.dataset.mvo); return; }
  const mmf = t.closest('[data-mmficha]'); if (mmf) { $('#mdMov').classList.remove('on'); ficha(mmf.dataset.mmficha); return; }
  { const cp = t.closest('[data-corplaca]'); if (cp) { corAbrir(cp.dataset.corplaca, cp.dataset.placa); return; } if (t.closest('#corOk')) { corGuardar(); return; } }
  { const sb_ = t.closest('[data-salida]'); if (sb_) { salidaAbrir(sb_.dataset.salida, sb_.dataset.placa); return; }
    const sq = t.closest('[data-salq]'); if (sq) { $('#salF').value = sq.dataset.salq; return; }
    if (t.closest('#salOk')) { salidaGuardar(); return; } }
  if (t.closest('tr.row') && t.closest('.rsels,select,input,label.rsel')) return;  // las listas de etapa/estado de la ronda no abren la ficha
  const row = t.closest('tr.row,a.lnk'); if (row && row.dataset.id && !t.closest('button')) { ev.preventDefault(); if (S.ord.has(row.dataset.id)) ficha(row.dataset.id); return; }
  if (t.id === 'fClose' || t.id === 'dr') { closeF(); return; }
  const otf = t.closest('[data-otficha]'); if (otf) { const id = otf.dataset.otficha; closeF(); S.ot = null; otAbrir(id); return; }
  const md = t.closest('[data-close]'); if (md || t.classList.contains('modal')) { (t.closest('.modal') || t).classList.remove('on'); return; }
  if (t.closest('#bFil')) { $('#mdFil').classList.add('on'); return; }
  if (t.id === 'bResumen') { $('#mdRes').classList.add('on'); return; }
  if (t.id === 'bErp') { $('#erpRes').innerHTML = ''; $('#mdErp').classList.add('on'); return; }
  if (t.id === 'bClr' || t.id === 'bClr2' || t.id === 'bClr3') return limpiarFiltros();
  const cl = t.closest('[data-clr]'); if (cl) { const el = $('#' + cl.dataset.clr); if (el.type === 'checkbox') el.checked = false; else el.value = ''; return tablero(); }
  const at = t.closest('[data-att]'); if (at) { const k = at.dataset.att; S.atTab = k !== 'todos' && S.atTab === k && at.closest('#atHero') ? 'todos' : k; $('#mdAt').classList.remove('on'); return atencion(); }
  if (t.closest('#bAtMas')) { $('#mdAt').classList.add('on'); return; }
  const mt = t.closest('[data-mvt]'); if (mt) { S.mvTab = mt.dataset.mvt; return movView(); }
  const lg = t.closest('[data-llego]'); if (lg) return marcarLlego(lg.dataset.llego, lg.dataset.placa);
  if (t.id === 'bMgraf') { $('#mdGraf').classList.add('on'); return; }
  if (t.id === 'bMhist') { $('#mdHist').classList.add('on'); return; }
  if (t.id === 'mPrev' || t.id === 'mNext') { const dd = pd($('#mDia').value || hoyS()); dd.setDate(dd.getDate() + (t.id === 'mPrev' ? -1 : 1)); $('#mDia').value = ymd(dd); return movView(); }
  if (t.id === 'mHoy') { $('#mDia').value = hoyS(); return movView(); }
  const rpf = t.closest('[data-rpf]'); if (rpf) { S.rpF = S.rpF === rpf.dataset.rpf ? '' : rpf.dataset.rpf; return repuestos(); }
  const rpe = t.closest('[data-rpe]'); if (rpe) { $('#rpEst').value = rpe.dataset.rpe; return repuestos(); }
  if (t.id === 'bRpInfo') { $('#mdRpInfo').classList.add('on'); return; }
  const ht = t.closest('[data-ht]'); if (ht) { $('#hTipo').value = ht.dataset.ht; return historial(); }
  const ct = t.closest('[data-ctab]'); if (ct) { S.cTab = ct.dataset.ctab; return config(); }
  if (t.id === 'bRoles') { $('#mdRoles').classList.add('on'); return; }
  if (t.id === 'bMtDia') { $('#mdMtDia').classList.add('on'); return; }
  if (t.id === 'bMtEdit') { $('#mdMtEdit').classList.add('on'); return; }
  const ae = t.closest('[data-asesp]'); if (ae) { S.asEsp = ae.dataset.asesp; return asigView(); }
  if (t.id === 'bAsDet') { $('#mdAsDet').classList.add('on'); return; }
  if (t.closest('#bLqAj')) { $('#mdLqAj').classList.add('on'); return; }
  if (t.id === 'bLqTar') { $('#mdLqTar').classList.add('on'); return; }
  if (t.id === 'bLqHist') { $('#mdLqHist').classList.add('on'); return; }
  const dbt = t.closest('[data-dbt]'); if (dbt) { S.dbTab = dbt.dataset.dbt; return dashboard(); }
  if (t.id === 'bSol') { $('#mdSol').classList.add('on'); return; }
  const af = t.closest('[data-alf]'); if (af) { $('#fAl').value = $('#fAl').value === af.dataset.alf ? '' : af.dataset.alf; return tablero(); }
  const kp = t.closest('.kpi[data-al]'); if (kp) { document.querySelectorAll('.modal.on').forEach(m => m.classList.remove('on')); $('#fAl').value = kp.dataset.al; location.hash = 'tablero'; tablero(); return; }
  if (b.dataset.at) { S.atTab = b.dataset.at; atencion(); return; }
  if (b.dataset.apr) return resolverSol(b.dataset.apr, true); if (b.dataset.rec) return resolverSol(b.dataset.rec, false);
  if (b.dataset.recib) return marcarRecibido(b.dataset.recib);
  if (b.dataset.rpacc) return rpAccion(b.dataset.rid, b.dataset.rpacc, b);
  { const rp = t.closest('[data-rppl]'); if (rp && !t.closest('button')) { S.rpModal = rp.dataset.rppl; S.rpPeg = null; repuestos(); $('#mdRep').classList.add('on'); return; } }
  { const ed = t.closest('[data-rpedit]'); if (ed) { const it = S.repRows.get(String(ed.dataset.rpedit)); const box = $('#rpAdd'); if (it && box) { box.outerHTML = rpFormHTML(it); $('#rpAdd').scrollIntoView({block:'nearest', behavior:'smooth'}); $('#fRepNew [name=descr]').focus(); } return; } }
  if (t.id === 'rpEditNo') { $('#rpAdd').outerHTML = rpFormHTML(); return; }
  if (t.id === 'rpCodigo') { S.rpModal = '#cod'; $('#mdRepB').innerHTML = ''; repuestos(); $('#mdRep').classList.add('on'); setTimeout(() => { const i = $('#rpCodQ'); if (i) i.focus(); }, 50); return; }
  if (t.id === 'rpCodB') { rpCodBuscar(); return; }
  { const cp = t.closest('[data-rpcodpl]'); if (cp) { S.rpModal = cp.dataset.rpcodpl; S.rpPeg = null; $('#mdRepB').innerHTML = ''; if (document.activeElement) document.activeElement.blur(); repuestos(); return; } }
  { const pg = t.closest('[data-rppeg]'); if (pg) { const a = pg.dataset.rppeg, box = $('#rpPeg');
    if (a === 'rev') { const L = rpParse(($('#rpPegTxt') || {}).value); if (!L.length) return toast('No encontré repuestos en lo que pegaste.'); S.rpPeg = L; }
    else if (a === 'del') { S.rpPeg.splice(+pg.closest('.rppr').dataset.i, 1); }
    else if (a === 'back') { S.rpPeg = null; }
    else if (a === 'ok') { rpPegarGuardar(); return; }
    if (box) box.outerHTML = rpPegarHTML(); const nb = $('#rpPeg'); if (nb) { nb.open = true; if (a === 'back') $('#rpPegTxt')?.focus(); }
    return; } }
  if (t.id === 'rpNuevo') { S.rpModal = '?'; repuestos(); $('#mdRep').classList.add('on'); setTimeout(() => { const i = $('#fRpPlaca [name=placa]'); if (i) i.focus(); }, 50); return; }
  if (t.id === 'fAv') { guardarCambio($('#fUpd'), true); return; }
  if (t.id === 'bTnew') { resetTrab(); return; }
  if (t.id === 'bNuevo') return nuevoForm();
  if (t.id === 'bMreg') return openMov('');
  if (t.id === 'bMisRef') return loadMis();
  if (t.id === 'bRpdf') return rondaPDF();
  if (t.id === 'bRdia') return reportePDF();
  if (t.id === 'bRxls') { const R = S.rondaVer || rondaData(); return xls('Ronda_Lenoir_' + R.dia + '.xlsx', ['PLACA','INGRESO','MODELO','COLOR','SEDE','ASESOR AGP','PLANCH','HORAS','PINTOR','PAÑOS','F. SALIDA','F. GILDE','ETAPA/AREA','ESTADO GENERAL','ALERTA','SUGERIDA','TIPO'], R.rows.slice().sort((a, b) => rSec(a) - rSec(b) || String(a[18] || '9').localeCompare(String(b[18] || '9'))).map(r => { const f = r.slice(0, 15).filter((x, i) => i !== 1); f.splice(1, 0, r[18] || ''); return f.concat([r[15] || '', r[19] ? 'PIEZAS SUELTAS' : 'VEHÍCULO']); })); }
  if (t.id === 'bMxls') return xls('Llegadas_salidas_Lenoir_' + hoyS() + '.xlsx', ['DIA','CARROS EN TALLER','OT ABIERTAS','LLEGARON','SALIERON','PLACAS QUE LLEGARON','PLACAS QUE SALIERON'], conteoVivo().slice().reverse().map(c => [c.dia, c.en_taller, c.ordenes_abiertas, c.llegaron, c.salieron, (c.placas_llegaron || []).join(', '), (c.placas_salieron || []).join(', ')]));
  if (t.id === 'bXls') { const L = S.tbList || []; return xls('Carros_en_taller_' + hoyS() + '.xlsx', ['PLACA','OT','OT PROVISIONAL','PC','PC PENDIENTE','MARCA','MODELO','COLOR','SEDE','ASESOR AGP','ASESOR LENOIR','CIA SEGURO','PLANCHADOR','HORAS','PINTOR','PAÑOS','TERCERO','MECANICA','F. INGRESO','LLEGADA (CHOFER)','F. PROM TRAB TERM','F. GILDE','F. SALIDA REAL','SALIDA (CHOFER)','ETAPA','ESTADO GENERAL','DIAS HABILES RESTANTES','ALERTA','MOTIVOS','ULTIMA ACTUALIZACION'], L.map(({o, e}) => [o.placa, o.ot, o.otProvisional ? 'SI' : '', o.pc, o.pcPendiente ? 'SI' : '', o.marca, o.modelo, o.color, o.sede, o.asesorAgp, o.asesorLenoir, o.cia, o.planchador, o.horas, o.pintor, o.panos, o.tercero, o.mecanica, o.fIngreso, fmtTs(o.llegadaTs), o.fTerm, o.fGilde, o.fSalida, fmtTs(o.salidaTs), o.etapa, o.estado, e.dias, NIV[e.nivel].t, e.mot.join(' | '), fmtTs(o.ultimaAct)])); }
  if (t.id === 'bCfgSave') return guardarCfg();
  if (b.dataset.ldet) return liqDetalle(+b.dataset.ldet);
  if (b.dataset.lsave) return liqGuardar(+b.dataset.lsave, false);
  if (b.dataset.lclose) { const r = S.liqRows.rows[+b.dataset.lclose]; if (r && b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = '¿Seguro? Cerrar ' + soles(r.neto); setTimeout(() => { if (b.isConnected) { b.dataset.ok = ''; b.textContent = 'Cerrar'; } }, 5000); return; } return liqGuardar(+b.dataset.lclose, true); }
  if (b.dataset.ajdel) return borrarAjuste(b.dataset.ajdel);
  if (t.id === 'bDesc') return guardarDesc();
  if (t.id === 'bRhoy') return verRonda('');
  const rv = t.closest('[data-rver]'); if (rv) { $('#mdRguard').classList.remove('on'); return verRonda(rv.dataset.rver); }
  const rt = t.closest('[data-rt]'); if (rt) { $('#rTipo').value = rt.dataset.rt; S.rondaVer = null; return ronda(); }
  const rc = t.closest('[data-rclr]'); if (rc) { $('#' + rc.dataset.rclr).value = ''; return ronda(); }
  if (t.closest('#bRopt')) { $('#mdRopt').classList.add('on'); return; }
  if (t.id === 'bRguard') { rondaHistSel(); $('#mdRguard').classList.add('on'); return; }
  if (t.id === 'bRclr') { $('#rSede').value = ''; $('#rFecha').value = ''; return ronda(); }
  if (t.id === 'rFclr') { ['#rQ', '#rEt', '#rEs', '#rPer', '#rAs', '#rMa'].forEach(x => $(x).value = ''); S.rEtKey = null; rEtRender(); return ronda(); }
  if (t.id === 'rEtNone') { $('#rEt').value = ''; S.rEtKey = null; rEtRender(); S.rondaVer = null; return ronda(); }
  if (t.id === 'bAsXls' && S.asigP) { const {m, p, qn} = S.asigP, sh = [];
    ['PLANCHADO', 'PINTURA'].forEach(esp => { sh.push(['Producción ' + esp.toLowerCase(), [esp === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR', 'ENTREGADO', 'EN PROCESO', 'TOTAL'], produccion(p, esp).map(([n, r]) => [n, r2(r.ent), r2(r.pro), r2(r.ent + r.pro)])]);
      sh.push(['Asignación ' + esp.toLowerCase(), [esp === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR', ...ASIG_COLS.map(c => c[0] + ' ' + c[1]), 'TOTAL ASIGNADO', 'TOTAL ENTREGADO', 'TOTAL GENERAL'], asignacion(m, esp).map(([n, v]) => [n, ...v.map(r2), r2(ASIG_ASIGNADO.reduce((s, k) => s + v[k], 0)), r2(v.slice(0, 5).reduce((s, x) => s + x, 0)), r2(v.reduce((s, x) => s + x, 0))])]); });
    return xlsMulti('Asignacion_Lenoir_' + m + (qn !== 'mes' ? '_Q' + qn : '') + '.xlsx', sh); }
  if ((t.id === 'bLqXls' || t.id === 'bLdetXls') && S.liqRows && !(t.id === 'bLqXls' && S.admTab === 'fac')) { const {p, rows} = S.liqRows, sel = t.id === 'bLdetXls' ? [rows[+t.dataset.i]] : rows;
    return xlsMulti('Pago_contratistas_' + p.desde + '_al_' + p.hasta + '.xlsx', [['General', ['DESDE','HASTA','CARGO','CONTRATISTA','NOMBRE COMPLETO','RUC','PRODUCCION','U.M.','IMPORTE NETO','IGV','MONTO A FACTURAR','DETRACCION','SCTR','DESCUENTO','ADELANTO','BONO / OTROS','TOTAL A TRANSFERIR','ESTADO'],
      sel.map(r => { const v = liqVal(r), a = v.aj || {}, c = contratista(r.contratista); return [fmt(p.desde), fmt(p.hasta), r.tipo === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR', r.contratista, c.nombre, c.ruc, v.cantidad, r.tipo === 'PLANCHADO' ? 'HORAS' : 'PAÑOS', v.base, v.igv, v.monto, v.detraccion, +a.SCTR || 0, +a.DESCUENTO || 0, +a.ADELANTO || 0, +a.BONO || 0, v.neto, r.guardada ? (r.guardada.estado === 'CERRADA' ? 'CERRADO' : 'BORRADOR') : 'SIN GUARDAR']; })],
      ['Detalle', ['CONTRATISTA','CARGO','PLACA','OT','PC','F. SALIDA','SEDE','GRUPO','TRABAJO','CANTIDAD','TARIFA CON IGV','MONTO CON IGV'], sel.flatMap(r => r.lineas.map(l => [r.contratista, r.tipo === 'PLANCHADO' ? 'PLANCHADOR' : 'PINTOR', l.placa, l.ot, l.pc || '', fmt(l.f_salida), l.sede, l.grupo, l.trabajo, l.cantidad, l.tarifa, l.monto]))]]); }

});
// pegar varios: lo que se corrige en la revisión; seguimiento por código: busca mientras escribe
let rpCodT = 0;
document.addEventListener('input', ev => { const t = ev.target;
  if (t.dataset && t.dataset.pf && S.rpPeg) { const r = S.rpPeg[+t.closest('.rppr').dataset.i]; if (r) r[t.dataset.pf] = t.value; return; }
  if (t.id === 'rpCodQ') { clearTimeout(rpCodT); rpCodT = setTimeout(rpCodBuscar, 400); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'rpCodQ') { ev.preventDefault(); clearTimeout(rpCodT); rpCodBuscar(); } });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { const m = document.querySelector('.modal.on'); if ($('#zoom').classList.contains('on')) $('#zoom').classList.remove('on'); else if (m) m.classList.remove('on'); else closeF(); }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('th[data-s]')) { ev.preventDefault(); ev.target.click(); }
});
document.addEventListener('submit', ev => { ev.preventDefault(); const f = ev.target;
  if (['fLogin','fSignup','fForgot','fNewPass'].includes(f.id)) return authSubmit(f);
  ({fOtCorr:() => guardarCorrelativo(f), fPreCorr:() => guardarPreCorr(f), fUpd:() => guardarCambio(f, false), fAsig:() => guardarAsig(f), fFecha:() => guardarFecha(f), fNew:() => registrar(f), fOtpc:() => guardarOtpc(f), fTrab:() => guardarTrab(f), fRepro:() => guardarRepro(f), fMov:() => registrarMov(f), fMeta:() => guardarMeta(f), fAj:() => guardarAjuste(f), fTar:() => guardarTarifa(f), fCat:() => addCat(f), fErpMan:() => guardarErpMan(f), fProd:() => guardarProd(f), fProdPer:() => guardarProdPer(f), fRepNew:() => guardarRepNuevo(f), fRpPlaca:async () => { const raw = new FormData(f).get('placa'), k = norm(raw); if (k.length < 5) return toast('Escribe la placa completa.');
      if (!abiertas().some(o => norm(o.placa) === k) && !(S.rep.get(k) || []).some(it => !it.ordenId && it.fila == null)) {
        if (!confirm('La placa ' + placaFmt(raw) + ' todavía no tiene orden abierta.\n\nRevisa que esté bien escrita. ¿Registrar el repuesto igual? Se pasará solo a la orden cuando la abran.')) return;
        const v = await otGuardado(k), vv = Array.isArray(v) ? v[0] : v;
        S.rpSinOrd = {k, placa:placaFmt(raw), placaN:k, modelo:(vv && vv.modelo) || null, sede:null}; }
      S.rpModal = k; S.rpPeg = null; if (document.activeElement) document.activeElement.blur(); repuestos(); const d = $('#rpAdd'); if (d) { d.open = true; $('#fRepNew [name=descr]').focus(); } }}[f.id] || (() => {}))(); });
document.addEventListener('change', ev => { const t = ev.target; if (t.id === 'erpFile') return cargarErp(t.files[0]); if (t.name === 'codigo' && t.form && t.form.id === 'fErpMan') return erpManPrefill(t);
  if (t.dataset.rid) setPerf(t.dataset.rid, {rol:t.value}, 'Rol actualizado.');
  if (t.dataset.pid) setPerf(t.dataset.pid, {persona:t.value.trim().toUpperCase() || null}, 'Nombre en el taller guardado.');
  if (t.dataset.sg) setSedeGrupo(t.dataset.sg, t.value);
  if (t.dataset.catid) setCatActivo(t.dataset.catid, t.checked);
  if (t.id === 'catL' && t.value) { S.catL = t.value; catView(); }
  if (t.id === 'mvFotos' || t.id === 'mvFotosG') { const antes = S.movFiles.length + t.files.length; S.movFiles = S.movFiles.concat([...t.files]).slice(0, FOTOS_MAX); t.value = ''; movPrev(); if (antes > FOTOS_MAX) toast('Máximo ' + FOTOS_MAX + ' fotos por registro.'); }
});
document.addEventListener('input', ev => { const t = ev.target;
  if (t.id === 'mvPlaca') { movSugg(); return; }
  if (t.closest && t.closest('#drIn form') && t.closest('#drIn form').id !== 'fMov') S.fDirty = true;
});
document.addEventListener('toggle', ev => { const d = ev.target; if (d.matches && d.matches('details.sec[data-k]')) { if (d.open) S.openSec.add(d.dataset.k); else S.openSec.delete(d.dataset.k); } }, true);
['#fQ','#fSede','#fCia','#fEtapa','#fEstado','#fAl','#fD1','#fD2','#fEnt','#fGrp','#fCols'].forEach(s => $(s).addEventListener('input', tablero));
['#rDia','#rTipo','#rSede','#rFecha','#rEs','#rPer','#rAs','#rMa'].forEach(s => $(s).addEventListener('input', () => { S.rondaVer = null; ronda(); }));
$('#rEtOpts').addEventListener('change', () => { $('#rEt').value = [...document.querySelectorAll('#rEtOpts input:checked')].map(x => x.value).join('|'); rEtRender(); S.rondaVer = null; ronda(); });
document.addEventListener('click', ev => { const b = $('#rEtBox'); if (b && b.open && !b.contains(ev.target)) b.open = false; });
let rQT = 0; $('#rQ').addEventListener('input', () => { clearTimeout(rQT); rQT = setTimeout(() => { S.rondaVer = null; ronda(); }, 200); });
document.addEventListener('change', e => { const s = e.target.closest && e.target.closest('[data-rcambio]'); if (s) rondaCambiar(s); });
document.addEventListener('change', e => { const f = e.target.closest && e.target.closest('[data-rfecha]'); if (f) rondaFecha(f); });
['#rpQ','#rpEst'].forEach(s => $(s).addEventListener('input', repuestos));
['#hQ','#hTipo'].forEach(s => $(s).addEventListener('input', historial));
['#misQ','#misEnt'].forEach(s => $(s).addEventListener('input', misView));
$('#misHoy').addEventListener('click', ev => { const b = ev.target.closest('[data-mishoy]'); if (!b) return; S.misHoy = S.misHoy === b.dataset.mishoy ? '' : b.dataset.mishoy; misView(); });
$('#mDia').addEventListener('input', movView);
$('#atQ').addEventListener('input', atencion);
['#mtMes'].forEach(s => $(s).addEventListener('input', metaView));
['#asMes','#asQ'].forEach(s => $(s).addEventListener('input', asigView));
['#lqMes','#lqQ','#lDesc','#lUmbral','#lqD','#lqH'].forEach(s => $(s).addEventListener('input', () => { S.facKey = null; liqView(); }));
// administración: pestañas, boleta y facturación
document.addEventListener('click', ev => { const t = ev.target; if (!t.closest('#v-liq') && !t.closest('#dr')) return;
  const tb = t.closest('[data-admtab]'); if (tb) { S.admTab = tb.dataset.admtab; liqView(); return; }
  const bo = t.closest('[data-lbol]'); if (bo) { liqBoleta(+bo.dataset.lbol); return; }
  if (!t.closest('#v-liq')) return;
  if (t.id === 'bLqXls' && S.admTab === 'fac') { facXls(); return; }
  const fe = t.closest('[data-facest]'); if (fe) { S.facF.est = fe.dataset.facest; facView(); return; }
  if (t.closest('#facXls')) { facXls(); return; }
  if (t.closest('#facReg')) { const R = (S.facRows || []).filter(r => S.facSel.has(r.o._id)); if (!R.length) return toast('Marca las OT de la factura.');
    const vs = r2(R.reduce((s, r) => s + (r.monto || 0), 0)), vi = r2(vs * IGV_F);
    $('#facInfo').innerHTML = '<b>' + R.length + ' OT</b><div class="factot"><span>Valor sin IGV</span><b>S/ ' + s2(vs) + '</b><span>IGV 18 %</span><b>S/ ' + s2(vi) + '</b><span>Total de la factura</span><b class="ftb">S/ ' + s2(r2(vs + vi)) + '</b></div>' + (R.some(r => r.falta.length) ? '<div class="cqbad" style="margin-top:4px">Ojo: ' + R.filter(r => r.falta.length).map(r => esc(r.o.placa) + ' (' + r.falta.join(', ') + ')').join(', ') + '</div>' : '');
    if (!$('#fFac [name=f]').value) $('#fFac [name=f]').value = hoyS(); $('#mdFac').classList.add('on'); setTimeout(() => $('#fFac [name=n]').focus(), 50); return; }
  const fd = t.closest('[data-facdel]'); if (fd) { facQuitar(fd.dataset.facdel); return; }
});
document.addEventListener('change', ev => { const t = ev.target; if (!t.closest || !t.closest('#v-liq')) return;
  if (t.id === 'facCia') { S.facF.cia = t.value; facView(); return; }
  if (t.id === 'facAnt') { S.facF.ant = t.checked; S.facKey = null; facView(); return; }
  if (t.dataset && t.dataset.facsel) { if (t.checked) S.facSel.add(t.dataset.facsel); else S.facSel.delete(t.dataset.facsel); facSelUI(); return; }
  if (t.id === 'facAll') { (S.facRows || []).filter(r => !r.f && !r.nof).forEach(r => { if (t.checked) S.facSel.add(r.o._id); else S.facSel.delete(r.o._id); }); document.querySelectorAll('#facBox [data-facsel]').forEach(c => { c.checked = S.facSel.has(c.dataset.facsel); }); facSelUI(); return; }
});
let facQT; document.addEventListener('input', ev => { if (ev.target.id !== 'facQ') return; clearTimeout(facQT); const v = ev.target.value; facQT = setTimeout(() => { S.facF.q = v.trim(); facView().then(() => { const i = $('#facQ'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); }, 350); });
document.addEventListener('submit', ev => { if (ev.target.id === 'fFac') { ev.preventDefault(); facGuardar(ev.target); } });
$('#bqQ').addEventListener('input', buscarPlaca);
/* ---------- instalación como app ---------- */
let deferredInstall = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installUI() {
  const show = !isStandalone() && (deferredInstall || isIOS);
  document.querySelectorAll('.install').forEach(el => el.classList.toggle('hide', !show));
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; installUI(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; installUI(); toast('App instalada.'); });
async function installApp() {
  if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; installUI(); return; }
  if (isIOS) { $('#iosTip').classList.remove('hide'); return; }
}
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

/* ---------- arranque ---------- */
$('#rDia').value = hoyS(); $('#mDia').value = hoyS(); ['#mtMes','#asMes','#lqMes'].forEach(s => { $(s).value = hoyS().slice(0, 7); }); $('#lqQ').value = +hoyS().slice(8) <= 15 ? '1' : '2';
renderLegend('#legend'); try { if (localStorage.getItem('lenoirCols') === '1') $('#fCols').checked = true; } catch (e) {}
$('#fCols').addEventListener('change', () => { try { localStorage.setItem('lenoirCols', $('#fCols').checked ? '1' : '0'); } catch (e) {} }); installUI();
{ const v = location.hash.slice(1); S.view = ALLV.includes(v) ? v : 'tablero'; }
if (!sb) { showAuth('fLogin'); $('#authMsg').innerHTML = '<b>Falta configurar la conexión.</b> Abre el archivo <code>config.js</code> y pega la URL y la clave publicable de tu proyecto de Supabase.'; document.querySelectorAll('#auth form button').forEach(b => b.disabled = true); return; }
sb.auth.onAuthStateChange((ev, session) => {
  if (ev === 'PASSWORD_RECOVERY') { S.recovery = true; showAuth('fNewPass'); return; }
  if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION') setTimeout(() => handleSession(session), 0);
});
})();
