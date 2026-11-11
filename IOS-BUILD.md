# Build iOS con GitHub Actions

Il workflow `.github/workflows/ios-unsigned.yml` compila il progetto Capacitor su un runner macOS di GitHub e allega un artefatto `DireStats-unsigned.ipa`.

## Avviare la build

- Un push sul branch `main` avvia automaticamente la build.
- In alternativa, da GitHub apri **Actions → Build iOS (unsigned) → Run workflow**.
- Al termine, apri la run completata e scarica l’artefatto `DireStats-ios-unsigned`.

Il nome dell’app è già configurato come **DireStats.** nel progetto Capacitor/iOS.

## Configurazione Supabase

Perché l’app possa autenticarsi e sincronizzare i dati, aggiungi in GitHub, sotto **Settings → Secrets and variables → Actions**, i repository secrets:

- `VITE_SUPABASE_URL`: URL del progetto Supabase.
- `VITE_SUPABASE_ANON_KEY`: chiave anon/publishable del client.

Non usare mai la `service_role` key nel client o in queste variabili. Il workflow si interrompe se i secrets non sono configurati, evitando di produrre un’app senza accesso a Supabase.

## Limite della build non firmata

Il workflow produce un pacchetto iOS compilato, ma senza firma digitale Apple. **Questo IPA non può essere installato direttamente su iPhone né pubblicato su App Store.** La creazione del file su GitHub non aggira il requisito di firma imposto da iOS.

Per installarlo su un iPhone serve una build firmata e un profilo di provisioning adatto al dispositivo. La distribuzione Ad Hoc e App Store richiede l’iscrizione all’Apple Developer Program; la firma gratuita tramite Apple ID personale richiede invece Xcode su macOS e va rinnovata periodicamente. La firma non è configurata in questo workflow perché il repository non dispone dei certificati e dei profili necessari.

I runner macOS di GitHub possono essere soggetti ai limiti e ai costi previsti dal piano del repository. Verifica la quota disponibile nelle impostazioni di fatturazione GitHub prima di affidarti a build frequenti.
