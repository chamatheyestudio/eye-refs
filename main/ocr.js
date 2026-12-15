// Reading the words in a picture, a slide or a video frame, on this computer.
// Nothing leaves the machine: the English model ships inside the app.
const path = require('path');

// Inside the packed app these files sit in app.asar.unpacked, where a worker can run them
const unpacked = (p) => p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

let worker = null, starting = null, idle = null, queue = Promise.resolve();

async function getWorker() {
  if (worker) return worker;
  if (!starting) {
    starting = (async () => {
      const T = require('tesseract.js');
      const langPath = unpacked(path.dirname(require.resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')));
      const workerPath = unpacked(path.join(path.dirname(require.resolve('tesseract.js')), 'worker-script', 'node', 'index.js'));
      const w = await T.createWorker('eng', 1, { langPath, workerPath, cacheMethod: 'none', gzip: true });
      // Keep the layout as it is on the picture, line by line
      await w.setParameters({ preserve_interword_spaces: '1' });
      worker = w;
      return w;
    })().finally(() => { starting = null; });
  }
  return starting;
}

// Let the model go after a minute of not being used, so it doesn't sit in memory
function rest() {
  clearTimeout(idle);
  idle = setTimeout(() => { const w = worker; worker = null; if (w) w.terminate().catch(() => {}); }, 60000);
}

// One picture at a time; the text, tidied
function read(image) {
  const job = queue.then(async () => {
    const w = await getWorker();
    try {
      const r = await w.recognize(Buffer.from(image));
      return tidy(r.data.text || '');
    } finally { rest(); }
  });
  queue = job.catch(() => {});
  return job;
}

// Every word with where it sits on the picture, line by line, for selecting with the cursor
function words(image) {
  const job = queue.then(async () => {
    const w = await getWorker();
    try {
      const r = await w.recognize(Buffer.from(image), {}, { text: false, blocks: true });
      const lines = [];
      for (const b of r.data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
        const ws = (l.words || []).filter((x) => x.text && /[\p{L}\p{N}]/u.test(x.text) && x.confidence > 55).map((x) => ({ t: x.text, x0: x.bbox.x0, y0: x.bbox.y0, x1: x.bbox.x1, y1: x.bbox.y1 }));
        if (ws.length) lines.push(ws);
      }
      return lines;
    } finally { rest(); }
  });
  queue = job.catch(() => {});
  return job;
}

function tidy(text) {
  return text
    .replace(/\r/g, '')
    .split('\n').map((l) => l.replace(/\s+$/, '')).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// On quit, so the app never waits on the reader
function stop() {
  clearTimeout(idle);
  const w = worker; worker = null;
  if (w) w.terminate().catch(() => {});
}

module.exports = { read, words, tidy, stop };
