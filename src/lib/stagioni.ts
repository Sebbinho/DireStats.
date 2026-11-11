export interface DatiGaraStagione {
  data: string;
  voto?: number;
  importo: number;
  gialliS1?: number;
  rossiS1?: number;
  gialliS2?: number;
  rossiS2?: number;
}

export const MESI_STAGIONE = ['Set', 'Ott', 'Nov', 'Dic', 'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug'] as const;

export function isCoppaAmichevole(categoria: string): boolean {
  return /\b(?:COPPA|AMICHEVOL[EI]|TORNEO|MEMORIAL|ALLENAMENTO)\b/i.test(categoria);
}

export interface StagionePartite {
  annoInizio: number;
  etichetta: string;
  gare: number[];
  voti: (number | null)[];
  rimborsi: number[];
  provvedimenti: number[];
}

export function dataGaraInLocale(data: string): Date | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(data.trim());
  const italiana = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(data.trim());
  const anno = Number(iso?.[1] ?? italiana?.[3]);
  const mese = Number(iso?.[2] ?? italiana?.[2]);
  const giorno = Number(iso?.[3] ?? italiana?.[1]);
  if (!Number.isInteger(anno) || !Number.isInteger(mese) || !Number.isInteger(giorno)) return null;
  const dataGara = new Date(anno, mese - 1, giorno);
  if (dataGara.getFullYear() !== anno || dataGara.getMonth() !== mese - 1 || dataGara.getDate() !== giorno) return null;
  return dataGara;
}

export function annoInizioStagione(data: Date): number | null {
  const mese = data.getMonth();
  if (mese >= 8) return data.getFullYear();
  if (mese < 6 || (mese === 6 && data.getDate() <= 15)) return data.getFullYear() - 1;
  return null;
}

function etichettaStagione(annoInizio: number): string {
  return `${annoInizio}/${String(annoInizio + 1).slice(-2)}`;
}

export function aggregaStagioni(
  partite: DatiGaraStagione[],
  oggi = new Date()
): StagionePartite[] {
  const stagioneCorrente = annoInizioStagione(oggi) ??
    (oggi.getMonth() === 6 && oggi.getDate() > 15 || oggi.getMonth() === 7
      ? oggi.getFullYear()
      : oggi.getFullYear() - 1);
  const garePerStagione = new Map<number, { gara: DatiGaraStagione; mese: number }[]>();

  for (const gara of partite) {
    const data = dataGaraInLocale(gara.data);
    if (!data) continue;
    const annoInizio = annoInizioStagione(data);
    if (annoInizio === null) continue;
    const mese = data.getMonth() >= 8 ? data.getMonth() - 8 : data.getMonth() + 4;
    const stagione = garePerStagione.get(annoInizio) ?? [];
    stagione.push({ gara, mese });
    garePerStagione.set(annoInizio, stagione);
  }

  const anni = [...new Set([...garePerStagione.keys(), stagioneCorrente])]
    .filter(anno => anno <= stagioneCorrente)
    .sort((a, b) => b - a)
    .slice(0, 5)
    .sort((a, b) => a - b);

  return anni.map(annoInizio => {
    const gareMensili = Array.from({ length: MESI_STAGIONE.length }, () => 0);
    const totaliVoti = Array.from({ length: MESI_STAGIONE.length }, () => 0);
    const conteggiVoti = Array.from({ length: MESI_STAGIONE.length }, () => 0);
    const rimborsiMensili = Array.from({ length: MESI_STAGIONE.length }, () => 0);
    const provvedimentiMensili = Array.from({ length: MESI_STAGIONE.length }, () => 0);

    for (const { gara, mese } of garePerStagione.get(annoInizio) ?? []) {
      gareMensili[mese] += 1;
      const voto = gara.voto ?? 0;
      if (voto > 0) {
        totaliVoti[mese] += voto;
        conteggiVoti[mese] += 1;
      }
      rimborsiMensili[mese] += gara.importo || 0;
      provvedimentiMensili[mese] += (gara.gialliS1 ?? 0) + (gara.rossiS1 ?? 0) +
        (gara.gialliS2 ?? 0) + (gara.rossiS2 ?? 0);
    }

    let gareCumulate = 0;
    let rimborsiCumulati = 0;
    let provvedimentiCumulati = 0;
    let totaleVoti = 0;
    let conteggioVoti = 0;
    const gare = gareMensili.map(valore => (gareCumulate += valore));
    const voti = totaliVoti.map((valore, mese) => {
      totaleVoti += valore;
      conteggioVoti += conteggiVoti[mese];
      return conteggioVoti > 0 ? totaleVoti / conteggioVoti : null;
    });
    const rimborsi = rimborsiMensili.map(valore => (rimborsiCumulati += valore));
    const provvedimenti = provvedimentiMensili.map(valore => (provvedimentiCumulati += valore));

    return {
      annoInizio,
      etichetta: etichettaStagione(annoInizio),
      gare,
      voti,
      rimborsi,
      provvedimenti
    };
  });
}

export function indiceMeseStagione(data: Date): number {
  return data.getMonth() >= 8 ? data.getMonth() - 8 : data.getMonth() + 4;
}
