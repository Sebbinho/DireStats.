import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import codiceAppsScript from '../../supabase/convocazioni-sinfonia.gs?raw';

interface AutomazioneTutorialProps {
  theme: 'dark' | 'light';
  client: SupabaseClient;
  onClose: () => void;
}

async function copiaTesto(testo: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(testo);
    return;
  }
  const area = document.createElement('textarea');
  area.value = testo;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  let copiato: boolean;
  try {
    area.select();
    copiato = document.execCommand('copy');
  } finally {
    area.remove();
  }
  if (!copiato) throw new Error('La copia automatica non è disponibile in questo browser.');
}

export function AutomazioneTutorial({ theme, client, onClose }: AutomazioneTutorialProps) {
  const [statoCopia, setStatoCopia] = useState<'idle' | 'copiato' | 'errore' | 'caricamento'>('idle');

  const generaECopiaCodice = async () => {
    setStatoCopia('caricamento');
    try {
      const { data, error } = await client.functions.invoke<{ token: string }>('automazione-config', {
        body: { action: 'genera-token' }
      });
      if (error) throw error;
      if (!data?.token) throw new Error('Il server non ha restituito la chiave di automazione.');
      const codicePersonalizzato = codiceAppsScript
        .replace('%%DIRESTATS_FUNCTION_URL%%', `${import.meta.env.VITE_SUPABASE_URL || 'https://sendrpmvlwcexqinkivh.supabase.co'}/functions/v1/sincronizza-partita`)
        .replace('%%DIRESTATS_TOKEN%%', data.token);
      await copiaTesto(codicePersonalizzato);
      setStatoCopia('copiato');
    } catch (error) {
      console.error('Generazione o copia dello script Apps Script non riuscita:', error);
      setStatoCopia('errore');
    }
  };

  return (
    <main className="direstats-app direstats-automation-page" data-theme={theme}>
      <header className="direstats-automation-header">
        <button type="button" className="direstats-automation-back" onClick={onClose}>
          <span aria-hidden="true">‹</span> Impostazioni
        </button>
        <p className="direstats-eyebrow">Google Apps Script</p>
        <h1>Automazione</h1>
        <p>Sincronizza le nuove designazioni ricevute via email con DireStats e Google Calendar.</p>
      </header>

      <section className="direstats-automation-card">
        <div className="direstats-automation-section-heading">
          <div>
            <p className="direstats-eyebrow">Configurazione</p>
            <h2>Attiva lo script</h2>
          </div>
          <button
            type="button"
            className="direstats-automation-copy"
            disabled={statoCopia === 'caricamento'}
            onClick={() => { void generaECopiaCodice(); }}
          >
            {statoCopia === 'caricamento'
              ? 'Preparo il codice…'
              : statoCopia === 'copiato'
                ? 'Rigenera e copia'
                : 'Genera e copia'}
          </button>
        </div>
        {statoCopia === 'errore' && (
          <p className="direstats-automation-error" role="alert">
            Non è stato possibile preparare o copiare il codice. Verifica la connessione e riprova; se la generazione è riuscita ma la copia no, la chiave precedente è stata invalidata.
          </p>
        )}
        {statoCopia === 'copiato' && (
          <p className="direstats-automation-success" role="status">Codice personalizzato copiato. Incollalo nell’editor Apps Script e avvia <code>setup</code>.</p>
        )}
        <ol className="direstats-automation-steps">
          <li>
            <strong>Genera il codice personale</strong>
            <span>Premi “Genera e copia”: DireStats crea una chiave privata legata al tuo account e la inserisce nello script copiato. Non condividerlo, perché consente di importare dati nel tuo account.</span>
          </li>
          <li>
            <strong>Apri Google Apps Script</strong>
            <span>Vai su <a href="https://script.google.com/" target="_blank" rel="noopener noreferrer">script.google.com</a> con l’account Gmail che riceve le convocazioni, crea un progetto e incolla il codice. Non devi configurare fuso orario o proprietà.</span>
          </li>
          <li>
            <strong>Avvia una volta</strong>
            <span>Seleziona <code>setup</code> e premi Esegui. Concedi a Google i permessi richiesti per leggere Gmail, aggiornare Calendar e collegarsi a DireStats. Da quel momento il controllo è automatico ogni 5 minuti.</span>
          </li>
        </ol>
      </section>

      <aside className="direstats-automation-warning" role="note">
        <strong>La chiave è personale</strong>
        <p>Ogni script è associato solo al tuo account DireStats. Generare un nuovo codice invalida quello precedente: se lo rigeneri, sostituisci anche il codice nel progetto Apps Script. Non inviare lo script personalizzato ad altre persone.</p>
      </aside>

      <section className="direstats-automation-card">
        <p className="direstats-eyebrow">Da sapere</p>
        <h2>Quali email vengono lette</h2>
        <p>Lo script cerca in Gmail le email recenti di Sinfonia4You relative a gare ed eventi. Crea o aggiorna l’evento in Google Calendar e invia i dati al tuo account DireStats. Le date usano automaticamente il fuso orario di Roma.</p>
      </section>
    </main>
  );
}
