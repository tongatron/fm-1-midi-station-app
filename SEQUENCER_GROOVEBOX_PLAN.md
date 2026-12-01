# Piano di lavoro sequencer e groovebox

## Obiettivo

Trasformare il controller MIDI in una groovebox macOS focalizzata sulla performance dell’FM-1: creare pattern, combinarli in scene, modificarli in tempo reale e inviare MIDI stabile al dispositivo.

Il riferimento funzionale è il workflow di Drambo: step sequencer, pattern, clip launcher, parameter lock e performance live. L’interfaccia e gli asset resteranno originali di Sloop.

## Fase 1 — Modello dati del progetto

- `Project`
- `Track`
- `Pattern`
- `Step`
- `Scene`
- impostazioni BPM, swing, quantizzazione e loop
- salvataggio persistente del progetto

Ogni step dovrà poter contenere almeno nota, velocity, gate e stato attivo.

## Fase 2 — Transport globale

Implementare un transport condiviso da tutte le tracce:

- Play, Stop e Pause;
- BPM e metronomo;
- swing;
- posizione corrente e loop;
- scheduler MIDI con timing stabile;
- panic/all notes off.

## Fase 3 — Step sequencer MVP

Prima versione con 4–8 tracce e pattern da 16 step:

- inserimento e rimozione delle note;
- scelta della nota dalla tastiera;
- velocity e gate;
- mute e solo;
- riproduzione sincronizzata in loop;
- duplicazione del pattern.

## Fase 4 — Pattern e scene

Aggiungere pattern da 16, 32 e 64 step e scene composte da più pattern.

- clip launcher;
- cambio scena sincronizzato alla battuta;
- variazioni Intro, Groove, Fill, Break e Outro;
- copia e spostamento tramite drag and drop;
- cambio pattern durante la performance senza interrompere il clock.

## Fase 5 — Importazione MIDI nel sequencer

Collegare la libreria MIDI esistente al nuovo modello:

- importazione multipla;
- conversione delle tracce MIDI in tracce Sloop;
- suddivisione opzionale in pattern;
- mantenimento di tempo, canale e velocity;
- modifica dei MIDI importati nella griglia;
- esportazione del progetto come file MIDI.

## Fase 6 — Registrazione live

Permettere la registrazione dalla tastiera del Mac, dalla tastiera grafica e da un ingresso MIDI esterno.

- quantizzazione configurabile;
- overdub;
- sostituzione o cancellazione della registrazione;
- registrazione di più tracce contemporaneamente;
- conteggio introduttivo e metronomo.

## Fase 7 — Funzioni groovebox avanzate

Da aggiungere dopo l’MVP:

- probability per step;
- ratchet e retrigger;
- accent;
- note repeat;
- parameter lock MIDI CC;
- automazioni;
- trasposizione delle scene;
- fill e variazioni rapide.

## Fase 8 — Progetti e gestione file

- nuovo progetto;
- apertura e salvataggio;
- autosalvataggio;
- duplicazione, rinomina ed eliminazione;
- gestione dei MIDI importati;
- backup del progetto;
- recupero dopo chiusura inattesa.

## Verifica finale

Testare:

- precisione del timing con 4–8 tracce attive;
- cambio scena durante il playback;
- importazione di file MIDI complessi;
- collegamento e scollegamento dell’FM-1;
- salvataggio e riapertura del progetto;
- uso da tastiera e scorciatoie macOS;
- comportamento con BPM, swing e loop estremi.

## Prima milestone

Un sequencer MIDI a 4 tracce con 16 step, BPM regolabile, Play/Stop, note, velocity, mute/solo e salvataggio del progetto.

Solo dopo questa milestone aggiungere clip launcher, scene e funzioni avanzate.
