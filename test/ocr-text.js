// Copy text out of a picture, and moving typed text with the text tool.
// xvfb-run -s "-screen 0 1440x900x24" node test/ocr-text.js
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createGas } = require('./gas-shim');

const OUT = process.env.SHOTS || path.join(os.tmpdir(), 'shots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eyerefs-ocr-'));
  const gas = createGas(path.join(tmp, 'drive'), 'chamath@eyestudio.ae');
  const srv = await gas.listen();
  const codeFor = (email) => /code is (\d{6})/.exec([...gas.mail].reverse().find((m) => m.to === email).body)[1];
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [path.join(__dirname, '..'), '--no-sandbox'],
    env: { ...process.env, EYEREFS_SERVER: srv.url, EYEREFS_ROOT: path.join(tmp, 'Documents', 'Eye Refs'), XDG_CONFIG_HOME: path.join(tmp, 'cfg'), EYEREFS_DATA: path.join(tmp, 'cfg', 'Eye Refs') },
  });
  const win = await app.firstWindow();
  const errors = [];
  const expect = (name, ok, detail) => { if (!ok) errors.push(`check failed: ${name}`); console.log('check', name, !!ok, detail !== undefined ? JSON.stringify(detail) : ''); };
  win.on('pageerror', (e) => { errors.push('pageerror: ' + e.message); console.log('PAGEERROR', e.message); });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1440, 900); w.setPosition(0, 0); });
  await win.waitForSelector('#siEmail');
  await win.fill('#siEmail', 'chamath');
  await win.click('text=Send me a code');
  await win.waitForSelector('#siCode');
  await win.fill('#siCode', codeFor('chamath@eyestudio.ae'));
  await win.click('#screen >> text=Sign in');
  await win.waitForSelector('#title:not([hidden])');
  await win.evaluate(() => Board.setSnap(false));

  // A picture with words on it
  await win.evaluate(async (src) => { await Board.addPaths([src], { x: 0, y: 0 }); Board.focusAll(); }, path.join(__dirname, 'fixtures', 'words.png'));
  await sleep(800);
  // Mod+Alt+C on a selected picture goes straight into its text mode (no window)
  await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); Board.sel = new Set([it.id]); });
  await win.keyboard.press('ControlOrMeta+Alt+C');
  await win.waitForSelector('.item.text-mode .ocr-w', { timeout: 30000 });
  expect('the shortcut opens text mode, not a window', await win.evaluate(() => !document.querySelector('.ocr-text') && !!document.querySelector('.item.text-mode')));
  await win.keyboard.press('Escape');
  await sleep(100);

  // Like Live Text: double click the picture, then drag across its words and copy
  await win.evaluate(() => Board.clearSel());
  const pos0 = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); const r = Board.els.get(it.id).getBoundingClientRect(); return { x: it.x, y: it.y, cx: Math.min(r.right, innerWidth) - 60, cy: Math.min(r.bottom, innerHeight) - 30 }; });
  await sleep(4000); // read in the background already
  expect('before a double click, words are not selectable', await win.evaluate(() => !document.querySelector('.item.text-mode') && ![...document.querySelectorAll('.ocr-w')].some((w) => w.offsetParent)));
  await win.mouse.dblclick(pos0.cx, pos0.cy);
  await win.waitForSelector('.item.text-mode .ocr-layer .ocr-w', { timeout: 30000 });
  await sleep(200);
  await win.screenshot({ path: `${OUT}/ocr-textmode.png` });
  const span = await win.evaluate(() => { const ws = [...document.querySelectorAll('.ocr-layer .ocr-w')]; const r = (n) => n.getBoundingClientRect(); const a = r(ws[0]), b = r(ws[3]); return { x0: a.left + 2, y: a.top + a.height / 2, x1: b.right - 2 }; });
  await win.mouse.move(span.x0, span.y); await win.mouse.down();
  await win.mouse.move(span.x1, span.y, { steps: 10 }); await win.mouse.up();
  await sleep(150);
  await win.screenshot({ path: `${OUT}/ocr-select.png` });
  await win.keyboard.press('ControlOrMeta+C');
  let picked = '';
  for (let i = 0; i < 20 && !picked.trim(); i++) { await sleep(150); picked = await app.evaluate(({ clipboard }) => clipboard.readText()); }
  expect('double click, then drag across words selects and copies them', picked.trim() === 'Hello from Eye Refs', { picked });
  const stayed = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); return { x: it.x, y: it.y }; });
  expect('selecting words does not move the picture', stayed.x === pos0.x && stayed.y === pos0.y, stayed);
  // Loopholes: Delete with words selected keeps the picture; right click offers Copy text; Mod+A selects all its words
  const n0 = await win.evaluate(() => Board.live().length);
  await win.keyboard.press('Backspace');
  await sleep(150);
  expect('delete keys with words selected keep the picture', (await win.evaluate(() => Board.live().length)) === n0);
  await win.mouse.click(span.x0 + 20, span.y, { button: 'right' });
  await sleep(200);
  const menu = await win.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.textContent));
  expect('right click on selected words offers Copy text first', /^Copy text/.test(menu[0] || ''), menu.slice(0, 3));
  await win.keyboard.press('Escape');
  await sleep(100);
  await win.evaluate(() => { if (!Board.textItem) { const it = [...Board.items.values()].find((i) => i.type === 'image'); Board.enterText(it.id); } });
  await win.waitForSelector('.item.text-mode .ocr-w', { timeout: 10000 });
  await win.keyboard.press('ControlOrMeta+A');
  await sleep(100);
  const all = await win.evaluate(() => ({ text: Board.selectedText(), sel: Board.selIds().length, total: Board.live().length }));
  expect('Mod+A in text mode selects all its words, not all pieces', /Hello from Eye Refs\s*\n\s*Copy this line too 2026/.test(all.text), all);
  // Holding C to crop on the words still crops, rather than selecting text
  const crop0 = await win.evaluate(() => JSON.stringify([...Board.items.values()].find((i) => i.type === 'image').crop || null));
  await win.keyboard.down('c');
  await win.mouse.move(span.x0 + 5, span.y); await win.mouse.down();
  await win.mouse.move(span.x0 + 80, span.y + 30, { steps: 6 }); await win.mouse.up();
  await win.keyboard.up('c');
  await sleep(300);
  const crop1 = await win.evaluate(() => ({ crop: JSON.stringify([...Board.items.values()].find((i) => i.type === 'image').crop || null), text: String(window.getSelection()) }));
  expect('holding C on the words crops, not selects', crop1.crop !== crop0, { crop0, crop1 });
  await win.keyboard.press('ControlOrMeta+Z');
  await sleep(400);
  expect('after a crop change the words are read again for what shows', await win.evaluate(() => !Board.textItem || !!document.querySelector('.item.text-mode .ocr-w')));
  // Esc leaves text mode, and then the picture drags from its words again
  await win.keyboard.press('Escape');
  await sleep(100);
  expect('Esc leaves text mode', await win.evaluate(() => !document.querySelector('.item.text-mode') && !Board.textItem));
  await win.mouse.move(span.x0 + 10, span.y); await win.mouse.down();
  await win.mouse.move(span.x0 + 110, span.y + 40, { steps: 8 }); await win.mouse.up();
  await sleep(150);
  const movedPic = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); return { x: it.x, y: it.y, sel: String(window.getSelection()) }; });
  expect('out of text mode, dragging on words moves the picture', movedPic.x > pos0.x + 20 && !movedPic.sel.trim(), movedPic);
  // A click off the picture also leaves text mode
  const p2 = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); const r = Board.els.get(it.id).getBoundingClientRect(); return { cx: Math.min(r.right, innerWidth) - 60, cy: Math.min(r.bottom, innerHeight) - 30 }; });
  await win.mouse.dblclick(p2.cx, p2.cy);
  await win.waitForSelector('.item.text-mode', { timeout: 10000 });
  await win.mouse.click(20, 120);
  await sleep(100);
  expect('a click off the picture leaves text mode', await win.evaluate(() => !document.querySelector('.item.text-mode')));

  // A table: a drag inside one cell stays in that cell, and nothing marks the text until you select it
  await win.evaluate(async (p) => { Board.clearSel(); await Board.addPaths([p], { x: 0, y: 900 }); }, path.join(__dirname, 'fixtures', 'table.png'));
  await sleep(600);
  const tid = await win.evaluate(() => [...Board.items.values()].filter((i) => i.type === 'image').pop().id);
  await win.evaluate((id) => { Board.sel = new Set([id]); Board.focusSelection && Board.focusSelection(); Board.clearSel(); Board.enterText(id); }, tid);
  await win.waitForSelector('.item.text-mode .ocr-w', { timeout: 30000 });
  await sleep(300);
  const cellPts = await win.evaluate(() => { const ws = [...document.querySelectorAll('.item.text-mode .ocr-w')]; const k = ws.find((w) => /^King/.test(w.textContent)); const c = ws.find((w) => /^Carte/.test(w.textContent)); if (!k || !c) return null; const a = k.getBoundingClientRect(), b = c.getBoundingClientRect(); return { x0: a.left + 1, y0: a.top + a.height / 2, x1: b.right - 1, y1: b.top + b.height / 2 }; });
  if (cellPts) { await win.mouse.move(cellPts.x0, cellPts.y0); await win.mouse.down(); await win.mouse.move(cellPts.x1, cellPts.y1, { steps: 10 }); await win.mouse.up(); }
  await sleep(150);
  await win.screenshot({ path: `${OUT}/table-select.png` });
  const cellText = await win.evaluate(() => Board.selectedText());
  expect('a drag inside one table cell copies only that cell', /^King Crab Spaghett\S*\nA La Carte$/.test(cellText), { cellText });
  expect('no marks over the text, only the selection', await win.evaluate(() => { const l = document.querySelector('.item.text-mode .ocr-line'); return getComputedStyle(l, '::before').content === 'none'; }));
  await win.keyboard.press('Escape');
  await sleep(100);

  // Typed text: with the text tool still on, dragging it moves it
  await win.evaluate(() => Board.clearSel());
  await win.evaluate(() => Board.setTool('text'));
  const spot = await win.evaluate(() => ({ x: 300, y: Math.max(200, innerHeight - 110) }));
  await win.mouse.click(spot.x, spot.y);
  await win.keyboard.type('Move me around');
  await win.keyboard.press('Escape');
  await sleep(200);
  const box = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.plain && !i.deleted); const r = Board.els.get(it.id).getBoundingClientRect(); return { id: it.id, x: it.x, y: it.y, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
  await win.mouse.move(box.cx, box.cy); await win.mouse.down();
  await win.mouse.move(box.cx + 120, box.cy - 60, { steps: 8 }); await win.mouse.up();
  await sleep(200);
  const moved = await win.evaluate((id) => { const it = Board.items.get(id); return { x: it.x, y: it.y, editing: Board.editingId, sel: String(window.getSelection()) }; }, box.id);
  expect('text tool: dragging typed text moves it', moved.x > box.x + 20 && moved.y < box.y - 10 && !moved.editing && !moved.sel, moved);
  // A click without moving still types in it
  await win.mouse.click(box.cx + 120, box.cy - 60);
  await sleep(200);
  expect('text tool: a click types in it', await win.evaluate((id) => Board.editingId === id, box.id));
  await win.keyboard.press('Escape');
  // Double click a text box: text cursor, drag selects its words, Mod+C copies them
  await win.evaluate(() => Board.setTool('select'));
  const tb = await win.evaluate((id) => { const r = Board.els.get(id).querySelector('.note-text').getBoundingClientRect(); return { x0: r.left + 2, x1: r.right - 2, y: r.top + r.height / 2 }; }, box.id);
  await win.mouse.dblclick(tb.x0 + 30, tb.y);
  await sleep(200);
  const cur = await win.evaluate((p) => { const n = document.elementFromPoint(p.x, p.y); return { cursor: getComputedStyle(n).cursor, editing: Board.editingId }; }, { x: tb.x0 + 30, y: tb.y });
  expect('double clicked text box shows a text cursor', cur.cursor === 'text' && !!cur.editing, cur);
  await win.mouse.move(tb.x0, tb.y); await win.mouse.down();
  await win.mouse.move(tb.x1, tb.y, { steps: 8 }); await win.mouse.up();
  await win.keyboard.press('ControlOrMeta+C');
  let tcopy = '';
  for (let i = 0; i < 15 && tcopy !== 'Move me around'; i++) { await sleep(120); tcopy = await app.evaluate(({ clipboard }) => clipboard.readText()); }
  const kept = await win.evaluate(() => Board.live().length);
  expect('drag selects a text box\'s words and Mod+C copies them', tcopy === 'Move me around', { tcopy });
  await win.keyboard.press('Escape');
  await sleep(150);

  // Select tool: dragging the middle of the text moves it, no highlighted words
  await win.evaluate(() => Board.setTool('select'));
  const b2 = await win.evaluate((id) => { const it = Board.items.get(id); const r = Board.els.get(id).getBoundingClientRect(); return { x: it.x, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, box.id);
  await win.mouse.move(b2.cx, b2.cy); await win.mouse.down();
  await win.mouse.move(b2.cx - 150, b2.cy, { steps: 8 }); await win.mouse.up();
  const m2 = await win.evaluate((id) => ({ x: Board.items.get(id).x, sel: String(window.getSelection()) }), box.id);
  expect('select tool: dragging typed text moves it', m2.x < b2.x - 20 && !m2.sel, m2);
  await win.screenshot({ path: `${OUT}/ocr-text-moved.png` });

  // A page: double click brings a small page up, but keeps your zoom if you're already in close
  await win.evaluate(async (p) => { await Board.addPaths([p], { x: 3000, y: 0 }); Board.sel = new Set([[...Board.items.values()].find((i) => i.type === 'pdf').id]); Board.focusSelection(); Board.clearSel(); }, path.join(__dirname, 'fixtures', 'words.pdf'));
  await sleep(2500);
  const kind = await win.evaluate(() => [...Board.items.values()].map((i) => i.type));
  // zoomed out: double click brings it up
  await win.evaluate(() => { Board.zoomAt(720, 450, 0.3); });
  await sleep(300);
  const p0 = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'pdf'); const r = Board.els.get(it.id).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, s: Board.view.s }; });
  await win.mouse.dblclick(p0.x, p0.y); await sleep(1200);
  const s1 = await win.evaluate(() => Board.view.s);
  // zoomed in: double click keeps the view
  await win.mouse.move(720, 450);
  for (let i = 0; i < 4; i++) { await win.mouse.wheel(0, -200); await sleep(80); }
  await sleep(400);
  await win.keyboard.press('Escape');
  const v2 = await win.evaluate(() => ({ ...Board.view }));
  await win.mouse.dblclick(720, 450); await sleep(1200);
  const v3 = await win.evaluate(() => ({ ...Board.view, tm: !!document.querySelector('.item.text-mode') }));
  expect('double click on a small page keeps the zoom too', s1 === p0.s, { s0: p0.s, s1 });
  expect('double click on a page you zoomed into keeps your zoom', v3.s === v2.s && v3.x === v2.x && v3.y === v2.y && v3.tm, { v2, v3 });
  await win.keyboard.press('Escape');

  srv.close();
  console.log(errors.length ? 'FAILED\n' + errors.join('\n') : 'ALL OK');
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
