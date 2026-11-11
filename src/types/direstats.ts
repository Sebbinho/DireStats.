export interface Partita {
  id: string;
  categoria: string;
  squadra1: string;
  squadra2: string;
  data: string;
  importo: number;
  percepito: boolean;
  voto?: number;
  km?: number;
  gialliS1?: number;
  rossiS1?: number;
  gialliS2?: number;
  rossiS2?: number;
  notaCorrezione?: string;
  correzioneVerificata?: boolean;
  focusCorretti?: string[];
  focusDaCorreggere?: string[];
  aggiornataIl?: string;
}

export type TipoImpegno = 'riunione' | 'raduno' | 'assemblea' | 'altro';
export type FiltroElenco = 'partite' | 'riunioni';

export interface Impegno {
  id: string;
  tipo: TipoImpegno;
  titolo: string;
  data: string;
  ora: string;
  oraFine: string;
  luogo: string;
  note: string;
}
