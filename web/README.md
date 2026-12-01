# FM-1 MIDI Station Web

Spazio per la futura versione browser di FM-1 MIDI Station.

## Direzione tecnica

- interfaccia sequencer condivisa con la versione macOS;
- Web MIDI per Chrome, Edge e Firefox in contesto HTTPS;
- importazione ed esportazione di file MIDI nel browser;
- salvataggio locale dei progetti;
- fallback informativo per browser senza Web MIDI;
- eventuale bridge BLE separato, se il browser non espone FM-1 come porta MIDI.

La landing pubblicata da GitHub Pages vive in `docs/`. Il codice web vero e proprio verrà aggiunto qui senza mescolarlo al target Swift in `Sources/`.
