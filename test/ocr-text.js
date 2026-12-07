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
  await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); Board.sel = new Set([it.id]); });
  await win.keyboard.press('ControlOrMeta+Alt+C');
  await win.waitForSelector('.ocr-text', { timeout: 30000 });
  const read = await win.evaluate(() => document.querySelector('.ocr-text').value);
  await win.screenshot({ path: `${OUT}/ocr-modal.png` });
  expect('reads the words in a picture', /Hello from Eye Refs/.test(read) && /Copy this line too/.test(read), read);
  await win.click('text=Copy all');
  let clip = '';
  for (let i = 0; i < 20 && clip !== read; i++) { await sleep(150); clip = await app.evaluate(({ clipboard }) => clipboard.readText()); }
  expect('copy all puts it on the clipboard', clip === read);

  // Normal cursor: rest on the picture, then drag across its words and copy them
  await win.evaluate(() => Board.clearSel());
  const pos0 = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); const r = Board.els.get(it.id).getBoundingClientRect(); return { x: it.x, y: it.y, cx: r.left + r.width / 2, cy: r.top + r.height - 20 }; });
  // Read on its own as soon as it's on the board, without pointing at it
  await win.mouse.move(5, 300);
  await win.waitForSelector('.ocr-layer .ocr-w', { timeout: 30000, state: 'attached' });
  expect('words are read without pointing at the picture', true);
  const span = await win.evaluate(() => { const ws = [...document.querySelectorAll('.ocr-layer .ocr-w')]; const r = (n) => n.getBoundingClientRect(); const a = r(ws[0]), b = r(ws[3]); return { x0: a.left + 2, y: a.top + a.height / 2, x1: b.right - 2 }; });
  await win.mouse.move(span.x0, span.y); await win.mouse.down();
  await win.mouse.move(span.x1, span.y, { steps: 10 }); await win.mouse.up();
  await sleep(150);
  await win.screenshot({ path: `${OUT}/ocr-select.png` });
  await win.keyboard.press('ControlOrMeta+C');
  await sleep(300);
  const picked = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect('cursor: drag across words selects and copies them', picked.trim() === 'Hello from Eye Refs', { picked });
  const stayed = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); return { x: it.x, y: it.y }; });
  expect('cursor: selecting words does not move the picture', stayed.x === pos0.x && stayed.y === pos0.y, stayed);
  // A plain click on a word still picks the picture
  await win.mouse.click(span.x0 + 10, span.y);
  await sleep(150);
  expect('cursor: a click on a word selects the picture', await win.evaluate(() => Board.selIds().length === 1));
  // Once picked, it drags from its words too
  await win.mouse.move(span.x0 + 10, span.y); await win.mouse.down();
  await win.mouse.move(span.x0 + 110, span.y + 40, { steps: 8 }); await win.mouse.up();
  await sleep(150);
  const movedPic = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); return { x: it.x, y: it.y, sel: String(window.getSelection()) }; });
  expect('cursor: a picked picture drags from its words', movedPic.x > pos0.x + 20 && !movedPic.sel.trim(), movedPic);
  // Dragging the picture where there are no words moves it, as before
  const blank = await win.evaluate(() => { const it = [...Board.items.values()].find((i) => i.type === 'image'); const r = Board.els.get(it.id).getBoundingClientRect(); return { x: Math.min(r.right, innerWidth) - 40, y: Math.min(r.bottom, innerHeight) - 20, px: it.x }; });
  await win.evaluate(() => Board.clearSel());
  await win.mouse.move(blank.x, blank.y); await win.mouse.down();
  await win.mouse.move(blank.x - 100, blank.y, { steps: 8 }); await win.mouse.up();
  const movedBlank = await win.evaluate(() => [...Board.items.values()].find((i) => i.type === 'image').x);
  expect('cursor: dragging off the words moves the picture', movedBlank < blank.px - 20, { movedBlank, before: blank.px });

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
  // Select tool: dragging the middle of the text moves it, no highlighted words
  await win.evaluate(() => Board.setTool('select'));
  const b2 = await win.evaluate((id) => { const it = Board.items.get(id); const r = Board.els.get(id).getBoundingClientRect(); return { x: it.x, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, box.id);
  await win.mouse.move(b2.cx, b2.cy); await win.mouse.down();
  await win.mouse.move(b2.cx - 150, b2.cy, { steps: 8 }); await win.mouse.up();
  const m2 = await win.evaluate((id) => ({ x: Board.items.get(id).x, sel: String(window.getSelection()) }), box.id);
  expect('select tool: dragging typed text moves it', m2.x < b2.x - 20 && !m2.sel, m2);
  await win.screenshot({ path: `${OUT}/ocr-text-moved.png` });

  srv.close();
  console.log(errors.length ? 'FAILED\n' + errors.join('\n') : 'ALL OK');
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
