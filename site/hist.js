// Graficos de historico das janelas (painel web e PhoneBox). Sem bibliotecas: SVG desenhado no tamanho real do quadro.
// Series: { n: nome, u: unidade, dec: casas, p: [[dias desde 1970, valor], ...], div?: [[dias, valor], ...] }
(function () {
  const DAY = 86400000;
  const COLORS = ['#f59e0b', '#60a5fa', '#34d399', '#f87171'];
  const fmt = (v, d) => v == null ? '–' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dstr = (day, withDay) => { const d = new Date(day * DAY); return (withDay ? String(d.getUTCDate()).padStart(2, '0') + '/' : '') + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(); };
  const unit = (s, v) => s.u === '%' ? fmt(v, s.dec) + '%' : s.u === 'R$' ? 'R$ ' + fmt(v, s.dec) : fmt(v, s.dec) + (s.u ? ' ' + s.u : '');

  let cache = null, cacheAt = 0;
  window.loadHist = async function (url) {
    if (cache && Date.now() - cacheAt < 6 * 3600000) return cache;
    const r = await fetch(url + '?t=' + Math.floor(Date.now() / 3600000), { cache: 'no-store' });
    if (!r.ok) throw new Error('historico ' + r.status);
    cache = await r.json(); cacheAt = Date.now();
    return cache;
  };

  const PERIODS = { '1a': 365, '5a': 5 * 365, 'tudo': 1e9 };
  function cut(s, per) {
    const last = s.p.length ? s.p[s.p.length - 1][0] : 0, from = last - PERIODS[per];
    return s.p.filter((x) => x[0] >= from);
  }

  // stats + grafico de linhas; devolve o HTML do bloco de estatisticas
  window.drawHist = function (box, series, per, opts) {
    opts = opts || {};
    const W = Math.max(200, box.clientWidth), H = Math.max(120, box.clientHeight);
    const lines = series.map((s) => ({ s, p: cut(s, per) })).filter((l) => l.p.length > 1);
    if (!lines.length) { box.innerHTML = '<div style="color:#8a94a3;padding:1em">Sem histórico disponível.</div>'; return ''; }
    const all = lines.flatMap((l) => l.p);
    const x0 = Math.min(...all.map((x) => x[0])), x1 = Math.max(...all.map((x) => x[0]));
    let y0 = Math.min(...all.map((x) => x[1])), y1 = Math.max(...all.map((x) => x[1]));
    const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad;
    const fs = Math.round(Math.min(W, H * 2.2) / 52), L = fs * 4.2, R = fs * 1, T = fs * 0.8, B = fs * 2.2;
    const X = (d) => L + (d - x0) / (x1 - x0 || 1) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const dec = lines[0].s.dec;
    let g = '';
    for (let i = 0; i <= 4; i++) {  // grade horizontal
      const v = y0 + (y1 - y0) * i / 4, y = Y(v).toFixed(1);
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#2f3746" stroke-width="1"/>' +
        '<text x="' + (L - fs * 0.4) + '" y="' + y + '" fill="#8a94a3" font-size="' + fs + '" text-anchor="end" dominant-baseline="middle">' + fmt(v, dec > 2 ? 2 : dec) + '</text>';
    }
    // marcas do eixo x: anos (periodos longos) ou meses
    const span = x1 - x0, ticks = [];
    const d0 = new Date(x0 * DAY), d1 = new Date(x1 * DAY);
    if (span > 500) { for (let y = d0.getUTCFullYear() + 1; y <= d1.getUTCFullYear(); y++) ticks.push([Date.UTC(y, 0, 1) / DAY, String(y)]); }
    else { const step = span > 200 ? 2 : 1; for (let m = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1)); m <= d1; m.setUTCMonth(m.getUTCMonth() + step)) ticks.push([m.getTime() / DAY, ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][m.getUTCMonth()] + (m.getUTCMonth() === 0 ? '/' + String(m.getUTCFullYear()).slice(2) : '')]); }
    const every = Math.ceil(ticks.length / Math.max(2, Math.floor((W - L) / (fs * 4.5))));
    ticks.forEach((t, i) => { if (i % every) return; const x = X(t[0]).toFixed(1); g += '<line x1="' + x + '" x2="' + x + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#262b34" stroke-width="1"/><text x="' + x + '" y="' + (H - B + fs * 1.3) + '" fill="#8a94a3" font-size="' + fs + '" text-anchor="middle">' + t[1] + '</text>'; });
    lines.forEach((l, i) => {
      const pts = l.p.map((x) => X(x[0]).toFixed(1) + ',' + Y(x[1]).toFixed(1)).join(' ');
      g += '<polyline points="' + pts + '" fill="none" stroke="' + (opts.colors || COLORS)[i] + '" stroke-width="' + Math.max(1.5, fs / 7) + '" stroke-linejoin="round"/>';
      const lp = l.p[l.p.length - 1];
      g += '<circle cx="' + X(lp[0]).toFixed(1) + '" cy="' + Y(lp[1]).toFixed(1) + '" r="' + fs / 3 + '" fill="' + (opts.colors || COLORS)[i] + '"/>';
    });
    box.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="display:block">' + g + '</svg>';
    // estatisticas por serie
    return lines.map((l, i) => {
      const p = l.p, a = p[0][1], z = p[p.length - 1][1];
      let mx = p[0], mn = p[0]; p.forEach((x) => { if (x[1] > mx[1]) mx = x; if (x[1] < mn[1]) mn = x; });
      const chg = l.s.u === '%' ? (z - a >= 0 ? '+' : '−') + fmt(Math.abs(z - a), 2) + ' p.p.' : (z / a - 1 >= 0 ? '+' : '−') + fmt(Math.abs(z / a - 1) * 100, 1) + '%';
      const daily = p.length > 120 && (p[p.length - 1][0] - p[0][0]) / p.length < 3;
      return '<div class="hs"><i style="background:' + (opts.colors || COLORS)[i] + '"></i><b>' + l.s.n + '</b>' +
        '<span>atual <b>' + unit(l.s, z) + '</b></span><span>máx ' + unit(l.s, mx[1]) + ' <small>' + dstr(mx[0], daily) + '</small></span>' +
        '<span>mín ' + unit(l.s, mn[1]) + ' <small>' + dstr(mn[0], daily) + '</small></span><span>no período <b>' + chg + '</b></span></div>';
    }).join('');
  };

  // rendimentos dos FIIs: barras mensais dos ultimos 12 meses
  window.drawDivs = function (box, s) {
    const d = (s.div || []).slice(-12);
    if (!d.length) { box.innerHTML = ''; return ''; }
    const W = Math.max(200, box.clientWidth), H = Math.max(60, box.clientHeight), fs = Math.round(Math.min(W, H * 4) / 60);
    const mx = Math.max(...d.map((x) => x[1])), bw = W / d.length;
    let g = '';
    d.forEach((x, i) => {
      const h = (H - fs * 3) * x[1] / mx, xx = i * bw + bw * 0.15, dt = new Date(x[0] * DAY);
      g += '<rect x="' + xx.toFixed(1) + '" y="' + (H - fs * 1.6 - h).toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" fill="#b45309"/>' +
        '<text x="' + (xx + bw * 0.35).toFixed(1) + '" y="' + (H - fs * 1.6 - h - fs * 0.4).toFixed(1) + '" fill="#e8ecf1" font-size="' + fs + '" text-anchor="middle">' + fmt(x[1], 2) + '</text>' +
        '<text x="' + (xx + bw * 0.35).toFixed(1) + '" y="' + (H - fs * 0.3) + '" fill="#8a94a3" font-size="' + fs + '" text-anchor="middle">' + ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][dt.getUTCMonth()] + '</text>';
    });
    box.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="display:block">' + g + '</svg>';
    const tot = d.reduce((a, x) => a + x[1], 0), last = s.p[s.p.length - 1][1];
    return 'Rendimentos em 12 meses: <b>R$ ' + fmt(tot, 2) + '</b> por cota · DY <b>' + fmt(tot / last * 100, 1) + '%</b> sobre a cota atual';
  };
})();
