if (navigator.standalone === true) document.documentElement.classList.add('ios-app');  // app da Tela de Inicio no iPad
// Painel de mercado (versao nuvem). Le data.json (gerado pelo GitHub Actions) e a previsao do Open-Meteo.
const $ = (id) => document.getElementById(id);
const f = (n, d = 2) => n == null ? '–' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const cls = (n) => n == null ? 'eq' : n > 0 ? 'up' : n < 0 ? 'dn' : 'eq';
const pct = (n) => n == null ? '–' : (n > 0 ? '+' : '') + f(n) + '%';
const pp = (n) => n == null ? '–' : (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n)) + ' p.p.';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ago = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.floor(m / 60) + ' h' : 'há ' + Math.floor(m / 1440) + ' d'; };
function spark(s, col) {
  if (!s || s.length < 2) return '';
  const mn = Math.min(...s), mx = Math.max(...s), r = mx - mn || 1;
  const pts = s.map((v, i) => (i / (s.length - 1) * 100).toFixed(1) + ',' + (28 - (v - mn) / r * 26).toFixed(1)).join(' ');
  return '<svg class="sp" viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>';
}

// ------------------------------------------------------------ telas (Mercado / FIIs)
let view = 0;
// rolagem nativa com encaixe (scroll-snap): o arrasto funciona em qualquer ponto da tela, inclusive sobre as listas,
// e a tela sempre trava inteira numa das abas (nunca fica entre duas)
const VW = $('views');
function tabs() { document.querySelectorAll('.tab[data-v]').forEach((b) => b.classList.toggle('on', +b.dataset.v === view)); }
let goT = 0, goUntil = 0;  // durante a troca por botao, a rolagem animada nao muda a aba marcada
function go(v, smooth) { view = v; tabs(); goUntil = Date.now() + 900; VW.scrollTo({ left: v * VW.clientWidth, behavior: smooth === false ? 'auto' : 'smooth' }); }
let snapT = 0;
VW.addEventListener('scroll', () => {
  if (Date.now() < goUntil) { if (Math.abs(VW.scrollLeft - view * VW.clientWidth) < 2) goUntil = 0; return; }
  const v = Math.round(VW.scrollLeft / Math.max(1, VW.clientWidth));
  if (v !== view && Math.abs(VW.scrollLeft - v * VW.clientWidth) < VW.clientWidth * 0.25) { view = v; tabs(); }
  clearTimeout(snapT);  // garantia: se o navegador parar fora do encaixe, completa ate a aba mais proxima
  snapT = setTimeout(() => { const n = Math.round(VW.scrollLeft / Math.max(1, VW.clientWidth)); if (Math.abs(VW.scrollLeft - n * VW.clientWidth) > 2) go(n); else if (n !== view) { view = n; tabs(); } }, 180);
}, { passive: true });
window.addEventListener('resize', () => go(view, false));
// arrasto curto ja troca de aba (o encaixe nativo exige passar da metade da tela)
let tx = null, ty = 0, tv = 0;
VW.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { tx = null; return; } tx = e.touches[0].clientX; ty = e.touches[0].clientY; tv = view; }, { passive: true });
VW.addEventListener('touchend', (e) => {
  if (tx == null) return;
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) go(Math.max(0, Math.min(VW.children.length - 1, tv + (dx < 0 ? 1 : -1))));
}, { passive: true });
document.querySelectorAll('.tab[data-v]').forEach((b) => b.onclick = () => go(+b.dataset.v));
if (location.hash === '#fiis') go(1, false);
window.addEventListener('hashchange', () => go(location.hash === '#fiis' ? 1 : 0));

// ------------------------------------------------------------ tela cheia + tela sempre acesa
let lock = null;
async function keepAwake() { try { if ('wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => (lock = null)); } } catch (_) {} }
$('fs').onclick = async () => {
  const de = document.documentElement;
  try { await (de.requestFullscreen ? de.requestFullscreen() : de.webkitRequestFullscreen()); } catch (_) {}
  try { await screen.orientation.lock('landscape'); } catch (_) {}
  keepAwake();
};
document.addEventListener('fullscreenchange', () => { $('fs').style.display = document.fullscreenElement ? 'none' : ''; });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); load(); } });
document.addEventListener('click', keepAwake, { once: true });

// ------------------------------------------------------------ relogio 12 h
function clock() { const d = new Date(), h = d.getHours(); $('clk').innerHTML = (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + '<small>' + (h < 12 ? 'AM' : 'PM') + '</small>'; }
clock(); setInterval(clock, 5000);

// ------------------------------------------------------------ dados
let data = null;
async function load() {
  try {
    const r = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
    render();
  } catch (_) { $('upd').textContent = 'sem conexão · tentando de novo'; }
}
setInterval(load, 5 * 60000);

function render() {
  if (!data) return;
  $('upd').textContent = 'dados ' + ago(data.generated);
  renderMacro(data.macro); renderNtnb(data.ntnb); renderNews(data.news); renderFiis(data.fiis); renderRadar(data); if (window.dist) dist.setData(data.distress);
}
setInterval(() => data && ($('upd').textContent = 'dados ' + ago(data.generated)), 30000);

// cambio ao vivo direto do celular (AwesomeAPI); o data.json so serve de reserva
let fxLive = null;
function renderFx(list) {
  (list || []).filter((x) => x.n !== 'GBP/BRL').forEach((x, i) => {
    if (!$('fx' + i)) return;
    $('fx' + i).innerHTML = '<div class="lbl">' + x.n + '<span class="' + cls(x.c) + '">' + pct(x.c) + '</span></div><div class="v">' + f(x.v, 4) + '</div>' + spark(x.s, x.c < 0 ? '#f87171' : '#34d399');
  });
}
async function loadFx() {
  try {
    const A = 'https://economia.awesomeapi.com.br/json/';
    const pairs = [['USD/BRL', 'USD-BRL', 'USDBRL'], ['EUR/BRL', 'EUR-BRL', 'EURBRL']];
    const last = await (await fetch(A + 'last/USD-BRL,EUR-BRL', { cache: 'no-store' })).json();
    const hist = await Promise.all(pairs.map((p) => fetch(A + 'daily/' + p[1] + '/22').then((r) => r.json())));
    fxLive = pairs.map((p, i) => ({ n: p[0], v: +last[p[2]].bid, c: +last[p[2]].pctChange, s: hist[i].map((h) => +h.bid).reverse() }));
    renderFx(fxLive);
  } catch (_) { if (data && data.macro) renderFx(data.macro.fx); }
}
loadFx(); setInterval(loadFx, 5 * 60000);
function renderMacro(m) {
  if (!m) return;
  macData = m; if ($('macbig').classList.contains('on')) renderMacBig();
  if (!fxLive) renderFx(m.fx);
  const s = m.selic || {}, i = m.ipca || {};
  const ds = s.v != null && s.ago != null ? s.v - s.ago : null, di = i.v != null && i.ago != null ? i.v - i.ago : null;
  $('mac').innerHTML = '<div class="lbl">SELIC · IPCA<span style="font-weight:400">12 meses</span></div>' +
    '<div class="k">Selic <b>' + f(s.v) + '%</b><span class="' + cls(-ds) + '">' + pp(ds) + '</span></div>' +
    '<div class="k">IPCA <b>' + f(i.v) + '%</b><span class="' + cls(-di) + '">' + pp(di) + '</span></div>' +
    '<div class="note">Selic meta hoje · IPCA acum. 12m (' + (i.ref || '–') + ')</div>';
}

function renderNtnb(n) {
  if (!n || !n.items) return;
  // taxa subindo = vermelho (preco do titulo cai)
  const c2 = (b) => b > 0 ? 'dn' : b < 0 ? 'up' : 'eq';
  $('nt').innerHTML = '<div class="lbl">NTN-B · IPCA+<span style="font-weight:400">' + (n.ref || '') + '</span></div>' +
    n.items.map((x) => '<div class="row"><span class="y">' + x.y + '</span><b>' + f(x.r) + '%</b><span class="d ' + c2(x.bp) + '">' + (x.bp > 0 ? '+' : '') + x.bp + ' bp</span></div>').join('') +
    spark(n.items[n.items.length - 1].s, '#9a917f');
}

function renderFiis(d) {
  if (!d || !d.rows) return;
  if (d.ifix) {
    const x = d.ifix, pc1 = (n) => n == null ? '–' : (n > 0 ? '+' : '') + f(n, 1) + '%';
    const pos = x.hi != null && x.hi > x.lo ? Math.max(0, Math.min(100, (x.v - x.lo) / (x.hi - x.lo) * 100)) : null;
    $('ifx').innerHTML = '<div class="lbl">IFIX<span class="' + cls(x.c) + '">' + pct(x.c) + ' <small>hoje</small></span></div>' +
      '<div class="ixr"><div class="v">' + f(x.v, 0) + '</div><div class="ixs">' +
      '<div><span>12 meses</span><b class="' + cls(x.m12) + '">' + pc1(x.m12) + '</b></div>' +
      '<div><span>no ano</span><b class="' + cls(x.ytd) + '">' + pc1(x.ytd) + '</b></div></div></div>' +
      (pos != null ? '<div class="ixb"><span>' + f(x.lo, 0) + '</span><div class="ixt"><i style="left:' + pos.toFixed(1) + '%"></i></div><span>' + f(x.hi, 0) + '</span></div><div class="ixc">mín · faixa de 52 semanas · máx</div>' : '') +
      spark(x.s, x.c < 0 ? '#f87171' : '#34d399');
  }
  if (d.ifix) { $('ix').textContent = f(d.ifix.v, 0); $('ixc').textContent = pct(d.ifix.c); $('ixc').className = cls(d.ifix.c); }
  const cnt = {}; d.rows.forEach((r) => { if (r.ref) cnt[r.ref] = (cnt[r.ref] || 0) + 1; });
  const main = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '–';
  const odd = d.rows.filter((r) => r.ref && r.ref !== main).map((r) => r.t.slice(0, 4) + ' ' + r.ref);
  $('fu').textContent = 'B3 ' + d.upd + ' · CVM ' + main + (odd.length ? ' (' + odd.join(', ') + ')' : '');
  $('grid').innerHTML = d.rows.map((r) => {
    const extra = r.dy != null && r.dyr != null && Math.abs(r.dy - r.dyr) > 2;
    return '<div class="card fc" data-t="' + r.t + '"><div class="h"><span class="t">' + r.t + '</span><span>' + f(r.p) + '</span><span class="' + cls(r.c) + '">' + pct(r.c) + '</span></div>' +
      '<div class="m"><div>P/VP <span>' + f(r.pvp) + '</span></div><div>DY <span' + (extra ? ' class="warn"' : '') + '>' + (r.dy == null ? '–' : f(r.dy, 1) + '%') + '</span></div>' +
      '<div>PL <span>' + (r.pl == null ? '–' : f(r.pl, 1) + ' bi') + '</span></div><div>Alav <span' + (r.alav >= 30 ? ' class="warn"' : '') + '>' + (r.alav == null ? '–' : f(r.alav, 0) + '%') + '</span></div></div>' +
      (extra ? '<div class="rec">DY recorrente ' + f(r.dyr, 1) + '%</div>' : '') + '</div>';
  }).join('');
}


// ------------------------------------------------------------ Radar: fatos relevantes, negocios, ofertas e alertas
const DEAL = /galp(ão|ao|ões|oes)|log[ií]stic|sale.?(and.?)?lease.?back|\bSLB\b|built.?to.?suit|\bBTS\b|condom[ií]nios? (log|industr)|centros? de distribui|armaz[eé]ns?\b|\bindustria(l|is)\b|data ?cent|Cajamar|Extrema|Louveira|Jundia[ií]|Itapevi|Embu das|Hortol[aâ]ndia|Cabreúva|Arujá|(compra|adquire|aquisi[cç][aã]o|vende|venda).{0,50}(galp|portf[oó]lio (imobili|log)|ativos imobili|im[oó]veis (comerciais|corporativ|log|industr))|\bFIIs?\b.{0,50}(compra|adquir|vend|emiss|capta)/i;
const dt = (ms) => { const d = new Date(ms); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0'); };
const ICO = { chart_with_downwards_trend: '📉', chart_with_upwards_trend: '📈', mag: '🔎', page_facing_up: '📄', moneybag: '💰', white_check_mark: '✅', bell: '🔔' };
function fill(id, arr, row, empty) {
  $(id).innerHTML = arr && arr.length ? arr.map((x, i) => row(x, i)).join('') : '<div class="rempty">' + empty + '</div>';
}
// dois toques para abrir as janelas (evita abrir sem querer ao trocar de tela); um toque fecha
const DBL = 450;
let lastTap = { el: null, t: 0 };
function dbl(el, fn) {
  const now = Date.now();
  if (lastTap.el === el && now - lastTap.t < DBL) { lastTap = { el: null, t: 0 }; el.classList.remove('tap1'); fn(); return; }
  lastTap = { el, t: now }; el.classList.add('tap1'); setTimeout(() => el.classList.remove('tap1'), DBL);
}
const SIG = { 'Fato relevante': 'F.R.', 'Comunicado': 'Cmncd' };
let RD = {};
function renderRadar(d) {
  const r = d.radar || {}, n = d.news || {}, a = d.alerts || {};
  RD = { doc: r.docs || [], deal: n.deals || [], off: r.offers || [], alr: a.items || [] };
  const at = (k, i) => ' data-k="' + k + '" data-i="' + i + '"';
  fill('rdoc', RD.doc, (x, i) => '<div class="ri' + (INFRA.test((x.c || '') + ' ' + (x.q || '') + ' ' + (x.d || '')) ? ' infra' : '') + '"' + at('doc', i) + '><div class="tt"><span class="tg">' + x.t + '</span>' + esc(SIG[x.c] || x.c) + (x.q ? ' · ' + esc(x.q) : x.d ? ' · ' + esc(x.d) : '') + '</div><div class="mt">' + dt(x.a) + ' · ' + ago(x.a) + '</div></div>', 'nenhum documento novo nos últimos 120 dias');
  fill('rdeal', RD.deal, (x, i) => '<div class="ri' + (INFRA.test(x.t) ? ' infra' : '') + '"' + at('deal', i) + '><div class="tt">' + esc(x.t) + '</div><div class="mt"><b>' + esc(x.s) + '</b> · ' + ago(x.a) + '</div></div>', 'nenhuma notícia de negócio nos últimos 21 dias');
  fill('roff', RD.off, (x, i) => '<div class="ri' + (x.g ? ' hi' : '') + '"' + at('off', i) + '><div class="tt">' + esc(x.n) + (x.k ? ' <small style="font-weight:400;color:var(--mu)">' + esc(x.k) + '</small>' : '') + '</div><div class="mt"><b>' + esc(x.d || 'Oferta') + '</b>' + (x.q ? ' · ' + esc(x.q) : '') + ' · ' + dt(x.a) + '</div></div>', 'nenhuma oferta nos últimos 45 dias');
  fill('ralr', RD.alr, (x, i) => '<div class="ri' + (INFRA.test(x.t + ' ' + (x.m || '')) ? ' infra' : '') + '"' + at('alr', i) + '><div class="tt">' + (ICO[x.i] || '🔔') + ' ' + esc(x.t) + '</div><div class="mt">' + esc(x.m || '') + ' · ' + ago(x.a) + '</div></div>', 'nenhum alerta nos últimos 7 dias');
}
// janela de resumo: um toque no item abre no centro; outro toque (em qualquer lugar) fecha; o link fica no canto
function popRadar(k, i) {
  const x = (RD[k] || [])[i]; if (!x) return;
  let tag = '', title = '', meta = '', body = '', link = 'Abrir';
  if (k === 'doc') { tag = x.t; title = x.c + (x.q ? ' · ' + x.q : x.d ? ' · ' + x.d : ''); meta = 'FNET · ' + dt(x.a) + ' · ' + ago(x.a); body = x.r || 'O resumo deste documento ainda está sendo preparado. Abra o documento para ler na íntegra.'; link = 'Abrir documento'; }
  if (k === 'deal') { title = x.t; meta = x.s + ' · ' + ago(x.a); body = x.d || 'A fonte não traz resumo desta matéria.'; link = 'Abrir matéria'; }
  if (k === 'off') { tag = x.k || ''; title = x.n + (x.q ? ' · ' + x.q : ''); meta = (x.d || 'Oferta') + ' · ' + dt(x.a); body = x.r || 'O resumo desta oferta ainda está sendo preparado. Abra o documento para ler na íntegra.'; link = 'Abrir documento'; }
  if (k === 'alr') { title = (ICO[x.i] || '🔔') + ' ' + x.t; meta = 'Alerta · ' + ago(x.a); body = x.m || ''; link = 'Abrir'; }
  $('rpan').innerHTML = (x.l ? '<a class="rpl" href="' + esc(x.l) + '" target="_blank" rel="noopener">' + link + ' ↗</a>' : '') +
    '<div class="rph">' + (tag ? '<span class="tg">' + esc(tag) + '</span>' : '') + esc(title) + '</div><div class="rpm">' + esc(meta) + '</div><div class="rpb">' + esc(body) + '</div>';
  $('rpop').classList.add('on');
}
document.querySelector('.radar').addEventListener('click', (e) => { const el = e.target.closest('.ri[data-k]'); if (el) dbl(el, () => popRadar(el.dataset.k, +el.dataset.i)); });
$('rpop').addEventListener('click', (e) => { if (e.target.closest('.rpl')) { setTimeout(() => $('rpop').classList.remove('on'), 300); return; } $('rpop').classList.remove('on'); });

// ------------------------------------------------------------ noticias: rolagem livre + avanco automatico
const list = $('list');
let newsKey = '', pausedUntil = 0, pendingNews = null;
const paused = () => Date.now() < pausedUntil;
const hold = () => { pausedUntil = Date.now() + 60000; $('pz').textContent = '⏸ pausado'; };
['touchstart', 'pointerdown', 'wheel'].forEach((ev) => list.addEventListener(ev, hold, { passive: true }));
list.addEventListener('click', (e) => { const el = e.target.closest('.it'); if (el) { hold(); window.open(el.dataset.l, '_blank', 'noopener'); } });
function renderNews(n, force) {
  if (!n || !n.items) return;
  const key = n.items.map((x) => x.l).join('|');
  if (key === newsKey && !force) { [...list.querySelectorAll('.it .ag')].forEach((el, i) => (el.textContent = ago(n.items[i].a))); return; }
  if (paused() && newsKey) { pendingNews = n; return; }
  newsKey = key;
  list.innerHTML = n.items.map((x) => '<div class="it' + (DEAL.test(x.t) ? ' deal' : '') + (INFRA.test(x.t) ? ' infra' : '') + '" data-l="' + esc(x.l) + '"><div class="tt">' + esc(x.t) + '</div><div class="mt"><b>' + esc(x.s) + '</b> · <span class="ag">' + ago(x.a) + '</span></div></div>').join('');
  list.scrollTop = 0;
}
setInterval(() => {
  $('pz').textContent = paused() ? '⏸ pausado' : '';
  if (paused() || view !== 0) return;
  if (pendingNews) { const p = pendingNews; pendingNews = null; renderNews(p, true); return; }
  const top = list.scrollTop;
  if (top + list.clientHeight >= list.scrollHeight - 2) { list.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const next = [...list.children].find((el) => el.offsetTop - list.offsetTop > top + 2);
  if (next) list.scrollTo({ top: next.offsetTop - list.offsetTop, behavior: 'smooth' });
}, 7000);

// ------------------------------------------------------------ previsao do tempo (Open-Meteo, direto do celular)
const ICON = (c, day = 1) => c === 0 ? (day ? '☀️' : '🌙') : c <= 2 ? (day ? '⛅' : '☁️') : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '🌨️' : c <= 82 ? '🌧️' : c <= 86 ? '🌨️' : '⛈️';
const DESC = (c) => c === 0 ? 'Céu limpo' : c <= 2 ? 'Parcialmente nublado' : c === 3 ? 'Encoberto' : c <= 48 ? 'Neblina' : c <= 57 ? 'Garoa' : c <= 67 ? 'Chuva' : c <= 77 ? 'Neve' : c <= 82 ? 'Pancadas de chuva' : c <= 86 ? 'Neve' : 'Tempestade';
const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const r0 = (n) => n == null ? '–' : Math.round(n) + '°';
let wxData = null;
async function weather() {
  try {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=-23.55&longitude=-46.63' +
      '&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m' +
      '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max' +
      '&timezone=America%2FSao_Paulo&forecast_days=7';
    wxData = await (await fetch(url)).json();
    renderWx();
  } catch (_) {}
}
function nextHourIdx(w) { const i = w.hourly.time.findIndex((t) => t > w.current.time); return i < 0 ? 0 : i; }
function renderWx() {
  const w = wxData; if (!w) return;
  const cur = w.current, h = w.hourly, d = w.daily, st = nextHourIdx(w);
  const hrs = []; for (let i = st; i < h.time.length && hrs.length < 4; i += 3) hrs.push('<div><div class="l">' + h.time[i].slice(11, 13) + 'h' + (h.precipitation_probability[i] ? '<span class="p">' + h.precipitation_probability[i] + '%</span>' : '') + '</div><div class="v">' + ICON(h.weather_code[i], h.is_day[i]) + ' ' + r0(h.temperature_2m[i]) + '</div></div>');
  const days = []; for (let i = 1; i < d.time.length && days.length < 3; i++) { const dt = new Date(d.time[i] + 'T12:00:00'); days.push('<div><div class="l">' + DOW[dt.getDay()] + '</div><div class="v">' + ICON(d.weather_code[i]) + ' ' + r0(d.temperature_2m_max[i]) + '<small>/' + r0(d.temperature_2m_min[i]) + '</small></div></div>'); }
  $('wx').innerHTML = '<div class="now"><span class="i">' + ICON(cur.weather_code, cur.is_day) + '</span><span class="t">' + r0(cur.temperature_2m) + '</span><span class="d"><b>' + DESC(cur.weather_code) + '</b><br>São Paulo · ↑' + r0(d.temperature_2m_max[0]) + ' ↓' + r0(d.temperature_2m_min[0]) + '<br>sensação ' + r0(cur.apparent_temperature) + '</span></div>' +
    '<div class="row" style="grid-template-columns:repeat(4,1fr)">' + hrs.join('') + '</div><div class="row" style="grid-template-columns:repeat(3,1fr)">' + days.join('') + '</div>';
  if ($('wxbig').classList.contains('on')) renderWxBig();
}
function renderWxBig() {
  const w = wxData; if (!w) return;
  const cur = w.current, h = w.hourly, d = w.daily, st = nextHourIdx(w);
  const hm = (iso) => iso ? iso.slice(11, 16) : '–';
  const hrs = []; for (let i = st; i < h.time.length && hrs.length < 12; i += 2) hrs.push('<div><div class="l">' + h.time[i].slice(11, 13) + 'h</div><div class="i">' + ICON(h.weather_code[i], h.is_day[i]) + '</div><div class="v">' + r0(h.temperature_2m[i]) + '</div><div class="p">' + (h.precipitation_probability[i] ? h.precipitation_probability[i] + '%' : '&nbsp;') + '</div></div>');
  const days = d.time.map((t, i) => { const dt = new Date(t + 'T12:00:00'); return '<div><div class="l">' + (i === 0 ? 'hoje' : DOW[dt.getDay()]) + '</div><div class="i">' + ICON(d.weather_code[i]) + '</div><div class="v">' + r0(d.temperature_2m_max[i]) + '<small> / ' + r0(d.temperature_2m_min[i]) + '</small></div><div class="p">' + (d.precipitation_probability_max[i] ? '💧 ' + d.precipitation_probability_max[i] + '%' : '&nbsp;') + '</div></div>'; });
  $('wxpan').innerHTML = '<div class="wb-now"><span class="i">' + ICON(cur.weather_code, cur.is_day) + '</span><span class="t">' + r0(cur.temperature_2m) + '</span>' +
    '<span class="d"><b>' + DESC(cur.weather_code) + '</b><br>São Paulo · sensação ' + r0(cur.apparent_temperature) + '<br>hoje ↑' + r0(d.temperature_2m_max[0]) + ' ↓' + r0(d.temperature_2m_min[0]) + '</span>' +
    '<div class="x"><span>Umidade</span><b>' + Math.round(cur.relative_humidity_2m) + '%</b><span>Vento</span><b>' + Math.round(cur.wind_speed_10m) + ' km/h</b>' +
    '<span>UV máx.</span><b>' + Math.round(d.uv_index_max[0]) + '</b><span>Sol</span><b>' + hm(d.sunrise[0]) + ' – ' + hm(d.sunset[0]) + '</b></div></div>' +
    '<div class="wb-sec">PRÓXIMAS 24 HORAS</div><div class="wb-h">' + hrs.join('') + '</div>' +
    '<div class="wb-sec">PRÓXIMOS 7 DIAS</div><div class="wb-d">' + days.join('') + '</div>' +
    '<div class="wb-src">Fonte: Open-Meteo (previsão para São Paulo)</div><div class="wb-tip">toque para fechar</div>';
}
// ------------------------------------------------------------ Selic/IPCA expandido: atual (12 m) e Focus para 3 anos
let macData = null;
function renderMacBig() {
  const m = macData || {}, fo = m.focus || {}, yrs = fo.years || [], P = fo.p || {};
  const rows = [
    ['Selic', m.selic && m.selic.v, 'meta hoje', 'Selic'],
    ['IPCA', m.ipca && m.ipca.v, '12 m até ' + ((m.ipca || {}).ref || '–'), 'IPCA'],
    ['IGP-M', m.igpm && m.igpm.v, '12 m até ' + ((m.igpm || {}).ref || '–'), 'IGP-M'],
    ['INCC', m.incc && m.incc.v, '12 m até ' + ((m.incc || {}).ref || '–'), 'INCC'],
  ];
  const cell = (v) => v == null ? '<td class="na">sem projeção</td>' : '<td>' + f(v) + '%</td>';
  $('macpan').innerHTML = '<div class="mb-h"><b>Juros e inflação</b><span>projeções para o fim de cada ano' + (fo.ref ? ' · Focus de ' + fo.ref : '') + '</span></div>' +
    '<div class="mb-b"><div class="mb-l"><table class="mb-t"><tr><th></th><th>Atual</th>' + yrs.map((y) => '<th>' + y + '</th>').join('') + '</tr>' +
    rows.map((r) => '<tr><td>' + r[0] + '</td><td class="cur">' + (r[1] == null ? '–' : f(r[1]) + '%') + '<small>' + r[2] + '</small></td>' + yrs.map((y) => cell((P[r[3]] || {})[y])).join('') + '</tr>').join('') +
    '</table></div><div class="mb-r"><div class="hb-per" id="macper"></div><div class="hb-st" id="macst"></div><div class="macch" id="macch"></div></div></div>' +
    '<div class="wb-src">Fontes: Banco Central do Brasil — atual: SGS (Selic meta 432, IPCA 12 m 13522, IGP-M 189 e INCC 192, acumulados em 12 meses); projeções: Relatório Focus / Expectativas de Mercado, mediana. ' + HSRC.mac + '</div><div class="wb-tip">toque para fechar</div>';
  macHist();
}
// ------------------------------------------------------------ janelas de historico (dois toques abrem, um toque fecha)
const HSRC = {
  ntnb: 'Fonte: Tesouro Transparente (Tesouro IPCA+, taxa de compra; fim de cada semana).',
  usd: 'Fonte: Banco Central do Brasil, SGS 1 (dólar comercial, venda; fim de cada semana).',
  eur: 'Fonte: Banco Central do Brasil, SGS 21619 (euro, venda; fim de cada semana).',
  ifix: 'Fonte: B3, estatísticas do índice IFIX (fechamento de cada semana).',
  fii: 'Fonte: B3, via Yahoo Finance (fechamento diário e rendimentos pagos por cota).',
  mac: 'Histórico: Banco Central, SGS 432 (Selic meta) e 13522 (IPCA 12 meses); valor de fim de mês.',
};
let hcur = null;
function drawCur() {
  if (!hcur) return;
  $('hb-per').innerHTML = hcur.pers.map((p) => '<button data-p="' + p[0] + '"' + (p[0] === hcur.per ? ' class="on"' : '') + '>' + p[1] + '</button>').join('');
  $('hb-dv').classList.toggle('on', !!hcur.divs);  // primeiro reserva o espaco das barras, depois mede o grafico
  $('hb-dt').innerHTML = hcur.divs && hcur.series[0] ? drawDivs($('hb-dv'), hcur.series[0]) : '';
  $('hb-st').innerHTML = drawHist($('hb-ch'), hcur.series, hcur.per);
  drawHist($('hb-ch'), hcur.series, hcur.per);  // de novo, ja com as estatisticas no lugar (altura certa)
}
const LONG = [['1a', '1 ano'], ['5a', '5 anos'], ['tudo', 'desde 2016']];
async function openHist(keys, title, src, opt) {
  opt = opt || {};
  $('hb-t').textContent = title; $('hb-src').textContent = src; $('hb-st').innerHTML = ''; $('hb-ch').innerHTML = '<div style="color:var(--mu);padding:2vh">carregando histórico…</div>';
  $('hb-dv').classList.remove('on'); $('hb-dt').innerHTML = ''; $('hb-per').innerHTML = '';
  $('hbig').classList.add('on');
  try {
    const h = await loadHist('hist.json');
    const series = keys.map((k) => h.s[k]).filter(Boolean);
    hcur = { series, per: opt.per || '5a', pers: opt.pers || LONG, divs: opt.divs };
    requestAnimationFrame(drawCur);
  } catch (_) { $('hb-ch').innerHTML = '<div style="color:var(--mu);padding:2vh">Histórico indisponível agora. Tente de novo em instantes.</div>'; }
}
$('hb-per').addEventListener('click', (e) => { const b = e.target.closest('button[data-p]'); if (!b) return; e.stopPropagation(); hcur.per = b.dataset.p; drawCur(); });
$('hbig').addEventListener('click', () => { $('hbig').classList.remove('on'); hcur = null; });
$('nt').addEventListener('click', () => dbl($('nt'), () => openHist(['ntnb2035', 'ntnb2045'], 'NTN-B · taxa IPCA+', HSRC.ntnb)));
$('ifx').addEventListener('click', () => dbl($('ifx'), () => openHist(['ifix'], 'IFIX', HSRC.ifix)));
$('fx0').addEventListener('click', () => dbl($('fx0'), () => openHist(['usd'], 'Dólar · USD/BRL', HSRC.usd)));
$('fx1').addEventListener('click', () => dbl($('fx1'), () => openHist(['eur'], 'Euro · EUR/BRL', HSRC.eur)));
$('grid').addEventListener('click', (e) => { const c = e.target.closest('.fc[data-t]'); if (c) dbl(c, () => openHist(['fii:' + c.dataset.t], c.dataset.t + ' · cota nos últimos 12 meses', HSRC.fii, { per: '1a', pers: [['1a', '12 meses']], divs: true })); });
window.addEventListener('resize', () => { if (hcur) drawCur(); if (mcur) drawMac(); });

// Selic/IPCA: tabela atual + Focus e, embaixo, o historico desde 2016
let mcur = null;
function drawMac() {
  if (!mcur || !$('macch')) return;
  $('macper').innerHTML = LONG.map((p) => '<button data-p="' + p[0] + '"' + (p[0] === mcur.per ? ' class="on"' : '') + '>' + p[1] + '</button>').join('');
  $('macst').innerHTML = drawHist($('macch'), mcur.series, mcur.per);
  drawHist($('macch'), mcur.series, mcur.per);
}
async function macHist() {
  try { const h = await loadHist('hist.json'); mcur = { series: [h.s.selic, h.s.ipca].filter(Boolean), per: mcur ? mcur.per : 'tudo' }; requestAnimationFrame(drawMac); }
  catch (_) { if ($('macch')) $('macch').innerHTML = '<div style="color:var(--mu)">Histórico indisponível agora.</div>'; }
}
$('mac').addEventListener('click', () => { if (macData) dbl($('mac'), () => { renderMacBig(); $('macbig').classList.add('on'); }); });
$('macbig').addEventListener('click', (e) => { const b = e.target.closest('#macper button[data-p]'); if (b) { mcur.per = b.dataset.p; drawMac(); return; } $('macbig').classList.remove('on'); });
$('wx').addEventListener('click', () => { if (wxData) dbl($('wx'), () => { renderWxBig(); $('wxbig').classList.add('on'); }); });
$('wxbig').addEventListener('click', () => $('wxbig').classList.remove('on'));
weather(); setInterval(weather, 30 * 60000);
load();

// ------------------------------------------------------------ botao Atualizar (cambio e tempo ao vivo; o resto, ultima coleta publicada)
$('rf').onclick = async () => {
  const b = $('rf'); if (b.classList.contains('busy')) return;
  b.classList.add('busy'); b.textContent = '↻ Atualizando…';
  await Promise.allSettled([load(), loadFx(), weather()]);
  b.classList.remove('busy'); b.textContent = '✓ Atualizado';
  setTimeout(() => (b.textContent = '↻ Atualizar'), 2500);
};

// ------------------------------------------------------------ Tarefas (lista no repositorio privado painel-todo)
const tok = { get: () => { try { return localStorage.getItem('todoToken') || ''; } catch (_) { return ''; } },
  set: (v) => { try { localStorage.setItem('todoToken', v); } catch (_) {} } };
const todo = mountTodo($('todo'), { token: tok.get, onNeedToken: () => $('tk').classList.add('on') });
$('tks').onclick = () => { const v = $('tki').value.trim(); if (!v) return; tok.set(v); $('tki').value = ''; $('tk').classList.remove('on'); todo.refresh(); };
$('tkc').onclick = () => $('tk').classList.toggle('on');
// o teclado do iPad pode rolar a pagina de lado ao focar o campo: ao sair do campo, volta para a tela certa
document.addEventListener('focusout', () => setTimeout(() => go(view, false), 50));

// ------------------------------------------------------------ Radar de distress (a lista de alvos vem do repositorio privado, com o token das Tarefas)
window.dist = mountDistress($('dist'), { load: async () => null, token: tok.get, open: (x) => { if (x && x.l) window.open(x.l, '_blank', 'noopener'); } });
