import type { CSSProperties } from 'react';

export interface SerieGrafico {
  nome: string;
  colore: string;
  valori: (number | null)[];
}

interface GraficoLineeProps {
  titolo: string;
  unita: string;
  etichette: string[];
  serie: SerieGrafico[];
  formattaValore?: (valore: number) => string;
  scalaY?: { minimo: number; massimo: number; passo: number };
}

const viewWidth = 640;
const viewHeight = 252;
const margini = { top: 18, right: 18, bottom: 38, left: 48 };
const coloriTesto: CSSProperties = { fill: 'currentColor', fontFamily: 'inherit', fontSize: 10 };

export function GraficoLinee({ titolo, unita, etichette, serie, formattaValore, scalaY }: GraficoLineeProps) {
  const valoriPresenti = serie.flatMap(voce => voce.valori.filter((valore): valore is number =>
    valore !== null && Number.isFinite(valore)
  ));
  const massimo = Math.max(1, ...valoriPresenti);
  const scala = Math.pow(10, Math.floor(Math.log10(massimo)));
  const passo = Math.max(scala / 2, Math.ceil((massimo / 4) / (scala / 2)) * scala / 2);
  const minimoAsse = scalaY?.minimo ?? 0;
  const massimoAsse = scalaY?.massimo ?? Math.ceil(massimo / passo) * passo;
  const passoAsse = scalaY?.passo ?? massimoAsse / 4;
  const tickCount = Math.round((massimoAsse - minimoAsse) / passoAsse);
  const areaLarghezza = viewWidth - margini.left - margini.right;
  const areaAltezza = viewHeight - margini.top - margini.bottom;
  const x = (indice: number) => margini.left + (etichette.length <= 1 ? areaLarghezza / 2 : (indice / (etichette.length - 1)) * areaLarghezza);
  const y = (valore: number) => margini.top + areaAltezza - ((valore - minimoAsse) / (massimoAsse - minimoAsse)) * areaAltezza;
  const formatta = formattaValore ?? (valore => `${valore}`);

  const percorsoSerie = (valori: (number | null)[]) => {
    let percorso = '';
    let segmentoAperto = false;
    valori.forEach((valore, indice) => {
      if (valore === null || !Number.isFinite(valore)) {
        segmentoAperto = false;
        return;
      }
      percorso += `${segmentoAperto ? 'L' : 'M'} ${x(indice)} ${y(valore)} `;
      segmentoAperto = true;
    });
    return percorso.trim();
  };

  return (
    <section className="direstats-chart-card" aria-label={`${titolo}, ${unita}`}>
      <h2 className="direstats-chart-title">{titolo}</h2>
      {valoriPresenti.length === 0 ? (
        <p className="direstats-chart-empty">Non ci sono ancora dati per questo grafico.</p>
      ) : (
        <>
          <div className="direstats-chart-scroll" data-no-page-swipe>
            <svg
              className="direstats-line-chart"
              viewBox={`0 0 ${viewWidth} ${viewHeight}`}
              role="img"
              aria-label={`${titolo}. ${serie.map(voce => `${voce.nome}: ${voce.valori.map((valore, indice) => valore === null ? null : `${etichette[indice]} ${formatta(valore)}`).filter(Boolean).join(', ')}`).join('. ')}`}
            >
              {Array.from({ length: tickCount + 1 }, (_, indice) => {
                const valore = massimoAsse - passoAsse * indice;
                const coordinataY = y(valore);
                return (
                  <g key={indice}>
                    <line x1={margini.left} x2={viewWidth - margini.right} y1={coordinataY} y2={coordinataY} className="direstats-chart-gridline" />
                    <text x={margini.left - 8} y={coordinataY + 3} textAnchor="end" style={coloriTesto} className="direstats-chart-axis-label">
                      {formatta(valore)}
                    </text>
                  </g>
                );
              })}
              {etichette.map((etichetta, indice) => (
                <text key={`${etichetta}-${indice}`} x={x(indice)} y={viewHeight - 12} textAnchor="middle" style={coloriTesto} className="direstats-chart-axis-label">
                  {etichetta}
                </text>
              ))}
              {serie.map(voce => (
                <g key={voce.nome}>
                  {percorsoSerie(voce.valori) && (
                    <path d={percorsoSerie(voce.valori)} fill="none" stroke={voce.colore} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="direstats-chart-line" />
                  )}
                  {voce.valori.map((valore, indice) => valore === null || !Number.isFinite(valore) ? null : (
                    <circle
                      key={`${voce.nome}-${indice}`}
                      cx={x(indice)}
                      cy={y(valore)}
                      r="3.5"
                      fill={voce.colore}
                      stroke="var(--chart-surface)"
                      strokeWidth="2"
                    >
                      <title>{`${voce.nome}, ${etichette[indice]}: ${formatta(valore)}`}</title>
                    </circle>
                  ))}
                </g>
              ))}
            </svg>
          </div>
          <ul className="direstats-chart-legend" aria-label="Legenda">
            {serie.map(voce => (
              <li key={voce.nome}>
                <span aria-hidden="true" style={{ backgroundColor: voce.colore }} />
                {voce.nome}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
