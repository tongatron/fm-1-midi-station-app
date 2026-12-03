const trackNames = ['KICK', 'SNARE', 'HAT', 'BASS'];
const trackNotes = [36, 38, 42, 48];
const stepCount = 16;
const storageKey = 'fm1-midi-station-web-pattern-v1';
const sloopFx = [
  ['Filter', 0, true, 1], ['Filter type', 1, false, 2], ['Cutoff', 2, false, 107], ['Filter Q', 3, false, 10],
  ['Reverb', 4, true, 1], ['Reverb type', 5, false, 2], ['Reverb decay', 6, false, 100], ['Reverb mix', 7, false, 100],
  ['Delay', 8, true, 1], ['Delay decay', 9, false, 100], ['Delay rate', 10, false, 100], ['Delay mix', 11, false, 100],
  ['Distortion', 12, true, 1], ['Dist gain', 13, false, 100], ['Dist tone', 14, false, 100], ['Dist level', 15, false, 100],
  ['Chorus', 16, true, 1], ['Chorus freq', 17, false, 100], ['Chorus depth', 18, false, 100], ['Chorus mix', 19, false, 100],
  ['Phaser', 20, true, 1], ['Phaser freq', 21, false, 100], ['Phaser depth', 22, false, 100], ['Phaser mix', 23, false, 100],
];

const state = {
  pattern: trackNames.map(() => Array(stepCount).fill(false)),
  midiAccess: null,
  outputs: [],
  inputs: [],
  output: null,
  playing: false,
  step: 0,
  timer: null,
  clockTimer: null,
  noteChannel: 1,
  fxChannel: 1,
  fxValues: Object.fromEntries(sloopFx.map(([, cc]) => [cc, 0])),
  recording: false,
  recordMode: 'step',
  recordTrack: 0,
  quantize: 1,
  overdub: true,
  recordStartAt: 0,
  recordStep: 0,
  recordedEvents: [],
};

const grid = document.getElementById('step-grid');
const outputSelect = document.getElementById('output');
const bpmInput = document.getElementById('bpm');
const readout = document.getElementById('step-readout');
const midiStatus = document.getElementById('midi-status');
const statusDot = document.getElementById('status-dot');
const noteChannelSelect = document.getElementById('note-channel');
const fxChannelSelect = document.getElementById('fx-channel');
const fxGrid = document.getElementById('fx-grid');
const recordButton = document.getElementById('record');
const recordModeSelect = document.getElementById('record-mode');
const recordTrackSelect = document.getElementById('record-track');
const quantizeSelect = document.getElementById('quantize');
const overdubInput = document.getElementById('overdub');
const recordStatus = document.getElementById('record-status');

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

function setRecordStatus(message) {
  recordStatus.textContent = message;
}

function noteOnMessage(data) {
  return (data[0] & 0xf0) === 0x90 && data[2] > 0;
}

function handleIncomingMidi(event) {
  const data = [...event.data];
  if (!noteOnMessage(data) || !state.recording) return;
  const note = data[1];
  const velocity = data[2];
  if (state.recordMode === 'step') {
    state.pattern[state.recordTrack][state.recordStep] = true;
    state.recordStep = (state.recordStep + 1) % stepCount;
    renderGrid();
    setRecordStatus(`Registrata nota ${note} · step ${state.recordStep || stepCount}`);
    return;
  }
  state.recordedEvents.push({ note, velocity, time: performance.now() });
  setRecordStatus(`${state.recordedEvents.length} note catturate`);
}

function bindMidiInputs() {
  state.inputs.forEach(input => { input.onmidimessage = handleIncomingMidi; });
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
      state.pattern[state.recordTrack][step] = true;
    });
    renderGrid();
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
  if (!state.overdub) state.pattern[state.recordTrack] = Array(stepCount).fill(false);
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

function renderFX() {
  fxGrid.replaceChildren();
  sloopFx.forEach(([name, cc, isSwitch, maximum]) => {
    const card = document.createElement('div');
    card.className = 'fx-card';
    const heading = document.createElement('h3');
    heading.textContent = name;
    const meta = document.createElement('div');
    meta.className = 'fx-meta';
    meta.innerHTML = `<span>CC ${cc}</span><output>${state.fxValues[cc]}</output>`;
    const control = document.createElement('input');
    control.type = isSwitch ? 'checkbox' : 'range';
    control.max = maximum;
    control.value = state.fxValues[cc];
    control.checked = isSwitch && state.fxValues[cc] > 0;
    control.setAttribute('aria-label', `${name}, CC ${cc}`);
    if (!isSwitch) {
      control.min = 0;
      control.step = 1;
    }
    control.addEventListener('input', () => {
      const value = isSwitch ? (control.checked ? 1 : 0) : Number(control.value);
      state.fxValues[cc] = value;
      meta.querySelector('output').textContent = value;
      sendFXCC(cc, value);
    });
    if (isSwitch) {
      const toggle = document.createElement('label');
      toggle.className = 'fx-toggle';
      toggle.append(meta, control);
      card.append(heading, toggle);
    } else {
      card.append(heading, meta, control);
    }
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
  state.pattern.forEach((track, index) => {
    if (!track[state.step]) return;
    const note = trackNotes[index];
    send([0x90 | midiChannel(state.noteChannel), note, 100]);
    window.setTimeout(() => send([0x80 | midiChannel(state.noteChannel), note, 0]), 110);
  });
  highlightStep();
  state.step = (state.step + 1) % stepCount;
}

function start() {
  if (state.playing) return;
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
  trackNotes.forEach(note => send([0x80 | midiChannel(state.noteChannel), note, 0]));
  send([0xb0 | midiChannel(state.noteChannel), 123, 0]);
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
    midiStatus.textContent = `Sloop: ${state.output.name || 'Porta MIDI'} · ${connectionType(state.output)}`;
    statusDot.classList.add('connected');
  } else {
    statusDot.classList.remove('connected');
  }
}

function updateInputs() {
  state.inputs = [...state.midiAccess.inputs.values()];
  bindMidiInputs();
}

function refreshMidiPorts() {
  if (!state.midiAccess) return;
  state.outputs = [...state.midiAccess.outputs.values()];
  updateInputs();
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
  localStorage.setItem(storageKey, JSON.stringify({ pattern: state.pattern, bpm: bpmInput.value, noteChannel: state.noteChannel, fxChannel: state.fxChannel, fxValues: state.fxValues }));
  midiStatus.textContent = 'Pattern salvato nel browser';
}

function loadPattern() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved) return;
    if (Array.isArray(saved.pattern) && saved.pattern.length === trackNames.length) state.pattern = saved.pattern;
    if (saved.bpm) bpmInput.value = saved.bpm;
    if (saved.noteChannel) state.noteChannel = Number(saved.noteChannel);
    if (saved.fxChannel) state.fxChannel = Number(saved.fxChannel);
    if (saved.fxValues) state.fxValues = { ...state.fxValues, ...saved.fxValues };
  } catch { /* Ignora dati locali corrotti e riparti da un pattern vuoto. */ }
}

function exportPattern() {
  const blob = new Blob([JSON.stringify({ name: 'FM-1 groove', firmware: 'Sloop', bpm: Number(bpmInput.value), noteChannel: state.noteChannel, fxChannel: state.fxChannel, fxValues: state.fxValues, pattern: state.pattern }, null, 2)], { type: 'application/json' });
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
document.getElementById('stop').addEventListener('click', () => { stop(); stopRecording(); });
document.getElementById('clear').addEventListener('click', () => { stop(); state.pattern = trackNames.map(() => Array(stepCount).fill(false)); renderGrid(); });
document.getElementById('save').addEventListener('click', savePattern);
document.getElementById('export').addEventListener('click', exportPattern);
document.getElementById('import-midi').addEventListener('click', () => document.getElementById('midi-file').click());
document.getElementById('midi-file').addEventListener('change', event => { if (event.target.files[0]) importMidiFile(event.target.files[0]); });
outputSelect.addEventListener('change', () => { state.output = state.outputs[Number(outputSelect.value)] || null; });
bpmInput.addEventListener('change', () => { if (state.playing) { stop(); start(); } });
noteChannelSelect.addEventListener('change', () => { state.noteChannel = Number(noteChannelSelect.value); });
fxChannelSelect.addEventListener('change', () => { state.fxChannel = Number(fxChannelSelect.value); });
document.getElementById('panic').addEventListener('click', () => {
  for (let channel = 0; channel < 16; channel += 1) send([0xb0 | channel, 123, 0]);
  midiStatus.textContent = state.output ? 'Sloop: All Notes Off inviato' : 'Nessuna porta MIDI selezionata';
});
recordButton.addEventListener('click', startRecording);
recordModeSelect.addEventListener('change', () => { state.recordMode = recordModeSelect.value; });
recordTrackSelect.addEventListener('change', () => { state.recordTrack = Number(recordTrackSelect.value); });
quantizeSelect.addEventListener('change', () => { state.quantize = Number(quantizeSelect.value); });
overdubInput.addEventListener('change', () => { state.overdub = overdubInput.checked; });

loadPattern();
renderChannelSelect(noteChannelSelect, state.noteChannel);
renderChannelSelect(fxChannelSelect, state.fxChannel);
renderFX();
renderGrid();
