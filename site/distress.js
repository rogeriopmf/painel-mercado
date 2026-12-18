// Radar de distress (painel web e PhoneBox): RJ e falencia, pressao de credito, venda de ativos e leiloes/UPIs.
// Foco em industrial e logistica (destaque); demais setores aparecem em tom informativo.
// A lista de alvos do SLB Screening fica no repositorio PRIVADO painel-todo (alvos.json) e so e lida com o token do aparelho.
// Uso: mountDistress(el, { load: async () => data.distress, token: () => string, open: (item, idx) => void })
// Concessoes e infraestrutura: destaque em todas as listas de noticias do painel (Mercado, Radar e Distress)
window.INFRA = /concess(ão|ao|ões|oes|ionári|ionari)|infraestrutura|\bPPPs?\b|parcerias? público.privad|rodovi[aá]|ferrovi|ferroanel|hidrovi|\bportos?\b(?! (alegre|seguro|velho|real|feliz|nacional))|portu[aá]ri|aeroport|saneamento|\bsabesp\b|linhas? de transmiss|transmissoras?\b|energia renov|e[oó]lic|fotovolt|\businas?\b|hidrel[eé]tric|gasoduto|\bmetr[oô]s?\b|\bVLT\b|trem intercidad|\bANTT\b|\bANTAQ\b|\bANAC\b|\bANEEL\b|deb[eê]ntures? incentivad|\binfra\b|\bAena\b|\bFraport\b|Zurich Airport|Vinci (Airports|Concessions)|Inframerica|\bGRU Airport\b|RIOgale[aã]o|Viracopos|BH Airport|Galeão|Congonhas|\bCCR\b|MOTV3|Motiva \(|(grupo|companhia|empresa) Motiva|Motiva (Infra|Mobilidade|Rodovias|Aeroportos|Trilhos)|Ecorodovias|\bECOR3\b|Ecovias|Arteris|\bVia Brasil\b|Triunfo Participa|Rumo (Log[ií]stica|S\.?A)|\bRAIL3\b|\bVLI\b|\bMRS Log|Hidrovias do Brasil|Santos Brasil|Wilson Sons|\bDP World\b|Portonave|Itapo[aá]|Ultracargo|\bTCP\b Paranaguá|\bAegea\b|\bIgu[aá] Saneamento|\bTaesa\b|ISA (CTEEP|Energia)|\bCopel\b|Eletrobras|\bAxia\b|\bEngie\b|Neoenergia|\bCPFL\b|Equatorial Energia|\bCemig\b|\bFI-?Infra\b|data ?centers?\b/i;
(function () {
  const REPO = 'https://api.github.com/repos/rogeriopmf/painel-todo/contents/';
  const COLS = [['rj', 'RECUPERAÇÃO JUDICIAL E FALÊNCIA'], ['credito', 'PRESSÃO DE CRÉDITO'], ['venda', 'VENDA DE ATIVOS E ESTRATÉGIA'], ['leilao', 'LEILÕES E UPIs']];
  const css = `
  .ds { height:100%; display:flex; flex-direction:column; gap:.45em; min-height:0; color:#e8ecf1; font-family:system-ui,sans-serif; }
  .ds-hd { display:flex; align-items:baseline; gap:.8em; flex-wrap:wrap; }
  .ds-tt { font-size:.72em; font-weight:700; letter-spacing:.12em; color:#f59e0b; }
  .ds-ct { font-size:.6em; color:#8a94a3; } .ds-ct b { color:#e8ecf1; }
  .ds-wl { font-size:.58em; color:#8a94a3; flex:1; text-align:right; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } .ds-wl b { color:#fbbf24; }
  .ds-g { flex:1; min-height:0; display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:.5em; }
  .ds-c { background:rgba(255,255,255,.035); border-radius:.6em; padding:.45em .55em; display:flex; flex-direction:column; min-height:0; }
  .ds-ch { font-size:.5em; font-weight:700; letter-spacing:.1em; color:#8a94a3; padding-bottom:.3em; border-bottom:1px solid #2f3746; }
  .ds-l { flex:1; min-height:0; overflow-y:auto; scrollbar-width:none; -webkit-overflow-scrolling:touch; }
  .ds-l::-webkit-scrollbar { display:none; }
  .ds-i { padding:.4em .1em; border-bottom:1px solid #262b34; cursor:pointer; border-radius:.3em; }
  .ds-i .t { font-size:.66em; font-weight:700; line-height:1.2; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
  .ds-i .m { font-size:.5em; color:#8a94a3; margin-top:.2em; }
  .ds-b { display:inline-block; min-width:1.9em; text-align:center; font-size:.85em; font-weight:800; border-radius:.35em; padding:0 .25em; margin-right:.35em; vertical-align:.05em; }
  .ds-b.h { background:#b91c1c; color:#fff; } .ds-b.md { background:#b45309; color:#fff; } .ds-b.lo { background:#374151; color:#d1d5db; }
  .ds-tag { display:inline-block; font-size:.9em; border-radius:.3em; padding:0 .3em; margin-left:.3em; background:#2a3140; color:#cbd5e1; }
  .ds-tag.wl { background:#fbbf24; color:#11151b; font-weight:700; }
  .ds-tag.inf { background:#0e7490; color:#e0f7fa; font-weight:700; }
  .ds-i.info .t { font-weight:500; color:#aab3c0; font-size:.6em; -webkit-line-clamp:2; } .ds-i.info .ds-b { background:transparent; color:#6b7480; border:1px solid #3a4250; }
  .ds-i.wl { box-shadow:inset .22em 0 0 #fbbf24; padding-left:.45em; }
  .ds-i.inf { box-shadow:inset .22em 0 0 #22d3ee; padding-left:.45em; }
  .ds-i.tap1 { box-shadow:inset 0 0 0 .15em rgba(245,158,11,.6); }
  .ds-e { font-size:.55em; color:#8a94a3; padding:.6em .1em; }
  .ds-po { position:fixed; inset:0; background:rgba(8,10,13,.78); display:none; align-items:center; justify-content:center; z-index:20; }
  .ds-po.on { display:flex; }
  .ds-pp { width:76vw; max-height:84vh; background:#1f242d; border-radius:1em; padding:1em 1.2em; display:flex; flex-direction:column; gap:.6em; position:relative; box-sizing:border-box; overflow:hidden; }
  .ds-pp h3 { margin:0; font-size:.95em; line-height:1.25; padding-right:9em; }
  .ds-pp .m { font-size:.6em; color:#8a94a3; }
  .ds-pp .w { font-size:.65em; } .ds-pp .w li { margin:.15em 0; } .ds-pp .w b { color:#fbbf24; }
  .ds-pp .d { font-size:.68em; line-height:1.45; color:#d6dbe3; overflow:hidden; }
  .ds-act { position:absolute; top:.9em; right:1em; display:flex; gap:.5em; }
  .ds-act button { font:inherit; font-size:.62em; font-weight:700; border:0; border-radius:.5em; padding:.45em .8em; color:#11151b; background:#f59e0b; }
  .ds-act button.ds-tk { background:#34d399; } .ds-act button.ok { background:#2a3140; color:#e8ecf1; }
  .ds-tip { font-size:.5em; color:#8a94a3; text-align:center; }
  `;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ago = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.floor(m / 60) + ' h' : 'há ' + Math.floor(m / 1440) + ' d'; };
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function b64(str) { const by = new TextEncoder().encode(str); let s = ''; by.forEach((c) => (s += String.fromCharCode(c))); return btoa(s); }
  function unb64(b) { const s = atob(b.replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); }

  window.mountDistress = function (root, opts) {
    if (!document.getElementById('ds-css')) { const st = document.createElement('style'); st.id = 'ds-css'; st.textContent = css; document.head.appendChild(st); }
    root.innerHTML = '<div class="ds"><div class="ds-hd"><span class="ds-tt">RADAR DE DISTRESS</span><span class="ds-ct"></span><span class="ds-wl"></span></div><div class="ds-g"></div></div>';
    // a janela fica no <body>: dentro da tela que desliza (transform), position:fixed sairia da area visivel
    const po = document.createElement('div'); po.className = 'ds-po'; po.innerHTML = '<div class="ds-pp"></div>'; po.style.fontSize = getComputedStyle(root).fontSize; document.body.appendChild(po);
    const g = root.querySelector('.ds-g'), ct = root.querySelector('.ds-ct'), wlEl = root.querySelector('.ds-wl'), pp = po.querySelector('.ds-pp');
    let items = [], alvos = [], cur = null, openedAt = 0;
    const hdr = () => ({ Authorization: 'Bearer ' + opts.token(), Accept: 'application/vnd.github+json' });

    async function loadAlvos() {
      if (!opts.token()) return;
      try {
        const r = await fetch(REPO + 'alvos.json?t=' + Math.floor(Date.now() / 3600000), { headers: hdr(), cache: 'no-store' });
        if (r.ok) { alvos = (JSON.parse(unb64((await r.json()).content)).alvos || []).map((a) => ({ n: a.n, rx: new RegExp('(^|[^a-z0-9])(' + a.k.map((k) => norm(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')([^a-z0-9]|$)') })); }
      } catch (_) {}
    }
    const match = (x) => { const t = norm(x.t + ' ' + (x.co || '')); const a = alvos.find((a) => a.rx.test(t)); return a ? a.n : null; };
    const level = (sc) => sc >= 70 ? 'h' : sc >= 45 ? 'md' : 'lo';

    function render() {
      const wk = Date.now() - 7 * 86400000, last7 = items.filter((x) => x.a >= wk);
      const hits = {};
      items.forEach((x) => { x._wl = match(x); if (x._wl) hits[x._wl] = (hits[x._wl] || 0) + 1; });
      ct.innerHTML = '7 dias: <b>' + last7.length + '</b> notícias · <b>' + last7.filter((x) => x.sc >= 70).length + '</b> com nota alta · <b>' + last7.filter((x) => x.f).length + '</b> industrial/log';
      const hl = Object.entries(hits).sort((a, b) => b[1] - a[1]);
      wlEl.innerHTML = hl.length ? 'Na sua lista: ' + hl.map((h) => '<b>' + esc(h[0]) + '</b> (' + h[1] + ')').join(' · ') : (opts.token() ? 'Nenhuma empresa da sua lista nas notícias' : '');
      g.innerHTML = COLS.map((c) => {
        const L = items.map((x, i) => [x, i]).filter((p) => p[0].c === c[0]);
        // industrial/log primeiro (por nota), depois o resto em tom informativo
        L.sort((a, b) => (b[0].f - a[0].f) || ((b[0]._wl ? 1 : 0) - (a[0]._wl ? 1 : 0)) || (b[0].sc - a[0].sc) || (b[0].a - a[0].a));
        return '<div class="ds-c"><div class="ds-ch">' + c[1] + ' · ' + L.length + '</div><div class="ds-l">' + (L.length ? L.map(([x, i]) =>
          '<div class="ds-i' + (x.f || x._wl || INFRA.test(x.t) ? '' : ' info') + (x._wl ? ' wl' : INFRA.test(x.t) ? ' inf' : '') + '" data-i="' + i + '"><div class="t"><span class="ds-b ' + level(x.sc) + '">' + x.sc + '</span>' + esc(x.t) + '</div>' +
          '<div class="m">' + esc(x.s) + ' · ' + ago(x.a) + (x.n > 1 ? ' · +' + (x.n - 1) + ' fontes' : '') + (x.st ? '<span class="ds-tag">' + esc(x.st) + '</span>' : '') + (x._wl ? '<span class="ds-tag wl">' + esc(x._wl) + '</span>' : '') + (INFRA.test(x.t) ? '<span class="ds-tag inf">INFRA</span>' : '') + '</div></div>').join('')
          : '<div class="ds-e">nada nos últimos 14 dias</div>') + '</div></div>';
      }).join('');
    }

    function pop(i) {
      const x = items[i]; if (!x) return; cur = i; openedAt = Date.now();
      const why = (x.why || []).map((w) => '<li>' + esc(w) + '</li>').join('') + (x._wl ? '<li><b>Empresa da sua lista do SLB Screening: ' + esc(x._wl) + '</b></li>' : '');
      po.style.fontSize = getComputedStyle(root).fontSize;
      pp.innerHTML = '<div class="ds-act">' + (opts.token() ? '<button class="ds-tk" data-a="tk">＋ Tarefa</button>' : '') + (x.l ? '<button data-a="op">Abrir ↗</button>' : '') + '</div>' +
        '<h3><span class="ds-b ' + level(x.sc) + '">' + x.sc + '</span>' + esc(x.t) + '</h3>' +
        '<div class="m">' + esc(x.s) + ' · ' + new Date(x.a).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + (x.n > 1 ? ' · mesma notícia em ' + x.n + ' fontes' : '') + (x.st ? ' · ' + esc(x.st) : '') + '</div>' +
        '<div class="w"><b>Por que importa</b><ul style="margin:.3em 0 0 1.1em;padding:0">' + why + '</ul></div>' +
        (x.d && !norm(x.d).startsWith(norm(x.t).slice(0, 60)) ? '<div class="d">' + esc(x.d) + '</div>' : '') +
        '<div class="ds-tip">toque fora dos botões para fechar</div>';
      po.classList.add('on');
    }
    async function addTask(x, btn) {
      btn.textContent = 'Salvando…';
      const p = x.sc >= 70 ? 'a' : x.sc >= 45 ? 'm' : 'b';
      for (let k = 0; k < 3; k++) {
        try {
          const r = await fetch(REPO + 'todos.json?t=' + Date.now(), { headers: hdr(), cache: 'no-store' });
          let list = [], sha;
          if (r.ok) { const j = await r.json(); sha = j.sha; list = JSON.parse(unb64(j.content) || '[]'); }
          if (!list.some((y) => y.l === x.l)) list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: 'Lead distress: ' + x.t.slice(0, 120), p, g: 'w', done: false, c: Date.now(), l: x.l });
          const body = { message: 'Tarefas: lead do radar de distress', content: b64(JSON.stringify(list, null, 1) + '\n') };
          if (sha) body.sha = sha;
          const w = await fetch(REPO + 'todos.json', { method: 'PUT', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          if (w.status === 409 || w.status === 422) continue;
          if (!w.ok) throw new Error(w.status);
          btn.textContent = '✓ Na lista'; btn.className = 'ok'; return;
        } catch (_) { break; }
      }
      btn.textContent = 'Não salvou';
    }
    po.addEventListener('click', (e) => {
      if (Date.now() - openedAt < 500) return;
      const b = e.target.closest('button[data-a]');
      if (b && b.dataset.a === 'op') { opts.open(items[cur], cur); return; }
      if (b && b.dataset.a === 'tk') { if (b.className !== 'ok') addTask(items[cur], b); return; }
      po.classList.remove('on');
    });
    // dois toques abrem a janela (evita abrir sem querer ao rolar ou trocar de tela)
    let lt = { el: null, t: 0 };
    g.addEventListener('click', (e) => {
      const el = e.target.closest('.ds-i[data-i]'); if (!el) return;
      const n = Date.now();
      if (lt.el === el && n - lt.t < 450) { lt = { el: null, t: 0 }; el.classList.remove('tap1'); pop(+el.dataset.i); return; }
      lt = { el, t: n }; el.classList.add('tap1'); setTimeout(() => el.classList.remove('tap1'), 450);
    });

    async function refresh() { try { const d = await opts.load(); if (d && Array.isArray(d.items)) { items = d.items; render(); } } catch (_) {} }
    loadAlvos().then(render);
    return { refresh, setData: (d) => { if (d && Array.isArray(d.items)) { items = d.items; render(); } } };
  };
})();
