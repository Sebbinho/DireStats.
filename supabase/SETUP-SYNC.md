# Setup sync Supabase (DireStats)

## 1. Authentication (Dashboard)

1. Apri [Supabase Dashboard](https://supabase.com/dashboard) → progetto **sendrpmvlwcexqinkivh**
2. **Authentication** → **Providers** → **Email** → **Enabled** = ON
3. **Authentication** → **Sign In / Providers** → disattiva **Confirm email** (così dopo la registrazione entri subito)

## 2. SQL Editor (incolla SOLO il codice SQL, non il percorso file)

1. Menu **SQL Editor** → **New query**
2. Cancella tutto e incolla **tutto** il contenuto del file `supabase/rls-partite.sql` (inizia con `ALTER TABLE public.partite`)
3. Clic **Run** → deve dire **Success**

⚠️ Non scrivere `supabase/rls-partite.sql` nel editor: quello è solo il nome del file sul PC.
La policy `auth_delete_own` è necessaria anche per eliminare le partite dal cloud. Se l'app segnala che l'eliminazione non è riuscita, verifica di aver eseguito questo script sul progetto Supabase usato dall'app.

## 3. Svuotamento affidabile del database

Per lo svuotamento usa anche la funzione RPC con privilegi limitati al proprio utente:

1. Crea prima la tabella degli impegni eseguendo `supabase/impegni.sql` come descritto nella sezione 4.
2. Apri il progetto Supabase collegato a `VITE_SUPABASE_URL` → **SQL Editor** → **New query**.
3. Incolla tutto `supabase/eliminazione-partite.sql` ed esegui con **Run**.
4. Verifica che il risultato sia **Success**. La funzione elimina solo le righe il cui `user_id` corrisponde all'utente autenticato.

La funzione aggiorna anche la generazione di sincronizzazione: gli altri dispositivi riconoscono lo svuotamento e non ricaricano dal proprio archivio locale partite e impegni ormai eliminati.

## 4. Riunioni, raduni e assemblee

Per attivare il salvataggio cloud degli impegni:

1. Apri **SQL Editor** → **New query**.
2. Incolla tutto il contenuto di `supabase/impegni.sql` ed esegui con **Run**.
3. Se avevi già installato `supabase/eliminazione-partite.sql` prima di creare la tabella, esegui di nuovo lo script aggiornato; in caso contrario segui l'ordine della sezione 3.

Gli impegni sono separati dalla tabella delle partite e ogni utente può leggere e modificare solo i propri. L'importazione da Sinfonia legge tipo, inizio, fine e luogo, ignorando allegati e stato. Il comando SQL aggiunge anche `ora_fine`, necessario per sincronizzare l'orario finale. Se la tabella esiste già, esegui di nuovo lo script aggiornato per aggiungere la colonna.

## 5. Chiave API nell'app

File `.env.local` nella root del progetto:

```
VITE_SUPABASE_URL=https://sendrpmvlwcexqinkivh.supabase.co
VITE_SUPABASE_ANON_KEY=la_tua_chiave_publishable
```

Poi: `Ctrl+C` e `npm run dev` di nuovo.

## 6. Accesso con Google (OAuth)

1. In Google Cloud Console crea un client OAuth di tipo **Web application** e configura la schermata consenso OAuth.
2. In **Authorized JavaScript origins** aggiungi `http://localhost:5173`.
3. In **Authorized redirect URIs** aggiungi `https://sendrpmvlwcexqinkivh.supabase.co/auth/v1/callback`.
4. In Supabase apri **Authentication** → **Providers** → **Google**, abilita il provider e inserisci il Client ID e il Client Secret creati da Google.
5. In **Authentication** → **URL Configuration**, imposta `http://localhost:5173` come Site URL e aggiungilo ai Redirect URLs consentiti.

Il Client Secret va inserito solo nel dashboard Supabase, mai in `.env.local` o nel codice dell'app. Per un dominio di produzione aggiungi anche l'origine e l'URL di redirect di quel dominio alle rispettive configurazioni.

## 7. Test

1. Registrati con nome utente + password
2. Prova **Continua con Google**
3. Aggiungi una partita e un impegno dalla sezione **Aggiungi**
4. **Table Editor** → tabelle `partite` e `impegni` → dovresti vedere le righe con `user_id` = UUID del tuo utente

## 8. Importazione automatica da Google Apps Script

La funzione `supabase/functions/sincronizza-partita/index.ts` riceve le designazioni da Apps Script e le salva nelle tabelle `partite` e `impegni`. Ogni utente può generare dalla guida in-app una chiave personale; il token viene salvato solo come hash e associato all'account autenticato. Il vecchio token globale è mantenuto temporaneamente per compatibilità.

Nell'app la guida è disponibile da **Profilo → Impostazioni → Automazione Google**. Il pulsante **Genera e copia** crea una chiave personale e la inserisce nello script copiato senza mostrarla nella pagina. L'utente deve incollare lo script in Google Apps Script, avviare `setup` una volta e concedere le autorizzazioni Google; URL, chiave e fuso orario non vanno configurati a mano.

Per abilitare la generazione autonoma delle chiavi:

1. Esegui `supabase/automazione-tokens.sql` nel SQL Editor di Supabase.
2. Verifica di aver eseguito anche `supabase/impegni.sql`.
3. Dalla cartella del progetto collega Supabase CLI e distribuisci entrambe le funzioni:

   ```powershell
   npx supabase login
   npx supabase link --project-ref sendrpmvlwcexqinkivh
   npx supabase functions deploy sincronizza-partita
   npx supabase functions deploy automazione-config
   ```

   `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` sono disponibili alle Edge Function; la chiave service role non va copiata nell'app o in Apps Script.
4. Nel Dashboard Supabase → **Edge Functions** → **Secrets**, mantieni `DIRESTATS_TOKEN` e `DIRESTATS_USER_ID` solo se vuoi che gli script creati in precedenza continuino a funzionare. I nuovi script usano chiavi individuali e non richiedono questi secret globali.
5. In DireStats, apri **Profilo → Impostazioni → Automazione Google**, premi **Genera e copia**, incolla il codice in un nuovo progetto su `script.google.com`, quindi seleziona `setup` e premi Esegui. Google chiederà le autorizzazioni per Gmail, Calendar e le chiamate esterne; il fuso orario di Roma è già gestito dal codice.
6. La funzione automatica invia le partite a `partite` e le convocazioni evento a `impegni`, includendo tipo, titolo, date e orari, luogo, struttura e note.
7. Per provare una nuova mail, verifica le righe nelle tabelle `partite` o `impegni` e che DireStats mostri l'impegno. Le note consentono fino a 4000 caratteri: esegui lo script aggiornato `supabase/impegni.sql` per applicare la modifica anche alla tabella esistente.

Se il sito segnala errori di salvataggio per i voti o per i rimborsi ricevuti, esegui `supabase/partite-voti-rimborsi.sql` nel SQL Editor di Supabase per verificare e, se necessario, aggiungere le colonne `voto` e `percepito`.

Per attivare il confronto stagionale sincronizzato, l'inserimento di ammonizioni/espulsioni e le note di correzione, esegui anche `supabase/stagioni-provvedimenti-correzioni.sql` nel SQL Editor. Lo script aggiunge le colonne alle partite e crea la tabella `obiettivi_focus` con policy RLS per salvare i tre focus personali dell'utente. Senza questa migrazione, i dati locali restano sul dispositivo e il sito segnala l'errore di sincronizzazione.

Per sincronizzare i focus corretti e quelli da correggere associati a ogni gara, esegui anche `supabase/focus-partita.sql` nel SQL Editor. I dati restano salvati localmente anche prima di applicare questa migrazione.

Per le gare, la funzione usa la stessa normalizzazione di categoria e lo stesso ID numerico generato dal sito. Una variazione con le stesse squadre, data e categoria aggiorna la riga esistente senza azzerare voto o rimborso già segnato come percepito. Gli eventi sono salvati con un identificativo stabile basato su data, orari e tipologia.

Attenzione: nella tabella attuale `id` è usato come identificativo globale. Prima di abilitare questa integrazione per più account, va verificato/aggiornato lo schema per consentire a utenti diversi di avere la stessa partita senza conflitti.

Non condividere lo script personalizzato: contiene una chiave che consente di scrivere nell'account DireStats che l'ha generata. Generando un nuovo codice, la chiave precedente viene invalidata. Gli ID delle gare restano compatibili fra dispositivi dello stesso account; se una gara con lo stesso ID appartiene già a un altro utente, l'importazione assegna un ID distinto.

## 9. Console amministratore

La console si apre toccando il nome utente in alto nel Profilo. Non cambia l’URL e non aggiunge una route pubblica o un link nella navigazione. L’accesso ai dati è comunque verificato sul server: conoscere il gesto per aprirla non concede privilegi.

1. Recupera l’UUID del tuo account da **Supabase → Authentication → Users**.
2. Dalla root del progetto, imposta l’UUID come secret server-side e distribuisci la funzione:

   ```powershell
   npx supabase secrets set DIRESTATS_ADMIN_USER_ID="UUID_DEL_TUO_ACCOUNT"
   npx supabase functions deploy admin-console
   ```

3. La funzione verifica il token Supabase dell’utente a ogni richiesta e confronta l’UUID con il secret. Non inserire l’UUID in variabili `VITE_*` o nel codice client.

La console mostra gli account e i dati salvati di partite, impegni, profilo e focus in sola lettura. Non consente di accedere come un altro utente, modificarne i dati o vedere la sua password. L’eliminazione di un account diverso dal proprio richiede di digitare l’email esatta e confermare l’operazione; la cancellazione Auth applica i vincoli `ON DELETE CASCADE` dello schema. Proteggi l’accesso al dashboard Supabase e al secret amministratore.
