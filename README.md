# ⚔️ Le Cripte di Valnera

Dungeon crawler cooperativo con regole ispirate a **D&D 5ª edizione**, con vista 3D in prima persona.
Si gioca dal **browser**, senza installare niente, ognuno col suo telefono, tablet o PC.

**Per giocare: https://giovanninidavid.github.io/giocoD-D/**

## Giocare in rete (stessa Wi-Fi)

Funziona come per il Bombarolo: un dispositivo crea la partita e gli altri entrano con un codice.

1. Aprite tutti la pagina del gioco, collegati allo stesso Wi-Fi.
2. Su un dispositivo premete **📡 Crea partita in rete → Crea la partita**: compare un codice, per esempio `DRAGO42`.
   Questo dispositivo fa da "tavolo": tiene il dungeon, quindi deve restare acceso con la pagina aperta
   (meglio un PC o un tablet in carica, con lo schermo che non si spegne).
3. Sugli altri dispositivi premete **🔑 Entra con il codice**, scrivete il codice e premete **Entra**.
4. Ognuno sceglie nome e classe ed entra nel dungeon. Ci si può unire anche a partita iniziata.

Se una pagina si ricarica o il telefono perde la linea, basta rientrare con lo stesso codice:
l'eroe viene ritrovato. I dispositivi si parlano direttamente tra loro. Serve Internet solo all'inizio,
per trovarsi con il codice: lo fa il servizio gratuito PeerJS.

Se non si collegano, a volte la colpa è di una rete "ospiti" o aziendale che isola i dispositivi tra loro.
In quel caso provate l'hotspot di un telefono.

Con **🖥️ Su questo schermo** invece si gioca da un solo dispositivo: si creano più eroi e si guidano a turno.

### Pubblicarlo con GitHub Pages

Nel repository vai su **Settings → Pages**. Alla voce **Source** scegli **Deploy from a branch**, poi il branch
`main` e la cartella `/ (root)`, e salva. Dopo un minuto il gioco è online all'indirizzo qui sopra.

La pagina `index.html` è generata da `tools/build.py` a partire da `server.js` e dalla cartella `public/`:
dopo una modifica al gioco, rigenerala con `python3 tools/build.py`.

## In alternativa: server sul proprio computer

Se non c'è Internet, un computer può fare da server per tutta la Wi-Fi.

1. Installa **Node.js** (versione 16 o superiore) da https://nodejs.org sul computer che farà da server.
2. Avvia il server:
   - **Windows:** doppio clic su `avvia-windows.bat`
   - **Mac / Linux:** apri il terminale nella cartella e scrivi `node server.js` (oppure `./avvia.sh`)
3. Il server stampa gli indirizzi, ad esempio:
   ```
   Dagli altri dispositivi sulla stessa Wi-Fi apri:
       http://192.168.1.23:3000
   ```
4. Ogni giocatore apre quell'indirizzo nel browser, sceglie nome e classe ed entra.
   Chi è sul computer del server può usare `http://localhost:3000`.

> Se gli altri non riescono a collegarsi: al primo avvio Windows chiede se consentire Node.js sulle
> reti **private**, rispondi **Consenti**. Controlla anche che tutti siano sulla stessa Wi-Fi.
> Per cambiare porta: `PORT=4000 node server.js` (su Windows: `set PORT=4000 && node server.js`).

Non serve `npm install`: il gioco non ha dipendenze.

## Vista 3D in prima persona

Il gioco parte in **3D in prima persona**: corridoi di pietra illuminati dalla torcia, mostri e compagni
che ti vengono incontro, minimappa nell'angolo. Il pulsante **🗺️ Mappa** in alto a destra passa alla
vista dall'alto (e viceversa); la scelta viene ricordata.

- **Tastiera:** W / ↑ avanti, S / ↓ indietro, A / D passo laterale, Q E / ← → per girarti, Z per voltarti.
- **Telefono:** croce direzionale: ↑ ↓ avanti/indietro, ← → girarsi, ↖ ↗ passo laterale, ↙ ↘ voltarsi.
- **Mouse / tocco:** clicca un mostro per attaccarlo, un alleato per curarlo, il pavimento per andarci.
- All'inizio del tuo turno in combattimento ti giri da solo verso il nemico più vicino.
- **Animazioni:** i mostri respirano, camminano ondeggiando e scattano in avanti quando attaccano.
  Lampeggiano di rosso se colpiti e si dissolvono quando muoiono. Frecce, dardi magici e palle di fuoco
  volano verso il bersaglio e i danni compaiono come numeri. Se vieni colpito lo schermo trema.
  In basso vedi le tue mani: arma, scudo o torcia, a seconda della classe.
- **Suoni** sintetizzati (colpi, porte, forzieri, monete…): il pulsante 🔊 li spegne.

## Porte e tesori

- **Porte 🚪:** cammina contro una porta per aprirla. Bloccano la vista e alcune bestie (ratti, lupi, ragni)
  non sanno aprirle. In combattimento aprire una porta ferma il movimento.
- **Porte chiuse a chiave 🔒:** con una **chiave 🗝️** si aprono subito. Senza chiave il Ladro le scassina
  (d20 + DES + doppia competenza), gli altri provano a forzarle (d20 + FOR, il Guerriero aggiunge la
  competenza). La CD cresce con la profondità. In combattimento il tentativo costa l'azione.
- **Stanza del tesoro 👑:** ogni piano ne ha una, chiusa a chiave. La chiave si trova in un forziere
  o per terra da qualche parte sul piano.
- **Forzieri 📦:** cammina contro un forziere per aprirlo. Contengono monete d'oro, pozioni e a volte
  oggetti magici. I forzieri dorati della stanza del tesoro danno di più.
- **Oggetti magici:** armi +1/+2/+3, focus arcani, anello di protezione, armature magiche,
  stivali della velocità, mantello elfico, amuleto della salute. Quelli migliori si equipaggiano da soli,
  gli altri vanno nello zaino.
- **Zaino 🎒 (tasto I o pulsante nella scheda):** gli oggetti trovati finiscono nello zaino (fino a 12). Quelli
  migliori dell'equipaggiamento attuale si indossano da soli, il vecchio torna nello zaino. Dallo zaino puoi:
  - **Indossare / Togliere** gli oggetti (7 posti: arma, focus, armatura, anello, amuleto, mantello, stivali);
  - **Dare** oggetti, pozioni, chiavi e monete a un compagno vicino (entro 4 caselle, adiacente in combattimento):
    la bacchetta trovata dal guerriero è perfetta per il mago!
  - **Lasciare a terra** un oggetto: chiunque ci passi sopra lo raccoglie.
  - In combattimento indossare, togliere o passare costa l'**azione bonus**; l'armatura non si cambia.
- **Consumabili:** pozione superiore di guarigione e pergamena di palla di fuoco (attenzione: colpisce anche gli alleati!).
- **Mimic:** dal 2° piano un forziere su sette circa può essere un mimic che ti morde appena lo tocchi…

## Regole (in breve)

- **Classi:** Guerriero, Mago, Ladro, Chierico, con caratteristiche, CA, PF, bonus di competenza e capacità da 5e.
- **Esplorazione:** tutti si muovono liberamente. La mappa si scopre man mano (nebbia di guerra condivisa).
- **Iniziativa:** quando un mostro vi nota si tira d20 + DES e si passa a turni.
- **Turno:** 6 caselle di movimento + 1 **azione** + 1 **azione bonus**.
- **Attacchi:** d20 + bonus contro la **Classe Armatura**. 20 naturale = critico (dadi raddoppiati), 1 naturale = sempre mancato.
- **Vantaggio/svantaggio:** vantaggio contro mostri ignari (💤), svantaggio se attacchi a distanza con un nemico adiacente.
- **Tiri salvezza:** incantesimi come Fiamma sacra e Onda tonante, trappole e soffio del drago usano TS con CD.
- **Slot incantesimo** per Mago e Chierico; i trucchetti sono illimitati.
- **Attacco furtivo** del Ladro, **Attacco extra** del Guerriero al 5° livello, aumento caratteristiche al 4° e 8°.
- **0 PF:** privo di sensi e **TS contro morte** (3 successi = stabile, 3 fallimenti = morte). Una cura ti rialza.
- **Furtività:** i mostri addormentati non vi hanno ancora visto: attaccarli li coglie di **sorpresa** (perdono il primo turno). Il Ladro viene notato solo da vicino e trova le trappole.
- **Riposo lungo:** una volta per piano. **Scale ▼:** il gruppo deve essere riunito per scendere.
- **Boss** ogni 3 piani: Ogre, Troll (si rigenera), Drago (soffio di fuoco).
- I PE vanno per intero a ogni eroe vivo. Livello massimo 10.

## Comandi

| Azione | Tastiera | Telefono |
|---|---|---|
| Muoversi | Frecce / WASD, diagonali Q E Z C, tastierino numerico | Croce direzionale o tocco su una casella |
| Attacco base | Clic sul mostro o muoversi contro di lui | Tocco sul mostro |
| Azioni speciali | Tasti 1–6, poi clic sul bersaglio | Tocca l'azione, poi il bersaglio |
| Fine turno | Invio / Spazio / F | Pulsante ⏎ |
| Chat | T | Campo in basso |

Se chiudi il browser, il personaggio resta nel dungeon: riaprendo la pagina dallo stesso dispositivo lo ritrovi.
Il turno di un giocatore scollegato viene saltato automaticamente (e ogni turno dura al massimo 90 secondi).
