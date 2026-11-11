import { useState, type FormEvent } from 'react';
import type { Partita } from '../types/direstats';

interface ObiettiviFocusProps {
  id: string;
  obiettivi: string[];
  correzioniRecenti: Partita[];
  onChange: (indice: number, valore: string) => void;
  onAddFocus: (valore: string) => void;
  onSave: () => void;
  salvataggioInCorso: boolean;
  messaggio: string;
}

export function ObiettiviFocus({
  id,
  obiettivi,
  correzioniRecenti,
  onChange,
  onAddFocus,
  onSave,
  salvataggioInCorso,
  messaggio
}: ObiettiviFocusProps) {
  const [aggiuntaAperta, setAggiuntaAperta] = useState(false);
  const [nuovoFocus, setNuovoFocus] = useState('');

  const aggiungiFocus = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const valore = nuovoFocus.trim();
    if (!valore) return;
    onAddFocus(valore);
    setNuovoFocus('');
    setAggiuntaAperta(false);
  };

  return (
    <section className="direstats-focus-card" aria-labelledby={id}>
      <header className="direstats-focus-heading">
        <h2 id={id}>I tuoi focus</h2>
        <button
          type="button"
          className="direstats-focus-add direstats-icon-action"
          aria-label="Aggiungi un focus"
          aria-expanded={aggiuntaAperta}
          aria-controls={`${id}-add`}
          onClick={() => setAggiuntaAperta(aperta => !aperta)}
        >
          <span aria-hidden="true">{aggiuntaAperta ? '−' : '+'}</span>
        </button>
      </header>
      <div className="direstats-focus-fields">
        {obiettivi.map((obiettivo, indice) => (
          <label key={indice} className="direstats-focus-field">
            <span>{`Focus ${indice + 1}`}</span>
            <input
              type="text"
              maxLength={120}
              value={obiettivo}
              onChange={event => onChange(indice, event.target.value)}
              aria-label={`Focus ${indice + 1}`}
            />
          </label>
        ))}
      </div>
      <form
        id={`${id}-add`}
        className="direstats-focus-add-form"
        data-open={aggiuntaAperta}
        aria-hidden={!aggiuntaAperta}
        onSubmit={aggiungiFocus}
      >
        <input
          tabIndex={aggiuntaAperta ? 0 : -1}
          type="text"
          maxLength={120}
          value={nuovoFocus}
          onChange={event => setNuovoFocus(event.target.value)}
          placeholder="Scrivi un nuovo focus"
          aria-label="Nuovo focus"
          disabled={!aggiuntaAperta}
        />
        <button type="submit" disabled={!aggiuntaAperta || !nuovoFocus.trim() || salvataggioInCorso}>
          Aggiungi
        </button>
      </form>
      <div className="direstats-recent-corrections">
        <h3>Focus emersi nelle gare recenti</h3>
        {correzioniRecenti.length > 0 ? (
          <ul>
            {correzioniRecenti.map(partita => (
              <li key={partita.id}>
                <div className="direstats-correction-copy">
                  <strong>{partita.squadra1} — {partita.squadra2}</strong>
                  <span>{partita.data}</span>
                  <p>
                    {[
                      partita.notaCorrezione?.trim(),
                      (partita.focusDaCorreggere?.length ?? 0) > 0
                        ? `Altri focus: ${partita.focusDaCorreggere?.join(' · ')}`
                        : ''
                    ].filter(Boolean).join('\n')}
                  </p>
                </div>
                <span className={`direstats-correction-status${partita.correzioneVerificata ? ' is-done' : ''}`}>
                  {partita.correzioneVerificata ? 'Corretta' : 'Da correggere'}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="direstats-corrections-empty">Le note di correzione delle gare compariranno qui.</p>
        )}
      </div>
      <div className="direstats-focus-actions">
        {messaggio && <span role="status">{messaggio}</span>}
        <button type="button" onClick={onSave} disabled={salvataggioInCorso}>
          {salvataggioInCorso ? 'Salvataggio…' : 'Salva i focus'}
        </button>
      </div>
    </section>
  );
}
