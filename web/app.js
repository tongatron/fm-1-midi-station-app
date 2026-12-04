const trackNames = ['SYNTH 1', 'SYNTH 2', 'SYNTH 3', 'DRUMS'];
const trackNotes = [60, 60, 60, 36];
const drumLanes = [[36, 'KICK'], [35, 'KICK 2'], [38, 'SNARE'], [39, 'CLAP'], [42, 'HAT'], [46, 'OPEN HAT'], [44, 'PEDAL'], [37, 'RIM'],
  [40, 'SNARE 2'], [43, 'LOW TOM'], [48, 'HI TOM'], [49, 'CRASH'], [51, 'RIDE'], [70, 'SHAKER'], [63, 'CONGA'], [56, 'COWBELL']];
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
const blankPattern = () => trackNames.map(() => Array(stepCount).fill(false));
const blankMacros = () => Object.fromEntries(performanceMacros.map(([name]) => [name, 0]));
const blankSynthStep = () => ({ notes: [], time: 2, flags: 0, vel: 100 });
const blankSynthSteps = () => Array.from({ length: stepCount }, blankSynthStep);
const blankDrumStep = () => Array(drumLanes.length).fill(false);
const blankDrumSteps = () => Array.from({ length: stepCount }, blankDrumStep);
const cloneSynthSteps = steps => steps.map(step => ({ ...step, notes: [...(step.notes || [])] }));
const cloneDrumSteps = steps => steps.map(step => [...step]);

const state = {
  pattern: blankPattern(),
  synthSteps: Array.from({ length: 3 }, blankSynthSteps),
  drumSteps: blankDrumSteps(),
  scenes: Array.from({ length: 4 }, (_, index) => ({ name: `SCENE ${String.fromCharCode(65 + index)}`, pattern: blankPattern(), synthSteps: Array.from({ length: 3 }, blankSynthSteps), drumSteps: blankDrumSteps(), macroValues: blankMacros() })),
  currentScene: 0,
  selectedTrack: 0,
  song: [0],
  songPosition: 0,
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
  macroValues: Object.fromEntries(performanceMacros.map(([name]) => [name, 0])),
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
const trackBank = document.getElementById('track-bank');
const selectedTrackLabel = document.getElementById('selected-track-label');
const stepEditor = document.getElementById('step-editor');
const sceneBank = document.getElementById('scene-bank');
const sceneNameInput = document.getElementById('scene-name');
const songChain = document.getElementById('song-chain');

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
  scene.name = sceneNameInput.value.trim() || `SCENE ${String.fromCharCode(65 + state.currentScene)}`;
}

function renderTrackBank() {
  trackBank.replaceChildren();
  trackNames.forEach((name, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `track-button track-${index}${index === state.selectedTrack ? ' active' : ''}`;
    button.innerHTML = `<span class="track-number">${index + 1}</span><span><strong>${name}</strong><small>${index === 3 ? '16 drum lane' : 'poly synth'}</small></span>`;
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
}

function noteName(note) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[note % 12]}${Math.floor(note / 12) - 1}`;
}

function parseNoteName(value) {
  const match = String(value).trim().toUpperCase().match(/^([A-G])([#B]?)(-?\d)$/);
  if (!match) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]];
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
      saveCurrentScene(); renderGrid();
    };
    [notes, time, acc, slide, vel].forEach(control => control.addEventListener('change', write));
    body.appendChild(row);
  });
  table.appendChild(body);
  stepEditor.appendChild(table);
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
  for (let slot = 0; slot < 8; slot += 1) {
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
          saveCurrentScene(); renderGrid();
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
        saveCurrentScene(); renderGrid(); renderStepEditor();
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
  state.synthSteps.forEach(track => {
    const step = track[state.step];
    if (!step || step.time !== 0 || !step.notes.length) return;
    step.notes.forEach(note => {
      send([0x90 | midiChannel(state.noteChannel), note, step.vel]);
      window.setTimeout(() => send([0x80 | midiChannel(state.noteChannel), note, 0]), 110);
    });
  });
  state.drumSteps[state.step].forEach((on, lane) => {
    if (!on) return;
    const note = drumLanes[lane][0];
    send([0x90 | midiChannel(state.noteChannel), note, 100]);
    window.setTimeout(() => send([0x80 | midiChannel(state.noteChannel), note, 0]), 110);
  });
  highlightStep();
  state.step = (state.step + 1) % stepCount;
  if (state.step === 0) advanceSong();
}

function start() {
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
  saveCurrentScene();
  localStorage.setItem(storageKey, JSON.stringify({ pattern: state.pattern, scenes: state.scenes, currentScene: state.currentScene, song: state.song, bpm: bpmInput.value, noteChannel: state.noteChannel, fxChannel: state.fxChannel, fxValues: state.fxValues, macroValues: state.macroValues }));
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
    if (saved.macroValues) state.macroValues = { ...state.macroValues, ...saved.macroValues };
    if (Array.isArray(saved.scenes) && saved.scenes.length === 4) state.scenes = saved.scenes;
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
  const blob = new Blob([JSON.stringify({ name: 'FM-1 groove', companion: 'FM-1 MIDI Station', firmware: 'Sloop', bpm: Number(bpmInput.value), noteChannel: state.noteChannel, fxChannel: state.fxChannel, fxValues: state.fxValues, macroValues: state.macroValues, pattern: state.pattern, synthSteps: state.synthSteps, drumSteps: state.drumSteps, scenes: state.scenes, song: state.song }, null, 2)], { type: 'application/json' });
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
    const data = legacyToSteps(state.pattern);
    state.synthSteps = data.synthSteps;
    state.drumSteps = data.drumSteps;
    saveCurrentScene();
    renderGrid();
    midiStatus.textContent = `Importato: ${file.name}`;
  } catch (error) {
    midiStatus.textContent = error.message;
  }
}

document.getElementById('connect-midi').addEventListener('click', connectMidi);
document.getElementById('play').addEventListener('click', start);
document.getElementById('stop').addEventListener('click', () => { stop(); stopRecording(); });
document.getElementById('clear').addEventListener('click', () => { stop(); state.synthSteps = Array.from({ length: 3 }, blankSynthSteps); state.drumSteps = blankDrumSteps(); saveCurrentScene(); renderGrid(); });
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
sceneNameInput.addEventListener('change', () => { saveCurrentScene(); renderSceneBank(); renderSongChain(); });

loadPattern();
renderChannelSelect(noteChannelSelect, state.noteChannel);
renderChannelSelect(fxChannelSelect, state.fxChannel);
renderSceneBank();
renderSongChain();
renderTrackBank();
renderMacros();
renderGrid();
