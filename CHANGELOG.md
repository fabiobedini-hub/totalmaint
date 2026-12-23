# Changelog – TotalMaint

Una riga per ogni modifica pubblicata. La più recente in alto.

## 0.8.2 – 2026-12-23
- **"Famiglia" diventa "Gruppo"** (en: Group, no: Gruppe) nell'app, in TotalMant Admin e nelle e-mail delle segnalazioni: va bene anche per aziende, amici o un circolo nautico. Nella pagina di accesso ora c'è "Nuovo qui? Crea un gruppo".
- Cambiano solo i testi: i gruppi esistenti tengono il loro nome e i loro dati. Un nuovo gruppo senza nome si chiama "Il mio gruppo".

## 0.8.1 – 2026-12-23
- **Versione dell'app in fondo alle Impostazioni**: è quella dei file caricati sul dispositivo, quindi si vede subito se un telefono è rimasto a una versione vecchia (anche offline).

## 0.8.0 – 2026-12-23
- **Segnalazioni dall'app**: Impostazioni → "Segnala un problema o un'idea". L'utente scrive cosa è successo e può aggiungere fino a 3 schermate (facoltative). L'app aggiunge da sola pagina, dispositivo, versione e ultimo errore, e mostra cosa viene inviato. Possono farlo tutti, anche chi ha il ruolo di sola lettura.
- **TotalMant Admin → Segnalazioni**: elenco con stato (nuova, in corso, risolta), note tue, schermate e risposta via e-mail. Il numero di quelle nuove è nel menu.
- Ogni nuova segnalazione arriva anche per e-mail (stesso SMTP dei promemoria). L'indirizzo si sceglie nella pagina Segnalazioni; se non è impostato vale quello del primo account del server. Rispondendo all'e-mail si scrive a chi ha segnalato.
- Le schermate si possono eliminare tenendo la segnalazione. Se un account viene eliminato, spariscono anche le sue segnalazioni.
- Nuova tabella `feedback`, creata da sola all'avvio.

## 0.7.2 – 2026-12-23
- **Nuova attività dalla Panoramica e dal Calendario**: quando è selezionato un oggetto (es. Casa Oslo) compare il pulsante "Nuova attività", e l'attività viene creata per quell'oggetto. Con "Tutti" selezionato il pulsante non c'è. Lo vede solo chi ha il permesso di creare attività.
- Il titolo della finestra mostra per quale oggetto si sta creando l'attività.
- Corretto un test automatico (pausa stagionale) che falliva dal 21 di ogni mese e bloccava `pubblica.bat`.

## 0.7.1 – 2026-12-20
- **Corretto**: le attività e i componenti creati da un modello restavano nella lingua di chi li aveva aggiunti, anche cambiando lingua nelle impostazioni. Ora titolo, descrizione e nome del componente seguono la lingua di chi legge: nell'app, nel calendario, nel feed iCal, nelle e-mail di promemoria e nelle notifiche sul telefono.
- Se modifichi il titolo o la descrizione di un'attività (o il nome di un componente), il tuo testo resta com'è in tutte le lingue. Salvare senza cambiare il testo non lo blocca.
- Le attività e i componenti già esistenti vengono collegati al loro modello all'avvio (cercando il testo in tutte e tre le lingue). Quelli scritti a mano restano come sono.
- Applicare di nuovo lo stesso modello in un'altra lingua non crea più doppioni.
- Nuove colonne `tasks.title_i18n`, `tasks.description_i18n` e `components.name_i18n`, aggiunte da sole all'avvio.

## 0.7.0 – 2026-12-19
- **Notifiche sul telefono** il giorno in cui un'attività va fatta, all'ora dei promemoria (`REMINDER_HOUR`). Una notifica per persona: con un'attività sola mostra il nome e apre l'attività; con più attività mostra l'elenco e apre la Panoramica. Stesse regole delle e-mail: attività della famiglia, quelle non assegnate vanno a tutti.
- Impostazioni → **Notifiche su questo dispositivo**: attiva/disattiva per ogni telefono o PC, e notifica di prova. Nel profilo la casella "Avvisami sul telefono…" le spegne su tutti i dispositivi; l'amministratore della famiglia può cambiarla per ogni membro (nella stessa finestra ora c'è anche la casella dei promemoria via e-mail).
- Le notifiche funzionano solo con **https** (reverse proxy o https di Tailscale). Su iPhone l'app va prima aggiunta alla schermata Home (iOS 16.4+). La chiave del server (`vapid_private.pem` nella cartella dati) si crea da sola.
- Uscendo dall'app il dispositivo smette di ricevere le notifiche di quella persona; chi entra dopo sullo stesso telefono le riceve per sé.
- **Pausa stagionale** sulle attività: mesi in cui non si fa (es. novembre–marzo) e/o un periodo dell'anno (es. 15/10 – 15/4, anche a cavallo di capodanno). Una scadenza che cade nella pausa passa al primo giorno dopo: alla creazione, alla modifica, quando si segna come fatta e nel calendario.
- Un'attività già scaduta prima della pausa resta "Pausa stagionale" finché dura la pausa (niente promemoria, non compare tra le scadute) e torna scaduta quando la stagione riprende.
- **Pausa stagionale anche nei modelli** (TotalMant Admin → Liste predefinite → modello): per ogni attività mesi da saltare e/o periodo dell'anno. Viene copiata nelle attività create dal modello, che poi si possono cambiare una per una. Le attività già create non cambiano.
- Nuova tabella `push_subscriptions` e nuove colonne su `users` e `tasks`, aggiunte da sole all'avvio. Nuova dipendenza `pywebpush`: l'aggiornamento sul NAS ricostruisce l'immagine come sempre.

## 0.6.0 – 2026-12-08
- **Liste predefinite in TotalMant Admin** (nuova voce nel menu): si possono modificare i **tipi di oggetto** (casa, auto, barca …) e i **modelli** di attività senza toccare il codice, in italiano, inglese e norvegese.
- Tipi di oggetto: nuovo tipo (codice, nome nelle tre lingue, icona), rinomina, cambia icona, ordine (frecce su/giù), nascondi. Un tipo nascosto resta sugli oggetti che già lo hanno ma non si può scegliere per quelli nuovi. Si elimina solo un tipo aggiunto da te e non usato.
- Modelli: nuovo modello, modifica (nome, tipo, componenti, attività con intervallo, componente, data fissa stagionale e descrizione), copia, ordine, nascondi, elimina (solo quelli aggiunti da te). Le attività già create nelle famiglie non cambiano.
- I modelli e i tipi di TotalMaint restano "originali" e seguono gli aggiornamenti dell'app finché non li modifichi; dopo restano come li hai lasciati, con **Ripristina originale** per tornare alla versione dell'app. Si possono nascondere, non eliminare.
- Nell'app, l'elenco dei tipi e i modelli arrivano ora dal database (`/api/kinds`). Nuove tabelle `thing_kinds` e `template_defs`, create e riempite da sole al primo avvio: non serve fare niente sul NAS oltre al solito aggiornamento.
- Data fissa 29 febbraio: negli anni non bisestili diventa il 28.

## 0.5.2 – 2026-11-06
- **Tornare indietro**: in alto nella pagina di un'attività, di un oggetto o di un fornitore c'è ora una freccia (‹ Polar). Anche il tasto **Esc** torna indietro.
- Si torna alla pagina da cui si era arrivati (Panoramica, Calendario, l'oggetto …). Se la pagina è stata aperta direttamente da un link o da un'e-mail, si sale di un livello (attività → oggetto → Oggetti).
- Se ci sono modifiche non salvate, chiede prima conferma. Con una finestra aperta, Esc chiude solo la finestra.

## 0.5.1 – 2026-11-06
- **Nuovi modelli per la casa**: Controllo esterno della casa (pluviali e ghiaccioli, rivestimento, muffa nera, lavaggio facciata, drenaggio, topi), Vespaio (ispezione primavera/autunno, prese d'aria aperte d'inverno e chiuse d'estate), Radon (ogni 5 anni, ottobre–aprile), Interni – acqua ed elettricità (tubi di lavatrice e lavastoviglie, rubinetto generale prima delle vacanze, prese e interruttori), Camino e stufa a legna.
- **Casa – base**: "Controlla il tetto" diventa due controlli, primaverile (20/4) e autunnale (15/9); nuovo "Pulisci gli scarichi del tetto e del balcone". Le attività già create non cambiano.
- Pompa di calore: nuovo controllo invernale del ghiaccio sotto l'unità esterna. Vespaio disponibile anche per la baita.
- Le attività dei modelli hanno ora una **descrizione** con cosa controllare, in norvegese, inglese e italiano (intervalli secondo i consigli di Huseierne e DSA).

## 0.5.0 – 2026-10-30
- **TotalMaint in italiano**: oltre a norvegese e inglese. Si sceglie con Norsk · English · Italiano nella pagina di accesso, oppure in Impostazioni → Lingua. Al primo avvio segue la lingua del browser.
- In italiano anche le **e-mail** (promemoria, inviti, password dimenticata, e-mail di prova), il nome del calendario abbonato e la scritta "Fine garanzia".
- **Modelli di attività** in italiano: casa, pompa di calore, ventilazione, giardino, auto, barca, baita, bici, moto e monopattino.
- I ruoli delle nuove famiglie create in italiano si chiamano Proprietario, Amministratore, Collaboratore e Lettore. Le famiglie esistenti tengono i nomi che hanno (si possono rinominare).
- Nuovo `backend/app/lang.py` con le tre lingue in un posto solo; test per modelli e ruoli in italiano.

## 0.4.1 – 2026-10-30
- **TotalMant Admin in tre lingue**: italiano, inglese e norvegese. Si sceglie con IT · EN · NO nella pagina di accesso e in fondo al menu; la scelta resta salvata nel browser. Al primo avvio segue la lingua del browser.
- Anche i messaggi di errore del server (password sbagliata, sessione scaduta …) vengono mostrati nella lingua scelta. Il testo degli eventi nel registro resta quello salvato dal server (inglese).

## 0.4.0 – 2026-10-30
- **TotalMant Admin**: console separata per chi gestisce il server, sulla porta 8081 (rete di casa e Tailscale), con password propria `ADMIN_PASSWORD`. Dashboard (oggi rispetto a ieri, il mese rispetto al mese scorso, ultime attività, azioni rapide), famiglie, utenti (link password, blocca/sblocca, elimina), inviti e registrazioni, registro e-mail ed e-mail di prova, registrazione aperta/con codice/chiusa senza riavviare, backup con un clic e download, tabelle del database, registro eventi.
- **Adminer** sulla porta 8082 per vedere le tabelle a mano.
- Nuova tabella `events`: registrazioni, accessi, inviti, e-mail, backup (solo chi/cosa/quando, mai il contenuto delle famiglie).
- Account **bloccabili**: niente accesso, sessioni chiuse subito, niente promemoria.
- Corretto: `SIGNUP`, `SIGNUP_CODE`, `INVITE_DAYS`, `RESET_HOURS` nel `.env` non arrivavano all'app sul NAS (mancavano nel `docker-compose.yml`).
- Immagine Docker su Debian 13 con `pg_dump`, necessario per "Backup ora".

## 0.3.2 – 2026-10-30
- **Registrer en ny familie** dalla pagina di login: nome della famiglia, nome, e-mail e password; chi registra diventa Eier. Aperto di default; `SIGNUP=closed` nel `.env` lo chiude, `SIGNUP_CODE` richiede un codice.
- Anche il primo utente sceglie il nome della famiglia (prima era sempre "Family").
- Innstillinger → **Ny familie**: chi ha già un account crea un'altra famiglia (hytta, båtforening …) e passa dall'una all'altra.

## 0.3.1 – 2026-10-30
- **Glemt passord?** sulla pagina di login: si inserisce l'e-mail e arriva un link monouso (valido `RESET_HOURS`, 2 ore) per scegliere una nuova password. La risposta è la stessa anche se l'e-mail non esiste; massimo 3 e-mail all'ora per persona.
- Dopo il reset tutti gli altri dispositivi vengono disconnessi.
- Senza SMTP: in Innstillinger → Medlemmer l'amministratore crea "Lenke for nytt passord" da mandare alla persona.

## 0.3.0 – 2026-10-30
- **Gruppi** (famiglia, club della barca …): ogni oggetto e fornitore appartiene a un gruppo; un gruppo non vede quelli degli altri. Una persona può stare in più gruppi.
- **Ruoli modificabili** per gruppo: Eier, Administrator, Bidragsyter, Leser già pronti; l'amministratore spunta i permessi (20, da "Opprette ting" a "Endre roller") e può creare ruoli nuovi. Eier è bloccato e ha sempre tutto.
- **Inviti via e-mail** con link monouso (14 giorni) e "Kopier lenke" se l'SMTP non è configurato. Registrazione libera solo con `SIGNUP_CODE` nel `.env` (vuoto = chiusa).
- Un unico controllo dei permessi nel server (`permissions.py`); l'app nasconde i pulsanti che il ruolo non può usare e mostra i moduli in sola lettura.
- **Aggiornamento automatico dei dati esistenti** al primo avvio: tutto diventa il gruppo "Familien", il primo amministratore è Eier, gli altri amministratori Administrator, gli altri utenti Bidragsyter.

## 0.2.2 – 2026-10-30
- Password fields (settings, users, login) have an eye button to show / hide the password.

## 0.2.1 – 2026-10-30
- Innstillinger: titolo cambiato in "Generelle innstillinger" (EN: "General settings").

## 0.2.0 – 2026-10-30
- Prima versione sotto Git e su GitHub.
- Installata sul Synology DS723+ (Container Manager, PostgreSQL).
- Funzioni: oggetti, componenti, attività ricorrenti, contatori (km / ore), fornitori, ricambi e lista della spesa, garanzie, allegati, calendario e iCal, più utenti, promemoria e-mail, norvegese/inglese.
- Aggiunti `pubblica.bat`, `nas/update.sh`, `nas/backup.sh` e `GUIDA_AGGIORNAMENTI.md`.
