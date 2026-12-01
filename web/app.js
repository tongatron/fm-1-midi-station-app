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
    option.textContent = output.name || `Porta MIDI ${index + 1}`;
    outputSelect.appendChild(option);
  });
  state.output = state.outputs[0] || null;
  outputSelect.disabled = state.outputs.length === 0;
  if (state.output) {
    midiStatus.textContent = `${state.output.name || 'Porta MIDI'} collegata`;
    statusDot.classList.add('connected');
  }
}

async function connectMidi() {
  if (!navigator.requestMIDIAccess) {
    midiStatus.textContent = 'Web MIDI non disponibile in questo browser';
    return;
  }
  try {
    state.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    state.outputs = [...state.midiAccess.outputs.values()];
    updateOutputs();
    if (!state.outputs.length) midiStatus.textContent = 'Nessuna uscita MIDI rilevata';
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

document.getElementById('connect-midi').addEventListener('click', connectMidi);
document.getElementById('play').addEventListener('click', start);
document.getElementById('stop').addEventListener('click', stop);
document.getElementById('clear').addEventListener('click', () => { stop(); state.pattern = trackNames.map(() => Array(stepCount).fill(false)); renderGrid(); });
document.getElementById('save').addEventListener('click', savePattern);
document.getElementById('export').addEventListener('click', exportPattern);
outputSelect.addEventListener('change', () => { state.output = state.outputs[Number(outputSelect.value)] || null; });
bpmInput.addEventListener('change', () => { if (state.playing) { stop(); start(); } });

loadPattern();
renderGrid();
