import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type UIEvent } from 'react';
import type { Impegno, Partita } from '../types/direstats';
import { GraficoLinee, type SerieGrafico } from './GraficoLinee';
import { annoInizioStagione as annoStagioneDaData, dataGaraInLocale, indiceMeseStagione, isCoppaAmichevole, MESI_STAGIONE } from '../lib/stagioni';

interface HomeDashboardProps {
  partite: Partita[];
  impegni: Impegno[];
  username: string;
  stagioneCorrente: string;
  annoInizioStagione: number | null;
  gareStagione: number;
  mediaVotoStagione: string;
  rimborsiStagione: string;
  provvedimentiStagione: number;
  onApriElenco: (tipo: 'partite' | 'riunioni') => void;
  theme: {
    text: string;
    muted: string;
    surface: string;
    border: string;
    accent: string;
    background: string;
  };
  quiz: ReactNode;
}

function dataLocale(data: string): string {
  return dataGaraInLocale(data)?.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }) ?? data;
}

type Prossimo = { tipo: 'partita'; data: Date; partita: Partita } |
  { tipo: 'impegno'; data: Date; impegno: Impegno };

function dataOrdinamento(data: Date, ora?: string): number {
  const valore = new Date(data);
  const matchOra = ora?.match(/^(\d{1,2}):(\d{2})$/);
  if (matchOra) valore.setHours(Number(matchOra[1]), Number(matchOra[2]), 0, 0);
  return valore.getTime();
}

function prossimoImpegno(partite: Partita[], impegni: Impegno[]): Prossimo | null {
  const oggi = new Date();
  oggi.setHours(0, 0, 0, 0);
  const prossimi: Prossimo[] = [
    ...partite.flatMap(partita => {
      const data = dataGaraInLocale(partita.data);
      return data && data >= oggi ? [{ tipo: 'partita' as const, data, partita }] : [];
    }),
    ...impegni.flatMap(impegno => {
      const data = dataGaraInLocale(impegno.data);
      return data && data >= oggi ? [{ tipo: 'impegno' as const, data, impegno }] : [];
    })
  ];
  return prossimi.sort((a, b) =>
    dataOrdinamento(a.data, a.tipo === 'impegno' ? a.impegno.ora : undefined) -
    dataOrdinamento(b.data, b.tipo === 'impegno' ? b.impegno.ora : undefined)
  )[0] ?? null;
}

function metricStyle(theme: HomeDashboardProps['theme']): CSSProperties {
  return {
    backgroundColor: theme.surface,
    color: theme.text
  };
}

export function HomeDashboard({
  partite,
  impegni,
  username,
  stagioneCorrente,
  annoInizioStagione,
  gareStagione,
  mediaVotoStagione,
  rimborsiStagione,
  provvedimentiStagione,
  onApriElenco,
  theme,
  quiz
}: HomeDashboardProps) {
  const [panoramicaEspansa, setPanoramicaEspansa] = useState(false);
  const [graficoPanoramicaAttivo, setGraficoPanoramicaAttivo] = useState(0);
  const graficiPanoramicaRef = useRef<HTMLDivElement | null>(null);
  const graficiPanoramicaDragRef = useRef<{ pointerId: number; startX: number; startScrollLeft: number; trascinato: boolean } | null>(null);
  const prossimo = useMemo(() => prossimoImpegno(partite, impegni), [partite, impegni]);
  const seriePanoramica = useMemo(() => {
    const campionatoMensile = Array.from({ length: MESI_STAGIONE.length }, () => 0);
    const coppeMensile = Array.from({ length: MESI_STAGIONE.length }, () => 0);
    const rimborsiMensili = Array.from({ length: MESI_STAGIONE.length }, () => 0);

    partite.forEach(partita => {
      const data = dataGaraInLocale(partita.data);
      if (!data || annoStagioneDaData(data) !== annoInizioStagione) return;
      const mese = indiceMeseStagione(data);
      (isCoppaAmichevole(partita.categoria) ? coppeMensile : campionatoMensile)[mese]++;
      rimborsiMensili[mese] += partita.importo || 0;
    });

    const cumulativo = (valori: number[]) => {
      let totale = 0;
      return valori.map(valore => (totale += valore));
    };
    const competizioni: SerieGrafico[] = [
      { nome: 'Campionato', colore: '#30d158', valori: cumulativo(campionatoMensile) },
      { nome: 'Coppe e amichevoli', colore: '#0a84ff', valori: cumulativo(coppeMensile) }
    ];
    const rimborsi: SerieGrafico[] = [
      { nome: 'Rimborsi', colore: '#bf5af2', valori: cumulativo(rimborsiMensili) }
    ];
    return { competizioni, rimborsi };
  }, [annoInizioStagione, partite]);
  const prossimaPartita = prossimo?.tipo === 'partita' ? prossimo.partita : null;
  const prossimoEvento = prossimo?.tipo === 'impegno' ? prossimo.impegno : null;
  const graficiPanoramica = [
    { titolo: 'Partite per competizione', serie: seriePanoramica.competizioni },
    { titolo: 'Rimborsi', serie: seriePanoramica.rimborsi }
  ];
  const iniziaTrascinamentoGrafici = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    if (event.target instanceof Element && event.target.closest('button, .direstats-chart-scroll')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    graficiPanoramicaDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: event.currentTarget.scrollLeft,
      trascinato: false
    };
  };
  const aggiornaTrascinamentoGrafici = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = graficiPanoramicaDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = event.clientX - drag.startX;
    if (!drag.trascinato && Math.abs(delta) < 12) return;
    drag.trascinato = true;
    event.currentTarget.dataset.dragging = 'true';
    event.preventDefault();
    event.currentTarget.scrollLeft = drag.startScrollLeft - delta * 0.8;
  };
  const terminaTrascinamentoGrafici = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (graficiPanoramicaDragRef.current?.pointerId !== event.pointerId) return;
    graficiPanoramicaDragRef.current = null;
    delete event.currentTarget.dataset.dragging;
  };
  const aggiornaGraficoPanoramicaAttivo = (event: UIEvent<HTMLDivElement>) => {
    const track = event.currentTarget;
    const slide = track.querySelector<HTMLElement>('.direstats-chart-slide');
    if (!slide) return;
    const passo = slide.getBoundingClientRect().width + 12;
    const index = Math.max(0, Math.min(graficiPanoramica.length - 1, Math.round(track.scrollLeft / passo)));
    setGraficoPanoramicaAttivo(current => current === index ? current : index);
  };
  const vaiAlGraficoPanoramica = (index: number) => {
    const track = graficiPanoramicaRef.current;
    const slide = track?.querySelector<HTMLElement>('.direstats-chart-slide');
    if (!track || !slide) return;
    track.scrollTo({ left: index * (slide.getBoundingClientRect().width + 12), behavior: 'smooth' });
    setGraficoPanoramicaAttivo(index);
  };
  const titoloProssimo = prossimaPartita
    ? 'Prossima partita'
    : prossimoEvento?.tipo === 'riunione'
      ? 'Prossima riunione'
      : prossimoEvento
        ? 'Prossimo impegno'
        : 'Pronto per la prossima designazione?';
  const contenutoProssimo = (
    <>
      <div>
        <p className="direstats-eyebrow">Prossimo impegno</p>
        <h2 id="direstats-next-title" style={prossimo ? { color: theme.accent } : undefined}>
          {titoloProssimo}
        </h2>
        {prossimaPartita ? (
          <>
            <p className="direstats-next-date">{dataLocale(prossimaPartita.data)}{prossimaPartita.categoria ? ` · ${prossimaPartita.categoria}` : ''}</p>
            <p className="direstats-next-teams">
              <span>{prossimaPartita.squadra1}</span>
              <span>{prossimaPartita.squadra2}</span>
            </p>
          </>
        ) : prossimoEvento ? (
          <>
            <p className="direstats-next-date">{dataLocale(prossimoEvento.data)}{prossimoEvento.ora ? ` · ${prossimoEvento.ora}` : ''}</p>
            <p className="direstats-next-teams">{prossimoEvento.titolo}</p>
          </>
        ) : (
          <p className="direstats-next-date">Aggiungi una gara o una riunione per iniziare.</p>
        )}
      </div>
      {prossimo && <span className="direstats-next-icon direstats-icon-action" aria-hidden="true">↗</span>}
    </>
  );

  return (
    <div className="tab-content-scroll direstats-home" style={{ paddingBottom: 'calc(120px + env(safe-area-inset-bottom, 0px))' }}>
      <header className="direstats-home-heading">
        <h1 style={{ color: theme.text }}>
          Ciao{username ? `, ${username}` : ''}<span style={{ color: theme.accent }}>.</span>
        </h1>
      </header>

      {prossimo ? (
        <button
          type="button"
          className="direstats-next-card"
          data-no-page-swipe
          aria-labelledby="direstats-next-title"
          onClick={() => onApriElenco(prossimo.tipo === 'partita' ? 'partite' : 'riunioni')}
        >
          {contenutoProssimo}
        </button>
      ) : (
        <section className="direstats-next-card" aria-labelledby="direstats-next-title">
          {contenutoProssimo}
        </section>
      )}

      <section className="direstats-home-section" aria-labelledby="direstats-overview-title">
        <div className="direstats-section-heading">
          <button
            type="button"
            className="direstats-overview-toggle"
            aria-expanded={panoramicaEspansa}
            aria-controls="direstats-overview-content"
            onClick={() => setPanoramicaEspansa(expansa => !expansa)}
          >
            <span id="direstats-overview-title">Panoramica stagione</span>
            <span className="direstats-overview-chevron" data-expanded={panoramicaEspansa} aria-hidden="true" />
          </button>
          <span>{stagioneCorrente}</span>
        </div>
        <div id="direstats-overview-content" className="direstats-overview-content">
          <div className="direstats-overview-grid">
            <div className="direstats-overview-item" style={metricStyle(theme)}>
              <span>Gare</span><strong>{gareStagione}</strong>
            </div>
            <div className="direstats-overview-item" style={metricStyle(theme)}>
              <span>Voto medio</span><strong>{mediaVotoStagione}</strong>
            </div>
            <div className="direstats-overview-item" style={metricStyle(theme)}>
              <span>Rimborsi</span><strong>{rimborsiStagione}€</strong>
            </div>
            <div className="direstats-overview-item" style={metricStyle(theme)}>
              <span>Provvedimenti</span><strong>{provvedimentiStagione}</strong>
            </div>
          </div>
          {panoramicaEspansa && (
            <section className="direstats-home-season-carousel-section" aria-label="Grafici della panoramica stagione">
              <div
                className="direstats-chart-carousel"
                ref={graficiPanoramicaRef}
                data-no-page-swipe
                aria-label="Grafici della stagione"
                onScroll={aggiornaGraficoPanoramicaAttivo}
                onPointerDown={iniziaTrascinamentoGrafici}
                onPointerMove={aggiornaTrascinamentoGrafici}
                onPointerUp={terminaTrascinamentoGrafici}
                onPointerCancel={terminaTrascinamentoGrafici}
              >
                {graficiPanoramica.map((grafico, index) => (
                  <div key={grafico.titolo} className="direstats-chart-slide">
                    <GraficoLinee
                      titolo={grafico.titolo}
                      unita={index === 0 ? 'gare cumulative nella stagione' : 'euro cumulativi nella stagione'}
                      etichette={[...MESI_STAGIONE]}
                      serie={grafico.serie}
                      formattaValore={index === 1 ? valore => `${valore.toFixed(0)}€` : undefined}
                    />
                  </div>
                ))}
              </div>
              <div className="direstats-chart-dots" aria-label="Seleziona grafico della stagione">
                {graficiPanoramica.map((grafico, index) => (
                  <button
                    key={grafico.titolo}
                    type="button"
                    aria-label={`Grafico ${index + 1}: ${grafico.titolo}`}
                    aria-current={graficoPanoramicaAttivo === index ? 'true' : undefined}
                    onClick={() => vaiAlGraficoPanoramica(index)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </section>

      <section className="direstats-home-section" aria-label="Quiz tecnico">
        {quiz}
      </section>
    </div>
  );
}
