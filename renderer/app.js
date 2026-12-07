// App shell: setup, sidebar, top bar, presence, toolbar, shortcuts, dialogs.
(function () {
  const { $, $$, el, toast, openMenu, closeMenu, menuOpen, openModal, modalOpen, closeModal, keyLabel, IS_MAC, avatarColor, initials } = window.UI;
  const api = window.eyerefs;
  const B = window.Board;
  fillIcons();

  // Pluck and LibreOffice set up state (declared early: settings can draw before boot ends)
  const EXTRAS = {
    pluck: { name: 'Pluck', what: 'Videos and posts from Instagram, TikTok, YouTube and more.' },
    office: { name: 'LibreOffice', what: 'PowerPoint, Word and Excel files, page by page. About 350MB.' },
  };
  const X = { state: null, progress: {}, busy: false, view: null };
  const S = {
    me: null, admin: false, teamMember: false, online: true, cloud: null,
    projects: [], current: null, status: 'saved', readOnly: false,
    here: [], filter: 'all', search: '', expanded: new Set(), sidebar: true,
    alwaysOnTop: false, clickThrough: false, lockedWindow: false,
  };
  // Patterns mix freely: dots, grid and rulers, any of them together, or none
  S.pat = new Set(['dots']);
  try {
    const saved = localStorage.getItem('bg');
    if (saved != null) S.pat = new Set(saved.split(',').map((x) => (x === 'ruler' ? 'rulers' : x)).filter((x) => ['dots', 'grid', 'rulers'].includes(x)));
  } catch (_) {}
  S.bg = [...S.pat].join(',');
  try { S.expanded = new Set(JSON.parse(localStorage.getItem('expanded') || '[]')); } catch (_) {}
  $('#searchKbd').textContent = keyLabel('Mod+Shift+P');
  if (IS_MAC) document.body.classList.add('mac');

  // ---------- setup screens ----------
  function screen(build) {
    const s = $('#screen');
    s.innerHTML = '';
    const card = el('div', { class: 'card' }, el('span', { class: 'logo', html: ICONS.logo.replace('width="14" height="14"', 'width="26" height="26"') }), build());
    s.append(card, el('div', { class: 'credit', text: 'Eye Refs by Matte Black' }));
    s.hidden = false;
    const f = s.querySelector('input'); if (f) f.focus();
  }

  function screenFor(r) {
    if (r.screen === 'connect') {
      const input = el('input', { class: 'input', id: 'cLink', placeholder: 'https://script.google.com/macros/s/.../exec', 'aria-label': 'EyeStudio connection link', spellcheck: 'false' });
      const err = el('div', { class: 'err' });
      const go = async () => { err.textContent = ''; const res = await api.connect(input.value); if (res && res.error) err.textContent = res.error; else route(res); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      screen(() => el('div', { style: 'display:contents' },
        el('h1', { text: 'Eye Refs' }),
        el('p', { text: 'Paste the EyeStudio connection link. You only do this once.' }),
        input, err,
        el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Connect', onclick: go }))));
    } else if (r.screen === 'signin') {
      signInScreen(r.email || '');
    } else {
      screen(() => el('div', { style: 'display:contents' },
        el('h1', { text: 'Something went wrong' }),
        el('p', { text: r.error || 'Eye Refs could not start.' }),
        el('div', { class: 'btns' }, el('button', { class: 'btn', text: 'Try again', onclick: start }))));
    }
  }

  function signInScreen(email) {
    // EyeStudio people only type their name; anyone else types a full email
    const DOMAIN = '@eyestudio.ae';
    const start = email.endsWith(DOMAIN) ? email.slice(0, -DOMAIN.length) : email;
    const input = el('input', { class: 'input', id: 'siEmail', type: 'text', value: start, placeholder: 'name', 'aria-label': 'Email', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'username' });
    const suffix = el('span', { class: 'suffix', text: DOMAIN });
    const field = el('label', { class: 'email-field' }, input, suffix);
    const full = () => { const v = input.value.trim().toLowerCase(); return v.includes('@') ? v : v + DOMAIN; };
    const syncSuffix = () => {
      const free = input.value.includes('@');
      suffix.hidden = free;
      input.classList.toggle('free', free);
      if (!free && suffix.offsetWidth) input.style.paddingRight = (suffix.offsetWidth + 19) + 'px';
      else input.style.paddingRight = '';
    };
    requestAnimationFrame(syncSuffix);
    input.addEventListener('input', syncSuffix);
    syncSuffix();
    // Someone outside EyeStudio needs the join code of the board they were given
    const join = el('input', { class: 'input', id: 'siJoin', placeholder: 'Join code', 'aria-label': 'Join code', spellcheck: 'false', autocapitalize: 'characters', maxlength: '12', style: 'text-align:center;letter-spacing:0.12em', hidden: true });
    const outsider = () => input.value.includes('@') && !full().endsWith(DOMAIN);
    const syncJoin = () => { join.hidden = !outsider(); };
    input.addEventListener('input', syncJoin);
    syncJoin();
    const err = el('div', { class: 'err' });
    const btn = el('button', { class: 'btn', text: 'Send me a code' });
    const go = async () => {
      err.textContent = '';
      btn.disabled = true; btn.textContent = 'Sending';
      if (!input.value.trim()) { btn.disabled = false; btn.textContent = 'Send me a code'; err.textContent = 'Type your name.'; return; }
      const res = await api.requestCode(full(), outsider() ? join.value.trim() : '');
      btn.disabled = false; btn.textContent = 'Send me a code';
      if (res && res.error) err.textContent = res.error; else codeScreen(full());
    };
    btn.onclick = go;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    join.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    screen(() => el('div', { style: 'display:contents' },
      el('h1', { text: 'Eye Refs' }),
      el('p', { text: 'Sign in with your EyeStudio email. We send you a 6 digit code, no password. Not at EyeStudio? Type your full email and the join code you were given.' }),
      field, join, err, el('div', { class: 'btns' }, btn)));
  }

  function codeScreen(email) {
    const code = el('input', { class: 'input', id: 'siCode', inputmode: 'numeric', maxlength: '6', placeholder: '6 digit code', 'aria-label': 'Code', style: 'text-align:center;letter-spacing:0.3em;font-size:18px' });
    const guess = email.split('@')[0].split(/[._-]+/)[0];
    const name = el('input', { class: 'input', id: 'siName', value: guess ? guess[0].toUpperCase() + guess.slice(1) : '', placeholder: 'Your name', 'aria-label': 'Your name', maxlength: '40' });
    const err = el('div', { class: 'err' });
    const btn = el('button', { class: 'btn', text: 'Sign in' });
    const go = async () => {
      err.textContent = '';
      btn.disabled = true;
      const res = await api.verifyCode(code.value, name.value.trim());
      btn.disabled = false;
      if (res && res.error) err.textContent = res.error; else route(res);
    };
    btn.onclick = go;
    for (const i of [code, name]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    screen(() => el('div', { style: 'display:contents' },
      el('h1', { text: 'Check your email' }),
      el('p', { text: `We sent a code to ${email}.` }),
      code, name, err,
      el('div', { class: 'btns' }, btn),
      el('button', { class: 'linkish', text: 'Use a different email', onclick: () => signInScreen(email) })));
  }

  async function start() { route(await api.boot()); }

  async function route(r) {
    if (!r || r.error || r.screen !== 'app') return screenFor(r || { error: 'No response' });
    $('#screen').hidden = true;
    S.me = r.me; S.projects = r.projects;
    if (r.joinResult) setTimeout(() => toast(r.joinResult.error ? r.joinResult.error : "Asked to join. You'll see the board once the owner approves.", !!r.joinResult.error), 400);
    S.admin = !!r.admin; S.teamMember = !!r.team; S.online = r.online !== false;
    S.version = r.version || '';
    // After an update, say what changed (once). A fresh install starts quietly.
    setTimeout(() => whatsNew(r.seenVersion, !!r.usedBefore), 900);
    if (!r.extrasAsked) setTimeout(offerExtras, 1800);
    $$('.beta').forEach((b) => { b.title = versionLabel(); });
    B.me = r.me;
    $('#meName').textContent = r.me.name;
    $('#meAvatar').textContent = r.me.initials;
    $('#meAvatar').style.background = avatarColor(r.me.email);
    S.alwaysOnTop = r.prefs.alwaysOnTop;
    S.opacity = r.prefs.opacity || 1;
    S.startWith = r.prefs.startWith || 'new';
    S.notify = r.prefs.notify !== false;
    B.setLiveText(r.prefs.liveText !== false);
    S.pins = r.prefs.pins || [];
    S.transparent = !!r.prefs.transparent;
    document.body.classList.toggle('see', S.transparent);
    applyPattern();
    S.sidebar = r.prefs.sidebar; S.browse = false; applySide();
    syncToolbar();
    renderSidebar();
    if (!S.online) toast("Working offline. Shared boards will catch up when you're back online.");
    if (r.openFile) return openResult(await api.openProjectFile(r.openFile));
    if (S.current) return;
    const last = r.lastProject && S.projects.find((p) => p.id === r.lastProject);
    if (last) await opening(last.name, () => api.openProject(last.id));
    else openResult(await api.newBoard());
    syncChrome();
    // Let the pictures paint before a rebuilt window is shown
    setTimeout(() => api.ready(), 350);
  }

  // ---------- projects ----------
  function openResult(res) {
    if (!res || res.error) { toast((res && res.error) || 'Could not open that project.', true); return; }
    const leftScratch = S.current && S.current.scratch && S.current.id !== res.record.id;
    S.current = res.record;
    S.browse = false;
    const seenRec = S.projects.find((x) => x.id === res.record.id); if (seenRec) seenRec.unread = false;
    if (leftScratch) setTimeout(rescan, 50);
    S.status = res.status;
    S.readOnly = res.readOnly;
    S.here = [];
    S.cloud = null;
    if (res.unpacked) toast('Opened as your own copy.');
    if (!S.projects.find((p) => p.id === res.record.id)) S.projects.push(res.record);
    B.load(res);
    syncChrome();
    renderSidebar();
    renderStart();
  }

  // Only the newest refresh counts. An older one that comes back late (the server
  // can take a few seconds) would bring back a board that was just removed.
  let scanGen = 0;
  async function rescan() {
    const g = ++scanGen;
    const r = await api.scan();
    if (g !== scanGen || !r || r.error) return;
    S.projects = r.projects;
    if (S.current) {
      const cur = S.projects.find((p) => p.id === S.current.id);
      if (cur) S.current = { ...S.current, ...cur };
    }
    renderSidebar();
    syncChrome();
  }
  setInterval(rescan, 60 * 1000);
  window.addEventListener('focus', () => { if (S.me) rescan(); });

  // ---------- sidebar ----------
  function saveExpanded() { try { localStorage.setItem('expanded', JSON.stringify([...S.expanded])); } catch (_) {} }

  function others(here) { return (here || []).filter((h) => !h.self); }

  function renderSidebar() {
    const tree = $('#tree');
    tree.innerHTML = '';
    if (!S.me) return;
    const q = S.search.trim().toLowerCase();
    const shown = S.projects.filter((p) => {
      if (S.filter === 'mine' && !p.mine) return false;
      if (S.filter === 'shared' && !p.shared) return false;
      if (q && !(`${p.name} ${p.owner ? p.owner.name : ''}`.toLowerCase().includes(q))) return false;
      return true;
    });
    // Latest edited on top
    const when = (p) => p.modified || 0;
    const sorted = shown.sort((a, b) => (when(b) - when(a)) || a.name.localeCompare(b.name));
    // Pinned boards stay at the top, in the order they were pinned
    const pins = S.pins || [];
    const pinned = pins.map((id) => sorted.find((p) => p.id === id)).filter(Boolean);
    const rest = sorted.filter((p) => !pins.includes(p.id));
    const list = [...pinned, ...rest];
    {
      for (const p of list) {
        if (pinned.length && p === pinned[0]) tree.append(el('div', { class: 'tree-label', text: 'Pinned' }));
        if (pinned.length && p === rest[0]) tree.append(el('div', { class: 'tree-label', text: 'Boards' }));
        const isPinned = pins.includes(p.id);
        const isCurrent = S.current && S.current.id === p.id;
        const n = isCurrent ? others(S.here).length : 0;
        let meta = null;
        const when = !p.scratch && p.modified ? el('span', { class: 'meta when', text: shortAgo(p.modified), title: new Date(p.modified).toLocaleString() }) : null;
        if (p.scratch) meta = el('span', { class: 'meta', text: 'Not saved' });
        else if (p.unread && !(S.current && S.current.id === p.id)) meta = el('span', { class: 'meta new', title: 'New changes', text: 'New' });
        else if (n) meta = el('span', { class: 'meta here', html: ICONS.people + `<span>${n} here</span>` });
        else if (p.requests) meta = el('span', { class: 'meta here', text: p.requests === 1 ? '1 request' : `${p.requests} requests` });
        else if (p.cloudOnly) meta = el('span', { class: 'meta', html: ICONS.cloud + '<span>Shared</span>' });
        else if (!p.mine && p.owner) meta = el('span', { class: 'meta', text: `${p.owner.name}'s` });
        else if (p.shared) meta = el('span', { class: 'meta', html: ICONS.people });
        const pr = el('button', { class: 'row project' + (S.current && S.current.id === p.id ? ' current' : ''), role: 'treeitem', title: p.mine ? p.name : `${p.name}, owned by ${p.owner ? p.owner.name : 'someone else'}` },
          el('span', { class: 'name', text: p.name }), S.openingId === p.id ? el('span', { class: 'meta opening-dot', 'aria-label': 'Opening' }) : meta, when);
        const pinBtn = el('span', { class: 'pin' + (isPinned ? ' on' : ''), role: 'button', 'aria-label': isPinned ? 'Unpin' : 'Pin to top', title: isPinned ? 'Unpin' : 'Pin to top', html: ICONS.pin });
        pinBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePin(p.id); });
        pinBtn.addEventListener('dblclick', (e) => e.stopPropagation());
        pr.append(pinBtn);
        pr.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          openMenu([
            { label: isPinned ? 'Unpin' : 'Pin to top', onClick: () => togglePin(p.id) },
            { label: 'Rename', onClick: () => { if (p.cloudOnly || (!p.mine && !p.scratch)) return toast('Only the owner can rename this board.', true); renameInline(pr.querySelector('.name'), p); } },
            '-',
            { label: p.shared && !p.mine ? 'Leave board' : 'Delete board', danger: true, onClick: () => deleteModal(p) },
          ], e.clientX, e.clientY);
        });
        // One click opens, a double click renames in place
        let clickTimer = null;
        pr.addEventListener('click', () => {
          if (pr.querySelector('[contenteditable]')) return;
          clearTimeout(clickTimer);
          clickTimer = setTimeout(() => { if (!S.current || S.current.id !== p.id) switchTo(p.id); }, 230);
        });
        pr.addEventListener('dblclick', (e) => {
          clearTimeout(clickTimer);
          e.preventDefault();
          if (p.cloudOnly || (!p.mine && !p.scratch)) return toast('Only the owner can rename this board.', true);
          renameInline(pr.querySelector('.name'), p);
        });
        tree.append(pr);
      }
    }
  }

  async function togglePin(id) {
    const pins = S.pins || [];
    S.pins = pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id];
    renderSidebar();
    const r = await api.setPrefs({ pins: S.pins });
    if (r && r.pins) S.pins = r.pins;
  }

  $('#search').addEventListener('input', (e) => { S.search = e.target.value; renderSidebar(); });
  $('#search').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.target.value = ''; S.search = ''; renderSidebar(); e.target.blur(); } });
  $$('.seg button').forEach((b) => b.addEventListener('click', () => {
    S.filter = b.dataset.filter;
    $$('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    renderSidebar();
  }));
  $('#newProject').addEventListener('click', () => newBoard());
  $('#joinBoard').addEventListener('click', () => joinModal());
  $('#hideSidebar').addEventListener('click', () => setSidebar(false));
  $('#showSidebar').addEventListener('click', () => { if (isClean()) setUi('shown'); setSidebar(true); });
  $('#account').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu([
      { label: 'Join a board', onClick: joinModal },
      { label: 'Open a file', onClick: openFile },
      { label: 'Save as one file', onClick: packCurrent, disabled: !S.current },
      { label: 'Show in folder', onClick: () => api.reveal(), disabled: S.current && S.current.scratch },
      '-',
      { label: 'Keyboard shortcuts', key: IS_MAC ? 'Ctrl+H' : 'Mod+H', onClick: shortcutsModal },
      { label: "What's new", onClick: () => B.showWhatsNew() },
      '-',
      { label: `Sign out ${S.me.email}`, onClick: async () => { S.current = null; B.unload(); B.clip = null; B.clipMarker = null; route(await api.signOut()); } },
      { label: `Eye Refs ${versionLabel()}`, disabled: true },
    ], r.left, r.top - 300);
  });

  // ---------- what's new ----------
  const verNum = (v) => String(v || '0').split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  function whatsNewModal(entries) {
    if (!entries.length) return;
    openModal((close) => [
      el('h2', { text: `What's new in ${entries[0].version}` }),
      el('div', { class: 'whatsnew' }, ...entries.map((e, i) => el('div', { class: 'wn-ver' },
        i > 0 ? el('span', { class: 'wn-tag', text: e.version }) : null,
        el('ul', {}, ...e.items.map((t) => el('li', { text: t })))))),
      el('div', { class: 'actions' }, el('button', { class: 'btn', text: 'Got it', onclick: close })),
    ]);
  }
  function whatsNew(seen, usedBefore) {
    const all = window.WHATS_NEW || [];
    const cur = S.version;
    if (!cur || seen === cur) return;
    api.seenVersion(cur);
    // A fresh install has nothing to compare with
    if (!seen && !usedBefore) return;
    const from = seen || '1.0.29';
    whatsNewModal(all.filter((e) => newer(e.version, from) && !newer(e.version, cur)).slice(0, 3));
  }
  B.showWhatsNew = () => whatsNewModal((window.WHATS_NEW || []).filter((e) => !newer(e.version, S.version)).slice(0, 2));

  // "1.0.0-beta.2" reads as "Version 1.0.0 beta 2"
  function versionLabel() {
    const m = /^(\d+\.\d+\.\d+)(?:-([a-z]+)\.?(\d+)?)?/.exec(S.version || '');
    if (!m) return 'Version ' + (S.version || '');
    return `Version ${m[1]}${m[2] ? ` ${m[2]}${m[3] ? ' ' + m[3] : ''}` : ''}`;
  }

  // The start screen already lists the boards, so the sidebar stays out of the
  // way there until you ask for it (All boards, or the logo).
  const onStart = () => !!(S.current && S.current.scratch && !S.readOnly && document.body.classList.contains('board-empty'));
  function applySide() {
    const starting = onStart() && !S.browse;
    const on = S.sidebar && !starting;
    $('#sidebar').hidden = !on;
    $('#showSidebar').hidden = on;
    document.body.classList.toggle('has-sidebar', on);
    document.body.classList.toggle('no-sidebar', !on);
    document.body.classList.toggle('browse', onStart() && !!S.browse);
    try { syncStartUi(); } catch (_) {}
  }
  function setSidebar(on, quiet) {
    S.sidebar = on;
    if (on) S.browse = true;
    else S.browse = false;
    applySide();
    if (!quiet) api.setSidebarPref(on);
  }
  new MutationObserver(() => {
    const st = onStart();
    if (st !== S.wasStart) { S.wasStart = st; if (!st) S.browse = false; applySide(); }
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---------- top bar ----------
  function syncChrome() {
    const p = S.current;
    $('#title').hidden = !p;
    $('#share').hidden = !p || S.readOnly;
    $('#toolbar').style.visibility = p ? 'visible' : 'hidden';
    $('#zoom').style.visibility = p ? 'visible' : 'hidden';
    if (!p) { $('#presence').hidden = true; return; }
    $('#tName').textContent = p.name;
    $('#tLock').hidden = !B.lockedCanvas;
    const st = $('#tStatus');
    st.classList.remove('warn');
    if (S.readOnly || S.status === 'readonly') { st.innerHTML = ''; st.append(el('span', { html: ICONS.lock }), 'View only'); }
    else if (p.scratch) { st.textContent = 'Not saved'; }
    else if (S.status === 'saving') { st.textContent = 'Saving'; }
    else if (S.status === 'local') { st.textContent = 'Saved on this computer'; st.classList.add('warn'); }
    else if (p.shared && S.cloud && S.cloud.state === 'offline') { st.textContent = 'Saved here, will sync'; st.classList.add('warn'); st.title = S.cloud.message || ''; }
    else if (p.shared && S.cloud && S.cloud.state === 'error') { st.textContent = 'Sync paused'; st.classList.add('warn'); st.title = S.cloud.message || ''; }
    else if (p.shared && S.cloud && (S.cloud.up || S.cloud.down)) {
      const parts = [];
      if (S.cloud.down) parts.push(`${S.cloud.down} coming in`);
      if (S.cloud.up) parts.push(`${S.cloud.up} going up`);
      st.textContent = 'Syncing, ' + parts.join(', ');
    }
    else { st.innerHTML = ICONS.check; st.append(p.shared ? 'Synced' : 'Saved'); }
    renderPresence();
    for (const b of [$('#tAddImage'), $('#tAddVideo'), $('#tNote')]) b.disabled = S.readOnly;
  }

  function renderPresence() {
    const list = S.here || [];
    const people = others(list);
    const selfElsewhere = list.some((h) => h.self);
    const box = $('#presence');
    if (!people.length && !selfElsewhere) { box.hidden = true; return; }
    const stack = $('#pStack');
    stack.innerHTML = '';
    for (const h of people.slice(0, 3)) {
      const a = el('span', { class: 'avatar', text: initials(h.name), title: h.name });
      a.style.background = avatarColor(h.email);
      stack.append(a);
    }
    const names = people.map((h) => h.name);
    let text;
    if (!names.length) text = 'You, on another computer';
    else if (names.length === 1) text = `${names[0]} is here`;
    else if (names.length === 2) text = `${names[0]} and ${names[1]} are here`;
    else text = `${names[0]}, ${names[1]} and ${names.length - 2} more are here`;
    $('#pText').textContent = text;
    box.hidden = false;
  }

  $('#tName').addEventListener('dblclick', () => {
    if (!S.current) return;
    if (!S.current.scratch && !S.current.mine) return toast('Only the owner can rename this board.', true);
    renameInline($('#tName'), S.current);
  });

  // Edit a board name where it is. Enter or clicking away saves, Esc cancels.
  // Naming an untitled board saves it into Documents / Eye Refs.
  function renameInline(node, p) {
    if (!node || node.isContentEditable) return;
    const before = node.textContent;
    node.contentEditable = 'plaintext-only';
    node.classList.add('editing-name');
    node.spellcheck = false;
    if (p.scratch) node.textContent = '';
    node.focus();
    const sel = window.getSelection(); const range = document.createRange(); range.selectNodeContents(node); sel.removeAllRanges(); sel.addRange(range);
    let done = false;
    const finish = async (save) => {
      if (done) return;
      done = true;
      node.removeAttribute('contenteditable');
      node.classList.remove('editing-name');
      const name = node.textContent.replace(/\s+/g, ' ').trim();
      node.removeEventListener('keydown', onKey); node.removeEventListener('blur', onBlur);
      if (!save || !name || name === before) { node.textContent = before; return; }
      node.textContent = name;
      const r = await api.renameBoard(p.id, name);
      if (!r || r.error) { node.textContent = before; return toast((r && r.error) || "Couldn't rename that.", true); }
      if (r.reopened) openResult(r.reopened);
      else if (S.current && S.current.id === p.id) { S.current.name = r.name; syncChrome(); }
      if (p.scratch) toast(`Saved as Documents / Eye Refs / ${r.name}.eyerefs`);
      rescan();
    };
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    };
    const onBlur = () => finish(true);
    node.addEventListener('keydown', onKey);
    node.addEventListener('blur', onBlur);
  }
  $('#share').addEventListener('click', () => shareModal());
  $('#wMin').addEventListener('click', () => api.minimize());
  $('#wMax').addEventListener('click', () => api.maximize());
  $('#wClose').addEventListener('click', () => api.close());

  // ---------- clean view (PureRef style: just the board) ----------
  // Controls: 'auto' hides them once a board has something on it, 'hidden' always
  // hides them (even on an empty board), 'shown' always shows them. Tab flips
  // between hidden and shown. The top edge always brings back the bar for moving
  // the window.
  const body = document.body;
  let uiMode = 'auto';
  try {
    uiMode = localStorage.getItem('ui') || (localStorage.getItem('clean') === '0' ? 'shown' : 'auto');
    if (!['auto', 'hidden', 'shown'].includes(uiMode)) uiMode = 'auto';
  } catch (_) {}
  // The start screen always shows in full: Tab does nothing there
  const isClean = () => !onStart() && (uiMode === 'hidden' || (uiMode === 'auto' && !body.classList.contains('board-empty')));
  function syncStartUi() { body.classList.toggle('ui-hidden', uiMode === 'hidden' && !onStart()); }
  function setUi(mode, quiet) {
    uiMode = mode;
    body.classList.toggle('ui-auto', mode === 'auto');
    syncStartUi();
    try { localStorage.setItem('ui', mode); } catch (_) {}
    if (!quiet) toast(isClean() ? 'Only the board. Tab brings the controls back.' : 'Controls shown');
    if (!isClean()) body.classList.remove('show-top', 'show-bottom');
    try { B.applyView(); } catch (_) {}
    if (typeof drawSettings === 'function') drawSettings();
  }
  const toggleUi = () => { if (onStart()) return; setUi(isClean() ? 'shown' : 'hidden'); };
  const setClean = (on) => setUi(on ? 'hidden' : 'shown');
  setUi(uiMode, true);

  // Top edge: one bar for moving the window. It waits a moment before leaving, so
  // passing over it never flickers, and it stays while the window is being moved
  // (the system takes over the pointer then, so the page only hears about moves).
  const inTop = (t) => t && t.closest && t.closest('#topbar, #title, #topRight');
  let busy = false, leaveTimer = null, movingUntil = 0;
  const showTop = (on) => {
    clearTimeout(leaveTimer);
    if (on) body.classList.add('show-top');
    else leaveTimer = setTimeout(() => { if (Date.now() > movingUntil) body.classList.remove('show-top'); }, 450);
  };
  api.onMoved(() => {
    if (!isClean() || !body.classList.contains('show-top')) return;
    movingUntil = Date.now() + 900;
    showTop(true);
  });
  // Bottom edge: the toolbar (pen, notes, images) and zoom, same rules
  const inBottom = (t) => t && t.closest && t.closest('#toolbar, #zoom, #penBar');
  let bottomTimer = null;
  const showBottom = (on) => {
    clearTimeout(bottomTimer);
    if (on) body.classList.add('show-bottom');
    else bottomTimer = setTimeout(() => body.classList.remove('show-bottom'), 450);
  };
  window.addEventListener('pointermove', (e) => {
    if (busy && !e.buttons) busy = false;
    if (!isClean() || busy || modalOpen() || menuOpen()) return;
    const H = window.innerHeight;
    showBottom(e.clientY > H - 28 || (body.classList.contains('show-bottom') && (e.clientY > H - 84 || !!inBottom(e.target))));
    if (Date.now() < movingUntil) return;
    showTop(e.clientY < 28 || (body.classList.contains('show-top') && (e.clientY < 72 || !!inTop(e.target))));
  }, { passive: true });
  $('#canvas').addEventListener('pointerdown', () => { if (isClean()) { busy = true; clearTimeout(leaveTimer); clearTimeout(bottomTimer); body.classList.remove('show-top', 'show-bottom'); } });
  window.addEventListener('pointerup', () => { busy = false; });
  // The pointer left the window, or another app came to the front: hide the bars
  // (unless the window is being moved by its top bar right now)
  const hideEdges = () => { showTop(false); showBottom(false); };
  document.documentElement.addEventListener('mouseleave', hideEdges);
  window.addEventListener('blur', hideEdges);
  window.addEventListener('blur', () => { busy = false; });
  // Working in another app: the selection boxes step aside so only the pictures show.
  // The selection itself stays and comes back as soon as you return.
  window.addEventListener('blur', () => body.classList.add('away'));
  window.addEventListener('focus', () => body.classList.remove('away'));

  // ---------- toolbar ----------
  function syncToolbar() {
    $$('#toolbar [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === B.tool));
    $('#penBar').hidden = !(drawing() || styleTargets().length) || !S.current;
    $$('#toolbar [data-tool="pen"]').forEach((b) => b.classList.toggle('on', B.tool === 'pen' || B.tool === 'eraser'));
    $('#penEraser').classList.toggle('on', B.tool === 'eraser');
    $('#penText').classList.toggle('on', B.tool === 'text');
    drawPenBar();
    $('#tTop').classList.toggle('on', S.alwaysOnTop);
    $('#tThrough').classList.toggle('on', S.clickThrough);
  }
  $$('#toolbar [data-tool]').forEach((b) => b.addEventListener('click', () => B.setTool(b.dataset.tool)));

  // Pen: a few colours and three sizes, remembered on this computer
  const PEN_COLORS = ['#D7F04A', '#F4F3EE', '#FF5A4E', '#4EA8FF', '#111111'];
  const PEN_SIZES = [2, 4, 10];
  try { Object.assign(B.pen, JSON.parse(localStorage.getItem('pen') || '{}')); } catch (_) {}
  const PEN_STYLES = [['solid', 'Solid (1)'], ['dotted', 'Dotted (2)'], ['arrow', 'Arrow (3)']];
  const drawing = () => B.tool === 'pen' || B.tool === 'eraser' || B.tool === 'text';
  const toggleDraw = () => B.setTool(drawing() ? 'select' : 'pen');
  const penStyle = (st) => { B.pen.style = st; B.setTool('pen'); savePen(); };
  const nextColor = () => { const list = recent.length ? recent : PEN_COLORS.map((c) => ({ c, op: 1 })); const i = list.findIndex((r) => r.c.toUpperCase() === String(B.pen.color).toUpperCase()); const n = list[(i + 1) % list.length]; B.pen.color = n.c; B.pen.op = n.op == null ? 1 : n.op; savePen(); toast('Pen colour changed'); };
  $('#penEraser').addEventListener('click', () => B.setTool(B.tool === 'eraser' ? 'pen' : 'eraser'));
  $('#penText').addEventListener('click', () => B.setTool(B.tool === 'text' ? 'pen' : 'text'));
  // Selected lines and text (or the text being typed): the pen bar shows their size
  // and colour, and changing them changes those
  function styleTargets() {
    if (!S.current || S.readOnly) return [];
    const ids = new Set(B.selIds ? B.selIds() : []);
    if (B.editingId) ids.add(B.editingId);
    const list = [...ids].map((id) => B.items.get(id)).filter((it) => it && !it.deleted);
    if (!list.length || !list.every((it) => it.type === 'draw' || it.plain)) return [];
    return list;
  }
  const lineK = (it) => (it.nw ? it.w / it.nw : 1);
  const sizeOf = (it) => (it.type === 'draw' ? (it.sw || 4) * lineK(it) : ((it.fs || 16) * B.view.s - 12) / 2);
  const textFs = (size) => (12 + size * 2) / B.view.s;
  let selKey = '';
  B.onHint = (text) => { const h = $('#hint'); h.textContent = text || ''; h.hidden = !text; };
  B.onSel = () => {
    const k = (B.selIds ? B.selIds().join(',') : '') + '|' + (B.editingId || '');
    if (k === selKey) return;
    selKey = k;
    B.restyleDone();
    const t = styleTargets();
    if (t.length) { B.pen.color = t[0].color || B.pen.color; B.pen.op = t[0].op == null ? 1 : t[0].op; B.pen.size = Math.max(1, Math.min(40, Math.round(sizeOf(t[0])))); }
    syncToolbar();
  };
  function restyleTargets(final) {
    const t = styleTargets();
    if (!t.length) return;
    const size = B.pen.size, color = B.pen.color, op = B.pen.op == null ? 1 : B.pen.op;
    B.restyle(t.map((it) => it.id), (it) => {
      if (it.type === 'draw') return { sw: Math.round((size / lineK(it)) * 100) / 100, color, op };
      const fs = textFs(size), k = fs / (it.fs || 16);
      return { fs, w: it.w * k, color, op };
    }, final);
  }

  function drawPenBar() {
    const styles = $('#penStyles');
    styles.innerHTML = '';
    for (const [st, label] of PEN_STYLES) {
      const b = el('button', { class: B.pen.style === st && B.tool === 'pen' ? 'on' : '', 'aria-label': label, title: label, html: ICONS[st] });
      b.onclick = () => penStyle(st);
      styles.append(b);
    }
    // Three tip sizes as dots; the nearest one shows as picked
    const sizes = $('#penSizes');
    sizes.innerHTML = '';
    const cur = B.pen.size || 4;
    const near = PEN_SIZES.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a));
    PEN_SIZES.forEach((z, i) => {
      const d = [4, 7, 11][i];
      const b = el('button', { class: z === near ? 'on' : '', 'aria-label': ['Thin', 'Medium', 'Thick'][i], title: ['Thin', 'Medium', 'Thick'][i] }, el('span', { class: 'dot', style: `width:${d}px;height:${d}px` }));
      b.onclick = () => { B.pen.size = z; if (B.tool === 'eraser') B.setTool('pen'); savePen(); restyleTargets(true); };
      sizes.append(b);
    });
    const c = penCss();
    $('#penColorDot').style.background = c;
    if (!$('#picker').hidden) paintPicker();
  }

  // ---------- colour picker ----------
  // A disc for the colour (around for the colour, inward for softer), sliders for
  // brightness and opacity. Changes apply as you go; clicking away keeps the colour
  // and adds it to Recent.
  const HSV = { h: 0, s: 0, v: 1 };
  const hsv2rgb = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)].map((x) => Math.round(x * 255)); };
  const rgb2hsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let H = 0; if (d) { if (M === r) H = ((g - b) / d) % 6; else if (M === g) H = (b - r) / d + 2; else H = (r - g) / d + 4; H *= 60; if (H < 0) H += 360; } return [H, M ? d / M : 0, M]; };
  const toHex = (rgb) => '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  const parseHex = (t) => { const m = String(t || '').replace('#', '').match(/^([0-9a-f]{6})$/i); return m ? m[1].match(/../g).map((x) => parseInt(x, 16)) : null; };
  function penCss() { const rgb = parseHex(B.pen.color) || [215, 240, 74]; const op = B.pen.op == null ? 1 : B.pen.op; return `rgba(${rgb.join(',')},${op})`; }
  function loadHsv() { const rgb = parseHex(B.pen.color) || [215, 240, 74]; const [h, s, v] = rgb2hsv(...rgb); if (s > 0.001) HSV.h = h; HSV.s = s; HSV.v = v; }
  let recent = [];
  try { recent = JSON.parse(localStorage.getItem('penRecent') || '[]').filter((r) => r && parseHex(r.c)); } catch (_) {}
  if (!recent.length) recent = PEN_COLORS.map((c) => ({ c, op: 1 }));
  function keepRecent() {
    const op = B.pen.op == null ? 1 : B.pen.op;
    recent = [{ c: B.pen.color, op }, ...recent.filter((r) => !(r.c.toUpperCase() === String(B.pen.color).toUpperCase() && Math.abs((r.op == null ? 1 : r.op) - op) < 0.01))].slice(0, 9);
    try { localStorage.setItem('penRecent', JSON.stringify(recent)); } catch (_) {}
  }
  function setPen(fromField) {
    B.pen.color = toHex(hsv2rgb(HSV.h, HSV.s, HSV.v));
    if (B.tool === 'eraser') B.setTool('pen');
    try { localStorage.setItem('pen', JSON.stringify(B.pen)); } catch (_) {}
    drawPenBar();
    paintPicker(fromField);
    restyleTargets(false);
    clearTimeout(keepTimer);
    keepTimer = setTimeout(() => { keepRecent(); restyleTargets(true); if (!$('#picker').hidden) drawRecent(); }, 1200);
  }
  let keepTimer = null;
  function paintPicker(fromField) {
    const R = 84, ang = (HSV.h * Math.PI) / 180;
    const hex = toHex(hsv2rgb(HSV.h, HSV.s, HSV.v));
    const op = B.pen.op == null ? 1 : B.pen.op;
    Object.assign($('#pkDiscK').style, { left: R + Math.cos(ang) * HSV.s * R + 'px', top: R + Math.sin(ang) * HSV.s * R + 'px', background: hex });
    $('#pkDark').style.opacity = (1 - HSV.v).toFixed(3);
    $('#pkBright').style.background = `linear-gradient(90deg, #000, rgb(${hsv2rgb(HSV.h, HSV.s, 1).join(',')}))`;
    Object.assign($('#pkBrightK').style, { left: HSV.v * 100 + '%', background: hex });
    $('#pkAlphaFill').style.background = `linear-gradient(90deg, transparent, ${hex})`;
    Object.assign($('#pkAlphaK').style, { left: op * 100 + '%', background: penCss() });
    if (fromField !== 'hex' && document.activeElement !== $('#pkHex')) $('#pkHex').value = hex.slice(1);
    if (fromField !== 'pct' && document.activeElement !== $('#pkPct')) $('#pkPct').value = Math.round(op * 100) + '%';
  }
  function drawRecent() {
    const box = $('#pkRecent');
    box.innerHTML = '';
    for (const r of recent) {
      const op = r.op == null ? 1 : r.op;
      const b = el('button', { 'aria-label': `Colour ${r.c}`, title: op < 1 ? `${r.c}  ${Math.round(op * 100)} percent` : r.c }, el('span', { style: `background:${r.c};opacity:${op}` }));
      b.onclick = () => { B.pen.color = r.c.toUpperCase(); B.pen.op = op; loadHsv(); setPen(); restyleTargets(true); };
      box.append(b);
    }
  }
  function openPicker() {
    loadHsv(); drawRecent();
    $('#picker').hidden = false;
    $('#penColor').classList.add('open');
    paintPicker();
  }
  function closePicker(keep) {
    if ($('#picker').hidden) return;
    $('#picker').hidden = true;
    $('#penColor').classList.remove('open');
    if (keep !== false) keepRecent();
    restyleTargets(true);
  }
  $('#penColor').addEventListener('click', () => ($('#picker').hidden ? openPicker() : closePicker()));
  const dragOn = (node, fn) => node.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    node.setPointerCapture(e.pointerId);
    const mv = (ev) => { fn(ev, node.getBoundingClientRect()); setPen(); };
    mv(e);
    node.onpointermove = mv;
    node.onpointerup = () => { node.onpointermove = null; restyleTargets(true); };
  });
  dragOn($('#pkDisc'), (e, r) => { const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; HSV.h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360; HSV.s = Math.min(1, Math.hypot(x, y) / (r.width / 2)); });
  dragOn($('#pkBright'), (e, r) => { HSV.v = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); });
  dragOn($('#pkAlpha'), (e, r) => { B.pen.op = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 100) / 100; });
  $('#pkHex').addEventListener('input', (e) => { const rgb = parseHex(e.target.value); if (!rgb) return; const [h, s, v] = rgb2hsv(...rgb); if (s > 0.001) HSV.h = h; HSV.s = s; HSV.v = v; setPen('hex'); });
  $('#pkPct').addEventListener('change', (e) => { const n = parseInt(e.target.value, 10); if (!isNaN(n)) B.pen.op = Math.max(0, Math.min(100, n)) / 100; setPen(); });
  for (const f of ['#pkHex', '#pkPct']) $(f).addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); if (e.key === 'Escape') closePicker(); } });
  $('#pkCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(B.pen.color); toast(`Copied ${B.pen.color}`); } catch (_) {} });
  if (!window.EyeDropper) $('#pkDrop').hidden = true;
  $('#pkDrop').addEventListener('click', async () => { try { const r = await new window.EyeDropper().open(); const rgb = parseHex(r.sRGBHex); if (rgb) { const [h, s, v] = rgb2hsv(...rgb); if (s > 0.001) HSV.h = h; HSV.s = s; HSV.v = v; setPen(); } } catch (_) {} });
  B.closePicker = closePicker;

  function savePen() { try { localStorage.setItem('pen', JSON.stringify(B.pen)); } catch (_) {} drawPenBar(); }
  drawPenBar();
  const addDialog = async () => B.addPaths(await api.openImagesDialog());
  $('#tAddImage').addEventListener('click', addDialog);
  $('#tAddVideo').addEventListener('click', addDialog);
  $('#tNote').addEventListener('click', () => B.addNote());
  $('#tTop').addEventListener('click', toggleTop);
  $('#tThrough').addEventListener('click', () => setThrough(true));
  $('#zIn').addEventListener('click', () => B.zoomAt(innerWidth / 2, innerHeight / 2, 1.25));
  $('#zOut').addEventListener('click', () => B.zoomAt(innerWidth / 2, innerHeight / 2, 0.8));
  $('#zVal').addEventListener('click', () => B.focusAll());

  async function toggleTop() {
    S.alwaysOnTop = await api.setAlwaysOnTop(!S.alwaysOnTop);
    syncToolbar();
    toast(S.alwaysOnTop ? 'Always on top' : 'No longer on top');
  }
  async function setThrough(on) {
    S.clickThrough = await api.setClickThrough(on);
    document.body.classList.toggle('clickthrough', S.clickThrough);
    syncToolbar();
    if (S.clickThrough) toast(`Clicks pass through. Press ${keyLabel('Mod+T')} to come back.`);
  }
  async function opacity(delta) {
    const o = await api.changeOpacity(delta);
    toast(`Window ${Math.round(o * 100)} percent visible`);
  }

  // Right click menu, grouped like PureRef's, with the shortcut on every action
  B.extraMenu = ({ ed } = {}) => {
    const cur = S.current;
    const drawing = B.tool === 'pen' || B.tool === 'eraser';
    return [
      { label: 'Draw', key: 'Mod+D', checked: drawing, onClick: () => B.setTool(drawing ? 'select' : 'pen'), disabled: !ed },
      { label: 'Text', key: 'T', checked: B.tool === 'text', onClick: () => B.setTool(B.tool === 'text' ? 'select' : 'text'), disabled: !ed },
      { label: 'Arrange', sub: [
        { label: 'Arrange optimal', key: 'Mod+P', onClick: () => B.arrange(), disabled: !ed },
        '-',
        { label: 'Align top', key: 'Mod+Up', onClick: () => B.align('top'), disabled: !ed },
        { label: 'Align bottom', key: 'Mod+Down', onClick: () => B.align('bottom'), disabled: !ed },
        { label: 'Align left', key: 'Mod+Left', onClick: () => B.align('left'), disabled: !ed },
        { label: 'Align right', key: 'Mod+Right', onClick: () => B.align('right'), disabled: !ed },
        '-',
        { label: 'Same height', key: 'Mod+Alt+Left', onClick: () => B.normalize('height'), disabled: !ed },
        { label: 'Same width', key: 'Mod+Alt+Right', onClick: () => B.normalize('width'), disabled: !ed },
        { label: 'Same size', key: 'Mod+Alt+Up', onClick: () => B.normalize('size'), disabled: !ed },
        { label: 'Same scale', key: 'Mod+Alt+Down', onClick: () => B.normalize('scale'), disabled: !ed },
      ] },
      { label: 'View', sub: [
        { label: 'Fit everything', key: 'Mod+Space', onClick: () => B.focusAll() },
        { label: 'Show resolved comments', checked: !!B.showResolved, onClick: () => B.setShowResolved(!B.showResolved) },
        ...(B.sections().length ? [{ label: 'Sections', sub: B.sections().map((sec) => ({ label: sec.title || 'Section', onClick: () => B.goToSection(sec.id) })) }] : []),
        { label: 'Reset zoom', key: 'Mod+0', onClick: () => resetZoom() },
        { label: 'Zoom in', key: 'Mod+Equal', onClick: () => B.zoomAt(innerWidth / 2, innerHeight / 2, 1.25) },
        { label: 'Zoom out', key: 'Mod+Minus', onClick: () => B.zoomAt(innerWidth / 2, innerHeight / 2, 0.8) },
        '-',
        { label: 'Dots', checked: S.pat.has('dots'), onClick: () => setBg('dots') },
        { label: 'Grid', checked: S.pat.has('grid'), onClick: () => setBg('grid') },
        { label: 'Rulers', checked: S.pat.has('rulers'), onClick: () => setBg('rulers') },
        { label: 'No pattern', checked: !S.pat.size, onClick: () => setBg('plain') },
        '-',
        { label: 'See through', checked: S.transparent, onClick: () => setTransparent(!S.transparent) },
        '-',
        { label: 'Grayscale canvas', key: 'Mod+Alt+G', checked: B.grayCanvas, onClick: () => B.setGrayCanvas(!B.grayCanvas) },
        { label: 'Lock canvas', key: 'Mod+R', checked: B.lockedCanvas, onClick: () => B.setLockedCanvas(!B.lockedCanvas) },
        { label: 'Show controls', key: 'Tab', checked: !isClean(), onClick: toggleUi },
      ] },
      { label: 'Window', sub: [
        { label: 'Always on top', key: 'Mod+Shift+A', checked: S.alwaysOnTop, onClick: toggleTop },
        { label: 'Transparent to mouse', key: 'Mod+T', onClick: () => setThrough(true) },
        { label: 'Lock window', key: 'Mod+W', checked: S.lockedWindow, onClick: toggleWindowLock },
        { label: 'Less opacity', key: 'Mod+Shift+Minus', onClick: () => opacity(-0.1) },
        { label: 'More opacity', key: 'Mod+Shift+Equal', onClick: () => opacity(0.1) },
        '-',
        { label: 'Minimize', key: 'Mod+M', onClick: () => api.minimize() },
        { label: 'Maximize', key: 'Mod+F', onClick: () => api.maximize() },
        { label: 'Close', key: 'Mod+Q', onClick: () => api.close() },
      ] },
      { label: 'File', sub: [
        { label: 'New board', key: 'Mod+K', onClick: () => newBoard() },
        { label: 'Open', key: 'Mod+L', onClick: () => openFile() },
        cur && cur.scratch
          ? { label: 'Save', key: 'Mod+S', onClick: () => saveModal() }
          : { label: 'Rename', onClick: renameModal, disabled: !cur || !cur.mine },
        { label: 'Save as one file', key: 'Mod+Shift+S', onClick: packCurrent },
        { label: 'Versions', onClick: () => versionsModal(), disabled: !cur },
        { label: 'Export', sub: [
          { label: 'Board as picture', onClick: () => B.exportAs('png', false), disabled: !B.live().length },
          { label: 'Board as PDF', onClick: () => B.exportAs('pdf', false), disabled: !B.live().length },
          ...(B.selIds().length ? ['-', { label: 'Selection as picture', onClick: () => B.exportAs('png', true) }, { label: 'Selection as PDF', onClick: () => B.exportAs('pdf', true) }] : []),
        ] },
        { label: 'Share', onClick: () => shareModal(), disabled: S.readOnly },
        { label: 'Show in folder', onClick: () => api.reveal(), disabled: cur && cur.scratch },
        { label: cur && cur.shared && !cur.mine ? 'Leave board' : 'Delete board', danger: true, disabled: !cur || cur.scratch, onClick: () => deleteModal(S.projects.find((x) => x.id === cur.id) || cur) },
        '-',
        { label: `Bin (${B.binItems().length})`, onClick: () => B.onChange('bin') },
      ] },
      '-',
      { label: 'Settings', key: 'Mod+U', onClick: () => openSettings() },
      { label: 'Shortcuts', key: IS_MAC ? 'Ctrl+H' : 'Mod+H', onClick: shortcutsModal },
    ];
  };
  function resetZoom() { const c = B.toWorld(innerWidth / 2, innerHeight / 2); B.view = { s: 1, x: innerWidth / 2 - c.x, y: innerHeight / 2 - c.y }; B.applyView(); }

  // ---------- rulers ----------
  // Board units along the top and left, like a design app. Labels sit about every
  // 80 pixels on screen, on round numbers (1, 2 or 5 times a power of ten).
  function drawRulers() {
    if (!S.pat || !S.pat.has('rulers')) return;
    const v = B.view, dpr = window.devicePixelRatio || 1, T = 22;
    const cs = getComputedStyle(body);
    const ink = cs.getPropertyValue('--muted').trim() || '#8A8780', line = cs.getPropertyValue('--line-strong').trim() || 'rgba(255,255,255,0.14)';
    const raw = 80 / v.s, pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const mult = [1, 2, 5, 10].find((m) => m * pow >= raw);
    const step = mult * pow, minor = step / (mult === 2 ? 4 : 5);
    const label = (n) => { const r = Math.round(n * 1000) / 1000; return Math.abs(r) >= 10000 ? Math.round(r / 1000) + 'k' : String(r); };
    for (const [id, horiz] of [['#rulerTop', true], ['#rulerLeft', false]]) {
      const cv = $(id);
      const len = horiz ? innerWidth - T : innerHeight - T;
      cv.width = Math.round(len * dpr); cv.height = Math.round(T * dpr);
      if (horiz) { cv.style.width = len + 'px'; cv.style.height = T + 'px'; }
      else { cv.width = Math.round(T * dpr); cv.height = Math.round(len * dpr); cv.style.width = T + 'px'; cv.style.height = len + 'px'; }
      const x = cv.getContext('2d');
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, horiz ? len : T, horiz ? T : len);
      const off = horiz ? v.x : v.y; // screen position of board zero
      const w0 = (T - off) / v.s, w1 = (T + len - off) / v.s;
      x.strokeStyle = line; x.fillStyle = ink; x.lineWidth = 1;
      x.font = '500 9px Inter, system-ui, sans-serif';
      x.beginPath();
      for (let w = Math.floor(w0 / minor) * minor; w <= w1; w += minor) {
        const sp = Math.round(w * v.s + off - T) + 0.5;
        const major = Math.abs(w / step - Math.round(w / step)) < 1e-6;
        const h = major ? 10 : 5;
        if (horiz) { x.moveTo(sp, T); x.lineTo(sp, T - h); } else { x.moveTo(T, sp); x.lineTo(T - h, sp); }
      }
      x.stroke();
      for (let w = Math.floor(w0 / step) * step; w <= w1; w += step) {
        const sp = Math.round(w * v.s + off - T);
        if (horiz) x.fillText(label(w), sp + 3, 10);
        else { x.save(); x.translate(10, sp + 3); x.rotate(-Math.PI / 2); x.textAlign = 'right'; x.fillText(label(w), 0, 0); x.restore(); }
      }
    }
  }
  B.onView = () => drawRulers();
  window.addEventListener('resize', drawRulers);

  // ---------- background and see through ----------

  function applyPattern() {
    const c = $('#canvas');
    c.classList.toggle('bg-dots', S.pat.has('dots'));
    c.classList.toggle('bg-grid', S.pat.has('grid'));
    body.classList.toggle('rulers', S.pat.has('rulers'));
    drawRulers();
    c.classList.remove('grid');
    S.bg = [...S.pat].join(',');
    try { localStorage.setItem('bg', S.bg); } catch (_) {}
    drawSettings();
  }
  // 'plain' clears everything; a name turns that pattern on or off
  function setBg(name) {
    if (name === 'plain' || name == null) S.pat.clear();
    else if (typeof name === 'string' && name.includes(',')) S.pat = new Set(name.split(','));
    else if (S.pat.has(name)) S.pat.delete(name);
    else S.pat.add(name === 'ruler' ? 'rulers' : name);
    applyPattern();
  }
  // Only the board background goes clear; references, notes and drawings stay solid
  async function setTransparent(on) {
    if (S.current) await api.flush();
    const r = await api.setTransparent(on);
    if (r && r.rebuilt) return; // Windows: a new window takes over once it's ready
    S.transparent = !!on;
    document.body.classList.toggle('see', S.transparent);
    drawSettings();
    toast(S.transparent ? 'See through. Only your references show.' : 'Background back');
  }

  // ---------- settings: everything on one panel, one click away ----------
  function openSettings() {
    const p = $('#settings');
    if (!p.hidden) { p.hidden = true; return; }
    drawSettings();
    p.hidden = false;
  }
  function drawSettings() {
    const p = $('#settings');
    if (!p) return;
    const seg = (label, opts, value, pick) => el('div', { class: 'set-row' },
      el('span', { class: 'set-label', text: label }),
      el('div', { class: 'seg small' }, opts.map(([v, t]) => el('button', { class: v === value ? 'on' : '', text: t, onclick: () => pick(v) }))));
    const toggle = (label, on, flip, key) => el('button', { class: 'set-row set-toggle', onclick: flip },
      el('span', { class: 'set-label', text: label }),
      key ? el('span', { class: 'k', text: keyLabel(key) }) : null,
      el('span', { class: 'switch' + (on ? ' on' : '') }));
    const opacityIn = el('input', { type: 'range', min: '20', max: '100', step: '5', value: String(Math.round((S.opacity || 1) * 100)), 'aria-label': 'Opacity' });
    opacityIn.addEventListener('input', async () => { S.opacity = await api.setOpacity(Number(opacityIn.value) / 100); });
    p.innerHTML = '';
    p.append(
      el('div', { class: 'set-head' }, el('b', { text: 'Settings' }), el('span', { class: 'k', text: keyLabel('Mod+U') })),
      // Pattern and background are separate, so the pattern can change while see through is on
      el('div', { class: 'set-row' }, el('span', { class: 'set-label', text: 'Pattern' }),
        el('div', { class: 'seg small' }, [['dots', 'Dots'], ['grid', 'Grid'], ['rulers', 'Rulers']].map(([v, t]) => el('button', { class: S.pat.has(v) ? 'on' : '', 'aria-pressed': String(S.pat.has(v)), text: t, onclick: () => setBg(v) })),
          el('button', { class: !S.pat.size ? 'on' : '', text: 'None', onclick: () => setBg('plain') }))),
      seg('Background', [['solid', 'Solid'], ['see', 'See through']], S.transparent ? 'see' : 'solid', (v) => { if ((v === 'see') !== !!S.transparent) setTransparent(v === 'see'); }),
      seg('Controls', [['auto', 'Auto hide'], ['shown', 'Always'], ['hidden', 'Hidden']], uiMode, (v) => setUi(v, true)),
      seg('Opens with', [['new', 'New board'], ['last', 'Last board']], S.startWith || 'new', async (v) => { const r = await api.setPrefs({ startWith: v }); S.startWith = r.startWith; drawSettings(); }),
      el('div', { class: 'set-row' }, el('span', { class: 'set-label', text: 'Opacity' }), opacityIn),
      toggle('Notifications', S.notify !== false, async () => { const r = await api.setPrefs({ notify: S.notify === false }); S.notify = r.notify; drawSettings(); }),
      toggle('Always on top', S.alwaysOnTop, async () => { await toggleTop(); drawSettings(); }, 'Mod+Shift+A'),
      toggle('Grayscale canvas', B.grayCanvas, () => { B.setGrayCanvas(!B.grayCanvas); drawSettings(); }, 'Mod+Alt+G'),
      toggle('Snap while moving and resizing', B.snapOn, () => { B.setSnap(!B.snapOn); drawSettings(); }),
      toggle("Snap to the grid when it's showing", B.snapGrid, () => { B.setSnap(undefined, !B.snapGrid); drawSettings(); }),
      toggle('Lock window', S.lockedWindow, async () => { await toggleWindowLock(); drawSettings(); }, 'Mod+W'),
      el('button', { class: 'set-row set-link', onclick: () => { $('#settings').hidden = true; setThrough(true); } },
        el('span', { class: 'set-label', text: 'Transparent to mouse' }), el('span', { class: 'k', text: keyLabel('Mod+T') })),
      el('button', { class: 'set-row set-link', onclick: () => { $('#settings').hidden = true; extrasModal(['pluck', 'office']); } },
        el('span', { class: 'set-label', text: 'Pluck and LibreOffice' }), el('span', { class: 'k', text: extrasLabel() })),
    );
  }
  document.addEventListener('pointerdown', (e) => {
    const p = $('#settings');
    if (p && !p.hidden && !e.target.closest('#settings, #settingsBtn')) p.hidden = true;
  }, true);
  $('#settingsBtn').addEventListener('click', openSettings);

  async function toggleWindowLock() { S.lockedWindow = !S.lockedWindow; await api.lockWindow(S.lockedWindow); toast(S.lockedWindow ? 'Window locked in place' : 'Window unlocked'); }

  // ---------- Pluck and LibreOffice ----------
  // Two free helpers, set up from inside Eye Refs: downloaded and installed in
  // the background, nothing to find or click through.
  async function extrasState() { X.state = await api.extrasState(); return X.state; }
  function extrasLabel() {
    const st = X.state;
    if (X.busy) return 'Setting up';
    if (!st) return '';
    return st.pluck && st.office ? 'Ready' : 'Set up';
  }
  function extrasLine(w) {
    const p = X.progress[w];
    if (X.state && X.state[w] && (!p || p.step === 'done')) return 'Ready';
    if (!p) return 'Not set up';
    if (p.step === 'downloading') return p.fraction ? `Downloading ${Math.round(p.fraction * 100)}%` : 'Downloading';
    if (p.step === 'installing') return IS_MAC || w === 'pluck' ? 'Installing' : 'Installing. Choose Yes if Windows asks.';
    if (p.step === 'error') return p.message || "Couldn't set it up.";
    return 'Ready';
  }
  api.onExtras((p) => {
    X.progress[p.which] = p;
    if (p.step === 'done' && X.state) X.state[p.which] = true;
    if (X.view) X.view();
  });
  async function setUpExtras(list) {
    if (X.busy) return;
    const st = await extrasState();
    if (!st.supported) return toast('Set these up from their own websites on this computer.', true);
    list = list.filter((w) => !st[w]);
    if (!list.length) return toast('Already set up');
    X.busy = true;
    for (const w of list) X.progress[w] = { which: w, step: 'downloading', fraction: 0 };
    if (X.view) X.view();
    if (!X.view) toast(`Setting up ${list.map((w) => EXTRAS[w].name).join(' and ')} in the background.`);
    const res = await api.extrasSetUp(list);
    X.busy = false;
    await extrasState();
    if (X.view) X.view();
    const bad = list.filter((w) => !res || res.error || (res[w] && res[w].error));
    if (!bad.length) toast(`${list.map((w) => EXTRAS[w].name).join(' and ')} ${list.length > 1 ? 'are' : 'is'} ready`);
    else toast((res && res.error) || (res[bad[0]] && res[bad[0]].error) || `Couldn't set up ${EXTRAS[bad[0]].name}.`, true);
  }
  async function extrasModal(list) {
    await extrasState();
    openModal((close) => {
      const rows = el('div', { class: 'extras' });
      const go = el('button', { class: 'btn', text: 'Set up', onclick: () => setUpExtras(list) });
      const later = el('button', { class: 'btn ghost', text: 'Later', onclick: () => { X.view = null; close(); } });
      X.view = () => {
        if (rows.dataset.drawn && !rows.isConnected) { X.view = null; return; } // the window was closed
        rows.dataset.drawn = '1';
        rows.innerHTML = '';
        for (const w of list) {
          const ready = X.state && X.state[w];
          const p = X.progress[w];
          rows.append(el('div', { class: 'extra-row' + (ready ? ' ready' : '') + (p && p.step === 'error' ? ' failed' : '') },
            el('div', { class: 'extra-text' }, el('b', { text: EXTRAS[w].name }), el('span', { text: EXTRAS[w].what })),
            el('span', { class: 'extra-state', text: extrasLine(w) })));
        }
        const left = list.filter((w) => !(X.state && X.state[w]));
        go.hidden = !left.length || X.busy;
        go.textContent = left.some((w) => X.progress[w] && X.progress[w].step === 'error') ? 'Try again' : 'Set up';
        later.textContent = !left.length ? 'Done' : X.busy ? 'Keep going in the background' : 'Later';
      };
      X.view();
      return [
        el('h2', { text: 'Set up the extras' }),
        el('p', { text: 'Eye Refs uses two free apps for links and Office files. It downloads and installs them for you.' }),
        rows,
        el('div', { class: 'actions' }, later, go),
      ];
    });
  }
  // Offered once, on the first launch where something is missing
  async function offerExtras() {
    if (modalOpen()) return setTimeout(offerExtras, 3000);
    const st = await extrasState();
    api.extrasAsked();
    if (!st || !st.supported || (st.pluck && st.office)) return;
    extrasModal(['pluck', 'office'].filter((w) => !st[w]));
  }
  extrasState().catch(() => {});

  // A social link needs Pluck. Ask once, download it, and bring the link in by
  // itself as soon as Pluck is installed.
  let pluckWait = null;
  B.onNeedPluck = (url, at) => {
    const pid = S.current && S.current.id;
    openModal((close) => [
      el('h2', { text: 'Get Pluck for videos from links' }),
      el('p', { text: "Eye Refs uses Pluck to bring in videos and posts from Instagram, TikTok, YouTube and more. It's free, and also made by Matte Black. Eye Refs sets it up for you, and the link comes in by itself once it's ready." }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn ghost', text: 'Not now', onclick: close }),
        el('button', { class: 'btn', text: 'Set up Pluck', onclick: () => {
          close();
          setUpExtras(['pluck']);
          clearInterval(pluckWait);
          const until = Date.now() + 20 * 60 * 1000;
          pluckWait = setInterval(async () => {
            if (Date.now() > until || !S.current || S.current.id !== pid) return clearInterval(pluckWait);
            if (await api.pluckInstalled()) { clearInterval(pluckWait); toast('Pluck is ready'); B.addSocial(url, at); }
          }, 4000);
        } })),
    ]);
  };

  // Decks and documents need an app that can make pages. Asked once; after that
  // a short note, and the cards turn into pages by themselves once it's installed.
  let officeWait = null;
  B.onNeedOffice = () => {
    const pid = S.current && S.current.id;
    const watch = () => {
      clearInterval(officeWait);
      const until = Date.now() + 30 * 60 * 1000;
      officeWait = setInterval(async () => {
        if (Date.now() > until || !S.current || S.current.id !== pid) return clearInterval(officeWait);
        const r = await api.docCan('check.pptx');
        if (r && r.can) { clearInterval(officeWait); toast('LibreOffice is ready. Making the pages.'); B.retryPages(); }
      }, 5000);
    };
    if (S.officeAsked) { toast('This stays a card until LibreOffice is installed. Right click it for Show pages.'); return; }
    S.officeAsked = true;
    openModal((close) => [
      el('h2', { text: 'Get LibreOffice for decks and docs' }),
      el('p', { text: "It's free. Eye Refs uses it to show PowerPoint, Word and Excel files page by page, with their videos playing on the slides. Eye Refs sets it up for you (about 350MB), and this card turns into pages by itself." }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn ghost', text: 'Not now', onclick: close }),
        el('button', { class: 'btn', text: 'Set up LibreOffice', onclick: () => {
          close();
          setUpExtras(['office']);
          watch();
        } })),
    ]);
  };

  // Palette of a picture: click a colour to copy it, or add the strip to the board
  B.onPalette = (it, colors) => {
    openModal((close) => [
      el('h2', { text: 'Palette' }),
      el('div', { class: 'palette' }, ...colors.map((c) => {
        const b = el('button', { class: 'pal', title: `Copy ${c.hex}`, 'aria-label': `Copy ${c.hex}` },
          el('span', { class: 'chip', style: `background:${c.hex}` }), el('span', { class: 'hex', text: c.hex }));
        b.onclick = async () => { try { await navigator.clipboard.writeText(c.hex); toast(`Copied ${c.hex}`); } catch (_) {} };
        return b;
      })),
      el('div', { class: 'actions' },
        el('button', { class: 'btn ghost', text: 'Copy all', onclick: async () => { try { await navigator.clipboard.writeText(colors.map((c) => c.hex).join(' ')); toast('Copied all colours'); } catch (_) {} } }),
        el('button', { class: 'btn', text: 'Add to board', disabled: S.readOnly, onclick: () => { close(); B.addPaletteStrip(it, colors); } })),
    ]);
  };

  // ---------- saved versions ----------
  function whenText(t) {
    const d = new Date(t), now = new Date();
    const same = d.toDateString() === now.toDateString();
    return same ? `Today at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : d.toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  window.__openVersions = () => versionsModal();
  async function versionsModal() {
    if (!S.current) return;
    const pid = S.current.id;
    let list = (await api.versionsList(pid)).versions || [];
    openModal((close) => {
      const name = el('input', { class: 'input', placeholder: `Version ${list.length + 1}`, maxlength: 80, 'aria-label': 'Name this version' });
      const rows = el('div', { class: 'versions' });
      const draw = () => {
        rows.innerHTML = '';
        if (!list.length) rows.append(el('p', { class: 'muted', text: 'No saved versions yet. Save one before a big round of changes, and you can always come back to it.' }));
        for (const v of list) {
          const restore = el('button', { class: 'btn ghost small', text: 'Restore', disabled: S.readOnly });
          restore.onclick = async () => {
            const full = await api.versionGet(pid, v.id);
            if (!full || !S.current || S.current.id !== pid) return;
            // Keep where things are now too, so restoring never loses work
            await api.versionSave(pid, `Before restoring ${v.name}`, B.versionItems());
            // The board could have changed while that saved
            if (!S.current || S.current.id !== pid || !B.project || B.project.id !== pid) return close();
            const n = B.restoreVersion(full.items);
            close();
            toast(n ? `Back to ${v.name}` : `Already the same as ${v.name}`);
          };
          const del = el('button', { class: 'btn ghost small', text: 'Delete' });
          del.onclick = async () => { await api.versionDelete(pid, v.id); list = list.filter((x) => x.id !== v.id); draw(); };
          rows.append(el('div', { class: 'vrow' },
            el('div', { class: 'vinfo' }, el('div', { class: 'vname', text: v.name }), el('div', { class: 'vmeta', text: `${whenText(v.at)}${v.by ? ' by ' + v.by : ''}, ${v.count === 1 ? '1 piece' : v.count + ' pieces'}` })),
            restore, del));
        }
      };
      const save = el('button', { class: 'btn', text: 'Save this version', disabled: S.readOnly });
      const doSave = async () => {
        const r = await api.versionSave(pid, name.value.trim() || name.placeholder, B.versionItems());
        if (r && r.id) { list = (await api.versionsList(pid)).versions || []; name.value = ''; name.placeholder = `Version ${list.length + 1}`; draw(); toast(`Saved ${r.name}`); }
      };
      save.onclick = doSave;
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doSave(); } });
      draw();
      setTimeout(() => name.focus(), 50);
      return [
        el('h2', { text: 'Versions' }),
        el('p', { text: 'Save the board as it is now, and go back to it any time. Versions are kept on this computer. Restoring one updates the board for everyone.' }),
        el('div', { class: 'vsave' }, name, save),
        rows,
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Done', onclick: close })),
      ];
    });
  }

  // Sections list in the title: a quick way to jump between them
  function syncSections() {
    const list = S.current ? B.sections() : [];
    const b = $('#tSections');
    b.hidden = !list.length;
    $('#tSectionsN').textContent = list.length === 1 ? '1 section' : `${list.length} sections`;
  }
  $('#tSections').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    openMenu(B.sections().map((sec) => ({ label: sec.title || 'Section', onClick: () => B.goToSection(sec.id) })), r.left, r.bottom + 6);
  });

  // "Neal added 2 pictures and a line"
  function addedText(by, a) {
    if (a.comment && Object.keys(a).filter((k) => k !== '_said').length === 1) return a.comment === 1 && a._said ? `${by} commented: "${a._said}"` : `${by} left ${a.comment} comments`;
    const word = { comment: ['a comment', 'comments'], section: ['a section', 'sections'], picture: ['a picture', 'pictures'], video: ['a video', 'videos'], line: ['a line', 'lines'], note: ['a note', 'notes'], text: ['some text', 'text'] };
    const parts = Object.keys(a).filter((k) => k !== '_said').map((k) => (a[k] === 1 ? word[k][0] : `${a[k]} ${word[k][1]}`));
    const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
    return `${by} added ${list}`;
  }
  let addedTimer = null, addedBuf = {};
  B.onChange = (what, data) => {
    if (what === 'added') {
      // Gathered for a moment, so a big drop is one message, not twenty
      for (const by in data) { const a = addedBuf[by] || (addedBuf[by] = {}); for (const k in data[by]) { if (k === '_said') a._said = data[by][k]; else a[k] = (a[k] || 0) + data[by][k]; } }
      clearTimeout(addedTimer);
      addedTimer = setTimeout(() => {
        const name = S.current ? S.current.name : 'the board';
        for (const by in addedBuf) {
          const msg = addedText(by, addedBuf[by]);
          toast(msg);
          if (!document.hasFocus() && S.notify !== false) api.notify({ id: S.current && S.current.id, title: name, body: msg });
        }
        addedBuf = {};
      }, 1500);
    }
    if (what === 'tool') syncToolbar();
    if (what === 'items') syncSections();
    if (what === 'lock') { syncChrome(); toast(B.lockedCanvas ? 'Canvas locked' : 'Canvas unlocked'); }
    if (what === 'bin') binModal();
    if (what === 'readonly') { S.readOnly = true; syncChrome(); }
  };

  // ---------- events from the main process ----------
  api.onState((p) => { if (S.current && p.projectId === S.current.id) B.applyRemote(p.items); });
  // The board file couldn't be written (disk full, folder gone). Said once, not every try.
  let fileErrShown = 0;
  api.onFileError((p) => { if (S.current && p.projectId === S.current.id && Date.now() - fileErrShown > 60000) { fileErrShown = Date.now(); toast(p.error); } });
    api.onStatus((p) => { if (S.current && p.projectId === S.current.id) { S.status = p.status; if (p.status === 'readonly') S.readOnly = true; syncChrome(); } });
  api.onPresence((p) => {
    if (!S.current || p.projectId !== S.current.id) return;
    S.here = p.here;
    const rec = S.projects.find((x) => x.id === p.projectId);
    if (rec) rec.here = p.here;
    renderPresence(); renderSidebar();
  });
  api.onOpenFile(async (file) => openResult(await api.openProjectFile(file)));
  // Shared with you, or changes on a shared board you don't have open
  api.onNews((n) => { toast(n.body); rescan(); });
  api.onNewsOpen((id) => { if (id && (!S.current || S.current.id !== id)) switchTo(id); });
  // Updates download by themselves; one click restarts into the new version
  const showUpdate = (u) => {
    if (!u) return;
    const b = $('#update');
    b.hidden = false;
    b.title = `Eye Refs ${u.version} is ready`;
    if (isClean() && !b.dataset.told) { b.dataset.told = '1'; toast(`Eye Refs ${u.version} is ready. Move to the top to restart.`); }
  };
  api.onUpdate(showUpdate);
  api.updateState().then(showUpdate);
  $('#update').addEventListener('click', async () => {
    const b = $('#update');
    b.disabled = true; b.textContent = 'Updating';
    const r = await api.installUpdate();
    if (r && r.error) { b.disabled = false; b.textContent = 'Restart to update'; toast("Couldn't start the update. Try again in a moment.", true); }
  });

  api.onCloud((st) => {
    if (!S.current || st.projectId !== S.current.id) return;
    S.cloud = st;
    syncChrome();
  });
  api.onPackProgress((p) => {
    const box = $('#jobs');
    if (p.fraction >= 1) { box.hidden = true; return; }
    $('#jobText').textContent = `Saving as one file ${Math.round(p.fraction * 100)}%`;
    box.hidden = false;
  });
  api.onClickThrough((on) => { S.clickThrough = on; document.body.classList.toggle('clickthrough', on); syncToolbar(); });
  api.onImportProgress((p) => {
    const box = $('#jobs');
    if (p.done && p.index === p.total - 1) { box.hidden = true; return; }
    if (p.done) return;
    const what = p.mode === 'compress' ? 'Making a high quality copy of' : p.mode === 'remux' ? 'Preparing' : 'Adding';
    const pct = typeof p.fraction === 'number' && p.mode ? ` ${Math.round(p.fraction * 100)}%` : '';
    $('#jobText').textContent = `${what} ${p.name}${pct}${p.total > 1 ? `  (${p.index + 1} of ${p.total})` : ''}`;
    box.hidden = false;
  });

  // ---------- dialogs ----------
  // PureRef style: start on a blank untitled board, name it when saving.
  // Leaving an untitled board with something on it always asks first, so
  // unsaved boards never pile up.
  // Delete a board, with a clear word on where it goes and who it affects
  function deleteModal(p) {
    if (!p) return;
    const shared = !!p.shared;
    const owns = !!p.mine;
    const name = p.name || 'Untitled';
    const title = shared && !owns ? `Leave "${name}"?` : `Delete "${name}"?`;
    const text = !shared
      ? `It moves to your computer's ${IS_MAC ? 'Trash' : 'Recycle Bin'}, so you can still get it back from there.`
      : owns
        ? `Everyone it's shared with loses it too. It goes to the trash in ${p.mine ? 'your' : "the owner's"} Google Drive, where it can be brought back for 30 days.`
        : `It comes off your list, and that's all. Nothing is deleted: the board and its files stay in Drive for everyone, and the owner can add you back any time.`;
    const go = async (btn, close) => {
      btn.disabled = true; btn.textContent = shared && !owns ? 'Leaving' : 'Deleting';
      const isOpen = S.current && S.current.id === p.id;
      if (isOpen) { B.unload(); S.current = null; openResult(await api.newBoard()); }
      const r = await api.deleteBoard(p.id, shared && owns ? 'everyone' : 'leave');
      close();
      if (r && r.error) { toast(r.error, true); if (isOpen) switchTo(p.id); }
      else {
        if (S.pins && S.pins.includes(p.id)) S.pins = S.pins.filter((x) => x !== p.id);
        toast(shared && !owns ? `You left ${name}.` : `${name} deleted.`);
      }
      rescan(); renderStart();
    };
    openModal((close) => {
      const del = el('button', { class: 'btn danger', text: shared && !owns ? 'Leave' : shared ? 'Delete for everyone' : 'Delete' });
      del.onclick = () => go(del, close);
      return [
        el('h2', { text: title }),
        el('p', { text }),
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }), del),
      ];
    });
  }

  function confirmLeave(go) {
    const cur = S.current;
    if (!(cur && cur.scratch && B.live().length && !S.readOnly)) return go();
    openModal((close) => [
      el('h2', { text: 'Save this board?' }),
      el('p', { text: "It isn't saved yet. If you don't save it, it's gone." }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn ghost', text: "Don't save", onclick: async () => { close(); await go(true); await api.discardBoard(cur.id); rescan(); renderStart(); } }),
        el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }),
        el('button', { class: 'btn', text: 'Save', onclick: () => { close(); saveModal(() => go()); } })),
    ]);
  }

  // Opening a board can take a moment: the old one fades back and a small note says
  // what's opening. Only shows when it takes longer than a blink, so quick switches stay quiet.
  let openGen = 0;
  async function opening(name, fn) {
    const g = ++openGen;
    const box = $('#opening');
    let done = false;
    // The fade in waits for the next frame; if the board is already open by then
    // (a slow or busy computer), it must not bring the card back
    const show = setTimeout(() => { if (g !== openGen || done) return; $('#openingName').textContent = name || 'Your board'; box.hidden = false; requestAnimationFrame(() => { if (g === openGen && !done) body.classList.add('is-opening'); }); }, 80);
    let res;
    try { res = await fn(); } finally { clearTimeout(show); done = true; }
    if (g !== openGen) return res;
    openResult(res);
    // Give the first pictures a moment to appear before the note goes
    if (body.classList.contains('is-opening')) {
      const imgs = [...document.querySelectorAll('#world img')].slice(0, 12);
      await Promise.race([Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : null))), new Promise((r) => setTimeout(r, 1200))]);
    }
    if (g === openGen) { body.classList.remove('is-opening'); setTimeout(() => { if (g === openGen || !body.classList.contains('is-opening')) { body.classList.remove('is-opening'); box.hidden = true; } }, 220); }
    return res;
  }

  function switchTo(id) {
    const p = S.projects.find((x) => x.id === id);
    return confirmLeave(async () => { S.openingId = id; renderSidebar(); try { return await opening(p ? p.name : '', () => api.openProject(id)); } finally { S.openingId = null; renderSidebar(); } });
  }

  async function newBoard() {
    if (S.current && S.current.scratch && !B.live().length) return; // already on a fresh board
    return confirmLeave(async () => { openResult(await api.newBoard()); rescan(); });
  }

  // Closing the app with an untitled board that has something on it
  api.onAskSaveQuit(() => {
    if (modalOpen()) closeModal();
    openModal((close) => [
      el('h2', { text: 'Save this board before closing?' }),
      el('p', { text: "It isn't saved yet. If you don't save it, it's gone." }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn ghost', text: "Don't save", onclick: () => { close(); api.quitNow({ discard: true }); } }),
        el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }),
        el('button', { class: 'btn', text: 'Save', onclick: () => { close(); saveModal(() => api.quitNow()); } })),
    ]);
  });

  // Sidebar times: short, so names keep their room
  function shortAgo(t) {
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 1) return 'Now';
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d`;
    return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  // ---------- start screen ----------
  function ago(t) {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'Edited just now';
    if (m < 60) return `Edited ${m} min ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `Edited ${h} hour${h === 1 ? '' : 's'} ago`;
    const d = Math.round(h / 24);
    return `Edited ${d} day${d === 1 ? '' : 's'} ago`;
  }
  function miniBoard(shapes) {
    const box = el('div', { class: 'mini' });
    const inner = el('div', { class: 'mini-in' });
    box.append(inner);
    if (!shapes.length) return box;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of shapes) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x + q.w); y1 = Math.max(y1, q.y + q.h); }
    const W = 160, H = 120, pad = 10;
    const k = Math.min((W - pad * 2) / Math.max(1, x1 - x0), (H - pad * 2) / Math.max(1, y1 - y0));
    const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
    for (const q of shapes) {
      const st = `left:${((q.x - x0) * k + ox) / W * 100}%;top:${((q.y - y0) * k + oy) / H * 100}%;width:${Math.max(2, q.w * k) / W * 100}%;height:${Math.max(2, q.h * k) / H * 100}%`;
      if (q.src) inner.append(el('img', { src: q.src, alt: '', loading: 'lazy', style: st }));
      else if (q.type !== 'draw') inner.append(el('span', { class: 'blk', style: st }));
    }
    return box;
  }
  let startGen = 0;
  async function renderStart() {
    const show = !!(S.current && S.current.scratch && !S.readOnly);
    // Decide "empty" right now from the board itself, so the home screen never
    // waits on a later redraw to appear (it used to need Tab at launch)
    try { document.body.classList.toggle('board-empty', !B.live().length); } catch (_) {}
    $('#start').hidden = !show;
    applySide();
    // Always opens on the short view: New board plus four recent
    if (!show) { S.startAll = false; return; }
    const g = ++startGen;
    const r = await api.recent();
    if (g !== startGen || !r || r.error) return;
    const cards = $('#startCards');
    cards.innerHTML = '';
    const card = (b) => {
      const c = el('button', { class: 'start-card', title: b.name },
        miniBoard(b.shapes),
        el('span', { class: 'nm', text: b.name }),
        el('span', { class: 'when', text: b.scratch ? 'Not saved' : ago(b.modified) }));
      c.onclick = () => switchTo(b.id);
      c.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const p = S.projects.find((x) => x.id === b.id) || b;
        const pinned = (S.pins || []).includes(b.id);
        openMenu([
          { label: 'Open', onClick: () => switchTo(b.id) },
          { label: pinned ? 'Unpin' : 'Pin to top', onClick: () => togglePin(b.id) },
          '-',
          { label: p.shared && !p.mine ? 'Leave board' : 'Delete board', danger: true, onClick: () => deleteModal(p) },
        ], e.clientX, e.clientY);
      });
      return c;
    };
    // A New board tile first, then four recent boards in the same row. The rest open below.
    const boards = r.boards;
    const add = el('button', { class: 'start-card start-new', id: 'startNew', title: 'New board' },
      el('span', { class: 'mini' }, el('span', { class: 'plus', html: window.ICONS.plus })),
      el('span', { class: 'nm', text: 'New board' }),
      el('span', { class: 'when', text: 'Name it and start' }));
    // Name a new board straight away, instead of starting as Untitled
    add.onclick = () => saveModal();
    cards.append(add);
    for (const b of boards.slice(0, 4)) cards.append(card(b));
    const more = $('#startMore');
    more.hidden = boards.length <= 4;
    more.querySelector('.lbl').textContent = S.startAll ? 'Fewer' : `All recent (${boards.length})`;
    more.setAttribute('aria-expanded', S.startAll ? 'true' : 'false');
    $('#startRecent').classList.toggle('open', !!S.startAll);
    if (S.startAll) for (const b of boards.slice(4)) cards.append(card(b));
    $('#startRecent').querySelector('h3').textContent = boards.length ? 'Recent' : 'Start a board';
  }
  $('#startMore').onclick = () => { S.startAll = !S.startAll; renderStart(); };
  $('#startOpen').onclick = async () => { const f = await api.openFileDialog(); if (f) confirmLeave(async () => openResult(await api.openProjectFile(f))); };

  function saveModal(then) {
    if (!S.current || !S.current.scratch) return;
    openModal((close) => {
      const name = el('input', { class: 'input', id: 'svName', placeholder: 'Spring Campaign', maxlength: '60' });
      const err = el('p', { style: 'color:#F2C9B8;font-size:12px' });
      const go = async () => {
        if (!name.value.trim()) { err.textContent = 'Give the board a name.'; return; }
        const res = await api.saveBoard(S.current.id, name.value.trim());
        if (res && res.error) { err.textContent = res.error; return; }
        close();
        openResult(res);
        await rescan();
        toast(`Saved as Documents / Eye Refs / ${res.record.doc ? res.record.doc.split(/[\\/]/).pop() : res.record.name + '.eyerefs'}`);
        if (then) then();
      };
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      setTimeout(() => name.focus(), 30);
      return [
        el('h2', { text: 'Save board' }),
        el('div', { class: 'field' }, el('label', { for: 'svName', text: 'Name' }), name),
        err,
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }), el('button', { class: 'btn', text: 'Save', onclick: go })),
      ];
    });
  }

  // Share: upload to the EyeStudio Drive, invite people, approve requests
  async function shareModal() {
    if (!S.current) return;
    if (S.current.scratch) return saveModal(() => shareModal());
    const p = S.current;
    if (!S.online) return toast("You're offline. Sharing needs a connection.", true);
    if (!p.shared && !S.teamMember) return toast('Only EyeStudio accounts can share boards.', true);
    let data = p.shared ? await api.members(p.id) : null;
    if (data && data.error) return toast(data.error, true);
    let link = p.shared && data && data.role !== 'member' ? await api.viewLink(p.id) : null;
    if (link && link.error) link = null;
    openModal((close) => {
      const box = el('div', { style: 'display:flex;flex-direction:column;gap:14px' });
      // Names get @eyestudio.ae added; a full email works for anyone outside
      const emails = el('input', { class: 'input', id: 'shEmails', placeholder: 'nousaiba, shoaib', spellcheck: 'false', autocapitalize: 'off' });
      const err = el('p', { style: 'color:#F2C9B8;font-size:12px' });
      const parse = () => [...new Set(emails.value.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean).map((x) => (x.includes('@') ? x : x + '@eyestudio.ae')))];
      const preview = el('div', { class: 'invite-preview' });
      const showPreview = () => { preview.textContent = parse().join(', '); };
      emails.addEventListener('input', showPreview);
      const draw = () => {
        box.innerHTML = '';
        if (!p.shared) {
          box.append(el('p', { text: `This uploads "${p.name}" to the EyeStudio Google Drive at Eye Refs / ${p.name}. Everyone you invite gets a synced copy in Eye Refs. Shared boards sync as they are, so this board stops being a single file in Documents.` }));
          return;
        }
        const canManage = data.role !== 'member';
        // View link: the board in any browser, phones too, nobody can change it
        if (canManage) {
          const on = !!(link && link.url);
          const sw = el('span', { class: 'switch' + (on ? ' on' : '') });
          const row = el('button', { class: 'li', style: 'display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(255,255,255,0.04);border:0;color:inherit;text-align:left;cursor:pointer;width:100%' },
            el('span', { style: 'flex:1;display:flex;flex-direction:column;gap:2px' },
              el('span', { text: 'Anyone with the link can view' }),
              el('span', { style: 'font-size:12px;color:var(--muted)', text: 'Opens in a browser or on a phone. Nothing can be changed.' })),
            sw);
          row.onclick = async () => {
            const r = await api.viewLink(p.id, !on);
            if (r && r.error) return toast(r.error, true);
            link = r;
            if (r.url) { try { await navigator.clipboard.writeText(r.url); toast('View link copied'); } catch (_) {} } else toast('View link turned off. The old link no longer works.');
            draw();
          };
          box.append(row);
          if (on) {
            const copyLink = el('button', { class: 'btn ghost', style: 'height:32px;padding:0 12px', text: 'Copy link' });
            copyLink.onclick = async () => { try { await navigator.clipboard.writeText(link.url); toast('View link copied'); } catch (_) { toast(link.url); } };
            box.append(el('div', { class: 'li', style: 'display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-radius:14px;background:rgba(255,255,255,0.04)' },
              el('span', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--mono);font-size:11px;color:var(--soft)', text: link.url }), copyLink));
          }
        }
        if (data.code && canManage) {
          const copy = el('button', { class: 'btn ghost', style: 'height:32px;padding:0 12px', text: 'Copy' });
          copy.onclick = async () => { try { await navigator.clipboard.writeText(data.code); toast('Join code copied'); } catch (_) { toast(`Join code: ${data.code}`); } };
          box.append(el('div', { class: 'li', style: 'display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border-radius:14px;background:rgba(255,255,255,0.04)' },
            el('span', { class: 'grow', style: 'flex:1', html: `Join code <b style="font-family:var(--mono);letter-spacing:0.12em;margin-left:6px">${data.code}</b>` }), copy));
        }
        if (data.requests && data.requests.length) {
          box.append(el('div', { style: 'font-size:12px;color:var(--muted);font-weight:500', text: 'Asking to join' }));
          const list = el('div', { class: 'list' });
          for (const r of data.requests) {
            list.append(el('div', { class: 'li' }, el('span', { class: 'grow', text: `${r.name}  ·  ${r.email}` }),
              el('button', { class: 'btn ghost', style: 'height:32px;padding:0 12px', text: 'Decline', onclick: () => decide(r.email, false) }),
              el('button', { class: 'btn lime', style: 'height:32px;padding:0 12px', text: 'Approve', onclick: () => decide(r.email, true) })));
          }
          box.append(list);
        }
        box.append(el('div', { style: 'font-size:12px;color:var(--muted);font-weight:500', text: 'People on this board' }));
        const list = el('div', { class: 'list' });
        for (const m of data.members) {
          const remove = canManage && !m.owner ? el('button', { class: 'btn ghost', style: 'height:32px;padding:0 12px', text: 'Remove', onclick: () => removeMember(m.email) }) : null;
          list.append(el('div', { class: 'li' }, el('span', { class: 'grow', text: `${m.name}  ·  ${m.email}` }), m.owner ? el('span', { class: 'kbd', style: 'padding-right:10px', text: 'Owner' }) : remove));
        }
        box.append(list);
        // Only the owner can take a board back
        if (p.mine) {
          const stop = el('button', { class: 'btn ghost danger-text', style: 'align-self:flex-start;height:32px;padding:0 12px', text: 'Stop sharing' });
          stop.onclick = () => { close(); stopSharingModal(p); };
          box.append(stop);
        }
      };
      const refresh = async () => { const d = await api.members(p.id); if (d && !d.error) { data = d; draw(); } };
      const decide = async (email, allow) => { const r = await api.decide(p.id, email, allow); if (r && r.error) toast(r.error, true); await refresh(); rescan(); };
      const removeMember = async (email) => { const r = await api.removeMember(p.id, email); if (r && r.error) toast(r.error, true); await refresh(); };
      const btn = el('button', { class: 'btn', text: p.shared ? 'Invite' : 'Share board' });
      btn.onclick = async () => {
        err.textContent = '';
        const list = parse();
        if (p.shared && !list.length) { err.textContent = 'Type a name.'; return; }
        btn.disabled = true; btn.textContent = p.shared ? 'Inviting' : 'Uploading';
        const r = p.shared ? await api.invite(p.id, list) : await api.share(p.id, list);
        btn.disabled = false; btn.textContent = 'Invite';
        if (r && r.error) { err.textContent = r.error; return; }
        if (!p.shared) { p.shared = r.shared; data = r.members; toast(list.length ? 'Shared. Invites sent, and the board is uploading.' : 'Shared. The board is uploading to the EyeStudio Drive.'); }
        else toast(list.length === 1 ? 'Invite sent' : `${list.length} invites sent`);
        emails.value = '';
        showPreview();
        await refresh(); rescan(); syncChrome();
      };
      emails.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
      draw();
      const canInvite = !data || data.role !== 'member';
      return [
        el('h2', { text: p.shared ? 'Share' : `Share "${p.name}"` }),
        box,
        canInvite ? el('div', { class: 'field' }, el('label', { for: 'shEmails', text: 'Invite people' }), emails, preview) : null,
        err,
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Done', onclick: close }), canInvite ? btn : null),
      ];
    });
  }

  function stopSharingModal(p) {
    openModal((close) => {
      const go = el('button', { class: 'btn danger', text: 'Stop sharing' });
      go.onclick = async () => {
        go.disabled = true; go.textContent = 'Bringing everything down';
        const r = await api.unshare(p.id);
        close();
        if (r && r.record) {
          const err = r.error;
          openResult({ ...r, error: undefined });
          if (err) toast(err, true);
          else toast(`${p.name} is yours alone again, saved as one file in Documents / Eye Refs.`);
        } else toast((r && r.error) || "Couldn't stop sharing.", true);
        rescan(); syncChrome();
      };
      return [
        el('h2', { text: `Stop sharing "${p.name}"?` }),
        el('p', { text: "Everyone else loses it from their list. You keep the board with all their changes, as a single file in Documents / Eye Refs. The shared copy goes to the trash in your Google Drive for 30 days." }),
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }), go),
      ];
    });
  }

  function joinModal() {
    openModal((close) => {
      const code = el('input', { class: 'input', id: 'jnCode', placeholder: 'ABC123', maxlength: '6', style: 'text-transform:uppercase;letter-spacing:0.2em;font-family:var(--mono)' });
      const err = el('p', { style: 'color:#F2C9B8;font-size:12px' });
      const go = async () => {
        err.textContent = '';
        const r = await api.join(code.value.trim());
        if (r && r.error) { err.textContent = r.error; return; }
        close();
        toast(r.already ? `You're already on "${r.name}".` : `Request sent to ${r.owner}. "${r.name}" appears here once they approve.`);
        rescan();
      };
      code.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      return [el('h2', { text: 'Join a board' }), el('p', { text: 'Enter the join code from whoever shared the board. They approve your request, then it appears in your sidebar.' }), code, err,
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }), el('button', { class: 'btn', text: 'Send request', onclick: go }))];
    });
  }

  async function openFile() {
    const f = await api.openFileDialog();
    if (f) openResult(await api.openProjectFile(f));
  }

  async function packCurrent() {
    if (!S.current) return;
    const r = await api.packProject(S.current.id);
    $('#jobs').hidden = true;
    if (r && r.error) return toast(r.error, true);
    if (r && r.file) toast(`Saved as one file with ${r.files} items. Send it anywhere.`);
  }

  function renameModal() {
    if (!S.current || !S.current.mine) return;
    openModal((close) => {
      const input = el('input', { class: 'input', id: 'rnName', value: S.current.name, maxlength: '60' });
      const go = async () => {
        const r = await api.renameProject(input.value.trim());
        if (r && r.error) return toast(r.error, true);
        S.current.name = r.name; close(); syncChrome(); rescan();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      return [el('h2', { text: 'Rename project' }), input,
        el('div', { class: 'actions' }, el('button', { class: 'btn ghost', text: 'Cancel', onclick: close }), el('button', { class: 'btn', text: 'Rename', onclick: go }))];
    });
  }

  function binModal() {
    const items = B.binItems();
    openModal((close) => {
      const box = el('div', { class: 'list' });
      for (const it of items.slice(0, 200)) {
        const thumb = it.type === 'image'
          ? el('img', { class: 'thumb', src: B.mediaUrl(it.src), alt: '' })
          : it.type === 'video'
            ? el('video', { class: 'thumb', src: B.mediaUrl(it.src) + '#t=0.1', muted: true, preload: 'metadata' })
            : el('span', { class: 'thumb', style: 'display:flex;align-items:center;justify-content:center', html: ICONS.note });
        box.append(el('div', { class: 'li' }, thumb,
          el('span', { class: 'grow', text: it.type === 'note' ? (it.text || 'Note').slice(0, 60) : it.original || it.src }),
          el('button', { class: 'btn ghost', style: 'height:32px;padding:0 12px', text: 'Restore', disabled: S.readOnly, onclick: () => { B.restore([it.id]); close(); } })));
      }
      if (!items.length) box.append(el('p', { text: 'Nothing deleted on this board.' }));
      return [
        el('h2', { text: 'Bin' }),
        el('p', { text: 'Deleted items stay here, and their files stay in the project folder.' }),
        box,
        el('div', { class: 'actions' },
          el('button', { class: 'btn ghost', text: 'Close', onclick: close }),
          items.length ? el('button', { class: 'btn', text: 'Restore all', disabled: S.readOnly, onclick: () => { B.restore(items.map((i) => i.id)); close(); } }) : null),
      ];
    });
  }

  const SHORTCUTS = [
    ['Board', [['Pan', 'Alt + drag, or middle mouse'], ['Zoom', 'Scroll, or hold Z and drag'], ['Move window', 'Right mouse drag'], ['Menu', 'Right click'], ['Focus image', 'Space'], ['Focus canvas', 'Mod+Space'], ['Reset zoom', 'Mod+0'], ['Zoom in / out', 'Mod+=  /  Mod+-'], ['Next or previous image', '→  ←'], ['Video frame by frame', '→  ←  with a video selected'], ['Video a second at a time', 'Shift + →  ←'], ['Lock canvas', 'Mod+R'], ['Grayscale canvas', 'Mod+Alt+G'], ['Hide or show controls', 'Tab'], ['Select all', 'Mod+A']]],
    ['Items', [['Crop', 'Hold C and drag'], ['Crop with handles', 'Mod+Alt+Shift+C'], ['Keep shape / square while cropping', 'Shift  /  Shift+Alt'], ['Pan cropping', 'Hold V and drag'], ['Zoom cropping', 'Shift+V and drag'], ['Pull videos and pictures out of a slide', 'Mod+E'], ['Pull out of the whole deck', 'Mod+Shift+E'], ['Reset cropping', 'Mod+Shift+C'], ['Select text in a picture or page', 'Double click it, then drag across the words'], ['Select text in the selected piece', 'Mod+Alt+C'], ['Leave text selecting', 'Esc, or click off the picture'], ['Rotate', 'Mod + drag, or just outside a corner'], ['Rotate in 45° steps', 'Mod+Shift + drag'], ['Scale', 'Mod+Alt + drag'], ['Scale from the centre', 'Alt + corner'], ['Each from its own centre', 'Shift+Alt + corner'], ['Opacity', 'Mod+Alt+Shift + drag'], ['Move in a straight line', 'Shift + drag'], ['Move freely, without snapping', 'Hold Mod while dragging'], ['Snap to other pieces', 'Shift+Space + drag'], ['Flip', 'Alt+Shift+H  /  Alt+Shift+V'], ['Flip by dragging', 'Alt+Shift + drag'], ['Grayscale', 'Alt+G'], ['Toggle locked', 'Alt+L'], ['Reset transform', 'Mod+Shift+T'], ['Arrange optimal', 'Mod+P'], ['Align', 'Mod + arrows'], ['Normalize', 'Mod+Alt + arrows'], ['Send to front / back', '↑  ↓'], ['Note', 'Mod+N'], ['Copy / Cut / Paste', 'Mod+C  /  Mod+X  /  Mod+V'], ['Delete', 'Del'], ['Undo / Redo', 'Mod+Z  /  Mod+Shift+Z']]],
    ['Draw', [['Draw', 'Mod+D'], ['Pen / Eraser', 'D  /  E'], ['Text', 'T'], ['Straight line', 'Hold Shift while drawing'], ['Line opacity', 'Pen bar, or right click a line'], ['Solid / Dotted / Arrow', '1  /  2  /  3'], ['Pen colour', 'Mod+T'], ['Stop drawing', 'Esc']]],
    ['Video', [['Play or pause', 'K'], ['Set start / end', 'I  /  O'], ['Step a frame', ',  .'], ['Grab frame', 'F'], ['Sound', 'M']]],
    ['Window', [['Always on top', 'Mod+Shift+A'], ['Transparent to mouse', 'Mod+T'], ['Opacity', 'Mod+Shift+-  /  Mod+Shift+='], ['Lock window', 'Mod+W'], ['Minimize / Maximize', 'Mod+M  /  Mod+F'], ['Close', 'Mod+Q']]],
    ['Files', [['New board', 'Mod+K'], ['Open', 'Mod+L'], ['Open most recent', 'Mod+Shift+L'], ['Open images', 'Mod+I'], ['Save', 'Mod+S'], ['Save as one file', 'Mod+Shift+S'], ['Search boards', 'Mod+Shift+P']]],
  ];
  function shortcutsModal() {
    openModal((close) => {
      const g = el('div', { class: 'shortcuts' });
      for (const [title, rows] of SHORTCUTS) {
        g.append(el('h3', { text: title }));
        for (const [a, k] of rows) g.append(el('span', { text: a }), el('span', { class: 'k', text: k.replace(/Mod\+Alt/g, keyLabel('Mod+Alt')).replace(/Mod\+Shift/g, keyLabel('Mod+Shift')).replace(/Alt\+Shift/g, keyLabel('Alt+Shift')).replace(/Mod/g, keyLabel('Mod')).replace(/\bAlt\b/g, keyLabel('Alt')) }));
      }
      return [el('h2', { text: 'Shortcuts' }), g, el('div', { class: 'actions' }, el('button', { class: 'btn', text: 'Done', onclick: close }))];
    });
  }

  // ---------- keyboard (PureRef defaults) ----------
  const keyName = (e) => {
    if (e.code.startsWith('Key')) return e.code.slice(3);
    if (e.code.startsWith('Digit')) return e.code.slice(5);
    const map = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Minus: 'Minus', Equal: 'Equal', NumpadAdd: 'Equal', NumpadSubtract: 'Minus', Comma: 'Comma', Period: 'Period', Space: 'Space', Delete: 'Delete', Backspace: 'Backspace', Escape: 'Escape', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab', PageUp: 'PageUp', PageDown: 'PageDown' };
    return map[e.code] || e.key;
  };
  const combo = (e) => {
    const mod = IS_MAC ? e.metaKey : e.ctrlKey;
    return [mod && 'Mod', e.altKey && 'Alt', e.shiftKey && 'Shift', keyName(e)].filter(Boolean).join('+');
  };

  let lastCopy = 0;
  const doCopy = (cut) => { if (Date.now() - lastCopy < 150) return; lastCopy = Date.now(); B.copySelection(cut); };
  const overlayOpen = () => modalOpen() || menuOpen();
  document.addEventListener('copy', (e) => { if (overlayOpen()) return; { const t = B.selectedText(); if (t) { e.preventDefault(); e.clipboardData.setData('text/plain', t); return; } } if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return; if (!B.selIds().length) return; e.preventDefault(); doCopy(false); if (B.clipMarker) e.clipboardData.setData('text/plain', B.clipMarker); });
  document.addEventListener('cut', (e) => { if (overlayOpen()) return; if (e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return; if (!B.selIds().length) return; e.preventDefault(); doCopy(true); if (B.clipMarker) e.clipboardData.setData('text/plain', B.clipMarker); });

  // Search lives in the sidebar, which clean view hides: show the controls first
  function focusSearch() {
    if (isClean()) setUi('shown');
    setSidebar(true);
    $('#search').focus();
    $('#search').select();
  }

  // Held down keys repeat. Only these should act again on every repeat.
  const REPEATS = new Set(['Mod+Equal', 'Mod+Minus', 'Mod+Z', 'Mod+Shift+Z']);
  const repeats = (c) => REPEATS.has(c) || /(^|\+)(Up|Down|Left|Right)$/.test(c);

  let spaceUsed = false;
  const actions = {
    'Mod+Shift+A': toggleTop,
    'Mod+Shift+Minus': () => opacity(-0.1),
    'Mod+Shift+Equal': () => opacity(0.1),
    'Mod+T': () => (drawing() ? nextColor() : setThrough(!S.clickThrough)),
    'Mod+P': () => B.arrange(),
    'Mod+Z': () => B.undo(),
    'Mod+Shift+Z': () => B.redo(),
    'Mod+C': () => { if (!B.copySelectedText()) doCopy(false); },
    'Mod+X': () => doCopy(true),
    'Mod+V': () => B.pasteKey(),
    'Mod+D': toggleDraw,
    'Mod+Shift+D': toggleDraw,
    // While words are selected, delete keys never remove the picture
    'Delete': () => { if (!B.selectedText()) B.deleteSelection(); },
    'Backspace': () => { if (!B.selectedText()) B.deleteSelection(); },
    'Mod+A': () => { if (!B.selectAllText()) B.selectAll(); },
    'Alt+G': () => B.toggleField('gray'),
    'Mod+Alt+G': () => B.setGrayCanvas(!B.grayCanvas),
    'Alt+Shift+H': () => B.toggleField('flipX'),
    'Alt+Shift+V': () => B.toggleField('flipY'),
    'Mod+Shift+C': () => B.resetCrop(),
    'Mod+Alt+C': () => { const one = B.selIds(); if (one.length === 1) B.enterText(one[0]); },
    'Mod+E': () => B.pullOutSlide(),
    'Mod+Shift+E': () => { const ids = B.selIds(); const it = ids.length === 1 && B.items.get(ids[0]); if (it && it.doc) B.pullOutMedia(it.id); },
    'Mod+Alt+Shift+C': () => { const was = !!B.cropMode; if (!B.toggleCropMode() && !was) toast('Select one picture to crop.'); },
    'Mod+Shift+T': () => B.resetTransform(),
    'Mod+R': () => B.setLockedCanvas(!B.lockedCanvas),
    'Mod+W': toggleWindowLock,
    'Alt+L': () => B.toggleField('locked'),
    'Mod+N': () => B.addNote(),
    'Mod+I': addDialog,
    'Mod+K': () => newBoard(),
    'Mod+L': () => openFile(),
    'Mod+Shift+L': () => { const last = S.projects.find((p) => !p.scratch && (!S.current || p.id !== S.current.id)); if (last) switchTo(last.id); },
    'Mod+Shift+S': () => packCurrent(),
    'Mod+U': () => openSettings(),
    'Mod+Shift+P': focusSearch,
    'Mod+S': async () => { if (S.current && S.current.scratch) return saveModal(); const r = await api.flush(); toast(r && r.error ? r.error : 'Saved'); },
    'Mod+Q': () => api.close(),
    'Mod+M': () => api.minimize(),
    'Mod+F': () => api.maximize(),
    'Mod+0': () => { const c = B.toWorld(innerWidth / 2, innerHeight / 2); B.view = { s: 1, x: innerWidth / 2 - c.x, y: innerHeight / 2 - c.y }; B.applyView(); },
    'Mod+Equal': () => B.zoomAt(innerWidth / 2, innerHeight / 2, 1.25),
    'Mod+Minus': () => B.zoomAt(innerWidth / 2, innerHeight / 2, 0.8),
    'Mod+Space': () => B.focusAll(),
    'Tab': toggleUi,
    // With a video in hand, the arrows step frame by frame; otherwise they move between pictures
    'Left': () => { if (!B.frameStep(-1)) B.focusStep(-1); },
    'Right': () => { if (!B.frameStep(1)) B.focusStep(1); },
    'Shift+Left': () => B.frameStep(-1, true),
    'Shift+Right': () => B.frameStep(1, true),
    'Up': () => B.front(),
    'Down': () => B.back(),
    'Mod+Up': () => B.align('top'),
    'Mod+Down': () => B.align('bottom'),
    'Mod+Left': () => B.align('left'),
    'Mod+Right': () => B.align('right'),
    'Mod+Alt+Left': () => B.normalize('height'),
    'Mod+Alt+Right': () => B.normalize('width'),
    'Mod+Alt+Up': () => B.normalize('size'),
    'Mod+Alt+Down': () => B.normalize('scale'),
    // Draw mode (PureRef): D pen, E eraser, 1 solid, 2 dotted, 3 arrow
    'D': () => { if (drawing()) B.setTool('pen'); },
    'E': () => { if (drawing()) B.setTool('eraser'); },
    'T': () => B.setTool(B.tool === 'text' ? 'select' : 'text'),
    '1': () => { if (drawing()) penStyle('solid'); },
    '2': () => { if (drawing()) penStyle('dotted'); },
    '3': () => { if (drawing()) penStyle('arrow'); },
    'Enter': () => { if (B.cropMode) return B.toggleCropMode(false); const ids = B.selIds(); if (ids.length === 1 && B.items.get(ids[0]).type === 'note') B.editNote(ids[0]); },
    'K': () => B.togglePlay(),
    'I': () => B.setInOut('in'),
    'O': () => B.setInOut('out'),
    'F': () => B.grabFrame(),
    'M': () => B.toggleMute(),
    'Comma': () => B.step(-1),
    'PageUp': () => B.pdfStep(-1),
    'PageDown': () => B.pdfStep(1),
    'Period': () => B.step(1),
  };

  window.addEventListener('keydown', (e) => {
    const c = combo(e);
    if (modalOpen()) { if (e.key === 'Escape') closeModal(); return; }
    if (menuOpen()) {
      if (e.key === 'Escape') { closeMenu(); e.preventDefault(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const btns = $$('#menu button:not(:disabled)');
        const i = btns.indexOf(document.activeElement);
        const n = btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length];
        if (n) n.focus();
        e.preventDefault();
      }
      return;
    }
    if (B.editingId) { if (e.key === 'Escape') { B.stopEditing(); e.preventDefault(); } return; }
    const inField = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (inField) return;
    if (e.repeat && !repeats(c)) { if (actions[c] || e.code === 'Space' || e.code === 'Tab') e.preventDefault(); return; }
    if (!S.current && !['Mod+K', 'Mod+Q', 'Mod+M', 'Mod+F', 'Mod+L', 'Mod+Shift+L', 'Mod+Shift+P'].includes(c)) return;

    // Held keys for drag tools (PureRef: C crop, V pan crop, Z zoom, Space)
    if (!e.metaKey && !e.ctrlKey && !e.altKey && ['KeyC', 'KeyV', 'KeyZ', 'Space'].includes(e.code)) {
      const k = e.code === 'Space' ? ' ' : e.code.slice(3).toLowerCase();
      if (!B.held.has(k)) { B.held.add(k); if (k === ' ') spaceUsed = false; canvasCursor(); }
      if (k === ' ') e.preventDefault();
      return;
    }
    const helpCombo = IS_MAC ? (e.ctrlKey && !e.metaKey && e.code === 'KeyH') : c === 'Mod+H';
    if (helpCombo) { e.preventDefault(); return shortcutsModal(); }
    if (c === 'Escape') { if (S.clickThrough) return setThrough(false); if (!$('#settings').hidden) { $('#settings').hidden = true; return; } if (B.cropMode) { B.toggleCropMode(false); return; } if (B.textItem) { B.leaveText(); return; } if (drawing() || B.tool === 'read') return B.setTool('select'); B.clearSel(); return; }
    const fn = actions[c];
    if (fn) { e.preventDefault(); fn(); }
  });

  window.addEventListener('keyup', (e) => {
    if (['KeyC', 'KeyV', 'KeyZ', 'Space'].includes(e.code)) {
      const k = e.code === 'Space' ? ' ' : e.code.slice(3).toLowerCase();
      const had = B.held.delete(k);
      canvasCursor();
      if (k === ' ' && had && !spaceUsed && !B.editingId && !(e.target.closest && e.target.closest('input, textarea, [contenteditable]')) && S.current) B.focusSelection();
    }
  });
  window.addEventListener('blur', () => { B.held.clear(); canvasCursor(); });
  $('#canvas').addEventListener('pointerdown', () => { if (B.held.has(' ')) spaceUsed = true; }, true);
  function canvasCursor() { $('#canvas').classList.toggle('crop-mode', B.held.has('c') || B.held.has('v')); }

  start();
})();
