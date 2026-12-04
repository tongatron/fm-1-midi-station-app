# FM-1 MIDI Station Web

Companion browser per Sloop: sequencer a 4 tracce e 16 step, scene bank e song chain, Web MIDI via USB/cavo o BLE, MIDI Clock, transport, macro performative per i CC FX di FM-1, registrazione live, importazione MIDI, salvataggio locale ed esportazione JSON.

Il modello delle tracce segue Sloop v2.8.5: tre tracce synth polifoniche e una traccia DRUMS con 16 lane (KICK, SNARE, HAT, tom, piatti e percussioni). Gli step synth sono modificabili come NOTE/TIE/REST con fino a quattro note, accent, slide e velocity; la griglia DRUMS espone una cella per ogni lane e step.

## Direzione tecnica

- interfaccia sequencer condivisa con la versione macOS;
- Web MIDI per Chrome, Edge e Firefox in contesto HTTPS, con rilevamento delle porte USB/cavo e BLE;
- integrazione Sloop con canale note, canale FX, MIDI Clock Start/Stop, All Notes Off e macro sui CC 0–23;
- Live Rec dagli ingressi MIDI con modalità Step Rec o Live Rec, overdub e quantizzazione 1/16, 1/8, 1/4 o libera;
- quattro scene con pattern e macro indipendenti, più una song chain di otto slot;
- selettore esplicito delle quattro tracce Sloop e editor step distinto per synth e drums;
- importazione ed esportazione di file MIDI nel browser;
- salvataggio locale dei progetti;
- fallback informativo per browser senza Web MIDI;
- eventuale bridge BLE separato, se il browser non espone FM-1 come porta MIDI.

La landing pubblicata da GitHub Pages vive in `docs/`. Il codice web vero e proprio vive qui senza mescolarsi al target Swift in `Sources/`.

## Avvio locale

```sh
cd web
python3 -m http.server 8765
```

Apri `http://localhost:8765/`. Per Web MIDI in produzione serve HTTPS.
