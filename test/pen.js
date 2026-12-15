// Pen: click then Shift click for straight joined lines, and snapping.
// xvfb-run -s "-screen 0 1440x900x24" node test/pen.js
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createGas } = require('./gas-shim');

const OUT = process.env.SHOTS || path.join(os.tmpdir(), 'shots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eyerefs-pen-'));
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


  const strokes = () => win.evaluate(() => Board.live().filter((i) => i.type === 'draw').map((i) => { const k = i.w / i.nw; const p = String(i.pts).split(' ').map(Number); const pts = []; for (let j = 0; j + 1 < p.length; j += 2) pts.push({ x: Math.round(i.x + p[j] * k), y: Math.round(i.y + p[j + 1] * k) }); return { id: i.id, pts }; }));
  const W = (x, y) => win.evaluate(([x, y]) => { const v = Board.view; return { x: Math.round((x - v.x) / v.s), y: Math.round((y - v.y) / v.s) }; }, [x, y]);
  await win.evaluate(() => Board.setSnap(true));
  await win.evaluate(() => Board.setTool('pen'));

  // Click, Shift click, Shift click: one joined straight line through all three points
  await win.mouse.click(300, 300);
  await sleep(100);
  let s1 = await strokes();
  expect('a click leaves a dot', s1.length === 1 && s1[0].pts.length === 2, s1);
  await win.keyboard.down('Shift');
  await win.mouse.click(600, 300);
  await sleep(100);
  await win.mouse.click(600, 500);
  await win.keyboard.up('Shift');
  await sleep(100);
  const s2 = await strokes();
  const a = await W(300, 300), b = await W(600, 300), c = await W(600, 500);
  const near = (p, q) => Math.abs(p.x - q.x) <= 1 && Math.abs(p.y - q.y) <= 1;
  expect('Shift click corners stay sharp, not rounded', await win.evaluate(() => { const it = Board.live().find((i) => i.type === 'draw'); const d = Board.els.get(it.id).querySelector('path').getAttribute('d'); return it.sharp === true && !/Q/.test(d); }));
  expect('Shift clicks join into one straight line', s2.length === 1 && s2[0].pts.length === 3 && near(s2[0].pts[0], a) && near(s2[0].pts[1], b) && near(s2[0].pts[2], c), s2);
  await win.keyboard.press('ControlOrMeta+Z');
  await sleep(150);
  const s3 = await strokes();
  expect('one undo takes off only the last part', s3.length === 1 && s3[0].pts.length === 2, s3);

  // Shift drag, let go, Shift click: where you let go is a corner, and the line carries on from it
  await win.keyboard.down('Shift');
  await win.mouse.move(600, 300); await win.mouse.down();
  await win.mouse.move(700, 200, { steps: 6 }); await win.mouse.up();
  await sleep(100);
  await win.mouse.click(800, 200);
  await win.keyboard.up('Shift');
  await sleep(100);
  const sd = await strokes();
  const e1 = await W(700, 200), e2 = await W(800, 200);
  expect('Shift drag then Shift click carries on from where you let go', sd.length === 1 && sd[0].pts.length === 4 && near(sd[0].pts[2], e1) && near(sd[0].pts[3], e2), sd);
  expect('Shift drag corners stay sharp too', await win.evaluate(() => { const it = Board.live().find((i) => i.type === 'draw'); return it.sharp === true && !/Q/.test(Board.els.get(it.id).querySelector('path').getAttribute('d')); }));
  await win.keyboard.press('ControlOrMeta+Z'); await sleep(100);
  await win.keyboard.press('ControlOrMeta+Z'); await sleep(150);

  // A pen change keeps the point but starts a new line
  await win.evaluate(() => { Board.pen.color = '#FF5A5A'; });
  await win.keyboard.down('Shift');
  await win.mouse.click(300, 500);
  await win.keyboard.up('Shift');
  await sleep(100);
  const s4 = await strokes();
  expect('after a color change, Shift click draws a new line from the last point', s4.length === 2 && near(s4[1].pts[0], b) && s4[1].pts.length === 2, s4);
  await win.evaluate(() => { Board.pen.color = '#D7F04A'; });

  // Leaving the pen forgets the last point: Shift click then starts fresh
  await win.evaluate(() => { Board.setTool('select'); Board.setTool('pen'); });
  await win.keyboard.down('Shift');
  await win.mouse.click(800, 600);
  await win.keyboard.up('Shift');
  await sleep(100);
  const s5 = await strokes();
  expect('after switching tools, Shift click is just a dot', s5.length === 3 && s5[2].pts.length === 2 && near(s5[2].pts[0], s5[2].pts[1]), s5[2]);

  // Snapping: a line's ends catch on the ends of other lines
  await win.mouse.move(307, 304); await win.mouse.down();
  await win.mouse.move(420, 420, { steps: 6 }); await win.mouse.up();
  await sleep(100);
  const s6 = await strokes();
  expect('the start of a line snaps to the end of another', near(s6[3].pts[0], a), s6[3].pts[0]);
  // Hold Mod: no snapping
  // Cmd on a Mac (Ctrl there is a right click), Ctrl elsewhere
  const modKey = process.platform === 'darwin' ? 'Meta' : 'Control';
  await win.keyboard.down(modKey);
  await win.mouse.move(307, 304); await win.mouse.down();
  await win.mouse.move(420, 380, { steps: 6 }); await win.mouse.up();
  await win.keyboard.up(modKey);
  await sleep(100);
  const s7 = await strokes();
  const raw = await W(307, 304);
  expect('holding Mod draws without snapping', s7.length === 5 && near(s7[4].pts[0], raw), { got: s7[4] && s7[4].pts[0], raw });
  // Snap turned off on the board: no snapping
  await win.evaluate(() => Board.setSnap(false));
  await win.mouse.move(307, 304); await win.mouse.down();
  await win.mouse.move(420, 360, { steps: 6 }); await win.mouse.up();
  await sleep(100);
  const s8 = await strokes();
  expect('with snapping off, lines do not snap', near(s8[5].pts[0], raw), s8[5].pts[0]);
  expect('snap marker hidden after drawing', await win.evaluate(() => { const d = document.querySelector('.pen-snap'); return !d || d.hidden; }));
  await win.screenshot({ path: `${OUT}/pen.png` });

  srv.close();
  console.log(errors.length ? 'FAILED\n' + errors.join('\n') : 'ALL OK');
  process.exit(errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
