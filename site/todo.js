// Painel de tarefas: mesma lista no painel web (iPad) e no PhoneBox (A11).
// A lista fica no arquivo todos.json do repositorio PRIVADO rogeriopmf/painel-todo, lido e gravado pela API do GitHub
// com um token que fica so no aparelho (nada disso vai para o repositorio publico do painel).
// Uso: mountTodo(elemento, { token: () => string, onNeedToken: () => void })
(function () {
  const REPO = 'rogeriopmf/painel-todo', FILE = 'todos.json';
  const API = 'https://api.github.com/repos/' + REPO + '/contents/' + FILE;
  const PR = { a: 'Alta', m: 'Média', b: 'Baixa' }, ORDER = { a: 0, m: 1, b: 2 }, NEXT = { a: 'm', m: 'b', b: 'a' };
  const KEEP_DONE_DAYS = 30;

  const css = `
  .td { height:100%; display:flex; flex-direction:column; gap:.5em; min-height:0; color:#e8ecf1; font-family:system-ui,sans-serif; }
  .td-hd { display:flex; align-items:center; gap:.6em; }
  .td-tt { font-size:.75em; font-weight:700; letter-spacing:.12em; color:#f59e0b; }
  .td-ct { font-size:.62em; color:#8a94a3; flex:1; } .td-ct b { font-weight:700; }
  .td-sy { font-size:.55em; color:#8a94a3; white-space:nowrap; }
  .td-btn { font:inherit; font-size:.7em; font-weight:700; color:#e8ecf1; background:#2a3140; border:0; border-radius:.5em; padding:.35em .8em; }
  .td-btn:active { transform:scale(.96); } .td-btn.go { background:#b45309; }
  .td-new { display:none; gap:.5em; align-items:center; background:#1a1e25; border-radius:.6em; padding:.5em; }
  .td-new.on { display:flex; }
  .td-in { flex:1; min-width:0; font:inherit; font-size:.8em; color:#e8ecf1; background:#11151b; border:1px solid #2f3746; border-radius:.45em; padding:.4em .6em; outline:none; }
  .td-pl { font:inherit; font-size:.62em; font-weight:700; border:0; border-radius:2em; padding:.3em .8em; background:#2a3140; color:#8a94a3; white-space:nowrap; }
  .td-pl.a { background:#7f1d1d; color:#fecaca; } .td-pl.m { background:#78350f; color:#fde68a; } .td-pl.b { background:#1e3a5f; color:#bfdbfe; }
  .td-pl.dim { opacity:.35; }
  .td-ls { flex:1; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; scrollbar-width:none; }
  .td-ls::-webkit-scrollbar { display:none; }
  .td-it { display:flex; align-items:center; gap:.6em; padding:.45em .2em; border-bottom:1px solid #262b34; }
  .td-ck { flex:none; width:1.3em; height:1.3em; border-radius:.35em; border:.12em solid #5b6472; background:transparent; color:#0b0d10; font-size:.9em; font-weight:900; line-height:1; padding:0; }
  .td-ck.on { background:#34d399; border-color:#34d399; }
  .td-tx { flex:1; min-width:0; font-size:.85em; font-weight:600; line-height:1.2; word-break:break-word; }
  .td-it.done .td-tx { color:#6b7480; text-decoration:line-through; font-weight:400; }
  .td-it.done .td-pl { opacity:.4; }
  .td-del { flex:none; font:inherit; font-size:.62em; border:0; background:transparent; color:#6b7480; padding:.3em .5em; border-radius:.4em; }
  .td-del.arm { background:#991b1b; color:#fff; font-weight:700; }
  .td-sec { font-size:.55em; color:#8a94a3; letter-spacing:.1em; font-weight:700; padding:.8em 0 .2em; }
  .td-msg { font-size:.65em; color:#8a94a3; padding:1em .2em; }
  .td-tb { display:flex; gap:.35em; }
  .td-tab { font:inherit; font-size:.68em; font-weight:700; color:#8a94a3; background:transparent; border:1px solid #2f3746; border-radius:2em; padding:.3em .9em; white-space:nowrap; }
  .td-tab.on { color:#11151b; background:#f59e0b; border-color:#f59e0b; }
  .td-tab i { font-style:normal; font-weight:400; opacity:.8; margin-left:.3em; }
  `;

  function b64(str) { const by = new TextEncoder().encode(str); let s = ''; by.forEach((c) => (s += String.fromCharCode(c))); return btoa(s); }
  function unb64(b) { const s = atob(b.replace(/\s/g, '')); return new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))); }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : 'há ' + Math.floor(m / 60) + ' h'; };

  window.mountTodo = function (root, opts) {
    if (!document.getElementById('td-css')) { const st = document.createElement('style'); st.id = 'td-css'; st.textContent = css; document.head.appendChild(st); }
    root.innerHTML = '<div class="td"><div class="td-hd"><span class="td-tt">TAREFAS</span><span class="td-tb"><button class="td-tab" data-g="w">Trabalho</button><button class="td-tab" data-g="p">Pessoal</button></span><span class="td-ct"></span><span class="td-sy"></span>' +
      '<button class="td-btn go td-add">＋ Nova</button></div>' +
      '<div class="td-new"><input class="td-in" maxlength="140" placeholder="Nova tarefa…" enterkeyhint="done">' +
      '<button class="td-pl a" data-p="a">Alta</button><button class="td-pl m dim" data-p="m">Média</button><button class="td-pl b dim" data-p="b">Baixa</button>' +
      '<button class="td-btn go td-ok">Salvar</button><button class="td-btn td-no">✕</button></div>' +
      '<div class="td-ls"><div class="td-msg">carregando…</div></div></div>';
    const $ = (s) => root.querySelector(s);
    const ls = $('.td-ls'), box = $('.td-new'), inp = $('.td-in'), sy = $('.td-sy'), ct = $('.td-ct');
    let list = [], remote = [], sha = null, queue = [], busy = false, synced = 0, err = '', newP = 'a', armed = null;
    // aba: w = trabalho (padrao, inclui as tarefas antigas sem aba), p = pessoal
    let tab = 'w'; try { tab = localStorage.getItem('todoTab') === 'p' ? 'p' : 'w'; } catch (_) {}
    const grp = (x) => (x.g === 'p' ? 'p' : 'w');

    const hdr = () => ({ Authorization: 'Bearer ' + opts.token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
    function status() {
      sy.textContent = err ? '⚠ ' + err : busy || queue.length ? 'salvando…' : synced ? 'sincronizado ' + ago(synced) : '';
    }
    async function pull() {
      if (!opts.token()) { opts.onNeedToken && opts.onNeedToken(); throw new Error('sem token'); }
      const r = await fetch(API + '?t=' + Date.now(), { headers: hdr(), cache: 'no-store' });
      if (r.status === 404) { sha = null; return []; }
      if (r.status === 401 || r.status === 403) { err = 'token sem acesso'; opts.onNeedToken && opts.onNeedToken(); throw new Error(err); }
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const j = await r.json(); sha = j.sha;
      const d = JSON.parse(unb64(j.content || '') || '[]');
      return Array.isArray(d) ? d : [];
    }
    function prune(a) { const lim = Date.now() - KEEP_DONE_DAYS * 86400000; return a.filter((x) => !x.done || (x.dd || 0) > lim); }
    async function refresh() {
      if (busy || queue.length) return;
      try { busy = true; remote = await pull(); list = remote.map((x) => ({ ...x })); err = ''; synced = Date.now(); render(); }
      catch (e) { if (!err) err = 'sem conexão'; } finally { busy = false; status(); }
    }
    async function flush() {
      if (busy || !queue.length) return;
      busy = true; status();
      for (let i = 0; i < 4 && queue.length; i++) {
        try {
          const base = await pull();
          const ops = queue.slice();
          let next = base.map((x) => ({ ...x })); ops.forEach((f) => (next = f(next) || next)); next = prune(next);
          const body = { message: 'Tarefas: atualizado pelo painel', content: b64(JSON.stringify(next, null, 1) + '\n') };
          if (sha) body.sha = sha;
          const r = await fetch(API, { method: 'PUT', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          if (r.status === 409 || r.status === 422) continue;  // alguem gravou antes: rele e aplica de novo
          if (!r.ok) throw new Error('GitHub ' + r.status);
          sha = (await r.json()).content.sha; queue.splice(0, ops.length); remote = next; err = ''; synced = Date.now();
        } catch (e) { err = 'não salvou, tentando de novo'; setTimeout(flush, 15000); break; }
      }
      busy = false;
      if (!queue.length) { list = remote.map((x) => ({ ...x })); render(); }
      status();
    }
    // cada alteracao e uma funcao "defina X", segura para reaplicar sobre a versao mais nova do arquivo
    function change(f) { list = f(list) || list; render(); queue.push(f); flush(); }
    const setF = (id, k, v) => (a) => a.map((x) => (x.id === id ? { ...x, [k]: v, ...(k === 'done' ? { dd: v ? Date.now() : 0 } : {}) } : x));

    function render() {
      const pend = (g) => list.filter((x) => !x.done && grp(x) === g).length;
      root.querySelectorAll('.td-tab').forEach((el) => { el.classList.toggle('on', el.dataset.g === tab); el.innerHTML = (el.dataset.g === 'w' ? 'Trabalho' : 'Pessoal') + '<i>' + pend(el.dataset.g) + '</i>'; });
      const mine = list.filter((x) => grp(x) === tab);
      const open = mine.filter((x) => !x.done).sort((x, y) => ORDER[x.p] - ORDER[y.p] || x.c - y.c);
      const done = mine.filter((x) => x.done).sort((x, y) => (y.dd || 0) - (x.dd || 0));
      const n = (p) => open.filter((x) => x.p === p).length;
      ct.innerHTML = open.length ? '<b style="color:#fca5a5">' + n('a') + '</b> alta · <b style="color:#fde68a">' + n('m') + '</b> média · <b style="color:#bfdbfe">' + n('b') + '</b> baixa' : '';
      const row = (x) => '<div class="td-it' + (x.done ? ' done' : '') + '" data-id="' + x.id + '"><button class="td-ck' + (x.done ? ' on' : '') + '" data-a="ck">' + (x.done ? '✓' : '') + '</button>' +
        '<span class="td-tx">' + esc(x.t) + (x.l ? ' <a href="' + esc(x.l) + '" target="_blank" rel="noopener" style="color:#f59e0b;text-decoration:none">↗</a>' : '') + '</span><button class="td-pl ' + x.p + '" data-a="pr">' + PR[x.p] + '</button>' +
        '<button class="td-del' + (armed === x.id ? ' arm' : '') + '" data-a="del">' + (armed === x.id ? 'Apagar?' : '🗑') + '</button></div>';
      ls.innerHTML = (open.length ? open.map(row).join('') : '<div class="td-msg">Nada pendente. Toque em ＋ Nova para criar uma tarefa nesta aba.</div>') +
        (done.length ? '<div class="td-sec">CONCLUÍDAS · ' + done.length + '</div>' + done.map(row).join('') : '');
      status();
    }

    ls.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      const id = b.closest('.td-it').dataset.id, x = list.find((y) => y.id === id); if (!x) return;
      if (b.dataset.a === 'ck') change(setF(id, 'done', !x.done));
      else if (b.dataset.a === 'pr') change(setF(id, 'p', NEXT[x.p]));
      else if (b.dataset.a === 'del') {
        if (armed === id) { armed = null; change((a) => a.filter((y) => y.id !== id)); }
        else { armed = id; render(); setTimeout(() => { if (armed === id) { armed = null; render(); } }, 3000); }
      }
    });
    const pick = (p) => { newP = p; box.querySelectorAll('.td-pl').forEach((el) => el.classList.toggle('dim', el.dataset.p !== p)); };
    box.querySelectorAll('.td-pl').forEach((el) => (el.onclick = () => pick(el.dataset.p)));
    const close = () => { box.classList.remove('on'); inp.value = ''; inp.blur(); };
    $('.td-add').onclick = () => { box.classList.add('on'); pick('a'); setTimeout(() => inp.focus(), 50); };
    $('.td-no').onclick = close;
    const save = () => {
      const t = inp.value.trim(); if (!t) return close();
      const it = { id: uid(), t, p: newP, g: tab, done: false, c: Date.now() };
      change((a) => (a.some((y) => y.id === it.id) ? a : a.concat([it]))); close();
    };
    $('.td-ok').onclick = save;
    root.querySelectorAll('.td-tab').forEach((el) => (el.onclick = () => { tab = el.dataset.g; armed = null; try { localStorage.setItem('todoTab', tab); } catch (_) {} render(); }));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

    refresh();
    setInterval(() => { if (!document.hidden) refresh(); status(); }, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    return { refresh };
  };
})();
