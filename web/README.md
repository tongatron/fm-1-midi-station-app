# FM-1 MIDI Station Web

Primo prototipo browser di FM-1 MIDI Station: sequencer a 4 tracce e 16 step, Web MIDI via USB/cavo o BLE, importazione MIDI, salvataggio locale ed esportazione JSON.

## Direzione tecnica

- interfaccia sequencer condivisa con la versione macOS;
- Web MIDI per Chrome, Edge e Firefox in contesto HTTPS, con rilevamento delle porte USB/cavo e BLE;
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
