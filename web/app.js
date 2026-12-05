const desktopQuery = new URLSearchParams(window.location.search).has('desktop');
if (window.screen.width <= 700 && !desktopQuery && !window.location.pathname.endsWith('/desktop.html')) {
  window.location.replace('./desktop.html');
}

const workspaceViews = ['home', 'sequence', 'scene', 'record', 'performance', 'mapping', 'settings'];
function applyWorkspaceView() {
  const requested = window.location.hash.slice(1);
  const view = workspaceViews.includes(requested) ? requested : 'home';
  document.body.dataset.view = view;
  document.querySelectorAll('[data-view-link]').forEach(link => {
    const active = link.dataset.viewLink === view;
    link.classList.toggle('active', active);
    link.setAttribute('aria-current', active ? 'page' : 'false');
  });
}
window.addEventListener('hashchange', applyWorkspaceView);
applyWorkspaceView();
document.body.classList.remove('sidebar-collapsed');
localStorage.removeItem('fm1-midi-sidebar-collapsed');
const firmwareWorkspace = document.getElementById('firmware-workspace');
const mappingDetails = {
  'encoder-1': ['Encoder 1', 'CC 74', 'SPACE macro', 'Ruota il controllo per muovere lo spazio FX.'],
  'encoder-2': ['Encoder 2', 'CC 71', 'DARK macro', 'Controlla la densità e il tono scuro del layer.'],
  'encoder-3': ['Encoder 3', 'CC 76', 'DRIVE macro', 'Aumenta la presenza e la distorsione.'],
  'encoder-4': ['Encoder 4', 'CC 77', 'WIDE macro', 'Allarga chorus, phaser e riverbero.'],
  'encoder-5': ['Encoder 5', 'CC 93', 'MOTION macro', 'Muove delay e modulazioni.'],
  'encoder-6': ['Encoder 6', 'CC 18', 'AIR macro', 'Apre filtro e brillantezza.'],
  'encoder-7': ['Encoder 7', 'CC 19', 'PUNCH macro', 'Rende l’attacco più incisivo.'],
  'encoder-8': ['Encoder 8', 'CC 16', 'CLEAN macro', 'Riporta gli effetti verso il pulito.'],
  'fader-1': ['Fader 1', 'CC 82', 'Level traccia', 'Controlla il livello della traccia selezionata.'],
  'pad-1': ['Pad 1', 'CC 102', 'Synth 1', 'Seleziona la prima traccia synth.'], 'pad-2': ['Pad 2', 'CC 103', 'Synth 2', 'Seleziona la seconda traccia synth.'], 'pad-3': ['Pad 3', 'CC 104', 'Synth 3', 'Seleziona la terza traccia synth.'], 'pad-4': ['Pad 4', 'CC 105', 'Drums', 'Seleziona la traccia drums.'],
  'pad-5': ['Pad 5', 'CC 106', 'Scene 1', 'Richiama la prima scena.'], 'pad-6': ['Pad 6', 'CC 107', 'Scene 2', 'Richiama la seconda scena.'], 'pad-7': ['Pad 7', 'CC 108', 'Scene 3', 'Richiama la terza scena.'], 'pad-8': ['Pad 8', 'CC 109', 'Scene 4', 'Richiama la quarta scena.'],
};
function selectMappingControl(id) { const details = mappingDetails[id]; if (!details) return; document.querySelectorAll('[data-map-control]').forEach(control => control.classList.toggle('selected', control.dataset.mapControl === id)); document.getElementById('mapping-selected-name').textContent = details[0]; document.getElementById('mapping-selected-midi').textContent = details[1]; document.getElementById('mapping-selected-target').textContent = details[2]; document.getElementById('mapping-selected-help').textContent = details[3]; }
document.querySelectorAll('[data-map-control]').forEach(control => control.addEventListener('click', () => selectMappingControl(control.dataset.mapControl)));
selectMappingControl('encoder-1');
firmwareWorkspace.addEventListener('change', () => applyFirmwareWorkspace(firmwareWorkspace.value));
document.getElementById('mapping-reset').addEventListener('click', () => { midiMapProfile.value = 'sloop'; state.midiMapping = 'sloop'; renderWorkspaceMapping('sloop'); midiStatus.textContent = 'Mappatura Sloop · controlli MiniLab 3 attivi'; });
document.querySelectorAll('.firmware-card').forEach(card => card.addEventListener('click', () => { document.querySelectorAll('.firmware-card').forEach(item => item.classList.remove('active')); card.classList.add('active'); }));

const trackNames = ['SYNTH 1', 'SYNTH 2', 'SYNTH 3', 'DRUMS'];
const trackNotes = [60, 60, 60, 36];
const drumLanes = [[36, 'KICK'], [35, 'KICK 2'], [38, 'SNARE'], [39, 'CLAP'], [42, 'HAT'], [46, 'OPEN HAT'], [44, 'PEDAL'], [37, 'RIM'],
  [40, 'SNARE 2'], [43, 'LOW TOM'], [48, 'HI TOM'], [49, 'CRASH'], [51, 'RIDE'], [70, 'SHAKER'], [63, 'CONGA'], [56, 'COWBELL']];
const stepCount = 16;
const SLOOP_HDR = [0x7d, 0x46, 0x4c];
const SLOOP_CMD = { INFO: 1, DESC: 5, PRESET: 8, TRACK: 27, TRACK_MIX: 28, TRACK_DUMP: 29, TRACK_STEP: 30, TRACK_PARAM: 31, DRUM_STEP: 33 };
const SLOOP_PORT = /fm-1|felucca|sloop|clipper|ota|composite|sinco|usb-midi/i;
const v14enc = value => { const u = Math.max(-8192, Math.min(8191, Math.round(value))) + 8192; return [u & 0x7f, (u >> 7) & 0x7f]; };
const v14dec = (lo, hi) => (lo | (hi << 7)) - 8192;
const sloopFrame = (cmd, args = []) => [0xf0, ...SLOOP_HDR, cmd & 0x7f, ...args.map(value => value & 0x7f), 0xf7];
const sloopUnframe = data => data?.[0] === 0xf0 && data?.[data.length - 1] === 0xf7 && SLOOP_HDR.every((value, index) => data[index + 1] === value) ? { cmd: data[4], args: [...data.slice(5, -1)] } : null;
const storageKey = 'fm1-midi-station-web-pattern-v1';
const sloopFx = [
  ['Filter', 0, true, 1], ['Filter type', 1, false, 2], ['Cutoff', 2, false, 107], ['Filter Q', 3, false, 10],
  ['Reverb', 4, true, 1], ['Reverb type', 5, false, 2], ['Reverb decay', 6, false, 100], ['Reverb mix', 7, false, 100],
  ['Delay', 8, true, 1], ['Delay decay', 9, false, 100], ['Delay rate', 10, false, 100], ['Delay mix', 11, false, 100],
  ['Distortion', 12, true, 1], ['Dist gain', 13, false, 100], ['Dist tone', 14, false, 100], ['Dist level', 15, false, 100],
  ['Chorus', 16, true, 1], ['Chorus freq', 17, false, 100], ['Chorus depth', 18, false, 100], ['Chorus mix', 19, false, 100],
  ['Phaser', 20, true, 1], ['Phaser freq', 21, false, 100], ['Phaser depth', 22, false, 100], ['Phaser mix', 23, false, 100],
];
const performanceMacros = [
  ['SPACE', [[7, 100], [6, 82], [11, 72], [19, 62]]],
  ['DARK', [[2, 35], [3, 70], [7, 28]]],
  ['DRIVE', [[12, 1], [13, 88], [14, 72], [15, 82]]],
  ['WIDE', [[17, 74], [18, 82], [19, 76], [7, 58]]],
  ['MOTION', [[9, 70], [10, 78], [11, 66], [21, 64], [22, 72], [23, 58]]],
  ['AIR', [[2, 92], [3, 18], [17, 66], [19, 48]]],
  ['PUNCH', [[2, 74], [3, 46], [12, 1], [13, 56], [15, 74]]],
  ['CLEAN', [[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [20, 0]]],
];
const sloopMidiMapping = {
  macros: new Map([[74, 'SPACE'], [71, 'DARK'], [76, 'DRIVE'], [77, 'WIDE'], [93, 'MOTION'], [18, 'AIR'], [19, 'PUNCH'], [16, 'CLEAN']]),
  level: 82,
  tracks: new Map([[102, 0], [103, 1], [104, 2], [105, 3]]),
  scenes: new Map([[106, 0], [107, 1], [108, 2], [109, 3]]),
};
const blankPattern = () => trackNames.map(() => Array(stepCount).fill(false));
const blankMacros = () => Object.fromEntries(performanceMacros.map(([name]) => [name, 0]));
const blankSynthStep = () => ({ notes: [], time: 2, flags: 0, vel: 100 });
const blankSynthSteps = () => Array.from({ length: stepCount }, blankSynthStep);
const blankDrumStep = () => Array(drumLanes.length).fill(false);
const blankDrumSteps = () => Array.from({ length: stepCount }, blankDrumStep);
const cloneSynthSteps = steps => steps.map(step => ({ ...step, notes: [...(step.notes || [])] }));
const cloneDrumSteps = steps => steps.map(step => [...step]);
const sceneName = index => `SCENE ${String(index + 1).padStart(2, '0')}`;
const createScene = index => ({ name: sceneName(index), pattern: blankPattern(), synthSteps: Array.from({ length: 3 }, blankSynthSteps), drumSteps: blankDrumSteps(), macroValues: blankMacros() });
const songSlotCount = 32;
const arrangementSceneLimit = 128;

const state = {
  pattern: blankPattern(),
  synthSteps: Array.from({ length: 3 }, blankSynthSteps),
  drumSteps: blankDrumSteps(),
  scenes: Array.from({ length: 4 }, (_, index) => createScene(index)),
  currentScene: 0,
  selectedTrack: 0,
  song: [0],
  songPosition: 0,
  midiAccess: null,
  outputs: [],
  inputs: [],
  midiInput: null,
  midiThru: false,
  midiTranspose: 0,
  midiMapping: 'sloop',
  output: null,
  playing: false,
  step: 0,
  timer: null,
  clockTimer: null,
  noteChannel: 1,
  trackChannels: [1, 2, 3, 10],
  fxChannel: 1,
  fxValues: Object.fromEntries(sloopFx.map(([, cc]) => [cc, 0])),
  macroValues: Object.fromEntries(performanceMacros.map(([name]) => [name, 0])),
  recording: false,
  recordMode: 'step',
  recordTrack: 0,
  quantize: 1,
  overdub: true,
  recordStartAt: 0,
  recordStep: 0,
  recordedEvents: [],
  sloop: { link: null, input: null, info: null, tracks: [], dumps: [], params: [], syncing: false },
  synthView: 'grid',
  keyboardStep: 0,
  keyboardRec: false,
  activeKeyboardNotes: new Set(),
  keyboardHeldInput: new Set(),
  keyboardRecBuffer: new Set(),
  keyboardRecVelocity: 100,
  keyboardOctave: 3,
  liveMidi: null,
  livePlaying: false,
  liveTimer: null,
  liveEventIndex: 0,
  liveStartAt: 0,
};

const grid = document.getElementById('step-grid');
const outputSelect = document.getElementById('output');
const midiInputSelect = document.getElementById('midi-input');
const midiThruInput = document.getElementById('midi-thru');
const midiTransposeSelect = document.getElementById('midi-transpose');
const midiMapProfile = document.getElementById('midi-map-profile');
const midiMapStatus = document.getElementById('midi-map-status');
const liveMidiFileLabel = document.getElementById('live-midi-file');
const liveMidiImportButton = document.getElementById('live-midi-import');
const liveMidiProfile = document.getElementById('live-firmware-profile');
const liveMidiPlayButton = document.getElementById('live-midi-play');
const liveMidiStopButton = document.getElementById('live-midi-stop');
const liveMidiStatus = document.getElementById('live-midi-status');
const bpmInput = document.getElementById('bpm');
const readout = document.getElementById('step-readout');
const midiStatus = document.getElementById('midi-status');
const statusDot = document.getElementById('status-dot');
const sidebarStatusDot = document.getElementById('sidebar-status-dot');
const midiConnectButton = document.getElementById('connect-midi');
const midiConnectLabel = document.getElementById('midi-connect-label');
function setMidiStatusDot(connected) { [statusDot, sidebarStatusDot].forEach(dot => dot?.classList.toggle('connected', connected)); }
function updateMidiTooltip() {
  const status = midiStatus.textContent.trim();
  const details = 'USB/cavo o BLE · Chrome, Edge o Firefox su HTTPS';
  const action = state.midiAccess ? 'Disconnetti MIDI' : 'Connetti MIDI';
  midiConnectLabel.textContent = action;
  midiConnectButton.title = `${action} · ${status} · ${details}`;
  midiConnectButton.setAttribute('aria-label', `${action} · ${status}`);
}
const pwaInstallButton = document.getElementById('pwa-install');
let deferredPwaPrompt = null;
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredPwaPrompt = event; pwaInstallButton.classList.add('available'); });
pwaInstallButton.addEventListener('click', async () => {
  if (!deferredPwaPrompt) { midiStatus.textContent = 'PWA pronta offline. Usa il menu Condividi/Aggiungi alla schermata Home del browser.'; return; }
  deferredPwaPrompt.prompt();
  await deferredPwaPrompt.userChoice;
  deferredPwaPrompt = null;
  pwaInstallButton.classList.remove('available');
});
window.addEventListener('appinstalled', () => { pwaInstallButton.textContent = 'PWA installata'; pwaInstallButton.disabled = true; });
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
new MutationObserver(updateMidiTooltip).observe(midiStatus, { childList: true, characterData: true, subtree: true });
updateMidiTooltip();
const noteChannelSelect = document.getElementById('note-channel');
const fxChannelSelect = document.getElementById('fx-channel');
const fxGrid = document.getElementById('fx-grid');
const recordButton = document.getElementById('record');
const recordModeSelect = document.getElementById('record-mode');
const recordTrackSelect = document.getElementById('record-track');
const quantizeSelect = document.getElementById('quantize');
const overdubInput = document.getElementById('overdub');
const recordStatus = document.getElementById('record-status');
const trackBank = document.getElementById('track-bank');
const selectedTrackLabel = document.getElementById('selected-track-label');
const stepEditor = document.getElementById('step-editor');
const sceneBank = document.getElementById('scene-bank');
const sceneNameInput = document.getElementById('scene-name');
const songChain = document.getElementById('song-chain');
const deviceState = document.getElementById('device-state');
const deviceVersion = document.getElementById('device-version');
const devicePreset = document.getElementById('device-preset');
const deviceLevel = document.getElementById('device-level');
const deviceLevelValue = document.getElementById('device-level-value');
const deviceMute = document.getElementById('device-mute');
const deviceParams = document.getElementById('device-params');
const synthViewToolbar = document.getElementById('synth-view-toolbar');
const keyboardEditor = document.getElementById('keyboard-editor');
const piano = document.getElementById('piano');
const keyboardStepBank = document.getElementById('keyboard-step-bank');
const keyboardStepLabel = document.getElementById('keyboard-step-label');
const keyboardRecButton = document.getElementById('keyboard-rec');
const keyboardOctaveLabel = document.getElementById('keyboard-octave-label');
const keyboardComputerKeys = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', 'z', 'x', 'c', 'v', 'b', 'n', 'm'];
let deviceWriteTimer = null;
const mappingTableBody = document.getElementById('mapping-table-body');
const workspaceMappingRows = {
  sloop: [['Encoder 1–8', 'CC 74, 71, 76, 77, 93, 18, 19, 16', 'SPACE · DARK · DRIVE · WIDE · MOTION · AIR · PUNCH · CLEAN'], ['Fader 1', 'CC 82', 'Level traccia selezionata'], ['Pad 1–4', 'CC 102–105', 'Synth 1 · Synth 2 · Synth 3 · Drums'], ['Pad 5–8', 'CC 106–109', 'Scene 1–4']],
  h1: [['Tastiera', 'Note · CH 1', 'Suona tutti gli strumenti h1'], ['Knob 1–4', 'CC 20–23', 'I quattro live knob h1'], ['Start / Stop / Clock', 'Realtime MIDI', 'Sincronizza loop e sequencer h1']],
  amb1: [['Tastiera', 'Note · CH 1', 'Aggiunge o rimuove note dalla scala'], ['Start / Stop / Clock', 'Realtime MIDI', 'Avvia, ferma e sincronizza il garden'], ['MIDI out', 'CH 1 / 2 / 3 / 10', 'Pad · bells · bass · pulse']],
};
function renderWorkspaceMapping(profile) {
  const rows = workspaceMappingRows[profile] || workspaceMappingRows.sloop;
  mappingTableBody.replaceChildren(...rows.map(row => { const tr = document.createElement('tr'); row.forEach(value => { const td = document.createElement('td'); td.textContent = value; tr.appendChild(td); }); return tr; }));
  const labels = { sloop: 'La mappatura Sloop è attiva', h1: 'Mappatura h1: note su CH 1 e CC 20–23', amb1: 'Mappatura AMB-1: note e MIDI Clock', generic: 'Routing MIDI generico attivo' };
  midiMapStatus.textContent = labels[profile] || labels.generic;
}
function applyFirmwareWorkspace(profile) {
  firmwareWorkspace.value = profile;
  localStorage.setItem('fm1-midi-firmware-workspace', profile);
  document.body.dataset.firmware = profile;
  const isSloop = profile === 'sloop';
  document.querySelectorAll('[data-sloop-only], [data-sloop-nav]').forEach(element => element.classList.toggle('firmware-hidden', !isSloop));
  if (!isSloop && ['scene', 'record', 'performance'].includes(document.body.dataset.view)) { window.location.hash = '#sequence'; }
  document.getElementById('sequence-eyebrow').textContent = isSloop ? 'Pattern 01 · 4 tracks' : `${profile.toUpperCase()} · MIDI player`;
  document.getElementById('pattern-title').textContent = isSloop ? 'SLOOP sequence' : 'Play MIDI track live';
  liveMidiProfile.value = profile;
  midiMapProfile.value = profile;
  state.midiMapping = profile;
  renderWorkspaceMapping(profile);
}
document.querySelectorAll('[data-home-workspace]').forEach(card => card.addEventListener('click', () => { const profile = card.dataset.homeWorkspace; firmwareWorkspace.value = profile; applyFirmwareWorkspace(profile); document.querySelectorAll('[data-home-workspace]').forEach(item => item.classList.toggle('active', item === card)); window.location.hash = '#sequence'; }));
renderWorkspaceMapping('sloop');
applyFirmwareWorkspace(localStorage.getItem('fm1-midi-firmware-workspace') || firmwareWorkspace.value || 'sloop');

function clonePattern(pattern) {
  return pattern.map(track => [...track]);
}

function legacyToSteps(pattern) {
  return {
    synthSteps: Array.from({ length: 3 }, (_, track) => pattern[track].map((on, step) => on
      ? { notes: [trackNotes[track]], time: 0, flags: 0, vel: 100 }
      : blankSynthStep())),
    drumSteps: pattern[3].map(on => {
      const step = blankDrumStep();
      step[0] = !!on;
      return step;
    }),
  };
}

function syncLegacyPattern() {
  state.pattern = [
    ...state.synthSteps.map(track => track.map(step => step.time === 0 && step.notes.length > 0)),
    state.drumSteps.map(step => step.some(Boolean)),
  ];
}

function normalizeTrackData(scene) {
  const legacy = legacyToSteps(scene.pattern || blankPattern());
  return {
    synthSteps: Array.isArray(scene.synthSteps) && scene.synthSteps.length === 3
      ? scene.synthSteps.map(track => cloneSynthSteps(track)) : legacy.synthSteps,
    drumSteps: Array.isArray(scene.drumSteps) && scene.drumSteps.length === stepCount
      ? cloneDrumSteps(scene.drumSteps) : legacy.drumSteps,
  };
}

function saveCurrentScene() {
  syncLegacyPattern();
  const scene = state.scenes[state.currentScene];
  scene.pattern = clonePattern(state.pattern);
  scene.synthSteps = state.synthSteps.map(track => cloneSynthSteps(track));
  scene.drumSteps = cloneDrumSteps(state.drumSteps);
  scene.macroValues = { ...state.macroValues };
  scene.name = sceneNameInput.value.trim() || sceneName(state.currentScene);
}

function renderTrackBank() {
  trackBank.replaceChildren();
  trackNames.forEach((name, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `track-button track-${index}${index === state.selectedTrack ? ' active' : ''}`;
    const deviceTrack = state.sloop.tracks[index];
    const mix = deviceTrack ? ` · ${deviceTrack.level} ${deviceTrack.mute ? 'MUTE' : ''}` : '';
    button.innerHTML = `<span class="track-number">${index + 1}</span><span><strong>${name}</strong><small>MIDI CH ${state.trackChannels[index]} · ${index === 3 ? '16 drum lane' : 'poly synth'}${mix}</small></span>`;
    button.setAttribute('aria-pressed', String(index === state.selectedTrack));
    button.addEventListener('click', () => selectTrack(index));
    trackBank.appendChild(button);
  });
  const name = trackNames[state.selectedTrack];
  selectedTrackLabel.textContent = `${state.selectedTrack + 1} · ${name} · ${state.selectedTrack === 3 ? 'DRUM LANES' : 'SYNTH STEPS'}`;
}

function selectTrack(index) {
  if (index === state.selectedTrack) return;
  saveCurrentScene();
  state.selectedTrack = index;
  renderTrackBank();
  renderGrid();
  renderDeviceState();
}

class SloopLink {
  constructor(output) { this.output = output; this.pending = null; this.queue = []; this.closed = false; }
  request(cmd, args = [], timeout = 900) {
    return new Promise((resolve, reject) => { this.queue.push({ cmd, args, resolve, reject, timeout }); this.pump(); });
  }
  pump() {
    if (this.pending || this.closed || !this.queue.length) return;
    const item = this.pending = this.queue.shift();
    try { this.output.send(sloopFrame(item.cmd, item.args)); } catch (error) { this.finish(null, error); return; }
    item.timer = window.setTimeout(() => this.finish(null, new Error(`SysEx timeout cmd ${item.cmd}`)), item.timeout);
  }
  receive(data) {
    const frame = sloopUnframe(data);
    if (!frame) return;
    const item = this.pending;
    if (!item || frame.cmd !== item.cmd) return;
    const matches = item.cmd === SLOOP_CMD.TRACK_STEP || item.cmd === SLOOP_CMD.TRACK_PARAM
      ? frame.args[0] === item.args[0] && frame.args[1] === item.args[1]
      : item.cmd === SLOOP_CMD.TRACK_MIX || item.cmd === SLOOP_CMD.TRACK_DUMP || item.cmd === SLOOP_CMD.DRUM_STEP
        ? frame.args[0] === item.args[0] : true;
    if (matches) this.finish(frame.args);
  }
  finish(value, error) { const item = this.pending; if (!item) return; window.clearTimeout(item.timer); this.pending = null; error ? item.reject(error) : item.resolve(value); this.pump(); }
  close() { this.closed = true; const all = this.pending ? [this.pending, ...this.queue] : this.queue; this.pending = null; this.queue = []; all.forEach(item => { window.clearTimeout(item.timer); item.reject(new Error('SysEx closed')); }); }
}

function parseInfo(args) { let index = 0; const readByte = () => args[index++]; const readString = () => { let value = ''; while (index < args.length && args[index]) value += String.fromCharCode(args[index++]); index++; return value; }; const info = { version: readString(), nengines: readByte(), pcount: readByte(), gcount: readByte(), nstep: readByte(), pe0: readByte(), engines: [] }; for (let i = 0; i < info.nengines; i += 1) info.engines.push(readString()); info.ntrk = index < args.length ? readByte() : 0; info.proto = index < args.length ? readByte() : 0; return info; }
function parseTrack(args) { let index = 0; const byte = () => args[index++]; const value = () => v14dec(byte(), byte()); const selected = byte(); const count = byte(); const tracks = Array.from({ length: count }, () => ({ engine: byte(), preset: byte(), level: value(), mute: !!byte(), armed: !!byte() })); return { selected, tracks, solo: index < args.length ? byte() : 0 }; }
function parseTrackDump(args, info) { let index = 0; const byte = () => args[index++]; const value = () => v14dec(byte(), byte()); return { track: byte(), engine: byte(), preset: byte(), params: Array.from({ length: info.pcount }, value) }; }
function parseTrackStep(args) { let index = 0; const byte = () => args[index++]; const step = { track: byte(), index: byte(), n: byte(), notes: [byte(), byte(), byte(), byte()], time: byte(), flags: byte(), vel: byte() }; if (index + 2 < args.length) { const lo = byte(); const hi = byte(); step.lvl = lo | ((hi & 1) << 7); step.rat = byte() | (((hi >> 1) & 1) << 7); } return step; }
function parseDrumStep(args) { let index = 0; const byte = () => args[index++]; const on = byte() | (byte() << 7) | ((byte() & 3) << 14); let level = 0; let ratchet = 0; for (let i = 0; i < 5; i += 1) level += byte() * 2 ** (7 * i); for (let i = 0; i < 5; i += 1) ratchet += byte() * 2 ** (7 * i); return { on, level, ratchet }; }
function parseDesc(args) { let index = 0; const byte = () => args[index++]; const value = () => v14dec(byte(), byte()); const string = () => { let result = ''; while (index < args.length && args[index]) result += String.fromCharCode(args[index++]); index++; return result; }; return { scope: byte(), id: byte(), fmt: byte(), min: value(), max: value(), def: value(), label: string(), unit: string() }; }
function sloopRequest(cmd, args = []) { if (!state.sloop.link) return Promise.reject(new Error('FM-1 non sincronizzato')); return state.sloop.link.request(cmd, args); }

function renderDeviceState() {
  const track = state.sloop.tracks[state.selectedTrack];
  const dump = state.sloop.dumps[state.selectedTrack];
  if (!track) { deviceState.textContent = 'Non sincronizzato'; deviceVersion.textContent = 'Collega FM-1 e leggi lo stato reale'; deviceParams.replaceChildren(); return; }
  deviceState.textContent = `Traccia ${state.selectedTrack + 1} · ${track.mute ? 'MUTE' : 'attiva'} · livello ${track.level}`;
  deviceVersion.textContent = `Sloop ${state.sloop.info?.version || 'FM-1'} · protocollo v${state.sloop.info?.proto || 0} · ${state.sloop.info?.engines?.[dump?.engine] || `engine ${dump?.engine ?? '-'}`}`;
  devicePreset.value = dump?.preset ?? track.preset ?? 0;
  deviceLevel.value = track.level ?? 0;
  deviceLevelValue.textContent = track.level ?? 0;
  deviceMute.checked = !!track.mute;
  deviceParams.replaceChildren();
  if (!dump?.params?.length || state.selectedTrack === 3) return;
  const heading = document.createElement('h3'); heading.textContent = `Parametri Sloop · ${trackNames[state.selectedTrack]}`; deviceParams.appendChild(heading);
  const grid = document.createElement('div'); grid.className = 'param-grid';
  dump.params.slice(0, 24).forEach((value, id) => {
    const desc = state.sloop.params[id] || { label: `PARAM ${id}`, min: -8192, max: 8191, unit: '' };
    const label = document.createElement('span'); label.innerHTML = `<span>${desc.label || `PARAM ${id}`}</span><output>${value}${desc.unit ? ` ${desc.unit}` : ''}</output>`;
    const input = document.createElement('input'); input.type = 'range'; input.min = desc.min ?? -8192; input.max = desc.max ?? 8191; input.value = value; input.dataset.param = id; input.addEventListener('change', async () => { try { await sloopRequest(SLOOP_CMD.TRACK_PARAM, [state.selectedTrack, id, ...v14enc(input.value)]); dump.params[id] = Number(input.value); renderDeviceState(); midiStatus.textContent = `Sloop: parametro ${desc.label || id} scritto`; } catch (error) { midiStatus.textContent = error.message; } });
    const card = document.createElement('label'); card.className = 'param-control'; card.append(label, input); grid.appendChild(card);
  });
  deviceParams.appendChild(grid);
}

async function syncDevice() {
  const syncButton = document.getElementById('sync-device');
  deviceState.textContent = 'Connessione SysEx…'; deviceVersion.textContent = 'Invio INFO al dispositivo';
  if (!state.output) { deviceState.textContent = 'Nessuna uscita MIDI'; deviceVersion.textContent = 'Premi Connetti MIDI e seleziona FM-1'; midiStatus.textContent = 'Seleziona una porta MIDI FM-1'; return; }
  if (!state.sloop.link) setupSloopLink();
  if (!state.sloop.link) { midiStatus.textContent = 'Ingresso MIDI/SysEx FM-1 non trovato'; return; }
  if (state.sloop.syncing) return;
  state.sloop.syncing = true; deviceState.textContent = 'Lettura SysEx in corso…';
  syncButton.disabled = true; syncButton.textContent = 'Lettura…';
  try {
    state.sloop.info = parseInfo(await sloopRequest(SLOOP_CMD.INFO));
    const trackInfo = parseTrack(await sloopRequest(SLOOP_CMD.TRACK)); state.sloop.tracks = trackInfo.tracks;
    state.sloop.dumps = []; state.sloop.params = [];
    for (let track = 0; track < Math.min(4, trackInfo.tracks.length); track += 1) {
      state.sloop.dumps[track] = parseTrackDump(await sloopRequest(SLOOP_CMD.TRACK_DUMP, [track]), state.sloop.info);
      const mix = await sloopRequest(SLOOP_CMD.TRACK_MIX, [track]); state.sloop.tracks[track].level = v14dec(mix[1], mix[2]); state.sloop.tracks[track].mute = !!mix[3];
      if (track < 3) {
        for (let step = 0; step < stepCount; step += 1) { const reply = parseTrackStep(await sloopRequest(SLOOP_CMD.TRACK_STEP, [track, step])); state.synthSteps[track][step] = { notes: reply.notes.slice(0, reply.n).filter(Boolean), time: reply.time, flags: reply.flags, vel: reply.vel, lvl: reply.lvl, rat: reply.rat }; }
      } else {
        for (let step = 0; step < stepCount; step += 1) { const reply = parseDrumStep(await sloopRequest(SLOOP_CMD.DRUM_STEP, [step])); for (let lane = 0; lane < drumLanes.length; lane += 1) state.drumSteps[step][lane] = !!((reply.on >> lane) & 1); }
      }
    }
    for (let id = 0; id < Math.min(24, state.sloop.info.pcount); id += 1) { try { state.sloop.params[id] = parseDesc(await sloopRequest(SLOOP_CMD.DESC, [0, id])); } catch { state.sloop.params[id] = { label: `PARAM ${id}`, min: -8192, max: 8191, unit: '' }; } }
    syncLegacyPattern(); saveCurrentScene(); renderTrackBank(); renderGrid(); renderDeviceState(); midiStatus.textContent = `Sloop sincronizzato · ${state.sloop.info.version}`;
  } catch (error) { deviceState.textContent = 'Lettura fallita'; midiStatus.textContent = error.message; }
  finally { state.sloop.syncing = false; syncButton.disabled = false; syncButton.textContent = 'Leggi FM-1'; }
}

function scheduleDeviceWrite(kind) {
  if (!state.sloop.link) { midiStatus.textContent = 'Collega FM-1 per inviare le modifiche'; return; }
  window.clearTimeout(deviceWriteTimer);
  deviceWriteTimer = window.setTimeout(() => writeDeviceState(kind), kind === 'preset' ? 250 : 100);
}

async function writeDeviceState(kind = 'mix') {
  if (!state.sloop.link) { midiStatus.textContent = 'Prima leggi lo stato del FM-1'; return; }
  const track = state.selectedTrack; const level = Number(deviceLevel.value); const preset = Math.max(0, Math.min(127, Number(devicePreset.value) || 0));
  try { if (kind === 'mix') { await sloopRequest(SLOOP_CMD.TRACK_MIX, [track, ...v14enc(level), deviceMute.checked ? 1 : 0]); state.sloop.tracks[track].level = level; state.sloop.tracks[track].mute = deviceMute.checked; } if (kind === 'preset') { const dump = state.sloop.dumps[track]; if (dump && dump.preset !== preset) { await sloopRequest(SLOOP_CMD.TRACK, [track]); await sloopRequest(SLOOP_CMD.PRESET, [dump.engine, preset]); dump.preset = preset; } } renderTrackBank(); renderDeviceState(); midiStatus.textContent = `Sloop: ${kind === 'preset' ? 'preset' : 'mix'} traccia ${track + 1} aggiornato`; } catch (error) { midiStatus.textContent = error.message; }
}

async function writeDeviceStep(track, step) {
  if (!state.sloop.link) return;
  try {
    if (track === 3) { const data = state.drumSteps[step]; let on = 0; data.forEach((active, lane) => { if (active) on |= 1 << lane; }); const bytes = [step, on & 0x7f, (on >> 7) & 0x7f, (on >> 14) & 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]; await sloopRequest(SLOOP_CMD.DRUM_STEP, bytes); return; }
    const data = state.synthSteps[track][step]; const notes = [0, 1, 2, 3].map(index => data.notes[index] || 0); await sloopRequest(SLOOP_CMD.TRACK_STEP, [track, step, data.notes.length, ...notes, data.time, data.flags, data.vel]);
  } catch (error) { midiStatus.textContent = `SysEx step: ${error.message}`; }
}

function setupSloopLink() {
  if (!state.output || !state.midiAccess) return;
  if (state.sloop.link) state.sloop.link.close();
  state.sloop.input = null;
  state.sloop.link = null;
  const inputs = state.inputs.filter(input => input.state !== 'disconnected' && (SLOOP_PORT.test(input.name || '') || input.name === state.output.name));
  const outputs = state.outputs.filter(output => output.state !== 'disconnected' && (SLOOP_PORT.test(output.name || '') || output === state.output));
  const input = inputs.find(candidate => candidate.name === state.output.name) || inputs.find(candidate => SLOOP_PORT.test(candidate.name || '')) || null;
  if (!input || !outputs.includes(state.output)) { updateMidiInputOptions(); bindMidiInputs(); deviceState.textContent = 'MIDI FM-1 non identificato'; deviceVersion.textContent = 'Seleziona una porta Sloop/FM-1 con ingresso e uscita'; midiStatus.textContent = 'Nessun ingresso MIDI/SysEx associato al FM-1'; return; }
  state.sloop.input = input; state.sloop.link = new SloopLink(state.output); updateMidiInputOptions(); bindMidiInputs();
  if (input.open) input.open().catch(() => {});
}

function noteName(note) {
  const names = ['DO', 'DO#', 'RE', 'RE#', 'MI', 'FA', 'FA#', 'SOL', 'SOL#', 'LA', 'LA#', 'SI'];
  return `${names[note % 12]}${Math.floor(note / 12) - 1}`;
}

function parseNoteName(value) {
  const match = String(value).trim().toUpperCase().match(/^(SOL|DO|RE|MI|FA|LA|SI|[A-G])([#B]?)(-?\d)$/);
  if (!match) return null;
  const base = { DO: 0, C: 0, RE: 2, D: 2, MI: 4, E: 4, FA: 5, F: 5, SOL: 7, G: 7, LA: 9, A: 9, SI: 11, B: 11 }[match[1]];
  const accidental = match[2] === '#' ? 1 : match[2] === 'B' ? -1 : 0;
  const note = (Number(match[3]) + 1) * 12 + base + accidental;
  return note >= 0 && note <= 127 ? note : null;
}

function parseNoteList(value) {
  const notes = String(value).split(/[ ,+/]+/).filter(Boolean).map(parseNoteName);
  return notes.length && notes.every(note => note != null) ? notes.slice(0, 4) : [];
}

function renderStepEditor() {
  stepEditor.replaceChildren();
  if (state.selectedTrack === 3) {
    stepEditor.innerHTML = '<p class="hint">Traccia DRUMS: ogni cella è una lane del kit Sloop. Clicca per attivare/disattivare un suono; il nome della lane indica il suono FM-1.</p>';
    return;
  }
  const table = document.createElement('table');
  table.className = 'step-editor-table';
  table.innerHTML = '<thead><tr><th>STEP</th><th>NOTE / ACCORDO</th><th>TIME</th><th>ACC</th><th>SLIDE</th><th>VEL</th></tr></thead>';
  const body = document.createElement('tbody');
  state.synthSteps[state.selectedTrack].forEach((step, index) => {
    const notes = document.createElement('input');
    notes.type = 'text';
    notes.value = step.notes.map(noteName).join(' ');
    notes.placeholder = 'REST';
    notes.setAttribute('aria-label', `Step ${index + 1} note`);
    const time = document.createElement('select');
    [['0', 'NOTE'], ['1', 'TIE'], ['2', 'REST']].forEach(([value, text]) => time.add(new Option(text, value)));
    time.value = String(step.time);
    const acc = document.createElement('input');
    acc.type = 'checkbox'; acc.checked = !!(step.flags & 1);
    const slide = document.createElement('input');
    slide.type = 'checkbox'; slide.checked = !!(step.flags & 2);
    const vel = document.createElement('input');
    vel.type = 'number'; vel.min = 0; vel.max = 127; vel.value = step.vel;
    const row = document.createElement('tr');
    row.innerHTML = `<td>${String(index + 1).padStart(2, '0')}</td>`;
    const cell = (...items) => { const td = document.createElement('td'); td.append(...items); return td; };
    row.append(cell(notes), cell(time), cell(acc), cell(slide), cell(vel));
    const write = () => {
      const parsed = parseNoteList(notes.value);
      if (notes.value.trim() && !parsed.length) { notes.classList.add('invalid'); return; }
      notes.classList.remove('invalid');
      state.synthSteps[state.selectedTrack][index] = { notes: parsed, time: parsed.length && time.value === '2' ? 0 : Number(time.value), flags: (acc.checked ? 1 : 0) | (slide.checked ? 2 : 0), vel: Math.max(0, Math.min(127, Number(vel.value) || 0)) };
      saveCurrentScene(); renderGrid(); writeDeviceStep(state.selectedTrack, index);
    };
    [notes, time, acc, slide, vel].forEach(control => control.addEventListener('change', write));
    body.appendChild(row);
  });
  table.appendChild(body);
  stepEditor.appendChild(table);
}

const pianoBlack = new Set([1, 3, 6, 8, 10]);
const pianoNotes = () => Array.from({ length: 25 }, (_, index) => (state.keyboardOctave + 1) * 12 + index);

function renderSynthKeyboard() {
  if (state.selectedTrack === 3) return;
  keyboardStepBank.replaceChildren();
  state.synthSteps[state.selectedTrack].forEach((step, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = `keyboard-step${index === state.keyboardStep ? ' active' : ''}${step.notes.length ? ' filled' : ''}`; button.textContent = String(index + 1).padStart(2, '0'); button.setAttribute('aria-pressed', String(index === state.keyboardStep)); button.addEventListener('click', () => { state.keyboardStep = index; renderSynthKeyboard(); renderDeviceState(); }); keyboardStepBank.appendChild(button);
  });
  const step = state.synthSteps[state.selectedTrack][state.keyboardStep] || blankSynthStep();
  keyboardStepLabel.textContent = `Step ${String(state.keyboardStep + 1).padStart(2, '0')} · ${step.notes.length ? step.notes.map(noteName).join(' ') : 'REST'}`;
  keyboardOctaveLabel.textContent = `OCT ${state.keyboardOctave}`;
  piano.replaceChildren();
  pianoNotes().forEach((note, index) => {
    const key = document.createElement('button'); key.type = 'button'; key.className = `piano-key${pianoBlack.has(note % 12) ? ' black' : ''}`; if (step.notes.includes(note)) key.classList.add('selected'); if (state.activeKeyboardNotes.has(note)) key.classList.add('playing'); key.dataset.note = note; key.innerHTML = `<span>${noteName(note)}</span><small>${keyboardComputerKeys[index]?.toUpperCase() || ''}</small>`; key.setAttribute('aria-label', `${noteName(note)} ${keyboardComputerKeys[index] ? `tasto ${keyboardComputerKeys[index].toUpperCase()}` : ''}`); key.addEventListener('pointerdown', event => { event.preventDefault(); key.setPointerCapture(event.pointerId); toggleKeyboardNote(note); }); piano.appendChild(key);
  });
}

function toggleKeyboardNote(note) {
  if (state.selectedTrack === 3) return;
  const step = state.synthSteps[state.selectedTrack][state.keyboardStep]; const notes = [...step.notes]; const position = notes.indexOf(note);
  if (position >= 0) notes.splice(position, 1); else if (notes.length < 4) notes.push(note); else { midiStatus.textContent = 'Uno step Sloop può contenere al massimo quattro note'; return; }
  state.synthSteps[state.selectedTrack][state.keyboardStep] = { ...step, notes: notes.sort((a, b) => a - b), time: notes.length ? 0 : 2, vel: notes.length ? step.vel || 100 : 0 };
  saveCurrentScene(); renderGrid(); writeDeviceStep(state.selectedTrack, state.keyboardStep);
}

function setSynthView(view) {
  state.synthView = view;
  document.getElementById('synth-grid-view').classList.toggle('active', view === 'grid'); document.getElementById('synth-keyboard-view').classList.toggle('active', view === 'keyboard'); renderGrid();
}

function toggleKeyboardRec() {
  state.keyboardRec = !state.keyboardRec; state.keyboardHeldInput.clear(); state.keyboardRecBuffer.clear(); keyboardRecButton.classList.toggle('recording', state.keyboardRec); keyboardRecButton.setAttribute('aria-pressed', String(state.keyboardRec)); keyboardRecButton.textContent = state.keyboardRec ? 'STOP REC' : 'REC tastiera'; midiStatus.textContent = state.keyboardRec ? 'REC tastiera attivo: suona note o accordi MIDI' : 'REC tastiera fermato';
}

function previewKeyboardNoteOn(note, velocity = 100) {
  if (state.selectedTrack === 3 || state.activeKeyboardNotes.has(note)) return;
  send([0x90 | midiChannel(state.trackChannels[state.selectedTrack]), note, velocity]); state.activeKeyboardNotes.add(note);
  if (state.keyboardRec) { state.keyboardHeldInput.add(note); state.keyboardRecBuffer.add(note); state.keyboardRecVelocity = Math.max(state.keyboardRecVelocity, velocity); }
  if (state.synthView === 'keyboard') renderSynthKeyboard();
}

function previewKeyboardNoteOff(note) {
  send([0x80 | midiChannel(state.trackChannels[state.selectedTrack]), note, 0]); state.activeKeyboardNotes.delete(note); state.keyboardHeldInput.delete(note);
  if (state.keyboardRec && state.keyboardHeldInput.size === 0) commitKeyboardChord();
  if (state.synthView === 'keyboard') renderSynthKeyboard();
}

function isTextEditingTarget(target) { return ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target?.tagName); }

function commitKeyboardChord() {
  if (!state.keyboardRecBuffer.size || state.selectedTrack === 3) return;
  const notes = [...state.keyboardRecBuffer].sort((a, b) => a - b).slice(0, 4);
  state.synthSteps[state.selectedTrack][state.keyboardStep] = { notes, time: 0, flags: 0, vel: state.keyboardRecVelocity };
  saveCurrentScene(); writeDeviceStep(state.selectedTrack, state.keyboardStep); state.keyboardStep = (state.keyboardStep + 1) % stepCount; state.keyboardRecBuffer.clear(); state.keyboardRecVelocity = 100; renderGrid(); midiStatus.textContent = `REC tastiera · ${notes.map(noteName).join(' ')} registrato`;
}

function renderSceneBank() {
  sceneBank.replaceChildren();
  state.scenes.forEach((scene, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `scene-button${index === state.currentScene ? ' active' : ''}`;
    button.textContent = scene.name;
    button.setAttribute('aria-pressed', String(index === state.currentScene));
    button.addEventListener('click', () => switchScene(index));
    sceneBank.appendChild(button);
  });
  sceneNameInput.value = state.scenes[state.currentScene].name;
}

function switchScene(index) {
  if (!state.scenes[index] || index === state.currentScene) return;
  saveCurrentScene();
  state.currentScene = index;
  const data = normalizeTrackData(state.scenes[index]);
  state.synthSteps = data.synthSteps;
  state.drumSteps = data.drumSteps;
  syncLegacyPattern();
  state.macroValues = { ...blankMacros(), ...state.scenes[index].macroValues };
  renderSceneBank();
  renderTrackBank();
  renderMacros();
  renderGrid();
}

function renderSongChain() {
  songChain.replaceChildren();
  for (let slot = 0; slot < Math.max(songSlotCount, state.scenes.length); slot += 1) {
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Song slot ${slot + 1}`);
    for (let value = -1; value < state.scenes.length; value += 1) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value < 0 ? '—' : `${slot + 1}. ${state.scenes[value].name}`;
      option.selected = (state.song[slot] ?? -1) === value;
      select.appendChild(option);
    }
    select.addEventListener('change', () => {
      const next = [...state.song];
      if (Number(select.value) < 0) next[slot] = undefined;
      else next[slot] = Number(select.value);
      state.song = next;
    });
    songChain.appendChild(select);
  }
}

function advanceSong() {
  const sequence = state.song.filter(scene => Number.isInteger(scene) && scene >= 0);
  if (!sequence.length) return;
  state.songPosition = (state.songPosition + 1) % sequence.length;
  switchScene(sequence[state.songPosition]);
}

function renderGrid() {
  const synth = state.selectedTrack < 3;
  synthViewToolbar.hidden = !synth;
  keyboardEditor.hidden = !synth || state.synthView !== 'keyboard';
  const gridWrap = document.querySelector('.grid-wrap');
  if (synth && state.synthView === 'keyboard') { gridWrap.hidden = true; stepEditor.hidden = true; renderSynthKeyboard(); highlightStep(); return; }
  gridWrap.hidden = false; stepEditor.hidden = false;
  grid.replaceChildren();
  grid.className = `step-grid ${state.selectedTrack === 3 ? 'drum-step-grid' : 'synth-step-grid'}`;
  if (state.selectedTrack === 3) {
    const header = document.createElement('div');
    header.className = 'grid-header drum-header';
    header.appendChild(document.createElement('span'));
    for (let step = 0; step < stepCount; step += 1) {
      const number = document.createElement('span');
      number.textContent = String(step + 1).padStart(2, '0');
      header.appendChild(number);
    }
    grid.appendChild(header);
    drumLanes.forEach(([note, name], lane) => {
      const label = document.createElement('span');
      label.className = 'drum-lane-label';
      label.textContent = name;
      grid.appendChild(label);
      for (let step = 0; step < stepCount; step += 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `step drum-step${state.drumSteps[step][lane] ? ' active' : ''}`;
        button.dataset.step = step;
        button.setAttribute('aria-label', `${name}, step ${step + 1}`);
        button.setAttribute('aria-pressed', String(state.drumSteps[step][lane]));
        button.addEventListener('click', () => {
          state.drumSteps[step][lane] = !state.drumSteps[step][lane];
          saveCurrentScene(); renderGrid(); writeDeviceStep(3, step);
        });
        grid.appendChild(button);
      }
    });
  } else {
    const header = document.createElement('div');
    header.className = 'grid-header';
    header.appendChild(document.createElement('span'));
    for (let step = 0; step < stepCount; step += 1) {
      const number = document.createElement('span');
      number.textContent = String(step + 1).padStart(2, '0');
      header.appendChild(number);
    }
    grid.appendChild(header);
    const label = document.createElement('span');
    label.className = 'synth-lane-label';
    label.textContent = trackNames[state.selectedTrack];
    grid.appendChild(label);
    state.synthSteps[state.selectedTrack].forEach((stepData, step) => {
      const button = document.createElement('button');
      button.type = 'button';
      const on = stepData.time === 0 && stepData.notes.length > 0;
      button.className = `step synth-step${on ? ' active' : ''}${stepData.time === 1 ? ' tie' : ''}`;
      button.dataset.step = step;
      button.textContent = on ? stepData.notes.map(noteName).join(' ') : stepData.time === 1 ? '—' : 'REST';
      button.setAttribute('aria-label', `${trackNames[state.selectedTrack]}, step ${step + 1}, ${button.textContent}`);
      button.addEventListener('click', () => {
        const current = state.synthSteps[state.selectedTrack][step];
        if (current.notes.length) state.synthSteps[state.selectedTrack][step] = blankSynthStep();
        else state.synthSteps[state.selectedTrack][step] = { notes: [trackNotes[state.selectedTrack]], time: 0, flags: 0, vel: 100 };
        saveCurrentScene(); renderGrid(); renderStepEditor(); writeDeviceStep(state.selectedTrack, step);
      });
      grid.appendChild(button);
    });
  }
  highlightStep();
  renderStepEditor();
}

function highlightStep() {
  grid.querySelectorAll('.playing').forEach(element => element.classList.remove('playing'));
  grid.querySelectorAll(`[data-step="${state.step}"]`).forEach(element => element.classList.add('playing'));
  readout.textContent = `Step ${state.step + 1} / ${stepCount}`;
}

function send(message) {
  if (!state.output || state.output.state === 'disconnected') {
    if (state.playing) {
      state.playing = false;
      window.clearInterval(state.timer);
      window.clearInterval(state.clockTimer);
      state.timer = null;
      state.clockTimer = null;
    }
    return false;
  }
  try { state.output.send(message); return true; } catch (error) {
    state.playing = false;
    window.clearInterval(state.timer);
    window.clearInterval(state.clockTimer);
    state.timer = null;
    state.clockTimer = null;
    midiStatus.textContent = `MIDI interrotto: ${error.message}`;
    return false;
  }
}

function setRecordStatus(message) {
  recordStatus.textContent = message;
}

function noteOnMessage(data) {
  return (data[0] & 0xf0) === 0x90 && data[2] > 0;
}

function noteOffMessage(data) {
  return (data[0] & 0xf0) === 0x80 || ((data[0] & 0xf0) === 0x90 && data[2] === 0);
}

function handleMappedMidi(data, sourceInput) {
  if (state.midiMapping !== 'sloop' || sourceInput !== state.midiInput || (data[0] & 0xf0) !== 0xb0) return;
  const cc = data[1]; const value = data[2];
  const macro = sloopMidiMapping.macros.get(cc);
  if (macro) { sendMacro(macro, Math.round(value * 100 / 127)); renderMacros(); saveCurrentScene(); return; }
  if (cc === sloopMidiMapping.level) {
    const level = Math.round((value / 127) * 16383 - 8192);
    deviceLevel.value = level; deviceLevelValue.textContent = String(level); scheduleDeviceWrite('mix'); return;
  }
  if (sloopMidiMapping.tracks.has(cc) && value > 0) { selectTrack(sloopMidiMapping.tracks.get(cc)); return; }
  if (sloopMidiMapping.scenes.has(cc) && value > 0) { switchScene(sloopMidiMapping.scenes.get(cc)); }
}

function forwardMidiNote(data, sourceInput) {
  if (!state.midiThru || sourceInput !== state.midiInput || !state.output) return;
  const messageType = data[0] & 0xf0;
  if (messageType !== 0x80 && messageType !== 0x90) return;
  const note = Math.max(0, Math.min(127, data[1] + state.midiTranspose));
  const channel = midiChannel(state.trackChannels[state.selectedTrack]);
  state.output.send([messageType | channel, note, data[2] ?? 0]);
}

function handleIncomingMidi(event, sourceInput = null) {
  const data = [...event.data];
  if (sourceInput === state.sloop.input && state.sloop.link) state.sloop.link.receive(data);
  handleMappedMidi(data, sourceInput);
  forwardMidiNote(data, sourceInput);
  if (noteOnMessage(data)) { state.activeKeyboardNotes.add(data[1]); if (state.synthView === 'keyboard') renderSynthKeyboard(); }
  if (noteOffMessage(data)) { state.activeKeyboardNotes.delete(data[1]); state.keyboardHeldInput.delete(data[1]); if (state.keyboardRec && state.keyboardHeldInput.size === 0) commitKeyboardChord(); if (state.synthView === 'keyboard') renderSynthKeyboard(); }
  if (!noteOnMessage(data)) return;
  const note = data[1];
  const velocity = data[2];
  if (state.keyboardRec && state.selectedTrack < 3) {
    state.keyboardHeldInput.add(note); state.keyboardRecBuffer.add(note); state.keyboardRecVelocity = Math.max(state.keyboardRecVelocity, velocity);
    return;
  }
  if (!state.recording) return;
  if (state.recordMode === 'step') {
    if (state.recordTrack === 3) {
      const lane = drumLanes.findIndex(([drumNote]) => drumNote === note);
      state.drumSteps[state.recordStep][lane >= 0 ? lane : 0] = true;
    } else {
      state.synthSteps[state.recordTrack][state.recordStep] = { notes: [note], time: 0, flags: 0, vel: velocity };
    }
    state.recordStep = (state.recordStep + 1) % stepCount;
    saveCurrentScene();
    renderGrid();
    setRecordStatus(`Registrata nota ${note} · step ${state.recordStep || stepCount}`);
    return;
  }
  state.recordedEvents.push({ note, velocity, time: performance.now() });
  setRecordStatus(`${state.recordedEvents.length} note catturate`);
}

function bindMidiInputs() {
  state.inputs.forEach(input => { input.onmidimessage = event => handleIncomingMidi(event, input); });
}

function stopRecording() {
  if (!state.recording) return;
  state.recording = false;
  recordButton.classList.remove('recording');
  recordButton.setAttribute('aria-pressed', 'false');
  recordButton.textContent = 'REC';
  if (state.recordMode === 'live' && state.recordedEvents.length) {
    const stepDuration = 60000 / Number(bpmInput.value || 120) / 4;
    const firstTime = state.recordStartAt;
    state.recordedEvents.forEach(event => {
      const rawStep = Math.max(0, (event.time - firstTime) / stepDuration);
      const quantum = Number(state.quantize);
      const step = Math.round((quantum ? Math.round(rawStep / quantum) * quantum : rawStep)) % stepCount;
      if (state.recordTrack === 3) {
        const lane = drumLanes.findIndex(([drumNote]) => drumNote === event.note);
        state.drumSteps[step][lane >= 0 ? lane : 0] = true;
      } else {
        state.synthSteps[state.recordTrack][step] = { notes: [event.note], time: 0, flags: 0, vel: event.velocity };
      }
    });
    saveCurrentScene();
    renderGrid();
    saveCurrentScene();
    setRecordStatus(`${state.recordedEvents.length} note registrate e quantizzate`);
  } else if (state.recordMode === 'live') {
    setRecordStatus('Nessuna nota ricevuta durante la registrazione');
  } else {
    setRecordStatus('Step Rec completato');
  }
  state.recordedEvents = [];
}

function startRecording() {
  if (state.recording) {
    stopRecording();
    return;
  }
  if (!state.inputs.length) {
    setRecordStatus('Nessun ingresso MIDI: premi Connetti MIDI e collega una tastiera o FM-1.');
    return;
  }
  state.recordMode = recordModeSelect.value;
  state.recordTrack = Number(recordTrackSelect.value);
  state.quantize = Number(quantizeSelect.value);
  state.overdub = overdubInput.checked;
  if (!state.overdub) {
    if (state.recordTrack === 3) state.drumSteps = blankDrumSteps();
    else state.synthSteps[state.recordTrack] = blankSynthSteps();
  }
  state.recordedEvents = [];
  state.recordStartAt = performance.now();
  state.recordStep = state.step;
  state.recording = true;
  recordButton.classList.add('recording');
  recordButton.setAttribute('aria-pressed', 'true');
  recordButton.textContent = 'STOP REC';
  setRecordStatus(state.recordMode === 'step' ? 'In ascolto: suona le note per riempire gli step' : 'In ascolto: registrazione live in corso');
  bindMidiInputs();
}

function midiChannel(channel) {
  return Math.max(0, Math.min(15, Number(channel) - 1));
}

function renderChannelSelect(select, value) {
  select.replaceChildren();
  for (let channel = 1; channel <= 16; channel += 1) {
    const option = document.createElement('option');
    option.value = channel;
    option.textContent = channel;
    option.selected = channel === value;
    select.appendChild(option);
  }
}

function sendFXCC(cc, value) {
  state.fxValues[cc] = Number(value);
  send([0xb0 | midiChannel(state.fxChannel), cc, Math.max(0, Math.min(127, Number(value)))]);
}

function sendMacro(name, amount) {
  const macro = performanceMacros.find(([macroName]) => macroName === name);
  if (!macro) return;
  const normalized = Math.max(0, Math.min(1, Number(amount) / 100));
  state.macroValues[name] = Number(amount);
  macro[1].forEach(([cc, target]) => sendFXCC(cc, Math.round(target * normalized)));
}

function renderMacros() {
  fxGrid.replaceChildren();
  performanceMacros.forEach(([name]) => {
    const card = document.createElement('div');
    card.className = 'macro-card';
    const heading = document.createElement('h3');
    heading.textContent = name;
    const meta = document.createElement('div');
    meta.className = 'fx-meta';
    meta.innerHTML = `<span>performance macro</span><output>${state.macroValues[name]}</output>`;
    const control = document.createElement('input');
    control.type = 'range';
    control.min = 0;
    control.max = 100;
    control.value = state.macroValues[name];
    control.setAttribute('aria-label', `${name}, performance macro`);
    control.addEventListener('input', () => {
      meta.querySelector('output').textContent = control.value;
      sendMacro(name, control.value);
      saveCurrentScene();
    });
    card.append(heading, meta, control);
    fxGrid.appendChild(card);
  });
}

function connectionType(output) {
  const label = `${output.name || ''} ${output.manufacturer || ''}`.toLowerCase();
  if (/ble|bluetooth|wireless/.test(label)) return 'BLE';
  if (/usb|midi cable|interface|focusrite|roland|arturia|akai|m-audio/.test(label)) return 'USB/cavo';
  return 'MIDI';
}

function tick() {
  state.synthSteps.forEach((track, trackIndex) => {
    const step = track[state.step];
    if (!step || step.time !== 0 || !step.notes.length) return;
    step.notes.forEach(note => {
      const channel = midiChannel(state.trackChannels[trackIndex]);
      send([0x90 | channel, note, step.vel]);
      state.activeKeyboardNotes.add(note); if (state.synthView === 'keyboard' && state.selectedTrack === trackIndex) renderSynthKeyboard();
      window.setTimeout(() => { send([0x80 | channel, note, 0]); state.activeKeyboardNotes.delete(note); if (state.synthView === 'keyboard' && state.selectedTrack === trackIndex) renderSynthKeyboard(); }, 110);
    });
  });
  state.drumSteps[state.step].forEach((on, lane) => {
    if (!on) return;
    const note = drumLanes[lane][0];
    const channel = midiChannel(state.trackChannels[3]);
    send([0x90 | channel, note, 100]);
    window.setTimeout(() => send([0x80 | channel, note, 0]), 110);
  });
  highlightStep();
  state.step = (state.step + 1) % stepCount;
  if (state.step === 0) advanceSong();
}

function start() {
  if (state.livePlaying) stopLiveMidi('Live MIDI fermato · avvio Sloop sequence');
  if (state.playing) return;
  const sequence = state.song.filter(scene => Number.isInteger(scene) && scene >= 0);
  const currentPosition = sequence.indexOf(state.currentScene);
  state.songPosition = currentPosition >= 0 ? currentPosition : 0;
  state.playing = true;
  const interval = () => Math.max(50, 60000 / Number(bpmInput.value || 120) / 4);
  const clockInterval = () => Math.max(5, 60000 / Number(bpmInput.value || 120) / 24);
  send([0xfa]);
  tick();
  state.timer = window.setInterval(tick, interval());
  state.clockTimer = window.setInterval(() => send([0xf8]), clockInterval());
}

function stop() {
  state.playing = false;
  window.clearInterval(state.timer);
  window.clearInterval(state.clockTimer);
  state.timer = null;
  state.clockTimer = null;
  state.step = 0;
  highlightStep();
  send([0xfc]);
  state.trackChannels.forEach(channel => send([0xb0 | midiChannel(channel), 123, 0]));
}

function updateOutputs() {
  outputSelect.replaceChildren();
  state.outputs.forEach((output, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = `${output.name || `Porta MIDI ${index + 1}`} · ${connectionType(output)}`;
    outputSelect.appendChild(option);
  });
  state.output = state.outputs.find(output => SLOOP_PORT.test(output.name || '')) || state.outputs[0] || null;
  outputSelect.disabled = state.outputs.length === 0;
  liveMidiPlayButton.disabled = !state.liveMidi || !state.output;
  updateMidiInputOptions();
  setMidiStatusDot(!!state.output && state.output.state !== 'disconnected');
  if (state.output) {
    midiStatus.textContent = 'FM-1 rilevata · verifica Sloop in corso…';
  } else {
    midiStatus.textContent = 'FM-1 non connessa';
  }
}

function updateMidiInputOptions() {
  const previousId = state.midiInput?.id;
  midiInputSelect.replaceChildren();
  const candidates = state.inputs.filter(input => input.state !== 'disconnected' && input !== state.sloop.input);
  if (!candidates.length) {
    midiInputSelect.appendChild(new Option('Nessuna tastiera', ''));
    state.midiInput = null;
    midiInputSelect.disabled = true;
    midiThruInput.disabled = true;
    midiTransposeSelect.disabled = true;
    midiThruInput.checked = false;
    state.midiThru = false;
    return;
  }
  candidates.forEach(input => midiInputSelect.appendChild(new Option(input.name || 'Ingresso MIDI', input.id)));
  const selected = candidates.find(input => input.id === previousId) || candidates.find(input => !SLOOP_PORT.test(input.name || '')) || candidates[0];
  state.midiInput = selected;
  midiInputSelect.value = selected.id;
  midiInputSelect.disabled = false;
  midiThruInput.disabled = !state.output;
  midiTransposeSelect.disabled = !state.output;
}

function updateInputs() {
  state.inputs = [...state.midiAccess.inputs.values()];
  updateMidiInputOptions();
  bindMidiInputs();
}

function refreshMidiPorts() {
  if (!state.midiAccess) return;
  state.outputs = [...state.midiAccess.outputs.values()];
  updateInputs();
  updateOutputs();
  if (!state.outputs.length) midiStatus.textContent = 'FM-1 non connessa';
}

async function handleMidiStateChange() {
  const disconnectedOutput = state.output?.state === 'disconnected';
  if (disconnectedOutput) {
    state.playing = false;
    window.clearInterval(state.timer);
    window.clearInterval(state.clockTimer);
    state.timer = null;
    state.clockTimer = null;
  }
  refreshMidiPorts();
  if (state.output) { setupSloopLink(); await verifySloopDevice(); }
}

async function connectMidi() {
  if (!navigator.requestMIDIAccess) {
    midiStatus.textContent = 'Web MIDI non disponibile in questo browser';
    return;
  }
  try {
    state.midiAccess = await navigator.requestMIDIAccess({ sysex: true });
    updateMidiTooltip();
    state.midiAccess.onstatechange = handleMidiStateChange;
    refreshMidiPorts();
    setupSloopLink();
    await verifySloopDevice();
  } catch (error) {
    midiStatus.textContent = `Accesso MIDI negato: ${error.message}`;
    setMidiStatusDot(false);
    updateMidiTooltip();
  }
}

async function disconnectMidi() {
  stopLiveMidi('Live MIDI fermato · MIDI disconnesso');
  stop();
  stopRecording();
  if (state.output && state.output.state !== 'disconnected') {
    try { for (let channel = 0; channel < 16; channel += 1) state.output.send([0xb0 | channel, 123, 0]); } catch (error) { /* port already closed */ }
  }
  if (state.sloop.link) state.sloop.link.close();
  state.inputs.forEach(input => { input.onmidimessage = null; if (input.close) input.close().catch(() => {}); });
  if (state.midiAccess) state.midiAccess.onstatechange = null;
  state.sloop = { link: null, input: null, info: null, tracks: [], dumps: [], params: [], syncing: false };
  state.midiInput = null;
  state.midiThru = false;
  state.inputs = [];
  state.outputs = [];
  state.output = null;
  state.midiAccess = null;
  outputSelect.replaceChildren(new Option('Nessuna porta', ''));
  outputSelect.disabled = true;
  midiInputSelect.replaceChildren(new Option('Nessuna tastiera', ''));
  midiInputSelect.disabled = true;
  midiThruInput.checked = false;
  midiThruInput.disabled = true;
  midiTransposeSelect.disabled = true;
  setMidiStatusDot(false);
  midiStatus.textContent = 'MIDI disconnesso · nessuna porta aperta';
  updateMidiTooltip();
}

async function verifySloopDevice() {
  if (!state.output) { midiStatus.textContent = 'FM-1 non connessa · nessuna porta MIDI disponibile'; setMidiStatusDot(false); return false; }
  setMidiStatusDot(true);
  if (!state.sloop.link) { midiStatus.textContent = 'MIDI connesso · SysEx Sloop non disponibile'; return false; }
  try {
    state.sloop.info = parseInfo(await sloopRequest(SLOOP_CMD.INFO));
    setMidiStatusDot(true);
    midiStatus.textContent = `FM-1 connessa · Sloop ${state.sloop.info.version} · protocollo v${state.sloop.info.proto || 0}`;
    deviceState.textContent = 'FM-1 connessa';
    deviceVersion.textContent = `Sloop ${state.sloop.info.version} verificato via SysEx`;
    return true;
  } catch (error) {
    setMidiStatusDot(true);
    midiStatus.textContent = `Errore: FM-1 rilevata ma Sloop non risponde (${error.message})`;
    deviceState.textContent = 'Sloop non verificato';
    deviceVersion.textContent = 'Controlla Bluetooth, porta MIDI e autorizzazione SysEx';
    return false;
  }
}

function savePattern() {
  saveCurrentScene();
  localStorage.setItem(storageKey, JSON.stringify({ pattern: state.pattern, scenes: state.scenes, currentScene: state.currentScene, song: state.song, bpm: bpmInput.value, noteChannel: state.noteChannel, trackChannels: state.trackChannels, fxChannel: state.fxChannel, fxValues: state.fxValues, macroValues: state.macroValues }));
  midiStatus.textContent = 'Pattern salvato nel browser';
}

function loadPattern() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return;
    if (Array.isArray(saved.pattern) && saved.pattern.length === trackNames.length) state.pattern = saved.pattern;
    if (saved.bpm) bpmInput.value = saved.bpm;
    if (saved.noteChannel) state.noteChannel = Number(saved.noteChannel);
    if (Array.isArray(saved.trackChannels) && saved.trackChannels.length === 4) state.trackChannels = saved.trackChannels.map(channel => Math.max(1, Math.min(16, Number(channel) || 1)));
    if (saved.fxChannel) state.fxChannel = Number(saved.fxChannel);
    if (saved.fxValues) state.fxValues = { ...state.fxValues, ...saved.fxValues };
    if (saved.macroValues) state.macroValues = { ...state.macroValues, ...saved.macroValues };
    if (Array.isArray(saved.scenes) && saved.scenes.length >= 1 && saved.scenes.length <= arrangementSceneLimit) state.scenes = saved.scenes.map((scene, index) => ({ ...createScene(index), ...scene }));
    else {
      state.scenes[0].pattern = clonePattern(state.pattern);
      const legacy = legacyToSteps(state.pattern);
      state.scenes[0].synthSteps = legacy.synthSteps;
      state.scenes[0].drumSteps = legacy.drumSteps;
      state.scenes[0].macroValues = { ...state.macroValues };
    }
    if (Number.isInteger(saved.currentScene) && saved.currentScene >= 0 && saved.currentScene < state.scenes.length) state.currentScene = saved.currentScene;
    if (Array.isArray(saved.song)) state.song = saved.song;
    const data = normalizeTrackData(state.scenes[state.currentScene]);
    state.synthSteps = data.synthSteps;
    state.drumSteps = data.drumSteps;
    syncLegacyPattern();
    state.macroValues = { ...blankMacros(), ...state.scenes[state.currentScene].macroValues };
  } catch { /* Ignora dati locali corrotti e riparti da un pattern vuoto. */ }
}

function exportPattern() {
  saveCurrentScene();
  const blob = new Blob([JSON.stringify({ name: 'FM-1 groove', companion: 'FM-1 MIDI Station', firmware: 'Sloop', bpm: Number(bpmInput.value), noteChannel: state.noteChannel, trackChannels: state.trackChannels, fxChannel: state.fxChannel, fxValues: state.fxValues, macroValues: state.macroValues, pattern: state.pattern, synthSteps: state.synthSteps, drumSteps: state.drumSteps, scenes: state.scenes, song: state.song }, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'fm-1-midi-station-pattern.json';
  link.click();
  URL.revokeObjectURL(link.href);
}

function readVariableLength(bytes, cursor) {
  let value = 0;
  let byte;
  do {
    byte = bytes[cursor.index++];
    value = (value << 7) | (byte & 0x7f);
  } while (byte & 0x80);
  return value;
}

function parseMidiFile(buffer) {
  const bytes = new Uint8Array(buffer);
  const text = offset => String.fromCharCode(...bytes.slice(offset, offset + 4));
  if (text(0) !== 'MThd') throw new Error('File MIDI non valido');
  const headerLength = new DataView(buffer).getUint32(4);
  const tracks = new DataView(buffer).getUint16(10);
  const division = new DataView(buffer).getUint16(12);
  if (division & 0x8000) throw new Error('Divisione MIDI SMPTE non supportata');
  let offset = 8 + headerLength;
  const parsedTracks = [];
  let tempoBpm = 120;
  let tempoFound = false;
  for (let track = 0; track < tracks && offset + 8 <= bytes.length; track += 1) {
    if (text(offset) !== 'MTrk') break;
    const length = new DataView(buffer).getUint32(offset + 4);
    const end = offset + 8 + length;
    offset += 8;
    let tick = 0;
    let runningStatus = 0;
    let trackEnd = 0;
    const active = new Map();
    const notes = [];
    const cursor = { index: offset };
    while (cursor.index < end) {
      tick += readVariableLength(bytes, cursor);
      trackEnd = Math.max(trackEnd, tick);
      let status = bytes[cursor.index++];
      if (status < 0x80) { cursor.index -= 1; status = runningStatus; } else if (status < 0xf0) runningStatus = status;
      if (status === 0xff) {
        const metaType = bytes[cursor.index++];
        const metaLength = readVariableLength(bytes, cursor);
        if (metaType === 0x51 && metaLength >= 3 && !tempoFound) {
          const micros = (bytes[cursor.index] << 16) | (bytes[cursor.index + 1] << 8) | bytes[cursor.index + 2];
          if (micros > 0) { tempoBpm = Math.round(60000000 / micros); tempoFound = true; }
        }
        cursor.index += metaLength;
      } else if (status === 0xf0 || status === 0xf7) {
        cursor.index += readVariableLength(bytes, cursor);
      } else if ((status & 0xf0) === 0x90 || (status & 0xf0) === 0x80) {
        const note = bytes[cursor.index++];
        const velocity = bytes[cursor.index++];
        const channel = status & 0x0f;
        const key = `${channel}:${note}`;
        if ((status & 0xf0) === 0x90 && velocity > 0) active.set(key, { track, channel, note, start: tick, velocity });
        else if (active.has(key)) { const event = active.get(key); notes.push({ ...event, end: Math.max(tick, event.start + 1) }); active.delete(key); }
      } else if ((status & 0xe0) === 0xc0) cursor.index += 1;
      else cursor.index += 2;
    }
    active.forEach(event => notes.push({ ...event, end: Math.max(trackEnd, event.start + 1) }));
    parsedTracks.push({ track, notes, end: trackEnd });
    offset = end;
  }
  const allNotes = parsedTracks.flatMap(item => item.notes);
  if (!allNotes.length) throw new Error('Nessuna nota trovata nel file MIDI');
  const drumNotes = allNotes.filter(note => note.channel === 9);
  const melodicTracks = parsedTracks.filter(item => item.notes.some(note => note.channel !== 9)).sort((a, b) => b.notes.length - a.notes.length).slice(0, 3);
  const liveTrackMap = new Map(melodicTracks.map((item, index) => [item.track, index < 3 ? index + 1 : 3]));
  const minTick = Math.min(...allNotes.map(note => note.start));
  const maxTick = Math.max(...allNotes.map(note => note.end), minTick + division * 16);
  const barTicks = Math.max(1, division * 4);
  const stepTicks = Math.max(1, division / 4);
  const totalSceneCount = Math.max(1, Math.ceil((maxTick - minTick + 1) / barTicks));
  const sceneCount = Math.min(arrangementSceneLimit, totalSceneCount);
  const makeSynth = () => Array.from({ length: stepCount }, () => ({ notes: [], time: 2, flags: 0, vel: 0 }));
  const scenes = Array.from({ length: sceneCount }, (_, sceneIndex) => {
    const scene = createScene(sceneIndex); scene.name = `PATTERN ${String(sceneIndex + 1).padStart(2, '0')}`; scene.synthSteps = Array.from({ length: 3 }, makeSynth);
    const stepFor = tick => Math.max(0, Math.min(stepCount - 1, Math.round(((tick - (minTick + sceneIndex * barTicks)) / stepTicks))));
    melodicTracks.forEach((source, synthIndex) => source.notes.forEach(note => {
      const relative = note.start - minTick - sceneIndex * barTicks;
      if (relative < 0 || relative >= barTicks) return;
      const step = scene.synthSteps[synthIndex][stepFor(note.start)];
      if (step.time === 2) step.time = 0;
      if (!step.notes.includes(note.note) && step.notes.length < 4) step.notes.push(note.note);
      step.vel = Math.max(step.vel, note.velocity);
    }));
    scene.drumSteps = Array.from({ length: stepCount }, () => Array(drumLanes.length).fill(false));
    drumNotes.forEach(note => { const relative = note.start - minTick - sceneIndex * barTicks; if (relative < 0 || relative >= barTicks) return; const lane = drumLanes.findIndex(([midiNote]) => midiNote === note.note); if (lane >= 0) scene.drumSteps[stepFor(note.start)][lane] = true; });
    scene.pattern = [...scene.synthSteps.map(track => track.map(step => step.time === 0 && step.notes.length > 0)), scene.drumSteps.map(step => step.some(Boolean))];
    return scene;
  });
  const liveEvents = allNotes.flatMap(note => [
    { tick: note.start - minTick, type: 'on', note: note.note, velocity: note.velocity, channel: note.channel, track: note.track },
    { tick: note.end - minTick, type: 'off', note: note.note, velocity: 0, channel: note.channel, track: note.track },
  ]).sort((a, b) => a.tick - b.tick || (a.type === 'off' ? -1 : 1));
  return { scenes, synthSteps: scenes[0].synthSteps, drumSteps: scenes[0].drumSteps, liveMidi: { events: liveEvents, division, tempoBpm, durationTicks: maxTick - minTick, trackMap: [...liveTrackMap.entries()] }, summary: `${melodicTracks.length} parti synth · ${drumNotes.length ? 'drums CH10' : 'nessun drum CH10'} · ${sceneCount} scene${totalSceneCount > sceneCount ? ` (limite ${arrangementSceneLimit})` : ''}` };
}

function liveTargetChannel(event, profile) {
  if (profile === 'h1' || profile === 'amb1') return 1;
  if (profile === 'generic') return event.channel === 9 ? 10 : event.channel + 1;
  if (event.channel === 9) return 10;
  const mapped = new Map(state.liveMidi?.trackMap || []).get(event.track);
  return mapped || 3;
}

function stopLiveMidi(message = 'Live MIDI fermato') {
  window.clearTimeout(state.liveTimer);
  state.liveTimer = null;
  state.livePlaying = false;
  state.liveEventIndex = 0;
  liveMidiPlayButton.disabled = !state.liveMidi;
  liveMidiStopButton.disabled = true;
  if (state.output) {
    send([0xfc]);
    for (let channel = 0; channel < 16; channel += 1) send([0xb0 | channel, 123, 0]);
  }
  liveMidiStatus.textContent = message;
}

function liveMidiTick() {
  if (!state.livePlaying || !state.liveMidi) return;
  const elapsed = performance.now() - state.liveStartAt;
  const events = state.liveMidi.events;
  const msPerTick = 60000 / (state.liveMidi.tempoBpm * state.liveMidi.division);
  while (state.liveEventIndex < events.length && events[state.liveEventIndex].tick * msPerTick <= elapsed) {
    const event = events[state.liveEventIndex++];
    const channel = midiChannel(liveTargetChannel(event, liveMidiProfile.value));
    const note = Math.max(0, Math.min(127, event.note + state.midiTranspose));
    send([(event.type === 'on' ? 0x90 : 0x80) | channel, note, event.type === 'on' ? event.velocity : 0]);
  }
  const durationMs = Math.max(1, state.liveMidi.durationTicks * msPerTick);
  liveMidiStatus.textContent = `Live MIDI · ${Math.min(100, Math.round((elapsed / durationMs) * 100))}% · ${liveMidiProfile.options[liveMidiProfile.selectedIndex].text}`;
  if (state.liveEventIndex >= events.length) { stopLiveMidi('Live MIDI completato'); return; }
  state.liveTimer = window.setTimeout(liveMidiTick, 5);
}

function playLiveMidi() {
  if (!state.liveMidi) { liveMidiStatus.textContent = 'Importa prima un file MIDI'; return; }
  if (!state.output) { liveMidiStatus.textContent = 'Seleziona prima l’uscita MIDI della FM-1'; return; }
  stop();
  stopRecording();
  stopLiveMidi('');
  state.livePlaying = true;
  state.liveEventIndex = 0;
  state.liveStartAt = performance.now();
  liveMidiPlayButton.disabled = true;
  liveMidiStopButton.disabled = false;
  send([0xfa]);
  liveMidiTick();
}

async function importMidiFile(file) {
  try {
    const data = parseMidiFile(await file.arrayBuffer());
    state.scenes = data.scenes;
    state.currentScene = 0;
    state.song = data.scenes.map((_, index) => index);
    state.songPosition = 0;
    state.synthSteps = data.synthSteps;
    state.drumSteps = data.drumSteps;
    state.liveMidi = data.liveMidi;
    const durationSeconds = Math.round((data.liveMidi.durationTicks / data.liveMidi.division / data.liveMidi.tempoBpm) * 60);
    liveMidiFileLabel.textContent = `${file.name} · ${durationSeconds}s · BPM ${data.liveMidi.tempoBpm}`;
    liveMidiPlayButton.disabled = !state.output;
    liveMidiStopButton.disabled = true;
    liveMidiStatus.textContent = 'File pronto: seleziona il profilo firmware e premi Play MIDI live.';
    syncLegacyPattern();
    sceneNameInput.value = state.scenes[0].name;
    saveCurrentScene();
    renderSceneBank(); renderSongChain();
    renderGrid();
    midiStatus.textContent = `Importato: ${file.name} · ${data.summary}`;
  } catch (error) {
    midiStatus.textContent = error.message;
  }
}

document.getElementById('connect-midi').addEventListener('click', () => { if (state.midiAccess) disconnectMidi(); else connectMidi(); });
window.addEventListener('beforeunload', () => { if (state.output && state.output.state !== 'disconnected') { try { state.output.send([0xfc]); for (let channel = 0; channel < 16; channel += 1) state.output.send([0xb0 | channel, 123, 0]); } catch (error) { /* port already closed */ } } });
document.getElementById('play').addEventListener('click', start);
document.getElementById('stop').addEventListener('click', () => { stop(); stopRecording(); stopLiveMidi(); });
document.getElementById('clear').addEventListener('click', () => { stop(); state.synthSteps = Array.from({ length: 3 }, blankSynthSteps); state.drumSteps = blankDrumSteps(); saveCurrentScene(); renderGrid(); });
document.getElementById('save').addEventListener('click', savePattern);
document.getElementById('export').addEventListener('click', exportPattern);
document.getElementById('import-midi').addEventListener('click', () => document.getElementById('midi-file').click());
document.getElementById('midi-file').addEventListener('change', event => { if (event.target.files[0]) importMidiFile(event.target.files[0]); });
liveMidiImportButton.addEventListener('click', () => document.getElementById('midi-file').click());
liveMidiPlayButton.addEventListener('click', playLiveMidi);
liveMidiStopButton.addEventListener('click', () => stopLiveMidi());
outputSelect.addEventListener('change', () => { state.output = state.outputs[Number(outputSelect.value)] || null; setupSloopLink(); liveMidiPlayButton.disabled = !state.liveMidi || !state.output; });
midiInputSelect.addEventListener('change', () => {
  state.midiInput = state.inputs.find(input => input.id === midiInputSelect.value) || null;
  midiStatus.textContent = state.midiInput ? `Ingresso MIDI: ${state.midiInput.name || 'tastiera'}` : 'Nessuna tastiera selezionata';
});
midiThruInput.addEventListener('change', () => {
  state.midiThru = midiThruInput.checked;
  midiStatus.textContent = state.midiThru ? `MIDI THRU attivo · ${state.midiInput?.name || 'ingresso MIDI'} → FM-1` : 'MIDI THRU disattivato';
});
midiTransposeSelect.addEventListener('change', () => { state.midiTranspose = Number(midiTransposeSelect.value); });
midiMapProfile.addEventListener('change', () => {
  state.midiMapping = midiMapProfile.value;
  renderWorkspaceMapping(state.midiMapping);
  midiStatus.textContent = state.midiMapping === 'sloop' ? 'Mappatura Sloop · controlli MiniLab 3 attivi' : 'Mappatura firmware selezionata';
});
document.getElementById('sync-device').addEventListener('click', syncDevice);
document.getElementById('synth-grid-view').addEventListener('click', () => setSynthView('grid'));
document.getElementById('synth-keyboard-view').addEventListener('click', () => setSynthView('keyboard'));
keyboardRecButton.addEventListener('click', toggleKeyboardRec);
document.getElementById('keyboard-oct-down').addEventListener('click', () => { state.keyboardOctave = Math.max(1, state.keyboardOctave - 1); renderSynthKeyboard(); });
document.getElementById('keyboard-oct-up').addEventListener('click', () => { state.keyboardOctave = Math.min(7, state.keyboardOctave + 1); renderSynthKeyboard(); });
const heldComputerKeys = new Map();
document.addEventListener('keydown', event => {
  if (state.synthView !== 'keyboard' || state.selectedTrack === 3 || isTextEditingTarget(event.target)) return;
  const key = event.key.toLowerCase(); const index = keyboardComputerKeys.indexOf(key); if (index < 0 || event.repeat || heldComputerKeys.has(key)) return;
  const note = pianoNotes()[index]; if (note == null) return; event.preventDefault(); heldComputerKeys.set(key, note); previewKeyboardNoteOn(note, 100);
});
document.addEventListener('keyup', event => {
  const key = event.key.toLowerCase(); const note = heldComputerKeys.get(key); if (note == null) return; event.preventDefault(); heldComputerKeys.delete(key); previewKeyboardNoteOff(note);
});
deviceLevel.addEventListener('input', () => { deviceLevelValue.textContent = deviceLevel.value; scheduleDeviceWrite('mix'); });
deviceMute.addEventListener('change', () => scheduleDeviceWrite('mix'));
devicePreset.addEventListener('change', () => scheduleDeviceWrite('preset'));
bpmInput.addEventListener('change', () => { if (state.playing) { stop(); start(); } });
noteChannelSelect.addEventListener('change', () => { state.noteChannel = Number(noteChannelSelect.value); });
fxChannelSelect.addEventListener('change', () => { state.fxChannel = Number(fxChannelSelect.value); });
document.getElementById('panic').addEventListener('click', () => {
  for (let channel = 0; channel < 16; channel += 1) send([0xb0 | channel, 123, 0]);
  midiStatus.textContent = state.output ? 'Sloop: All Notes Off inviato' : 'Nessuna porta MIDI selezionata';
});
document.querySelectorAll('.panel-toggle').forEach(button => {
  button.addEventListener('click', () => {
    const panel = document.getElementById(button.dataset.panel);
    const collapsed = panel.classList.toggle('collapsed');
    button.textContent = collapsed ? 'Mostra' : 'Nascondi';
    button.setAttribute('aria-expanded', String(!collapsed));
  });
});
recordButton.addEventListener('click', startRecording);
recordModeSelect.addEventListener('change', () => { state.recordMode = recordModeSelect.value; });
recordTrackSelect.addEventListener('change', () => { state.recordTrack = Number(recordTrackSelect.value); });
quantizeSelect.addEventListener('change', () => { state.quantize = Number(quantizeSelect.value); });
overdubInput.addEventListener('change', () => { state.overdub = overdubInput.checked; });
sceneNameInput.addEventListener('change', () => { saveCurrentScene(); renderSceneBank(); renderSongChain(); });

loadPattern();
renderChannelSelect(noteChannelSelect, state.noteChannel);
renderChannelSelect(fxChannelSelect, state.fxChannel);
renderSceneBank();
renderSongChain();
renderTrackBank();
renderMacros();
renderGrid();
renderDeviceState();
