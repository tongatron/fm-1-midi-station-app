const trackNames = ['KICK', 'SNARE', 'HAT', 'BASS'];
const trackNotes = [36, 38, 42, 48];
const stepCount = 16;
const storageKey = 'fm1-midi-station-web-pattern-v1';

const state = {
  pattern: trackNames.map(() => Array(stepCount).fill(false)),
  midiAccess: null,
  outputs: [],
  output: null,
  playing: false,
  step: 0,
  timer: null,
};

const grid = document.getElementById('step-grid');
const outputSelect = document.getElementById('output');
const bpmInput = document.getElementById('bpm');
const readout = document.getElementById('step-readout');
const midiStatus = document.getElementById('midi-status');
const statusDot = document.getElementById('status-dot');

function renderGrid() {
  grid.replaceChildren();
  for (let step = 0; step < stepCount; step += 1) {
    const number = document.createElement('span');
    number.className = 'step-number';
    number.textContent = String(step + 1).padStart(2, '0');
    grid.appendChild(number);
  }
  trackNames.forEach((name, track) => {
    for (let step = 0; step < stepCount; step += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'step' + (state.pattern[track][step] ? ' active' : '');
      button.dataset.track = track;
      button.dataset.step = step;
      button.setAttribute('aria-label', `${name}, step ${step + 1}`);
      button.setAttribute('aria-pressed', String(state.pattern[track][step]));
      button.addEventListener('click', () => {
        state.pattern[track][step] = !state.pattern[track][step];
        renderGrid();
      });
      grid.appendChild(button);
    }
  });
  highlightStep();
}

function highlightStep() {
  grid.querySelectorAll('.playing').forEach(element => element.classList.remove('playing'));
  grid.querySelectorAll(`[data-step="${state.step}"]`).forEach(element => element.classList.add('playing'));
  readout.textContent = `Step ${state.step + 1} / ${stepCount}`;
}

function send(message) {
  if (state.output) state.output.send(message);
}

function connectionType(output) {
  const label = `${output.name || ''} ${output.manufacturer || ''}`.toLowerCase();
  if (/ble|bluetooth|wireless/.test(label)) return 'BLE';
  if (/usb|midi cable|interface|focusrite|roland|arturia|akai|m-audio/.test(label)) return 'USB/cavo';
  return 'MIDI';
}

function tick() {
  state.pattern.forEach((track, index) => {
    if (!track[state.step]) return;
    const note = trackNotes[index];
    send([0x90, note, 100]);
    window.setTimeout(() => send([0x80, note, 0]), 110);
  });
  highlightStep();
  state.step = (state.step + 1) % stepCount;
}

function start() {
  if (state.playing) return;
  state.playing = true;
  const interval = () => Math.max(50, 60000 / Number(bpmInput.value || 120) / 4);
  tick();
  state.timer = window.setInterval(tick, interval());
}

function stop() {
  state.playing = false;
  window.clearInterval(state.timer);
  state.timer = null;
  state.step = 0;
  highlightStep();
  trackNotes.forEach(note => send([0x80, note, 0]));
}

function updateOutputs() {
  outputSelect.replaceChildren();
  state.outputs.forEach((output, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = `${output.name || `Porta MIDI ${index + 1}`} · ${connectionType(output)}`;
    outputSelect.appendChild(option);
  });
  state.output = state.outputs[0] || null;
  outputSelect.disabled = state.outputs.length === 0;
  if (state.output) {
    midiStatus.textContent = `${state.output.name || 'Porta MIDI'} collegata · ${connectionType(state.output)}`;
    statusDot.classList.add('connected');
  } else {
    statusDot.classList.remove('connected');
  }
}

function refreshMidiPorts() {
  if (!state.midiAccess) return;
  state.outputs = [...state.midiAccess.outputs.values()];
  updateOutputs();
  if (!state.outputs.length) midiStatus.textContent = 'Collega FM-1 via USB/cavo o BLE';
}

async function connectMidi() {
  if (!navigator.requestMIDIAccess) {
    midiStatus.textContent = 'Web MIDI non disponibile in questo browser';
    return;
  }
  try {
    state.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    state.midiAccess.onstatechange = refreshMidiPorts;
    refreshMidiPorts();
  } catch (error) {
    midiStatus.textContent = `Accesso MIDI negato: ${error.message}`;
  }
}

function savePattern() {
  localStorage.setItem(storageKey, JSON.stringify({ pattern: state.pattern, bpm: bpmInput.value }));
  midiStatus.textContent = 'Pattern salvato nel browser';
}

function loadPattern() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return;
    if (Array.isArray(saved.pattern) && saved.pattern.length === trackNames.length) state.pattern = saved.pattern;
    if (saved.bpm) bpmInput.value = saved.bpm;
  } catch { /* Ignora dati locali corrotti e riparti da un pattern vuoto. */ }
}

function exportPattern() {
  const blob = new Blob([JSON.stringify({ name: 'FM-1 groove', bpm: Number(bpmInput.value), pattern: state.pattern }, null, 2)], { type: 'application/json' });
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
  const notes = [];
  for (let track = 0; track < tracks && offset + 8 <= bytes.length; track += 1) {
    if (text(offset) !== 'MTrk') break;
    const length = new DataView(buffer).getUint32(offset + 4);
    const end = offset + 8 + length;
    offset += 8;
    let tick = 0;
    let runningStatus = 0;
    const cursor = { index: offset };
    while (cursor.index < end) {
      tick += readVariableLength(bytes, cursor);
      let status = bytes[cursor.index++];
      if (status < 0x80) { cursor.index -= 1; status = runningStatus; } else if (status < 0xf0) runningStatus = status;
      if (status === 0xff) {
        cursor.index += 1;
        const metaLength = readVariableLength(bytes, cursor);
        cursor.index += metaLength;
      } else if (status === 0xf0 || status === 0xf7) {
        cursor.index += readVariableLength(bytes, cursor);
      } else if ((status & 0xf0) === 0x90 || (status & 0xf0) === 0x80) {
        const note = bytes[cursor.index++];
        const velocity = bytes[cursor.index++];
        if ((status & 0xf0) === 0x90 && velocity > 0) notes.push({ track, tick, note });
      } else if ((status & 0xe0) === 0xc0) cursor.index += 1;
      else cursor.index += 2;
    }
    offset = end;
  }
  if (!notes.length) throw new Error('Nessuna nota trovata nel file MIDI');
  const maxTick = Math.max(...notes.map(note => note.tick), division * 16);
  const imported = trackNames.map(() => Array(stepCount).fill(false));
  notes.forEach((note, index) => {
    const track = index % trackNames.length;
    const step = Math.min(stepCount - 1, Math.round((note.tick / maxTick) * (stepCount - 1)));
    imported[track][step] = true;
  });
  return imported;
}

async function importMidiFile(file) {
  try {
    state.pattern = parseMidiFile(await file.arrayBuffer());
    renderGrid();
    midiStatus.textContent = `Importato: ${file.name}`;
  } catch (error) {
    midiStatus.textContent = error.message;
  }
}

document.getElementById('connect-midi').addEventListener('click', connectMidi);
document.getElementById('play').addEventListener('click', start);
document.getElementById('stop').addEventListener('click', stop);
document.getElementById('clear').addEventListener('click', () => { stop(); state.pattern = trackNames.map(() => Array(stepCount).fill(false)); renderGrid(); });
document.getElementById('save').addEventListener('click', savePattern);
document.getElementById('export').addEventListener('click', exportPattern);
document.getElementById('import-midi').addEventListener('click', () => document.getElementById('midi-file').click());
document.getElementById('midi-file').addEventListener('change', event => { if (event.target.files[0]) importMidiFile(event.target.files[0]); });
outputSelect.addEventListener('change', () => { state.output = state.outputs[Number(outputSelect.value)] || null; });
bpmInput.addEventListener('change', () => { if (state.playing) { stop(); start(); } });

loadPattern();
renderGrid();
