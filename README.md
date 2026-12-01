# FM-1 MIDI Station

Controller macOS nativo in SwiftUI/CoreMIDI per suonare la M-VAVE FM-1 via BLE MIDI.

## Funzioni

- tastiera cromatica estesa di 25 note, trasponibile per ottave;
- modalità accordi (triadi), sustain e panic/all notes off;
- quantizzazione a scala cromatica, maggiore, minore o pentatonica;
- arpeggio one-shot;
- invio di Control Change configurabili;
- selezione e refresh delle destinazioni CoreMIDI.
- interfaccia full screen con header compatto, sidebar tracce e tema scuro/chiaro;
- step sequencer MIDI a 4 tracce e 16 step con Play/Stop, BPM, mute, solo, note e velocity;
- canale note e canale effetti separati, con i 24 CC FX documentati per FM-1;
- MIDI Clock a 24 tick per quarto e messaggi Start/Stop per il transport esterno;
- tastiera computer `A W S E D F T G Y H U J K`, con note nere e bianche;
- importazione di file MIDI Standard `.mid` / `.midi`;
- libreria persistente dei MIDI importati nell’Application Support dell’app, con selezione, riproduzione, rinomina ed eliminazione;
- importazione multipla: dal selettore macOS è possibile scegliere più file MIDI in una sola operazione;
- riproduzione sincronizzata delle tracce importate verso la FM-1, inclusi cambi di tempo.

## Uso

1. In macOS apri **Configurazione MIDI Audio → Studio MIDI → Bluetooth MIDI**.
2. Connetti `FM-1`.
3. Avvia l’app e seleziona la porta `FM-1` (o la destinazione MIDI desiderata).
4. Usa la tastiera grafica oppure `A W S E D F T G Y H U J K` per suonare Note On/Off.
5. Premi **Importa MIDI**, scegli uno o più file `.mid` / `.midi` e usa la **Libreria MIDI** per selezionare, riprodurre, rinominare o eliminare i file importati.

I file vengono copiati nella libreria locale dell’app, quindi restano disponibili anche se gli originali vengono spostati o eliminati.

La mappatura del computer è cromatica: `A S D F G H J K` sono i tasti bianchi e
`W E T Y U` i diesis. I pulsanti `−` e `+` cambiano l'ottava.

## Build

```sh
mkdir -p .swift-module-cache
SWIFT_MODULECACHE_PATH="$PWD/.swift-module-cache" \\
CLANG_MODULE_CACHE_PATH="$PWD/.swift-module-cache" \\
swift build --disable-sandbox -c release

SWIFT_MODULECACHE_PATH="$PWD/.swift-module-cache" \\
CLANG_MODULE_CACHE_PATH="$PWD/.swift-module-cache" \\
swift run --disable-sandbox -c release
```

Nell’ambiente locale la cache Swift di sistema non è scrivibile e il sandbox di SwiftPM non è disponibile; per questo sono necessarie la cache locale e l’opzione `--disable-sandbox`. La build è stata verificata con questa procedura.

Il target usa solo framework Apple: `SwiftUI` e `CoreMIDI`.
