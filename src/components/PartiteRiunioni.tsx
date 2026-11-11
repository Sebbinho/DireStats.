import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FiltroElenco, Impegno, Partita } from '../types/direstats';

interface PartiteRiunioniProps {
  partite: Partita[];
  impegni: Impegno[];
  filtro: FiltroElenco;
  onChangeFiltro: (filtro: FiltroElenco) => void;
  onAggiungi: (filtro: FiltroElenco) => void;
  dettaglioEspanso: string | null;
  dataDettaglioDaAprire: string | null;
  onCambiaDettaglio: (chiave: string) => void;
  onTogglePagamento: (partita: Partita) => void;
  onModificaPartita: (partita: Partita) => void;
  onSaveFocusPartita: (partita: Partita, focusCorretti: string[], focusDaCorreggere: string[]) => Promise<boolean>;
  onModificaImpegno: (impegno: Impegno) => void;
  obiettiviFocus: string[];
  dataDaDatabase: (data: string) => string;
  titoloImpegno: (impegno: Impegno) => string;
  etichettaImpegno: (tipo: Impegno['tipo']) => string;
  styles: Record<string, CSSProperties>;
  tema: {
    text: string;
    muted: string;
    accent: string;
    statusPaidBg: string;
    statusPendingBg: string;
    buttonSecondaryBg: string;
    surface: string;
  };
}

export function PartiteRiunioni({
  partite,
  impegni,
  filtro,
  onChangeFiltro,
  onAggiungi,
  dettaglioEspanso,
  dataDettaglioDaAprire,
  onCambiaDettaglio,
  onTogglePagamento,
  onModificaPartita,
  onSaveFocusPartita,
  onModificaImpegno,
  obiettiviFocus,
  dataDaDatabase,
  titoloImpegno,
  etichettaImpegno,
  styles: S,
  tema
}: PartiteRiunioniProps) {
  const elencoRef = useRef<HTMLDivElement | null>(null);
  const aggiuntaRef = useRef<HTMLDivElement | null>(null);
  const aggiuntaTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [menuAggiuntaAperto, setMenuAggiuntaAperto] = useState(false);

  const editorFocusPartita = (partita: Partita) => (
    <FocusPartita
      key={partita.id}
      partita={partita}
      obiettivi={obiettiviFocus}
      onSave={onSaveFocusPartita}
    />
  );

  const cambiaFiltro = (nuovoFiltro: FiltroElenco) => {
    onChangeFiltro(nuovoFiltro);
  };

  useEffect(() => {
    if (!dataDettaglioDaAprire) return;
    const frame = window.requestAnimationFrame(() => {
      const rows = elencoRef.current?.querySelectorAll<HTMLElement>('[data-match-id]');
      const id = dataDettaglioDaAprire.replace(/^(partita|impegno):/, '');
      Array.from(rows ?? []).find(row => row.dataset.matchId === id)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [dataDettaglioDaAprire, filtro]);

  useEffect(() => {
    if (!menuAggiuntaAperto) return;
    const chiudiFuori = (event: PointerEvent) => {
      if (event.target instanceof Node && !aggiuntaRef.current?.contains(event.target)) {
        setMenuAggiuntaAperto(false);
      }
    };
    const chiudiConEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuAggiuntaAperto(false);
      aggiuntaTriggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', chiudiFuori);
    document.addEventListener('keydown', chiudiConEscape);
    return () => {
      document.removeEventListener('pointerdown', chiudiFuori);
      document.removeEventListener('keydown', chiudiConEscape);
    };
  }, [menuAggiuntaAperto]);

  return (
    <div className="tab-content-scroll">
      <div className="direstats-list-heading">
        <div style={S.header}>
          <h1 style={{ ...S.title, margin: 0 }}>{filtro === 'partite' ? 'Partite' : 'Riunioni'}<span style={{ color: tema.accent }}>.</span></h1>
        </div>
        <div className="direstats-add-control" ref={aggiuntaRef}>
          <button
            ref={aggiuntaTriggerRef}
            type="button"
            className="direstats-add-button direstats-icon-action"
            aria-label="Aggiungi partita o riunione"
            aria-haspopup="menu"
            aria-expanded={menuAggiuntaAperto}
            aria-controls="direstats-add-menu"
            onClick={() => setMenuAggiuntaAperto(aperta => !aperta)}
          >
            <span aria-hidden="true">{menuAggiuntaAperto ? '−' : '+'}</span>
          </button>
          <div
            id="direstats-add-menu"
            className="direstats-add-menu"
            data-open={menuAggiuntaAperto}
            aria-hidden={!menuAggiuntaAperto}
            role="menu"
          >
            <button
              type="button"
              role="menuitem"
              disabled={!menuAggiuntaAperto}
              onClick={() => {
                setMenuAggiuntaAperto(false);
                onAggiungi('partite');
              }}
            >
              Nuova partita
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!menuAggiuntaAperto}
              onClick={() => {
                setMenuAggiuntaAperto(false);
                onAggiungi('riunioni');
              }}
            >
              Nuova riunione
            </button>
          </div>
        </div>
      </div>
      <div data-no-page-swipe className="direstats-segmented" data-selected={filtro} style={S.statsHeaderTabs} aria-label="Filtra elenco" onTouchStart={event => event.stopPropagation()}>
        <span
          aria-hidden="true"
          className="direstats-segment-indicator"
          style={{ width: 'calc((100% - 8px) / 2)', transform: `translateX(${filtro === 'partite' ? 0 : 100}%)` }}
        />
        {([
          { id: 'partite', label: 'Partite' },
          { id: 'riunioni', label: 'Riunioni' }
        ] as const).map(voce => (
          <button
            key={voce.id}
            type="button"
            aria-pressed={filtro === voce.id}
            data-active={filtro === voce.id}
            data-selected={filtro === voce.id}
            className="direstats-segment-button"
            onClick={() => cambiaFiltro(voce.id)}
            style={S.statsTabButton}
          >
            <span style={{
              color: filtro === voce.id ? '#fff' : tema.muted,
              WebkitTextFillColor: filtro === voce.id ? '#fff' : tema.muted,
              opacity: 1
            }}>
              {voce.label}
            </span>
          </button>
        ))}
      </div>
      <div data-no-page-swipe ref={elencoRef} className="direstats-panel-viewport" style={{ ...S.statsPages, gap: 0, touchAction: 'pan-y', overscrollBehaviorY: 'contain' }}>
        <div data-active={filtro === 'partite'} aria-hidden={filtro !== 'partite'} inert={filtro !== 'partite'} className="direstats-switch-panel" style={{ ...S.statsPage, position: filtro === 'partite' ? 'relative' : 'absolute', top: 0, left: 0, right: 0, zIndex: filtro === 'partite' ? 1 : 0, transform: `translateX(${(filtro === 'partite' ? 0 : -100)}%)` }}>
          <div style={S.cardListWrapper}>
            {partite.length === 0 ? (
              <div className="direstats-empty-state">
                <strong>Nessuna partita registrata</strong>
                <span>Aggiungi una gara con il pulsante +.</span>
              </div>
            ) : partite.map((partita, indice) => {
              const borderStyle = partite.length === 1
                ? { borderRadius: '18px' }
                : indice === 0
                  ? S.cardFirst
                  : indice === partite.length - 1
                    ? S.cardLast
                    : S.cardMiddle;
              const detailKey = `partita:${partita.id}`;
              const expanded = dettaglioEspanso === detailKey;
              const gialli = (partita.gialliS1 ?? 0) + (partita.gialliS2 ?? 0);
              const rossi = (partita.rossiS1 ?? 0) + (partita.rossiS2 ?? 0);

              return (
                <div key={partita.id} data-match-id={partita.id} data-detail-expansion-row style={{ ...S.expandableCard, ...borderStyle }}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={`Dettagli ${partita.squadra1} - ${partita.squadra2}`}
                    onClick={() => onCambiaDettaglio(detailKey)}
                    style={{ ...S.card, width: '100%', borderRadius: 0, cursor: 'pointer', color: tema.text, textAlign: 'left', fontFamily: 'inherit' }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={S.catBadge}>{partita.categoria}</div>
                      <div style={S.teams}>{partita.squadra1}<br />{partita.squadra2}</div>
                    </div>
                    <div style={S.cardRight}>
                      <div style={S.date}>{partita.data}</div>
                      <div style={S.price}>{partita.importo.toFixed(2)}€</div>
                      <div style={{
                        ...S.status,
                        color: partita.percepito ? tema.accent : tema.muted,
                        backgroundColor: partita.percepito ? tema.statusPaidBg : tema.statusPendingBg
                      }}>
                        {partita.percepito ? 'Pagato' : 'In attesa'}
                      </div>
                    </div>
                  </button>
                  <div className="direstats-expandable-content" style={{ ...S.expansionBody, gridTemplateRows: expanded ? '1fr' : '0fr', opacity: expanded ? 1 : 0 }}>
                    <div style={S.expansionInner}>
                      <div style={S.detailPill}>
                        <div style={S.detailGrid}>
                          <div><div style={S.detailLabel}>Categoria</div><div style={S.detailValue}>{partita.categoria}</div></div>
                          <div><div style={S.detailLabel}>Data</div><div style={S.detailValue}>{partita.data}</div></div>
                          <div><div style={S.detailLabel}>Partita</div><div style={S.detailValue}>{partita.squadra1} - {partita.squadra2}</div></div>
                          <div><div style={S.detailLabel}>Rimborso</div><div style={S.detailValue}>{partita.importo.toFixed(2)}€</div></div>
                          <div><div style={S.detailLabel}>Distanza</div><div style={S.detailValue}>{partita.km ?? 0} km</div></div>
                          <div><div style={S.detailLabel}>Voto</div><div style={S.detailValue}>{partita.voto ? partita.voto.toFixed(2) : '—'}</div></div>
                          <div><div style={S.detailLabel}>Ammonizioni</div><div style={S.detailValue}>{gialli}</div></div>
                          <div><div style={S.detailLabel}>Espulsioni</div><div style={S.detailValue}>{rossi}</div></div>
                          {partita.notaCorrezione && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              <div style={S.detailLabel}>Da correggere</div>
                              <div style={S.notesPreview}>{partita.notaCorrezione}</div>
                              <div className="direstats-goal-status">
                                {partita.correzioneVerificata ? 'Correzione completata' : 'Da verificare alla prossima gara'}
                              </div>
                            </div>
                          )}
                        </div>
                        {expanded && editorFocusPartita(partita)}
                        <div style={{ ...S.paymentToggleRow, marginBottom: 0 }}>
                          <span style={{ color: tema.text, fontWeight: '700' }}>Rimborso ricevuto</span>
                          <button
                            type="button"
                            aria-label={partita.percepito ? 'Segna rimborso come non ricevuto' : 'Segna rimborso come ricevuto'}
                            aria-pressed={partita.percepito}
                            onClick={() => onTogglePagamento(partita)}
                            style={{
                              width: '40px', height: '22px', border: 'none', borderRadius: '20px', padding: '2px',
                              backgroundColor: partita.percepito ? tema.accent : tema.buttonSecondaryBg,
                              display: 'flex', alignItems: 'center', overflow: 'hidden', isolation: 'isolate',
                              transition: 'background-color 0.3s ease', cursor: 'pointer', flexShrink: 0
                            }}
                          >
                            <span aria-hidden="true" style={{
                              width: '18px', height: '18px', backgroundColor: tema.surface, borderRadius: '50%',
                              transition: 'transform 0.3s ease', flexShrink: 0,
                              transform: partita.percepito ? 'translateX(18px)' : 'translateX(0)'
                            }} />
                          </button>
                          <button type="button" style={S.detailButton} onClick={() => onModificaPartita(partita)}>Modifica</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div data-active={filtro === 'riunioni'} aria-hidden={filtro !== 'riunioni'} inert={filtro !== 'riunioni'} className="direstats-switch-panel" style={{ ...S.statsPage, position: filtro === 'riunioni' ? 'relative' : 'absolute', top: 0, left: 0, right: 0, zIndex: filtro === 'riunioni' ? 1 : 0, transform: `translateX(${(filtro === 'riunioni' ? 0 : 100)}%)` }}>
          <div style={S.cardListWrapper}>
            {impegni.length === 0 ? (
              <div className="direstats-empty-state">
                <strong>Nessun impegno registrato</strong>
                <span>Aggiungi una riunione o un evento con il pulsante +.</span>
              </div>
            ) : impegni.map((impegno, indice, lista) => {
              const borderStyle = lista.length === 1
                ? { borderRadius: '18px' }
                : indice === 0
                  ? S.cardFirst
                  : indice === lista.length - 1
                    ? S.cardLast
                    : S.cardMiddle;
              const detailKey = `impegno:${impegno.id}`;
              const expanded = dettaglioEspanso === detailKey;

              return (
                <div key={impegno.id} data-match-id={impegno.id} data-detail-expansion-row style={{ ...S.expandableCard, ...borderStyle }}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={`Dettagli ${titoloImpegno(impegno)}`}
                    style={{ ...S.eventCard, borderRadius: 0 }}
                    onClick={() => onCambiaDettaglio(detailKey)}
                  >
                    <div style={S.eventInfo}>
                      <div style={S.eventTitle} title={titoloImpegno(impegno)}>{titoloImpegno(impegno)}</div>
                      <div style={S.eventDetails} title={impegno.note || etichettaImpegno(impegno.tipo)}>{impegno.note || etichettaImpegno(impegno.tipo)}</div>
                    </div>
                    <div style={{ ...S.cardRight, flexShrink: 0, gap: '3px', justifyContent: 'flex-start' }}>
                      <div style={S.eventDate}>{dataDaDatabase(impegno.data)}</div>
                      {impegno.ora && <div style={S.eventDate}>{impegno.ora}{impegno.oraFine ? ` - ${impegno.oraFine}` : ''}</div>}
                      {impegno.luogo && <div style={S.eventLocation} title={impegno.luogo}>{impegno.luogo}</div>}
                    </div>
                  </button>
                  <div className="direstats-expandable-content" style={{ ...S.expansionBody, gridTemplateRows: expanded ? '1fr' : '0fr', opacity: expanded ? 1 : 0 }}>
                    <div style={S.expansionInner}>
                      <div style={S.detailPill}>
                        <div style={S.detailGrid}>
                          <div><div style={S.detailLabel}>Tipo / Titolo</div><div style={S.detailValue}>{titoloImpegno(impegno)}</div></div>
                          <div><div style={S.detailLabel}>Data</div><div style={S.detailValue}>{dataDaDatabase(impegno.data)}</div></div>
                          <div><div style={S.detailLabel}>Orario</div><div style={S.detailValue}>{impegno.ora || '—'}{impegno.oraFine ? ` – ${impegno.oraFine}` : ''}</div></div>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <div style={S.detailLabel}>Luogo</div>
                            <div style={{ ...S.detailValue, whiteSpace: 'pre-wrap' }}>{impegno.luogo || 'Non specificato'}</div>
                          </div>
                          <div style={{ gridColumn: '1 / -1' }}>
                            <div style={S.detailLabel}>Note</div>
                            <div style={S.notesPreview}>{impegno.note || 'Nessuna nota.'}</div>
                          </div>
                        </div>
                        <div style={S.detailActions}>
                          <button type="button" style={S.detailButton} onClick={() => onModificaImpegno(impegno)}>Modifica</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface FocusPartitaProps {
  partita: Partita;
  obiettivi: string[];
  onSave: (partita: Partita, focusCorretti: string[], focusDaCorreggere: string[]) => Promise<boolean>;
}

function FocusPartita({ partita, obiettivi, onSave }: FocusPartitaProps) {
  const [focusCorretti, setFocusCorretti] = useState<string[]>(partita.focusCorretti ?? []);
  const [focusDaCorreggere, setFocusDaCorreggere] = useState((partita.focusDaCorreggere ?? []).join('\n'));
  const [modificato, setModificato] = useState(false);
  const [salvataggio, setSalvataggio] = useState(false);

  const obiettiviVisibili = [...new Set([
    ...obiettivi.map(obiettivo => obiettivo.trim()).filter(Boolean),
    ...(partita.focusCorretti ?? [])
  ])];

  const toggleFocusCorretto = (focus: string) => {
    setFocusCorretti(correnti => correnti.includes(focus)
      ? correnti.filter(valore => valore !== focus)
      : [...correnti, focus]);
    setModificato(true);
  };

  const salvaFocus = async () => {
    if (!modificato || salvataggio) return;
    setSalvataggio(true);
    try {
      const altriFocus = [...new Set(focusDaCorreggere.split(/\r?\n/).map(valore => valore.trim()).filter(Boolean))];
      const salvato = await onSave(partita, focusCorretti, altriFocus);
      if (salvato) setModificato(false);
    } finally {
      setSalvataggio(false);
    }
  };

  return (
    <section className="direstats-match-focus" data-no-page-swipe aria-label={`Focus della gara ${partita.squadra1} - ${partita.squadra2}`}>
      <div className="direstats-match-focus-heading">
        <div>
          <strong>Focus di questa gara</strong>
          <span>Seleziona quelli corretti e annota i prossimi.</span>
        </div>
      </div>
      {obiettiviVisibili.length > 0 ? (
        <fieldset className="direstats-match-focus-options">
          <legend>Focus corretti</legend>
          {obiettiviVisibili.map(focus => (
            <label key={focus}>
              <input
                type="checkbox"
                checked={focusCorretti.includes(focus)}
                onChange={() => toggleFocusCorretto(focus)}
              />
              <span>{focus}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="direstats-match-focus-empty">Aggiungi prima un focus personale o scrivine uno qui sotto.</p>
      )}
      <label className="direstats-match-focus-note">
        <span>Altri focus da correggere</span>
        <textarea
          value={focusDaCorreggere}
          onChange={event => {
            setFocusDaCorreggere(event.target.value);
            setModificato(true);
          }}
          placeholder="Un focus per riga"
          rows={2}
          maxLength={1000}
        />
      </label>
      <div className="direstats-match-focus-actions">
        <button type="button" onClick={() => { void salvaFocus(); }} disabled={!modificato || salvataggio}>
          {salvataggio ? 'Salvataggio…' : 'Salva focus'}
        </button>
      </div>
    </section>
  );
}
