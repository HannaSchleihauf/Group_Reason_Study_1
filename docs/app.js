// Study 1 - belief revision task, web version.
// Port of Study1_PsychoPy/study1_task.py: same procedure, screens, texts
// (config.js) and data columns. See the PsychoPy script for the procedure;
// comments here only cover what is specific to the web version.
'use strict';

// ---------------------------------------------------------------------------
// Stage and layout helpers. Positions and sizes are given in PsychoPy
// 'height' units (origin in the middle, y up; 1 unit = 1024 px).
// ---------------------------------------------------------------------------
const W = 1366, H = 1024, HALF_W = W / H / 2;
const PX = 1 / H;
const stage = document.getElementById('stage');
const X = x => W / 2 + x * H;
const Y = y => H / 2 - y * H;
const U = v => v * H;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// A step that may never answer (e.g. inside claude.ai) gives up after ms.
const withTimeout = (promise, ms, fallback) =>
  Promise.race([Promise.resolve(promise).catch(() => fallback), sleep(ms).then(() => fallback)]);

// Errors are shown on the screen (red, top), so they can be reported.
function showError(message) {
  let box = document.getElementById('error');
  if (!box) {
    box = document.createElement('div');
    box.id = 'error';
    Object.assign(box.style, {position: 'fixed', left: '8px', right: '8px', top: '8px', zIndex: 99,
                              color: '#c00000', font: '14px Arial, sans-serif', whiteSpace: 'pre-wrap',
                              pointerEvents: 'none'});
    document.body.appendChild(box);
  }
  box.textContent += `${message}\n`;
}
window.addEventListener('error', event => showError(`Error: ${event.message}`));
window.addEventListener('unhandledrejection', event =>
  showError(`Error: ${event.reason && event.reason.message || event.reason}`));
const fmt = (s, values = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
const round = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;
const pick = list => list[Math.floor(Math.random() * list.length)];
const shuffle = list => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};

function fit() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  stage.style.transform = `scale(${scale})`;
}
window.addEventListener('resize', fit);
fit();

// Every screen starts with clear(): it stops a video that may still be
// playing, counts the screen (screenId) and, while the experimenter can go
// back, adds the back button.
let screenId = 0;
function clear() {
  // a video shown full screen sits outside the stage
  document.querySelectorAll('body > .video-box').forEach(b => b.remove());
  stage.querySelectorAll('video').forEach(v => v.pause());
  stage.innerHTML = '';
  stage.style.pointerEvents = '';
  screenId++;
  if (goBack) backIcon();
}
function add(tag, cls, parent = stage) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}
function place(e, x, y, anchor) {
  e.style.left = `${X(x)}px`;
  e.style.top = `${Y(y)}px`;
  e.classList.add('at');
  if (anchor) e.classList.add(anchor);
  return e;
}
function text(str, x, y, {size = 0.03, color, bold, italic, width, anchor, cls = ''} = {}) {
  const e = add('div', `txt ${cls}`);
  e.textContent = str;
  e.style.fontSize = `${U(size)}px`;
  if (color) e.style.color = color;
  if (bold) e.style.fontWeight = 'bold';
  if (italic) e.style.fontStyle = 'italic';
  e.style.width = width ? `${U(width)}px` : 'max-content';
  return place(e, x, y, anchor);
}
function expText(str, x, y, opts = {}) {
  return text(str, x, y, Object.assign({color: CFG.EXP_COLOR, italic: true}, opts));
}
function sayText(str, x, y, opts = {}) {
  if (!str) return null;
  return expText(str, x, y, Object.assign({size: 0.026, anchor: 'top', width: 2 * HALF_W * 0.9,
                                           cls: 'say'}, opts));
}

// Images are preloaded, so their natural size is known: image() scales
// them to fit max_size (as load_image in the PsychoPy version).
const IMAGES = {};
function preloadImages(paths) {
  return Promise.all(paths.map(path => new Promise(resolve => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = path;
    IMAGES[path] = img;
  })));
}
function image(path, x, y, maxSize, cls = '') {
  const known = IMAGES[path];
  if (known && !known.naturalWidth) {  // missing file
    return text(`[${path.split('/').pop()}]`, x, y, {size: maxSize * 0.2});
  }
  const e = add('img', `img ${cls}`);
  e.src = path;
  let w = maxSize, h = maxSize;
  if (known && known.naturalWidth) {
    const scale = maxSize / Math.max(known.naturalWidth, known.naturalHeight);
    w = known.naturalWidth * scale;
    h = known.naturalHeight * scale;
  }
  e.style.width = `${U(w)}px`;
  e.style.height = `${U(h)}px`;
  return place(e, x, y);
}
const media = {
  animal: a => `media/animals/${a}.png`,
  group: t => `media/groups/${t}.png`,
  team: t => `media/teams/${t}.png`,
  member: (t, g) => `media/members/${t}_${g}.png`,
};

function button(label, x, y, {color = '#111111', width} = {}) {
  const e = add('div', 'btn');
  e.textContent = label;
  e.dataset.color = color;
  e.style.background = color;
  if (width) {
    e.style.width = `${U(width)}px`;
    e.style.padding = '0';
  }
  return place(e, x, y);
}
function setColor(b, color) {
  b.dataset.color = color;
  b.style.background = color;
}
function setEnabled(b, on) {
  b.classList.toggle('disabled', !on);
}

// Taps: as in the PsychoPy version, a press counts; every screen first waits
// until the finger of the previous tap is lifted (wait_release).
let pointerDown = false;
let releaseWaiters = [];
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
const lifted = () => {
  pointerDown = false;
  releaseWaiters.forEach(resolve => resolve());
  releaseWaiters = [];
};
document.addEventListener('pointerup', lifted, true);
document.addEventListener('pointercancel', lifted, true);
async function released() {
  if (pointerDown) await new Promise(resolve => releaseWaiters.push(resolve));
  await sleep(60);  // let the click of that tap pass
}
function onTap(e, fn) {
  e.addEventListener('pointerdown', event => {
    event.preventDefault();
    event.stopPropagation();
    fn(event);
  });
}

// (i) icon: shows/hides what the experimenter can say (the 'say' texts).
let helpOn = CFG.SHOW_HELP;
stage.classList.toggle('help-on', helpOn);
function helpIcon() {
  const e = add('div');
  e.id = 'help';
  e.textContent = 'i';
  place(e, -HALF_W + 0.04, 0.46);
  onTap(e, () => {
    helpOn = !helpOn;
    stage.classList.toggle('help-on', helpOn);
  });
  return e;
}

// Back button (under the (i)): the experimenter goes back one screen. The
// session runs as a list of steps, one screen each (runSteps); the answers
// are kept in S. Going back sets S to what it was before the previous screen
// and shows that screen again; the screen that was left is dropped. A step
// that shows no screen (for example saving a data row) returns NO_SCREEN and
// is passed over when going back, but run again when going forward.
const BACK = Symbol('back'), NO_SCREEN = Symbol('no screen');
let goBack = null;  // set while there is a screen to go back to
function backIcon() {
  const e = add('div');
  e.id = 'back';
  e.textContent = '\u2190';
  place(e, -HALF_W + 0.04, 0.39);
  onTap(e, () => { if (goBack) goBack(); });
  return e;
}
async function runSteps(steps, S) {
  const history = [];  // [step, S before it] for each screen shown
  let i = 0;
  while (i < steps.length) {
    const before = JSON.stringify(S);
    const outcome = await new Promise((resolve, reject) => {
      goBack = history.length ? () => resolve(BACK) : null;
      Promise.resolve(steps[i](S)).then(resolve, reject);
    });
    goBack = null;
    if (outcome === BACK) {
      const [j, saved] = history.pop();
      Object.keys(S).forEach(key => { delete S[key]; });
      Object.assign(S, JSON.parse(saved));
      i = j;
    } else {
      if (outcome !== NO_SCREEN) history.push([i, before]);
      i++;
    }
  }
}

// SVG layer for the boxes, arrows and ticks
const NS = 'http://www.w3.org/2000/svg';
function svgLayer(parent = stage) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', 'layer');
  s.setAttribute('viewBox', `0 0 ${W} ${H}`);
  parent.appendChild(s);
  return s;
}
function svgAdd(parent, tag, attrs) {
  const e = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  parent.appendChild(e);
  return e;
}
function svgRect(parent, x, y, w, h, fill, {stroke = 'none', lineWidth = 0, ori = 0} = {}) {
  const attrs = {x: X(x) - U(w) / 2, y: Y(y) - U(h) / 2, width: U(w), height: U(h), fill,
                 stroke, 'stroke-width': lineWidth};
  if (ori) attrs.transform = `rotate(${ori} ${X(x)} ${Y(y)})`;
  return svgAdd(parent, 'rect', attrs);
}
function svgPolygon(parent, points, fill) {
  return svgAdd(parent, 'polygon', {points: points.map(([x, y]) => `${X(x)},${Y(y)}`).join(' '), fill});
}

// A row of n boxes in the box colour (as box_row in the PsychoPy version): nOpen
// boxes are open, starting at box openAt (0 = leftmost); the arrow points at box openAt.
function boxRow(color, {n = CFG.N_BOXES, y = -0.2, nOpen = 1, arrow = true, width = null,
                        x0 = 0, parent = null, openAt = 0} = {}) {
  const layer = parent || svgLayer();
  const g = svgAdd(layer, 'g', {});
  if (width === null) width = Math.min(n * 0.1 + (n - 1) * 0.02, 2 * HALF_W * 0.92);
  const w = width / (n + (n - 1) * 0.2);
  const gap = 0.2 * w;
  const h = w * 0.62;
  const line = w > 0.06 ? 1.5 : 1;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i - (n - 1) / 2) * (w + gap);
    const isOpen = i >= openAt && i < openAt + nOpen;
    svgRect(g, x, y - h * 0.1, w, h, color, {stroke: '#333333', lineWidth: line});
    if (isOpen) {
      // open: dark opening, lid swung up around its right back corner
      svgRect(g, x, y + h * 0.33, w * 0.94, h * 0.1, '#1a1a1a');
      const angle = -40 * Math.PI / 180;
      const hinge = [x + w * 0.52, y + h * 0.4];
      const [dx, dy] = [-w * 0.52, h * 0.125];
      svgRect(g, hinge[0] + dx * Math.cos(angle) - dy * Math.sin(angle),
              hinge[1] + dx * Math.sin(angle) + dy * Math.cos(angle),
              w * 1.04, h * 0.25, color, {stroke: '#333333', lineWidth: line, ori: 40});
    }
    if (i === openAt && arrow) {
      const top = y + h * 3.1, tip = y + h * 2.0;
      svgPolygon(g, [[x - w * 0.08, top], [x + w * 0.08, top], [x + w * 0.08, tip + w * 0.18],
                     [x + w * 0.22, tip + w * 0.18], [x, tip], [x - w * 0.22, tip + w * 0.18],
                     [x - w * 0.08, tip + w * 0.18]], '#555555');
    }
    if (!isOpen) {
      svgRect(g, x, y + h * 0.4, w * 1.04, h * 0.25, color, {stroke: '#333333', lineWidth: line});
    }
    for (const side of [-1, 1]) {
      svgRect(g, x + side * w * 0.3, y + h * 0.2, w * 0.12, h * 0.14, '#c9a227');
    }
  }
  return g;
}

// Texts that only the web version needs
const WEB_TEXT = {
  en: {download: 'Download data (CSV)', again: 'New session', device: 'on this device',
       db_ok: 'All data are saved in the database of this page.',
       db_waiting: '{n} row(s) not saved in the database yet (no internet?). They are saved '
                   + 'automatically when this page is open with internet.',
       device_only: 'Data are kept on this device only: please download them (CSV).'},
  nl: {download: 'Download data (CSV)', again: 'Nieuwe sessie', device: 'op dit apparaat',
       db_ok: 'Alle data zijn opgeslagen in de database van deze pagina.',
       db_waiting: '{n} rij(en) nog niet opgeslagen in de database (geen internet?). Ze worden '
                   + 'automatisch opgeslagen zodra deze pagina met internet open is.',
       device_only: 'De data staan alleen op dit apparaat: download ze (CSV).'},
};

// ---------------------------------------------------------------------------
// Sounds (Web Audio; unlocked by the tap on Start)
// ---------------------------------------------------------------------------
// Sounds are played with Web Audio when it runs; otherwise (a downloaded
// copy opened as file://, or a frame that does not let Web Audio start, as
// on claude.ai) with <audio> elements, which are always prepared as well.
const Sound = {
  NAMES: ['team_chosen', 'wrong', 'correct'],
  ctx: null,
  buffers: {},
  elements: {},
  async init() {
    // <audio> elements first, unlocked by this tap (iOS)
    this.NAMES.forEach(name => {
      const audio = new Audio(`media/sounds/${name}.mp3`);
      audio.preload = 'auto';
      audio.muted = true;
      const p = audio.play();
      if (p) p.then(() => { audio.pause(); audio.currentTime = 0; audio.muted = false; })
        .catch(() => { audio.muted = false; });
      else audio.muted = false;
      this.elements[name] = audio;
    });
    if (location.protocol === 'file:') return;  // fetch is blocked there
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.ctx.resume().catch(() => {});
      await Promise.all(this.NAMES.map(async name => {
        const data = await (await fetch(`media/sounds/${name}.mp3`)).arrayBuffer();
        this.buffers[name] = await this.ctx.decodeAudioData(data);
      }));
    } catch (e) { /* the <audio> elements are used */ }
  },
  play(name) {
    if (this.ctx && this.ctx.state === 'running' && this.buffers[name]) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.buffers[name];
      source.connect(this.ctx.destination);
      source.start();
    } else if (this.elements[name]) {
      const audio = this.elements[name];
      audio.muted = false;
      audio.currentTime = 0;
      const p = audio.play();
      if (p) p.catch(() => {});
    }
  },
};

// ---------------------------------------------------------------------------
// Session info, counterbalancing and texts
// ---------------------------------------------------------------------------
let info, lang, reasonSet, TXT, EXP, trials, swapSides;

function dateStr(d = new Date()) {  // as PsychoPy's data.getDateStr()
  const p = (v, n = 2) => String(v).padStart(n, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h` +
         `${p(d.getMinutes())}.${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

async function assignList(age) {
  // Least used condition order (A-D) at this age and, within that order, the
  // least used list; ties at random. Completed sessions: 4 trials, IDs not
  // starting with "test".
  const {sessions} = await withTimeout(Data.completedSessions(), 5000,
                                       {source: 'none', sessions: []});
  const done = sessions
    .filter(s => Number(s.n) === CFG.CONDITIONS.length && String(s.age) === String(age)
                 && !String(s.participant).toLowerCase().startsWith('test'))
    .map(s => Number(s.cb_list));
  const usage = cb => [done.filter(d => (d - 1) % 4 === (cb - 1) % 4).length,
                       done.filter(d => d === cb).length, Math.random()];
  let best = null, bestUsage = null;
  for (let cb = 1; cb <= CFG.N_LISTS; cb++) {
    const u = usage(cb);
    if (!best || u[0] < bestUsage[0] || (u[0] === bestUsage[0] && (u[1] < bestUsage[1]
        || (u[1] === bestUsage[1] && u[2] < bestUsage[2])))) {
      best = cb;
      bestUsage = u;
    }
  }
  return best;
}

function makeTrials(cbList) {
  const idx = cbList - 1;
  const conditionOrder = CFG.LATIN[idx % 4].map(i => CFG.CONDITIONS[i]);
  const boxOrder = CFG.LATIN[Math.floor(idx / 4) % 4].map(i => CFG.BOX_ORDER[i]);
  swapSides = idx >= 16;
  // the animal in the box the experimenter opens: the left animal in half of
  // the rounds, the right one in the other half, in random order
  const openSides = shuffle(conditionOrder.map((_, i) => (i % 2 ? 'right' : 'left')));
  return conditionOrder.map((cond, i) => {
    const box = boxOrder[i];
    const pair = CFG.BOXES[box];
    const [left, right] = swapSides ? [pair[1], pair[0]] : pair;
    const [group, quality] = cond.split('_');
    return {trial: i + 1, condition: cond, group_type: group, reason_quality: quality,
            box_color: box, animal_left: left, animal_right: right,
            open_box_animal: openSides[i] === 'left' ? left : right, open_box_side: openSides[i]};
  });
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const animalName = a => cap(lang === 'nl' ? CFG.DUTCH[a] : a);
function theAnimal(a) {
  const name = animalName(a).toLowerCase();
  if (lang === 'nl') return (CFG.NEUTER_NL.includes(a) ? 'het ' : 'de ') + name;
  return `the ${name}`;
}
function withArticle(a) {
  const name = animalName(a).toLowerCase();
  if (lang === 'nl') return `een ${name}`;
  return ('aeiou'.includes(name[0]) ? 'an ' : 'a ') + name;
}
function videoName(box, team, quality, claimed) {
  const row = CFG.BOX_ORDER.indexOf(box) * 8 + CFG.TEAMS.indexOf(team) * 4
            + CFG.BOXES[box].indexOf(claimed) * 2 + CFG.QUALITIES.indexOf(quality) + 1;
  const version = {numeric: 1, quality: 3}[reasonSet] + (lang === 'nl' ? 1 : 0);
  const words = [box, team, claimed, quality].map(w => cap(lang === 'nl' ? CFG.DUTCH[w] : w));
  return `${row}.${version}-${words.join('-')}`;
}

// ---------------------------------------------------------------------------
// Start form (the dialog of the PsychoPy version)
// ---------------------------------------------------------------------------
function startForm() {
  return new Promise(resolve => {
    clear();
    const page = add('div', 'form-page', document.body);
    const form = add('div', 'form', page);
    form.innerHTML = `
      <h1>Study 1</h1>
      <label>language <select id="f-lang"><option value="nl">Nederlands</option>
        <option value="en">English</option></select></label>
      <label>reasons (video version) <select id="f-reasons"><option>numeric</option>
        <option>quality</option></select></label>
      <label>participant <input id="f-participant" readonly value="..."></label>
      <div class="note" id="f-source"></div>
      <label class="check"><input type="checkbox" id="f-test">
        test run (saved as participant "test"; not counted for numbers and counterbalancing)</label>
      <label>age <select id="f-age"><option value="" selected disabled>choose</option>
        ${CFG.AGES.map(a => `<option>${a}</option>`).join('')}</select></label>
      <label>gender <select id="f-gender"><option value=""></option><option>female</option>
        <option>male</option><option>other</option></select></label>
      <div class="btn start disabled" id="f-start">OK</div>
      <div class="note" id="f-note"></div>`;
    const $ = id => form.querySelector(`#${id}`);
    const start = $('f-start');
    // participant number: counted up automatically (sheet, else this device)
    let localMax = 0, preview = null;
    const updateStart = () => setEnabled(start, $('f-age').value !== '' && preview !== null);
    const showParticipant = () => {
      $('f-participant').value = $('f-test').checked ? 'test' : (preview === null ? '...' : preview);
    };
    $('f-test').addEventListener('change', showParticipant);
    (async () => {
      localMax = await Data.localMaxParticipant();
      const fromSheet = await Data.nextParticipant(localMax);
      preview = fromSheet || localMax + 1;
      const source = $('f-source');
      source.textContent = fromSheet
        ? 'counted up from the Google Sheet (all devices)'
        : 'No connection to the Google Sheet: counted from this device only. '
          + 'Check that no other device has used this number.';
      if (!fromSheet) source.classList.add('warn');
      showParticipant();
      updateStart();
    })();
    $('f-age').addEventListener('change', updateStart);

    const rows = Data.allRows();
    const note = $('f-note');
    const destination = Data.destination();
    note.textContent = destination === 'db'
      ? `Data are saved in this page's database (only you and editors can read them) and on `
        + `this device. ${Data.waiting() ? `${Data.waiting()} row(s) waiting to be saved. ` : ''}`
      : destination === 'sheets'
        ? `Google Sheets: ${Data.waiting()} row(s) waiting to be sent. `
        : 'Data are kept on this device only: download them at the end of each session. ';
    const downloadLink = (label, getRows, name) => {
      const link = add('a', '', note);
      link.href = '#';
      link.textContent = label;
      link.style.display = 'block';
      link.addEventListener('click', async event => {
        event.preventDefault();
        Data.download(name, await getRows());
      });
    };
    if (Data.db) {
      downloadLink('Download all data in the database (CSV)', () => Data.allDbRows(),
                   `study1_database_${dateStr()}.csv`);
    }
    if (rows.length) {
      downloadLink(`Download all data on this device (${rows.length} rows)`, () => rows,
                   `study1_all_data_${dateStr()}.csv`);
    }

    start.addEventListener('click', async () => {
      setEnabled(start, false);
      start.textContent = '...';
      const root = document.documentElement;
      const fullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
      try {
        const p = fullscreen && fullscreen.call(root);
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* fullscreen is optional */ }
      // take the number in the sheet, so no other device gets it too
      const [, reserved] = await Promise.all([
        withTimeout(Sound.init(), 3000),
        $('f-test').checked ? null : withTimeout(Data.nextParticipant(localMax, true), 10000, null)]);
      const participant = $('f-test').checked ? 'test' : String(reserved || preview);
      const answers = {language: $('f-lang').value, reason_set: $('f-reasons').value,
                       participant, age: $('f-age').value,
                       gender: $('f-gender').value};
      page.remove();
      // phones held upright: ask to turn sideways during the task
      const rotate = add('div', '', document.body);
      rotate.id = 'rotate';
      rotate.textContent = 'Draai het scherm een kwartslag (liggend).\n'
                         + 'Please turn the screen sideways (landscape).';
      rotate.style.whiteSpace = 'pre-line';
      document.body.classList.add('running');
      resolve(answers);
    });
  });
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------
// With color, a row of closed boxes; with opened, box OPEN_BOX is open, with an arrow.
// top: a small grey line at the very top.
async function experimenterScreen(str, color = null, say = null, opened = false, top = null) {
  clear();
  helpIcon();
  expText(str, 0, 0.4, {size: 0.034, anchor: 'top', width: 2 * HALF_W * 0.85});
  sayText(say, 0, 0.16);
  expText(EXP.tap, 0, -0.44, {size: 0.026});
  if (color) boxRow(color, {y: -0.33, nOpen: opened ? 1 : 0, arrow: opened, openAt: CFG.OPEN_BOX - 1});
  if (top) expText(top, 0, 0.465, {size: 0.021});
  await released();
  const me = screenId;  // after going back, a tap no longer counts for this screen
  await new Promise(resolve => stage.addEventListener('pointerdown', function handler(event) {
    if (event.target.id === 'help') return;
    stage.removeEventListener('pointerdown', handler);
    if (screenId === me) resolve();
  }));
}

// Happy sound while an area blinks (gold/green frame, with `glow` a gold glow
// behind it) and `pulse` grows and shrinks; `fade` is dimmed.
async function celebrate({x, y, w, h, fade = [], pulse = null, glow = true, dur = 1800}) {
  let glowBox = null;
  if (glow) {
    glowBox = add('div');
    Object.assign(glowBox.style, {width: `${U(w + 0.12)}px`, height: `${U(h + 0.12)}px`,
                                  background: '#ffd54f', borderRadius: `${U(0.04)}px`});
    place(glowBox, x, y);
    stage.prepend(glowBox);
  }
  const frame = add('div');
  Object.assign(frame.style, {width: `${U(w + 0.04)}px`, height: `${U(h + 0.04)}px`,
                              border: '12px solid #f5b700', pointerEvents: 'none'});
  place(frame, x, y);
  fade.forEach(e => { e.style.opacity = 0.25; });
  Sound.play('team_chosen');
  const t0 = performance.now();
  await new Promise(resolve => {
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      const on = Math.floor(t / 0.15) % 2 === 0;
      if (glowBox) glowBox.style.opacity = on ? 0.7 : 0.15;
      frame.style.borderColor = on ? '#f5b700' : '#2e7d32';
      if (pulse) {  // transform (not the newer `scale` property): older iPads
        const f = 1 + 0.08 * Math.abs(Math.sin(t * Math.PI / 0.3));
        pulse.style.transform = `translate(-50%, -50%) scale(${f})`;
      }
      if (t * 1000 < dur) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

async function chooseGroup() {
  clear();
  const sides = Math.random() < 0.5 ? [...CFG.TEAMS] : [...CFG.TEAMS].reverse();
  const xs = [-HALF_W * 0.5, HALF_W * 0.5];
  const options = {};
  sides.forEach((team, i) => {
    const pic = image(media.group(team), xs[i], 0, 0.45);
    const frame = add('div', 'hit');
    Object.assign(frame.style, {width: `${U(0.5)}px`, height: `${U(0.5)}px`,
                                border: '4px solid grey'});
    place(frame, xs[i], 0);
    options[team] = {pic, frame, x: xs[i]};
  });
  await released();
  const t0 = performance.now();
  const team = await new Promise(resolve => {
    Object.entries(options).forEach(([t, o]) => onTap(o.frame, () => resolve(t)));
  });
  const rt = (performance.now() - t0) / 1000;
  stage.style.pointerEvents = 'none';
  const other = Object.entries(options).filter(([t]) => t !== team)
    .flatMap(([, o]) => [o.pic, o.frame]);
  options[team].frame.style.borderColor = 'transparent';
  await celebrate({x: options[team].x, y: 0, w: 0.5, h: 0.5, fade: other,
                   pulse: options[team].pic});
  stage.style.pointerEvents = '';
  return {team, left: sides[0], rt};
}

async function showTeams(own) {
  clear();
  helpIcon();
  const order = Math.random() < 0.5 ? [...CFG.TEAMS] : [...CFG.TEAMS].reverse();
  const other = CFG.TEAMS.find(t => t !== own);
  const names = {own: CFG.TEAM_NAMES[lang][own], other: CFG.TEAM_NAMES[lang][other]};
  const icon = 0.13;
  const w = Math.min(0.72, 2 * HALF_W - icon - 0.2);
  const h = w / 2.6;
  const rowW = icon + 0.03 + w;
  const leftEdge = -rowW / 2;
  text(fmt(TXT.teams, {first: CFG.TEAM_NAMES[lang][order[0]], second: CFG.TEAM_NAMES[lang][order[1]]}),
       0, 0.45, {size: 34 * PX, bold: true, width: 2 * HALF_W * 0.9});
  expText(fmt(EXP.chosen, {TEAM: names.own.toUpperCase()}), 0, 0.385,
          {size: 0.024, width: 2 * HALF_W * 0.85});
  sayText(`${fmt(EXP.chosen_say, {team: names.own})}\n${fmt(EXP.show_teams_say, names)}\n` +
          EXP.tap_team_say, -0.08, -0.3, {size: 0.021});
  const rows = {};
  order.forEach((team, i) => {
    const y = [0.19, -0.13][i];
    const box = add('div', 'hit');
    Object.assign(box.style, {width: `${U(rowW + 0.04)}px`, height: `${U(h + 0.04)}px`});
    place(box, 0, y);
    const iconImg = image(media.group(team), leftEdge + icon / 2, y, icon);
    const photo = image(media.team(team), leftEdge + icon + 0.03 + w / 2, y, w, 'rounded');
    rows[team] = {box, iconImg, photo, y};
  });
  const skip = button(TXT.continue, HALF_W - 0.13, -0.45, {color: CFG.EXP_BUTTON_COLOR});
  const result = {team_tap_first: '', team_tap_n_wrong: 0, team_tap_rt: ''};
  await released();
  const t0 = performance.now();
  await new Promise(resolve => {
    let busy = false;
    onTap(skip, () => resolve());
    Object.entries(rows).forEach(([team, row]) => onTap(row.box, async () => {
      if (busy) return;
      if (!result.team_tap_first) result.team_tap_first = team === own ? 'own' : 'other';
      if (team === own) {
        busy = true;
        result.team_tap_rt = round((performance.now() - t0) / 1000, 3);
        stage.style.pointerEvents = 'none';
        await celebrate({x: 0, y: row.y, w: rowW, h, glow: false, pulse: row.iconImg,
                         fade: [rows[other].iconImg, rows[other].photo]});
        stage.style.pointerEvents = '';
        resolve();
      } else {  // wrong team: 'oops' sound and a little shake
        result.team_tap_n_wrong++;
        Sound.play('wrong');
        [row.iconImg, row.photo].forEach(e => {
          e.classList.remove('shake');
          void e.offsetWidth;
          e.classList.add('shake');
        });
      }
    }));
  });
  return {top: order[0], tap: result};
}

// Play question: who would the child rather play with? One member of each
// team (same gender as the child; `sides` = teams from left to right, as on
// the sticker screen). The experimenter taps the picture of the person the
// child chooses (a frame marks it; tapping the other picture changes the
// choice); Continue once a person is chosen, or Skip, which leaves it empty.
async function playScreen(memberGender, sides, header, say) {
  clear();
  helpIcon();
  expText(header, 0, 0.455, {size: 0.024, width: 2 * HALF_W * 0.85});
  text(TXT.play, 0, 0.375, {size: 42 * PX, bold: true, width: 2 * HALF_W * 0.9});
  const x = Math.min(0.3, HALF_W * 0.45), photo = Math.min(0.36, HALF_W * 0.56), yPhoto = 0.11;
  let choice = '';
  const frames = {}, hits = {};
  sides.forEach((team, i) => {
    const xpos = [-x, x][i];
    frames[team] = add('div');  // first, so that the team logo is drawn over it
    Object.assign(frames[team].style, {width: `${U(photo + 0.03)}px`, height: `${U(photo + 0.03)}px`,
                                       border: `12px solid ${CFG.SELECTED_COLOR}`,
                                       borderRadius: '12px', pointerEvents: 'none'});
    place(frames[team], xpos, yPhoto);
    image(media.member(team, memberGender), xpos, yPhoto, photo, 'rounded');
    image(media.group(team), xpos - photo / 2 - 0.02, yPhoto + photo / 2 - 0.03, 0.08);
    hits[team] = add('div', 'hit');
    Object.assign(hits[team].style, {width: `${U(photo + 0.03)}px`, height: `${U(photo + 0.03)}px`});
    place(hits[team], xpos, yPhoto);
  });
  const done = button(TXT.continue, 0, -0.265);
  const skip = button(EXP.skip, HALF_W - 0.12, -0.45, {color: CFG.EXP_BUTTON_COLOR});
  sayText(say, 0, -0.325, {size: 0.019});
  const draw = () => {
    CFG.TEAMS.forEach(team => { frames[team].style.display = choice === team ? '' : 'none'; });
    setEnabled(done, choice !== '');
  };
  draw();
  await released();
  const t0 = performance.now();
  CFG.TEAMS.forEach(team => onTap(hits[team], () => { choice = team; draw(); }));
  await new Promise(resolve => {
    onTap(done, resolve);
    onTap(skip, resolve);
  });
  return {choice, rt: (performance.now() - t0) / 1000};
}

// Sticker task; `sides`: the team members from left to right (as on the
// play screen)
async function stickerTask(memberGender, sides) {
  clear();
  const photo = Math.min(0.42, HALF_W * 0.62);
  const x = Math.min(0.3, HALF_W * 0.45);
  const yPhoto = 0.07, yDots = 0.07 - photo / 2 - 0.06;
  const spacing = 0.075, radius = 0.026;
  text(TXT.stickers, 0, 0.4, {size: 42 * PX, bold: true, width: 2 * HALF_W * 0.9});
  const total = text('', 0, yDots - 0.07, {size: 18 * PX, color: '#777777'});
  const done = button(TXT.continue, 0, -0.38);
  const count = {moon: 0, sun: 0};
  const dots = {};
  sides.forEach((team, i) => {
    const xpos = [-x, x][i];
    image(media.member(team, memberGender), xpos, yPhoto, photo, 'rounded');
    dots[team] = [];
    for (let k = 0; k < CFG.N_STICKERS; k++) {
      const dot = add('div', 'hit');
      Object.assign(dot.style, {width: `${U(2 * radius)}px`, height: `${U(2 * radius)}px`,
                                borderRadius: '50%', border: '3px solid #777777', background: '#ffffff'});
      place(dot, xpos + (k - (CFG.N_STICKERS - 1) / 2) * spacing, yDots);
      dots[team].push(dot);
    }
  });
  const draw = () => {
    CFG.TEAMS.forEach(team => dots[team].forEach((dot, k) => {
      const filled = k + 1 <= count[team];
      dot.style.background = filled ? '#f5b800' : '#ffffff';
      dot.style.borderColor = filled ? '#111111' : '#777777';
    }));
    total.textContent = `${count.moon + count.sun} / ${CFG.N_STICKERS}`;
  };
  draw();
  await released();
  const t0 = performance.now();
  CFG.TEAMS.forEach(team => dots[team].forEach((dot, i) => onTap(dot, () => {
    const k = i + 1;
    const value = count[team] === k ? k - 1 : k;
    if (value + count.moon + count.sun - count[team] <= CFG.N_STICKERS) count[team] = value;
    draw();
  })));
  await new Promise(resolve => onTap(done, resolve));
  return {count, left: sides[0], rt: (performance.now() - t0) / 1000};
}

// Thinking child with a thought bubble (as ThoughtBubble in the PsychoPy version)
class ThoughtBubble {
  constructor(left, right) {
    const width = 0.25, pos = [0.05, 0.185];
    const inside = [pos[0] + 0.03 * width, pos[1] + 0.07 * width];
    this.left = left;
    this.right = right;
    image('media/thinking/bubble.png', pos[0], pos[1], width);
    image('media/thinking/child.png', -0.105, 0.065, 0.11);
    this.animals = {};
    [left, right].forEach(a => {
      this.animals[a] = image(media.animal(a), inside[0], inside[1], 0.1);
    });
    this.unsure = text('?', inside[0], inside[1], {size: 0.1, color: '#555555', bold: true});
    this.show(null);
  }
  show(thought, strength = 1) {
    Object.values(this.animals).forEach(e => { e.style.display = 'none'; });
    this.unsure.style.display = thought === 'dont_know' ? '' : 'none';
    if (thought && thought !== 'dont_know') {
      const e = this.animals[thought];
      e.style.display = '';
      e.style.transform = `translate(-50%, -50%) scale(${0.25 + 0.75 * strength})`;
      e.style.opacity = 0.15 + 0.85 * strength;  // fades toward the middle
    }
  }
  follow(pos, placed) {
    if (!placed) this.show(null);
    else if (pos === 0) this.show('dont_know');
    else this.show(pos < 0 ? this.left : this.right, Math.abs(pos));
  }
}

// Belief scale (as rating_scale in the PsychoPy version)
// The scale is a gradient with a clear jump at CFG.REALLY, so children can see
// where "kind of" ends and "really" begins: from the middle the animal's colour
// grows from almost white to a light tint, then jumps to a strong shade that
// grows to the full colour at the end.
function tint(hex, share) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${c.map(v => Math.round(255 - share * (255 - v))).join(', ')})`;
}
function scaleBackground(left, right) {
  const [l, r] = [CFG.ANIMAL_COLORS[left], CFG.ANIMAL_COLORS[right]];
  const s = 50 - 50 * CFG.REALLY;  // % from each end where "really" stops
  const side = (hex, [mid, kindEnd, reallyStart]) => [tint(hex, mid), tint(hex, kindEnd), tint(hex, reallyStart), hex];
  const [l0, l1, l2, l3] = side(l, [0.06, 0.4, 0.72]);
  const [r0, r1, r2, r3] = side(r, [0.06, 0.4, 0.72]);
  return `linear-gradient(to right, ${l3} 0%, ${l2} ${s}%, ${l1} ${s}%, ${l0} 50%, ` +
         `${r0} 50%, ${r1} ${100 - s}%, ${r2} ${100 - s}%, ${r3} 100%)`;
}

async function ratingScale(left, right, header, buttonText,
                           {first = null, binary = false, question = null, say = null,
                            thought = null, check = null, follow = false,
                            thoughtStrength = 1} = {}) {
  clear();
  helpIcon();
  const taskW = Math.min(1100 * PX, 0.92 * 2 * HALF_W);
  const halfLen = 0.93 * HALF_W;  // the bar: 93% of the screen width
  const barH = 40 * PX, imgSize = 0.16;
  const yHead = 0.44, yQuestion = 0.35, yAnimal = 0.14, yName = 0.035, y = -0.07, yButton = -0.25;
  const animalX = taskW / 2 - imgSize / 2;

  expText(header, 0, yHead, {size: 16 * PX, width: 2 * HALF_W * 0.8});
  const q = text(question === null ? TXT.question : question, 0, yQuestion,
                 {size: 42 * PX, bold: true, width: 2 * HALF_W * 0.9});
  const bubble = thought || follow ? new ThoughtBubble(left, right) : null;
  const imgL = image(media.animal(left), -animalX, yAnimal, imgSize);
  const imgR = image(media.animal(right), animalX, yAnimal, imgSize);
  const nameL = text(animalName(left), -animalX, yName, {size: 24 * PX, color: '#333333'});
  const nameR = text(animalName(right), animalX, yName, {size: 24 * PX, color: '#333333'});

  const scaleParts = [];
  const bar = add('div');
  Object.assign(bar.style, {
    width: `${U(2 * halfLen)}px`, height: `${U(barH)}px`, border: '2px solid #555555',
    borderRadius: '12px',
    background: scaleBackground(left, right)});
  place(bar, 0, y);
  // white lines where "kind of" turns into "really", a dark line in the middle
  [[-CFG.REALLY, 6, '#ffffff'], [CFG.REALLY, 6, '#ffffff'], [0, 3, '#555555']].forEach(([p, w, c]) => {
    const line = add('div', '', bar);
    Object.assign(line.style, {position: 'absolute', top: 0, bottom: 0, width: `${w}px`,
                               left: `calc(${50 + 50 * p}% - ${w / 2}px)`, background: c});
  });
  scaleParts.push(bar);
  let veil = null;
  let firstLabel = null;
  if (first !== null) {  // label under the first answer (no line there); gone once moved
    const edge = HALF_W - 80 * PX;  // keep the label on the screen at the ends
    firstLabel = text(TXT.first_answer, Math.max(-edge, Math.min(edge, first * halfLen)), y - (first === 0 ? 95 : 40) * PX,
                      {size: 14 * PX, color: '#777777'});
  }
  const middleMark = text('?', 0, y - 58 * PX, {size: 36 * PX, color: CFG.EXP_COLOR, bold: true});
  const handle = add('div');
  Object.assign(handle.style, {width: '45px', height: '45px', borderRadius: '50%',
                               border: '5px solid #111111', background: '#ffffff',
                               boxShadow: '0 2px 3px rgba(0, 0, 0, 0.12)', pointerEvents: 'none'});
  place(handle, 0, y);
  const done = button(buttonText, 0, yButton);
  scaleParts.push(done);
  let script = sayText(say, 0, yButton - 0.06);
  const skip = button(EXP.skip, HALF_W - 0.12, -0.45, {color: CFG.EXP_BUTTON_COLOR});
  skip.style.display = 'none';
  const zone = add('div', 'hit');
  Object.assign(zone.style, {width: `${U(2 * halfLen)}px`, height: '150px'});
  place(zone, 0, y);

  const result = {};
  let side = 0;
  if (binary) {
    // Binary belief: tap an animal (picture or name); the scale appears after
    scaleParts.forEach(e => { e.style.display = 'none'; });
    handle.style.display = middleMark.style.display = zone.style.display = 'none';
    await released();
    const t0 = performance.now();
    const choice = await new Promise(resolve => {
      [[left, -animalX], [right, animalX]].forEach(([animal, x]) => {
        const hit = add('div', 'hit');
        const top = yAnimal + imgSize / 2, bottom = yName - 0.04;
        Object.assign(hit.style, {width: `${U(imgSize + 0.04)}px`, height: `${U(top - bottom)}px`});
        place(hit, x, (top + bottom) / 2);
        onTap(hit, () => resolve(animal));
      });
    });
    stage.querySelectorAll('.hit').forEach(e => { if (e !== zone) e.remove(); });
    result.choice = choice;
    result.choice_rt = (performance.now() - t0) / 1000;
    q.textContent = TXT.sure;
    if (script) script.remove();
    script = sayText(fmt(EXP.ask_sure_say, {pl: CFG.PLURALS[lang][choice]}), 0, yButton - 0.06);
    // only the chosen half of the scale (up to the middle) can be used
    side = choice === left ? -1 : 1;
    (side < 0 ? [imgR, nameR] : [imgL, nameL]).forEach(e => { e.style.opacity = CFG.UNCHOSEN_OPACITY; });
    veil = add('div');
    Object.assign(veil.style, {width: `${U(halfLen) + 4}px`, height: `${U(barH) + 4}px`,
                               background: '#ffffff', opacity: 1 - CFG.UNCHOSEN_OPACITY,
                               pointerEvents: 'none'});
    place(veil, -side * (halfLen + 4 * PX) / 2, y);
    bar.after(veil);
    scaleParts.forEach(e => { e.style.display = ''; });
    zone.style.display = '';
  }

  let placed = first !== null;
  let pos = placed ? first : 0;
  let nTouches = 0, firstTouchRt = null, attempts = 0, busy = false;
  const draw = (ring = '#111111') => {
    handle.style.display = placed ? '' : 'none';
    handle.style.left = `${X(pos * halfLen)}px`;
    handle.style.borderColor = ring;
    middleMark.style.display = placed && pos === 0 ? '' : 'none';
    if (firstLabel) firstLabel.style.display = nTouches === 0 ? '' : 'none';
    if (bubble && follow) bubble.follow(pos, placed);
    else if (bubble) bubble.show(thought, thoughtStrength);
    setEnabled(done, placed);
    skip.style.display = check && attempts >= CFG.PRACTICE_SKIP_AFTER ? '' : 'none';
  };
  draw();
  await released();
  const t0 = performance.now();
  const setFrom = event => {
    const r = zone.getBoundingClientRect();
    pos = Math.max(-1, Math.min(1, ((event.clientX - r.left) / r.width) * 2 - 1));
    if (Math.abs(pos) < CFG.MIDDLE_SNAP || pos * side < 0) pos = 0;
    draw();
  };
  zone.addEventListener('pointerdown', event => {
    if (busy) return;
    const r = zone.getBoundingClientRect();
    const p = ((event.clientX - r.left) / r.width) * 2 - 1;
    if (side && p * side < -CFG.MIDDLE_SNAP) return;  // touch on the faded half
    event.preventDefault();
    zone.setPointerCapture(event.pointerId);
    nTouches++;
    if (firstTouchRt === null) firstTouchRt = (performance.now() - t0) / 1000;
    placed = true;
    setFrom(event);
  });
  zone.addEventListener('pointermove', event => {
    if (zone.hasPointerCapture(event.pointerId)) setFrom(event);
  });

  await new Promise(resolve => {
    const finish = extra => {
      Object.assign(result, {pos, rt: (performance.now() - t0) / 1000,
                             first_touch_rt: firstTouchRt, n_touches: nTouches}, extra);
      resolve();
    };
    onTap(skip, () => finish({attempts, correct: false}));
    onTap(done, async () => {
      if (busy) return;
      if (!check) return finish({});
      // practice: green marker, or a red shaking marker (no sound)
      busy = true;
      attempts++;
      if (attempts === 1) result.first_pos = pos;
      const right = check(pos);
      draw(right ? '#2e9d4a' : '#d93025');
      if (!right) handle.classList.add('shake');
      await sleep(800);
      handle.classList.remove('shake');
      busy = false;
      if (right) return finish({attempts, correct: true});
      placed = false;
      draw();
    });
  });
  return result;
}

// Practice with the scale (first round only): the demonstration ("Let me
// show you!"), then really / kind of (small, faint animal in the bubble) for
// each side and don't know. One screen each: [EXP key, data column, thought,
// thought strength, check].
function practiceItems(left, right) {
  const kind = CFG.PRACTICE_KIND_OF_STRENGTH, mid = CFG.PRACTICE_MIDDLE;
  return [['train_left', 'practice_really_left', left, 1, p => p <= -CFG.REALLY],
          ['train_left_kind', 'practice_kind_of_left', left, kind,
           p => p > -CFG.REALLY && p < -mid],
          ['train_right', 'practice_really_right', right, 1, p => p >= CFG.REALLY],
          ['train_right_kind', 'practice_kind_of_right', right, kind,
           p => p > mid && p < CFG.REALLY],
          ['train_middle', 'practice_dont_know', 'dont_know', 1, p => Math.abs(p) <= mid]];
}
function practiceSteps(left, right, names) {
  const steps = [() => ratingScale(left, right, EXP.train_demo, TXT.continue,
                                   {question: TXT.practice_show, say: fmt(EXP.train_demo_say, names),
                                    follow: true})];
  practiceItems(left, right).forEach(([key, column, thought, thoughtStrength, check]) =>
    steps.push(async S => {
      const answer = await ratingScale(left, right, fmt(EXP[key], names), TXT.continue,
                                       {question: '', say: fmt(EXP[`${key}_say`], names), thought,
                                        thoughtStrength, check});
      Object.assign(S.practice, {[column]: round(answer.pos * 100, 1),
                                 [`${column}_first`]: round(answer.first_pos * 100, 1),
                                 [`${column}_attempts`]: answer.attempts,
                                 [`${column}_correct`]: answer.correct});
    }));
  return steps;
}
// Video screen: tap the video to start it; afterwards Replay or Continue.
// Returns {plays, missing}.
async function playVideo(name) {
  clear();
  // as large as the screen allows: full width (16:9), at the top; the title
  // and later the buttons go in the strip below
  const vidH = Math.min(2 * HALF_W * 9 / 16, 0.76), vidW = vidH * 16 / 9, vidY = 0.5 - vidH / 2;
  const yBelow = -vidH / 2;
  const title = text(TXT.watch, 0, yBelow, {size: 42 * PX, bold: true});
  const box = add('div', 'video-box');
  Object.assign(box.style, {width: `${U(vidW)}px`, height: `${U(vidH)}px`});
  place(box, 0, vidY);
  const poster = add('img', '', box);
  poster.src = `media/posters/${name}.jpg`;
  const video = add('video', '', box);
  video.src = `media/videos/${name}.mp4`;
  video.preload = 'auto';
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.style.display = 'none';
  const play = add('div', 'play', box);
  const replay = button(TXT.replay, -0.11, yBelow, {color: '#616161'});
  const cont = button(TXT.continue, 0.11, yBelow);
  replay.style.display = cont.style.display = 'none';
  let plays = 0, missing = false, playing = false;
  // While the video plays it fills the whole screen (outside the scaled
  // stage), with black around it: the 16:9 picture is not cropped, so all
  // boxes stay visible. Afterwards it goes back above the buttons.
  const toFull = () => {
    box.classList.add('full');
    document.body.appendChild(box);
  };
  const toStage = () => {
    if (!box.classList.contains('full')) return;
    box.classList.remove('full');
    stage.appendChild(box);
    // repaint the stage, so no trace of the full-screen picture stays at its edges
    stage.style.transform = 'none';
    void stage.offsetWidth;
    fit();
  };

  const ended = () => {
    toStage();
    playing = false;
    replay.style.display = cont.style.display = '';
  };
  const start = () => {
    plays++;
    playing = true;
    play.style.display = 'none';
    title.style.display = 'none';
    replay.style.display = cont.style.display = 'none';
    poster.style.display = 'none';
    video.style.display = '';
    toFull();
    video.currentTime = 0;
    const p = video.play();
    if (p) p.catch(() => {});
  };
  video.addEventListener('ended', ended);
  const failed = () => {
    toStage();
    missing = true;
    playing = false;
    box.innerHTML = '';
    title.style.display = 'none';
    text(`${EXP.video_missing}\n${name}.mp4`, 0, vidY, {size: 0.035, color: 'red'});
    replay.style.display = cont.style.display = '';
  };
  video.addEventListener('error', failed);
  const skipKey = event => {
    if (event.key === 's' && playing) {
      video.pause();
      ended();
    }
  };
  document.addEventListener('keydown', skipKey);
  await released();
  // click (not pointerdown): browsers only start a video with sound after a click
  box.addEventListener('click', () => {
    if (!playing && plays === 0 && !missing) start();
  });
  await new Promise(resolve => {
    onTap(replay, () => {
      if (missing) plays++;
      else start();
    });
    onTap(cont, resolve);
  });
  document.removeEventListener('keydown', skipKey);
  video.pause();
  return {plays: Math.max(plays, missing ? 1 : 0), missing};
}

// Check questions after the video, on one screen, one step at a time
// (as check_screen in the PsychoPy version).
async function checkScreen(team, whose, left, right, claimed, box, quality, attempt) {
  clear();
  helpIcon();
  const c = CFG.PLURALS[lang][claimed];
  let rightReason, reasonLabel, ifRight, questionReason;
  if (reasonSet === 'numeric') {
    const nOpen = CFG.BOXES_OPENED[quality];
    rightReason = `${nOpen}_boxes`;
    reasonLabel = fmt(EXP.n_boxes, {n: nOpen});
    ifRight = fmt(EXP.if_right_number_say, {n: CFG.NUMBER_WORDS[lang][nOpen], c});
    questionReason = TXT.check_reason_numeric;
  } else {
    rightReason = quality === 'strong' ? 'looked' : 'told';
    reasonLabel = EXP[`reason_${rightReason}`];
    ifRight = EXP.if_right_reason_say;
    questionReason = TXT.check_reason;
  }
  const line = (s, y, size = 0.024) => expText(s, 0, y, {size, width: 2 * HALF_W * 0.92});
  line(`${fmt(EXP.check_head, {k: attempt, m: CFG.MAX_CHECKS})}   ${fmt(EXP.correct, {c: `${c} · ${reasonLabel}`})}`,
       0.465, 0.021);
  image(media.group(team), -0.25, 0.35, 0.1);
  const photo = image(media.team(team), 0.06, 0.35, 0.42);
  photo.style.borderRadius = '8px';
  const askBelief = line(fmt(EXP.ask, {q: fmt(TXT.check_belief, {whose, a: CFG.PLURALS[lang][left],
                                                                 b: CFG.PLURALS[lang][right]})}), 0.235);
  const askReason = line(fmt(EXP.ask, {q: questionReason}), 0.0);

  // answer options: question -> value -> {elements, hit area}
  const yB = 0.12, yR = -0.12;
  const sections = {belief: [askBelief], reason: [askReason], end: []};
  const options = {belief: {}, reason: {}};
  const option = (q, value, x, y, hw, hh, elements) => {
    const hl = add('div');
    Object.assign(hl.style, {width: `${U(2 * hw + 0.02)}px`, height: `${U(2 * hh + 0.02)}px`,
                             background: CFG.SELECTED_COLOR, borderRadius: `${U(0.02)}px`});
    place(hl, x, y);
    stage.prepend(hl);
    const hit = add('div', 'hit');
    Object.assign(hit.style, {width: `${U(2 * hw)}px`, height: `${U(2 * hh)}px`});
    place(hit, x, y);
    options[q][value] = {hl, hit};
    sections[q].push(...elements);
  };
  [[left, -0.22], [right, 0.22]].forEach(([animal, x]) =>
    option('belief', animal, x, yB, 0.1, 0.09, [image(media.animal(animal), x, yB, 0.14)]));
  if (reasonSet === 'numeric') {
    const layer = svgLayer();
    [[2, -0.25], [4, 0.25]].forEach(([n, x]) => {
      const g = svgAdd(layer, 'g', {});
      boxRow(CFG.BOX_DISPLAY[box], {y: yR - 0.01, nOpen: n, arrow: false, width: 0.42, x0: x, parent: g});
      option('reason', `${n}_boxes`, x, yR, 0.23, 0.07, [g]);
    });
  } else {
    [['looked', -0.22], ['told', 0.22]].forEach(([value, x]) =>
      option('reason', value, x, yR, 0.1, 0.08, [image(`media/reasons/${value}.png`, x, yR, 0.12)]));
  }
  const dontKnow = {
    belief: button(EXP.dont_know, 0, yB, {color: CFG.EXP_BUTTON_COLOR}),
    reason: button(EXP.dont_know, 0, yR - 0.105, {color: CFG.EXP_BUTTON_COLOR}),
  };
  sections.belief.push(dontKnow.belief);
  sections.reason.push(dontKnow.reason);
  const done = button(TXT.continue, 0, -0.42);
  sayText(`${fmt(EXP.if_right_belief_say, {whose, c})}\n${ifRight}`, 0, -0.455, {size: 0.019});

  const answer = {belief: null, reason: null};
  const step = () => (answer.belief === null ? 'belief' : answer.reason === null ? 'reason' : 'end');
  const draw = () => {
    const now = step();
    Object.entries(sections).forEach(([name, elements]) => elements.forEach(e => {
      e.style.opacity = name === now ? 1 : CFG.CHECK_FADED_OPACITY;
    }));
    ['belief', 'reason'].forEach(q => {
      Object.entries(options[q]).forEach(([value, o]) => {
        o.hl.style.display = answer[q] === value ? '' : 'none';
        o.hl.style.opacity = (q === now ? 1 : CFG.CHECK_FADED_OPACITY) * 0.35;
      });
      setColor(dontKnow[q], answer[q] === 'dont_know' ? CFG.SELECTED_COLOR : CFG.EXP_BUTTON_COLOR);
    });
    setEnabled(done, now === 'end');
  };
  draw();
  await released();
  const t0 = performance.now();
  // questions not reached yet can't be tapped; answered ones can be changed
  const choose = (q, value) => {
    if (q !== step() && answer[q] === null) return;
    answer[q] = value;
    draw();
  };
  ['belief', 'reason'].forEach(q => {
    Object.entries(options[q]).forEach(([value, o]) => onTap(o.hit, () => choose(q, value)));
    onTap(dontKnow[q], () => choose(q, 'dont_know'));
  });
  await new Promise(resolve => onTap(done, resolve));
  const rt = (performance.now() - t0) / 1000;
  const beliefCorrect = answer.belief === claimed;
  const reasonCorrect = answer.reason === rightReason;
  return {belief: answer.belief, belief_correct: beliefCorrect, reason: answer.reason,
          reason_correct: reasonCorrect,
          passed: beliefCorrect && reasonCorrect, rt: round(rt, 3)};
}

function tickMark(layer, x, y, r = 0.028) {
  svgAdd(layer, 'circle', {cx: X(x), cy: Y(y), r: U(r), fill: '#2e9d4a'});
  svgAdd(layer, 'polyline', {
    points: [[x - 0.45 * r, y], [x - 0.1 * r, y - 0.35 * r], [x + 0.5 * r, y + 0.4 * r]]
      .map(([px, py]) => `${X(px)},${Y(py)}`).join(' '),
    fill: 'none', stroke: '#ffffff', 'stroke-width': 5, 'stroke-linecap': 'round',
    'stroke-linejoin': 'round'});
}

// Solution at the end: the child's animal is in most boxes (always right).
async function solutionScreen(rounds) {
  clear();
  helpIcon();
  text(TXT.solution, 0, 0.45, {size: 34 * PX, bold: true, width: 2 * HALF_W * 0.9});
  expText(EXP.solution, 0, 0.395, {size: 0.022, width: 2 * HALF_W * 0.9});
  sayText(EXP.solution_say, 0, -0.465, {size: 0.019});
  const rowW = 0.8, rowX = -0.13, n = CFG.N_BOXES;
  const boxW = rowW / (n + (n - 1) * 0.2);
  const done = button(TXT.continue, 0, -0.4);
  done.style.display = 'none';
  const rows = rounds.map(([box, left, right, animal], i) => {
    const y = 0.27 - i * 0.17;
    const other = animal === left ? right : left;
    const contents = shuffle([...Array(CFG.SOLUTION_MAJORITY).fill(animal),
                              ...Array(n - CFG.SOLUTION_MAJORITY).fill(other)]);
    const closed = boxRow(CFG.BOX_DISPLAY[box], {y: y - 0.02, nOpen: 0, arrow: false, width: rowW, x0: rowX});
    const openLayer = svgLayer();
    boxRow(CFG.BOX_DISPLAY[box], {y: y - 0.02, nOpen: n, arrow: false, width: rowW, x0: rowX,
                                   parent: openLayer});
    const icons = contents.map((a, k) =>
      image(media.animal(a), rowX + (k - (n - 1) / 2) * 1.2 * boxW, y + 0.012, boxW * 0.95));
    const tick = svgLayer();
    tickMark(tick, 0.54, y + 0.04);
    image(media.animal(animal), 0.43, y, 0.11);
    [openLayer, tick, ...icons].forEach(e => { e.style.display = 'none'; });
    const hit = add('div', 'hit');
    Object.assign(hit.style, {width: `${U(1.2)}px`, height: `${U(0.16)}px`});
    place(hit, -0.01, y);
    return {hit, closed, opened: [openLayer, tick, ...icons], open: false};
  });
  await released();
  await new Promise(resolve => {
    rows.forEach(row => onTap(row.hit, () => {
      if (row.open) return;
      row.open = true;
      row.closed.style.display = 'none';
      row.opened.forEach(e => { e.style.display = ''; });
      const all = rows.every(r => r.open);
      Sound.play(all ? 'team_chosen' : 'correct');
      if (all) done.style.display = '';
    }));
    onTap(done, resolve);
  });
}

async function endScreen(sheetsLine, sessionRows, filename) {
  clear();
  helpIcon();
  const web = WEB_TEXT[lang];
  expText(fmt(EXP.end, {n: trials.length, file: `${filename} (${web.device})`}) + sheetsLine,
          0, 0.4, {size: 0.034, anchor: 'top', width: 2 * HALF_W * 0.85});
  sayText(EXP.end_say, 0, -0.05);
  const download = button(web.download, -0.2, -0.35, {color: CFG.EXP_BUTTON_COLOR});
  const again = button(web.again, 0.2, -0.35, {color: CFG.EXP_BUTTON_COLOR});
  await released();
  onTap(download, () => Data.download(filename, sessionRows()));
  onTap(again, () => window.location.reload());
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------
// The participant number stays in the top right corner on every screen. It
// sits outside the stage, so it is also shown over a full-screen video.
function showParticipantId(id) {
  let e = document.getElementById('participant-id');
  if (!e) {
    e = document.createElement('div');
    e.id = 'participant-id';
    document.body.appendChild(e);
  }
  e.textContent = id;
}

async function main() {
  Data.initClaude();
  await Promise.race([Data.ready, sleep(2000)]);  // claude.ai database, if any
  Data.startRetrying();
  const images = [
    ...['elephant', 'lion', 'dog', 'cat', 'rhino', 'turtle', 'cow', 'pig'].map(media.animal),
    ...CFG.TEAMS.flatMap(t => [media.group(t), media.team(t), media.member(t, 'female'),
                               media.member(t, 'male')]),
    'media/thinking/bubble.png', 'media/thinking/child.png',
    'media/reasons/looked.png', 'media/reasons/told.png'];
  await preloadImages(images);

  info = await startForm();
  showParticipantId(info.participant);
  lang = info.language;
  reasonSet = info.reason_set;
  TXT = CFG.TEXT[lang];
  EXP = CFG.EXP_TEXT[lang];
  document.documentElement.lang = lang;
  const cbList = await assignList(info.age);
  info.order = CFG.ORDER_NAMES[(cbList - 1) % 4];
  info.cb_list = cbList;
  info.date = dateStr();
  info.app = 'web';
  trials = makeTrials(cbList);
  const filename = `${info.participant}_${info.date}.csv`;

  const sessionStart = performance.now();
  const minutes = () => round((performance.now() - sessionStart) / 60000, 2);
  const memberGender = ['female', 'male'].includes(info.gender) ? info.gender : pick(['female', 'male']);
  const [thisSg, pl, him] = CFG.MEMBER_WORDS[lang][memberGender];
  // sticker task, then play question: the same two members on the same sides
  const memberSides = Math.random() < 0.5 ? [...CFG.TEAMS] : [...CFG.TEAMS].reverse();
  const otherOf = team => CFG.TEAMS.find(x => x !== team);

  // The session as a list of steps, one screen each (see runSteps); all
  // answers are kept in S, so that going back can undo them.
  const S = {practice: {}, tr: trials.map(() => ({videos: {}, checks: {}}))};
  const steps = [];
  steps.push(() => experimenterScreen(fmt(EXP.start, {p: info.participant, o: info.order}), null,
                                      EXP.start_say));
  steps.push(async () => { S.group = await chooseGroup(); });
  steps.push(async () => { S.teams = await showTeams(S.group.team); });
  steps.push(() => experimenterScreen(fmt(EXP.sticker_intro, {n: CFG.N_STICKERS, pl}), null,
                                      fmt(EXP.sticker_intro_say, {pl, this_sg: thisSg})));
  steps.push(async () => { S.stickers = await stickerTask(memberGender, memberSides); });
  steps.push(async () => {
    // the two members are named in the order of the pictures (left to right)
    const whose = memberSides.map(t => EXP[t === S.group.team ? 'your_team' : 'other_team']);
    S.play = await playScreen(memberGender, memberSides, EXP.play,
                              fmt(EXP.play_say, {this_sg: thisSg, whose1: whose[0], whose2: whose[1]}));
  });
  const sessionCols = () => {
    const childTeam = S.group.team, otherTeam = otherOf(childTeam);
    const cols = {child_team: childTeam, team_pic_left: S.group.left,
                  team_choice_rt: round(S.group.rt, 3), teams_pic_top: S.teams.top, ...S.teams.tap,
                  sticker_member_gender: memberGender, sticker_pic_left: S.stickers.left,
                  play_choice: S.play.choice,
                  play_team: S.play.choice ? (S.play.choice === childTeam ? 'own_team' : 'other_team') : '',
                  play_rt: round(S.play.rt, 3),
                  stickers_to_sun_member: S.stickers.count.sun,
                  stickers_to_moon_member: S.stickers.count.moon,
                  sticker_rt: round(S.stickers.rt, 3)};
    practiceItems('', '').forEach(([, column]) =>
      ['', '_first', '_attempts', '_correct'].forEach(suffix => {
        cols[`${column}${suffix}`] = S.practice[`${column}${suffix}`] ?? '';
      }));
    return cols;
  };

  trials.forEach((t, k) => {
    const left = t.animal_left, right = t.animal_right, box = t.box_color;
    const names = {pl_l: CFG.PLURALS[lang][left], pl_r: CFG.PLURALS[lang][right],
                   a_l: withArticle(left), a_r: withArticle(right),
                   l: animalName(left).toLowerCase(), r: animalName(right).toLowerCase(),
                   the_l: theAnimal(left), the_r: theAnimal(right),
                   a_o: withArticle(t.open_box_animal), o: animalName(t.open_box_animal).toLowerCase()};
    const firstRound = t.trial === 1;
    const setup = firstRound ? 'setup_first' : 'setup';
    const header = s => fmt(EXP.header, {t: t.trial, n: trials.length, s,
                                         color: cap(CFG.COLOR_NAMES[lang][box])});
    const T = () => S.tr[k];  // this trial's answers
    // the video team claims the animal the child did not choose
    const claimed = () => (T().rating1.choice === left ? right : left);
    const videoTeam = () => (t.group_type === 'ingroup' ? S.group.team : otherOf(S.group.team));
    const whose = () => EXP[videoTeam() === S.group.team ? 'your_team' : 'other_team'];
    const teamName = () => CFG.TEAM_NAMES[lang][videoTeam()];
    const vid = () => videoName(box, videoTeam(), t.reason_quality, claimed());
    const attempts = () => Object.keys(T().checks).length;  // check screens done
    const lastCheck = () => T().checks[attempts()];

    steps.push(() => experimenterScreen(
      fmt(EXP[setup], {t: t.trial, n: trials.length, k: CFG.N_BOXES,
                       color: lang === 'nl' ? CFG.COLOR_ADJ_NL[box] : box, ...names}),
      CFG.BOX_DISPLAY[box], fmt(EXP[`${setup}_say`], names)));
    // Practice with the scale (first round only), then open the box
    if (firstRound) steps.push(...practiceSteps(left, right, names));
    steps.push(() => experimenterScreen(fmt(EXP.open_box, names), CFG.BOX_DISPLAY[box],
                                        (firstRound ? `${EXP.train_end_say}\n` : '') + fmt(EXP.open_box_say, names),
                                        true, fmt(EXP.open_box_top, names)));

    // Initial belief: binary choice, then how sure on the scale
    steps.push(async () => {
      T().rating1 = await ratingScale(left, right, header(1), TXT.continue,
                                      {binary: true, say: fmt(EXP.ask_binary_say, names),
                                       follow: CFG.BUBBLE_IN_TEST});
    });

    // Video: the team states the belief opposite to the child's choice
    steps.push(() => experimenterScreen(
      fmt(EXP.before_video, {team: teamName(), whose: whose()}), null,
      fmt(EXP.before_video_say, {team: teamName(), whose: whose(),
                                 own: CFG.TEAM_NAMES[lang][S.group.team], ...names})));
    // Check questions; if an answer is wrong, the video is shown again
    for (let a = 1; a <= CFG.MAX_CHECKS; a++) {
      const needed = () => a === 1 || (attempts() === a - 1 && !lastCheck().passed);
      if (a > 1) {
        steps.push(() => (needed() ? experimenterScreen(EXP.repeat, null, EXP.repeat_say)
                                   : NO_SCREEN));
      }
      steps.push(async () => {
        if (!needed()) return NO_SCREEN;
        T().videos[a] = await playVideo(vid());
      });
      steps.push(async () => {
        if (!needed()) return NO_SCREEN;
        T().checks[a] = await checkScreen(videoTeam(), whose(), left, right, claimed(), box,
                                          t.reason_quality, a);
      });
    }

    // Summary of the team's belief; the toy animal goes on the team logo
    steps.push(() => {
      const nBoxes = reasonSet === 'numeric' ? CFG.BOXES_OPENED[t.reason_quality] : null;
      const c = CFG.PLURALS[lang][claimed()];
      const why = nBoxes ? fmt(EXP.why_numeric, {n: CFG.NUMBER_WORDS[lang][nBoxes], c})
                         : fmt(EXP[`why_${t.reason_quality}`], {c});
      return experimenterScreen(
        (lastCheck().passed ? '' : fmt(EXP.give_up, {m: CFG.MAX_CHECKS}))
          + fmt(EXP.summary, {animal: animalName(claimed()).toLowerCase(), team: teamName()}),
        null, fmt(EXP.summary_say, {whose: whose(), c, why}));
    });

    // Second belief; the handle starts at the first answer
    steps.push(async () => {
      const r1 = T().rating1.pos;
      let how, said;
      if (r1 === 0) {
        how = 'dont_know';
        said = T().rating1.choice;
      } else {
        how = Math.abs(r1) >= CFG.REALLY ? 'really' : 'kind_of';
        said = r1 < 0 ? left : right;
      }
      const last = t.trial === trials.length;
      T().rating2 = await ratingScale(left, right, header(2), last ? TXT.finish : TXT.next,
                                      {first: r1, follow: CFG.BUBBLE_IN_TEST,
                                       say: fmt(EXP.ask_final_say, {how: EXP.how[how],
                                                                    pl: CFG.PLURALS[lang][said]})});
    });

    // Data row of this trial (a trial done again replaces its row)
    steps.push(async () => {
      const {rating1, rating2} = T();
      const r1 = rating1.pos, r2 = rating2.pos, choice = rating1.choice;
      T().final_animal = r2 === 0 ? choice : (r2 < 0 ? left : right);  // middle: first choice
      const checks = {};
      for (let a = 1; a <= CFG.MAX_CHECKS; a++) {
        CFG.CHECK_FIELDS.forEach(f => { checks[`check${a}_${f}`] = T().checks[a] ? T().checks[a][f] : ''; });
      }
      const videos = Object.values(T().videos);
      const rt3 = v => (v === null || v === undefined ? null : round(v, 3));
      const sign = claimed() === right ? 1 : -1;  // positive = toward claimed animal
      Data.saveRow({
        ...info, ...sessionCols(), swap_sides: swapSides, ...t,
        belief1_choice: choice,
        belief1_choice_side: choice === left ? 'left' : 'right',
        belief1_choice_rt: round(rating1.choice_rt, 3),
        belief1_choice_is_open_box_animal: choice === t.open_box_animal,
        video_team: videoTeam(), claimed_animal: claimed(),
        video_file: `${vid()}.mp4`, video_missing: videos[videos.length - 1].missing,
        video_n_plays: videos.reduce((sum, v) => sum + v.plays, 0),
        check_n_attempts: attempts(), check_passed: lastCheck().passed,
        ...checks,
        rating1_raw: round(r1 * 100, 1),
        rating1_toward_claim: round(sign * r1 * 100, 1),
        rating1_on_chosen_side: sign * r1 < 0,
        rating1_rt: round(rating1.rt, 3),
        rating1_first_touch_rt: rt3(rating1.first_touch_rt),
        rating1_n_touches: rating1.n_touches,
        rating2_raw: round(r2 * 100, 1),
        rating2_toward_claim: round(sign * r2 * 100, 1),
        rating2_rt: round(rating2.rt, 3),
        rating2_first_touch_rt: rt3(rating2.first_touch_rt),
        rating2_n_touches: rating2.n_touches,
        // belief revision: second minus first rating, positive = toward the claim
        belief_revision: round(sign * (r2 - r1) * 100, 1),
        minutes_since_start: minutes(),
        session_duration_min: '',  // filled in at the end
      });
      return NO_SCREEN;
    });
  });

  // Solution: the child's animal was always right
  steps.push(() => solutionScreen(trials.map((t, k) =>
    [t.box_color, t.animal_left, t.animal_right, S.tr[k].final_animal])));

  await runSteps(steps, S);

  // Duration from the first screen to the last (the end screen)
  Data.addSessionDuration(info, minutes());
  let sheetsLine = '';
  const destination = Data.destination();
  const waiting = destination ? await withTimeout(Data.send(5000), 6000, Data.waiting()) : 0;
  if (Data.destination() === 'db') {
    sheetsLine = `\n\n${waiting ? fmt(WEB_TEXT[lang].db_waiting, {n: waiting}) : WEB_TEXT[lang].db_ok}`;
  } else if (Data.destination() === 'sheets') {
    sheetsLine = `\n\n${waiting ? fmt(EXP.sheets_waiting, {n: waiting}) : EXP.sheets_ok}`;
  } else {
    sheetsLine = `\n\n${WEB_TEXT[lang].device_only}`;
  }
  await endScreen(sheetsLine, () => Data.sessionRows(info), filename);
}

main();
