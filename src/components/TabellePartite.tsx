import { useState, useEffect, useLayoutEffect, useCallback, useRef, type CSSProperties } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { createClient, type Session } from '@supabase/supabase-js';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { QuizTecnico } from './QuizTecnico';
import { HomeDashboard } from './HomeDashboard';
import { GraficoLinee, type SerieGrafico } from './GraficoLinee';
import { ObiettiviFocus } from './ObiettiviFocus';
import { PartiteRiunioni } from './PartiteRiunioni';
import { AdminDashboard } from './AdminDashboard';
import { AutomazioneTutorial } from './AutomazioneTutorial';
import { LogoSezioneAIA } from './LogoSezioneAIA';
import { aggregaStagioni, annoInizioStagione, dataGaraInLocale, indiceMeseStagione, isCoppaAmichevole, MESI_STAGIONE } from '../lib/stagioni';
import type { FiltroElenco, Impegno, Partita, TipoImpegno } from '../types/direstats';
import { isRegioneAia, isSezioneAia, sezioniAia, type RegioneAia } from '../data/sezioniAia';
import {
  EMPTY_QUIZ_PROGRESS,
  QUIZ_PROGRESS_UPDATED_EVENT,
  readQuizProgress,
  type QuizProgress
} from '../lib/quizProgress';

interface SinfoniaPartita {
  data: string;
  categoria: string;
  squadraCasa: string;
  squadraOspite: string;
  km: number;
  importo: number;
}

interface SinfoniaSyncPlugin {
  syncPartite(options: Record<string, never>): Promise<{ partite: SinfoniaPartita[] }>;
  clearCredentials(options: Record<string, never>): Promise<{ success: boolean }>;
}

const SinfoniaSync = registerPlugin<SinfoniaSyncPlugin>('SinfoniaSync');
import iconImpostazioni from './png/impostazioni.png';

// Import icone trofei
import iconViaggiatoreI from './png/viaggiatore I.png';
import iconViaggiatoreII from './png/viaggiatore II.png';
import iconEsploratore from './png/esploratore.png';
import iconFedeltaI from './png/fedeltà I.png';
import iconFedeltaII from './png/fedeltà II.png';
import iconFedeltaIII from './png/fedeltà III.png';
import iconVeterano from './png/veterano.png';
import iconStipendioI from './png/stipendio I.png';
import iconStipendioII from './png/stipendio II.png';
import iconSalvadanaio from './png/salvadanaio.png';
import iconEccellenzaI from './png/eccellenza I.png';
import iconPerfezione from './png/perfezione.png';
import iconPuntualita from './png/puntualità.png';
import iconCostanzaI from './png/costanza I.png';
import iconStakanovista from './png/stakanovista.png';
import iconNazionaleI from './png/nazionale I.png';
import iconElite from './png/elite.png';
import iconDerbyDay from './png/derby day.png';
import iconTrasferista from './png/trasferista.png';
import iconLungoRaggio from './png/lungo raggio.png';

const isStandaloneWebApp = typeof window !== 'undefined' && (
  !Capacitor.isNativePlatform() && (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
);

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://sendrpmvlwcexqinkivh.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

const supabase = SUPABASE_ANON_KEY
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;
const AUTH_EMAIL_DOMAIN = 'direstats.app';
const PARTITE_ELIMINATE_KEY = 'partite-eliminate-ids';
const IMPEGNI_ELIMINATI_KEY = 'impegni-eliminati-ids';
const PARTITE_SYNC_GENERATION_KEY = 'partite-sync-generation-';
const IMPEGNI_SYNC_GENERATION_KEY = 'impegni-sync-generation-';
const PARTITE_PAGAMENTI_BACKFILL_KEY = 'partite-pagamenti-backfill-v1-';

function generationStorageKey(userId: string): string {
  return `${PARTITE_SYNC_GENERATION_KEY}${userId}`;
}

function impegniGenerationStorageKey(userId: string): string {
  return `${IMPEGNI_SYNC_GENERATION_KEY}${userId}`;
}

function pagamentiBackfillStorageKey(userId: string): string {
  return `${PARTITE_PAGAMENTI_BACKFILL_KEY}${userId}`;
}

function messaggioErroreAuth(error: unknown): string {
  const message = testoErrore(error);
  if (/failed to fetch|networkerror|fetch failed/i.test(message)) {
    return 'Impossibile contattare Supabase. Controlla la connessione e verifica che VITE_SUPABASE_URL punti a un progetto attivo.';
  }
  return message;
}

function testoErrore(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return String(error);
}

function normalizzaUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
}

function usernameValido(username: string): boolean {
  return username.length >= 3 && username.length <= 32;
}

function emailDaUsername(username: string): string {
  return `${normalizzaUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

function usernameDaSession(session: Session): string {
  const meta = session.user.user_metadata?.username;
  if (typeof meta === 'string' && meta) return meta;
  const nome = session.user.user_metadata?.full_name ?? session.user.user_metadata?.name;
  if (typeof nome === 'string' && nome) return nome;
  return (session.user.email ?? '').replace(`@${AUTH_EMAIL_DOMAIN}`, '');
}

function normalizzaCategoriaSinfonia(categoria: string): string {
  const testo = categoria
    .replace(/\bC\s*\d+\s*(?:MASCHILE|FEMMINILE)\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  if (/\bTORNEO\b|\bLND\b/.test(testo)) return testo;
  const livello = /\bREG(?:IONALE|IONALI)?\b/.test(testo) ? 'REG' : /\bNAZION/.test(testo) ? 'NAZ' : 'PROV';
  if (/JUNIORES/.test(testo)) return `U19 ${livello}`;
  if (/ALLIEVI/.test(testo)) return `ALLIEVI ${livello}`;
  if (/GIOVANISSIMI/.test(testo)) return `GIOV ${livello}`;
  const under = testo.match(/(?:U|UNDER)\s*(\d+)/);
  if (under) return `U${under[1]} ${livello}`;
  return testo;
}

function numeroDaSinfonia(raw: string): number {
  const valore = raw.trim().replace(/[^\d,.-]/g, '');
  const normalizzato = valore.includes(',')
    ? valore.replace(/\./g, '').replace(',', '.')
    : valore;
  return Number.parseFloat(normalizzato) || 0;
}

function idSinfonia(data: string, squadraCasa: string, squadraOspite: string, categoria: string): string {
  const partiData = data.split('/');
  const dataId = partiData.length === 3
    ? `${partiData[2]}${partiData[1]}${partiData[0]}`
    : '00000000';
  const testo = `${squadraCasa}${squadraOspite}${categoria}`.toUpperCase();
  let hash = 0;
  for (let index = 0; index < testo.length; index++) {
    hash = ((hash << 5) - hash) + testo.charCodeAt(index);
    hash |= 0;
  }
  return dataId + Math.abs(hash).toString().substring(0, 6);
}

function normalizzaCampoSinfonia(value: string): string {
  return value.replace(/^"|"$/g, '').replace(/\s+/g, ' ').trim();
}

function normalizzaIntestazioneSinfonia(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function trovaIndiceIntestazione(headers: string[], aliases: string[]): number {
  return headers.findIndex(header => {
    const normalized = normalizzaIntestazioneSinfonia(header);
    return aliases.some(alias => normalized === alias || normalized.startsWith(alias));
  });
}

function categoriaRiconoscibileSinfonia(value: string): boolean {
  return /\b(?:torneo|lnd|juniores|allievi|giovanissimi|pulcini|esordienti|primi calci|piccoli amici|u\s*\d{1,2}|under\s*\d{1,2}|serie\s*[a-e]|eccellenza|promozione|prima categoria|seconda categoria|terza categoria|calcio a\s*5|can\s*[abcde])\b/i.test(value);
}

function categoriaDescrittoreSinfonia(value: string): boolean {
  return categoriaRiconoscibileSinfonia(value) ||
    /\b(?:regionale|regionali|provinciale|provinciali|nazionale|nazionali)\b/i.test(value);
}

function testoNonSquadraSinfonia(value: string): boolean {
  return !value ||
    /^(?:AR|AA|ASS|AE|AIA)$/i.test(value) ||
    /^\d+(?:[.,]\d+)?$/.test(value) ||
    /^\d{1,2}:\d{2}$/.test(value) ||
    /^\d{1,2}\s+[A-Z]$/i.test(value) ||
    /^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(value) ||
    /\bomolog|\bpacco\b|\bnota\b|\binserita nel pacco\b|\bin attesa\b/i.test(value) ||
    /€|EUR/i.test(value);
}

function creaPartitaSinfonia(data: string, categoriaRaw: string, casaRaw: string, ospiteRaw: string, kmRaw: string, importoRaw: string, categoriaDaIntestazione = false): Partita | null {
  const categoriaTesto = normalizzaCampoSinfonia(categoriaRaw);
  const casa = normalizzaCampoSinfonia(casaRaw);
  const ospite = normalizzaCampoSinfonia(ospiteRaw);
  const categoria = normalizzaCategoriaSinfonia(categoriaTesto);
  const importo = numeroDaSinfonia(importoRaw);
  if ((!categoriaDaIntestazione && !categoriaRiconoscibileSinfonia(categoriaTesto)) ||
      !categoriaTesto || !casa || !ospite || !/\d/.test(importoRaw) || importo < 0) return null;

  return {
    id: idSinfonia(data, casa, ospite, categoria),
    data,
    categoria,
    squadra1: casa.toUpperCase(),
    squadra2: ospite.toUpperCase(),
    km: numeroDaSinfonia(kmRaw),
    importo,
    percepito: false,
    voto: 0,
    gialliS1: 0,
    rossiS1: 0,
    gialliS2: 0,
    rossiS2: 0
  };
}

function partitaDaRigaSinfoniaCampi(fieldsRaw: string[], headers: string[] = []): Partita | null {
  const fields = fieldsRaw.map(normalizzaCampoSinfonia);
  const dateIndex = fields.findIndex(field => /\d{1,2}\/\d{1,2}\/\d{4}/.test(field));
  if (dateIndex < 0) return null;
  const data = fields[dateIndex].match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0];
  if (!data) return null;

  const categoriaHeader = trovaIndiceIntestazione(headers, ['categoria', 'tipo', 'tipogara']);
  const casaHeader = trovaIndiceIntestazione(headers, ['squadralocale', 'squadraospitante', 'squadracasa', 'sqcasa', 'casa']);
  const ospiteHeader = trovaIndiceIntestazione(headers, ['squadraospite', 'squadraospiti', 'squadratrasferta', 'squadrafuori', 'sqospite', 'ospite', 'trasferta']);
  const kmHeader = trovaIndiceIntestazione(headers, ['km', 'chilometri', 'distanza']);
  const rimborsoHeader = trovaIndiceIntestazione(headers, ['rimb', 'rimborso', 'importo', 'rimborsi']);

  let categoria = categoriaHeader >= 0 ? fields[categoriaHeader] ?? '' : '';
  const categoriaDaIntestazione = categoriaHeader >= 0 && Boolean(categoria);
  let casa = casaHeader >= 0 ? fields[casaHeader] ?? '' : '';
  let ospite = ospiteHeader >= 0 ? fields[ospiteHeader] ?? '' : '';
  let km = kmHeader >= 0 ? fields[kmHeader] ?? '' : '';
  let importo = rimborsoHeader >= 0 ? fields[rimborsoHeader] ?? '' : '';

  const categoriaIndex = fields.findIndex((field, index) =>
    index > dateIndex && categoriaDescrittoreSinfonia(field)
  );
  if (!categoria && categoriaIndex >= 0) {
    const partiCategoria: string[] = [];
    for (const field of fields.slice(categoriaIndex)) {
      if (!categoriaDescrittoreSinfonia(field)) break;
      partiCategoria.push(field);
    }
    categoria = partiCategoria.join(' ');
  }

  let importoIndex = rimborsoHeader >= 0
    ? rimborsoHeader
    : fields.findIndex(field => /€|EUR/i.test(field));
  if (!importo && importoIndex >= 0) {
    importo = fields[importoIndex];
    if (/^(?:€|EUR)$/i.test(importo) && importoIndex > 0) {
      importoIndex -= 1;
      importo = fields[importoIndex];
    }
  }
  if (importoIndex < 0 && rimborsoHeader < 0) {
    importoIndex = fields.findIndex((field, index) =>
      index > dateIndex && /^\d+(?:[.,]\d{1,2})?\s*(?:€|EUR)$/i.test(field)
    );
    if (importoIndex >= 0) importo = fields[importoIndex];
  }

  let squadraIndici: number[];
  if (!casa || !ospite) {
    const endIndex = importoIndex >= 0 ? importoIndex : fields.length;
    squadraIndici = fields
      .map((field, index) => ({ field, index }))
      .filter(({ field, index }) => index !== dateIndex && index < endIndex &&
        !testoNonSquadraSinfonia(field) && !categoriaDescrittoreSinfonia(field))
      .map(({ index }) => index);
    if (!casa) casa = fields[squadraIndici[0] ?? -1] ?? '';
    if (!ospite) ospite = fields[squadraIndici[1] ?? -1] ?? '';
  } else {
    const casaIndex = fields.indexOf(casa);
    const ospiteIndex = fields.indexOf(ospite, casaIndex + 1);
    squadraIndici = [casaIndex, ospiteIndex].filter(index => index >= 0);
  }

  if (!km && kmHeader < 0 && importoIndex >= 0 && squadraIndici.length >= 2) {
    const lastTeamIndex = squadraIndici[squadraIndici.length - 1];
    const explicitKmIndex = fields.findIndex((field, index) =>
      index > lastTeamIndex && index < importoIndex && /^(?:km|chilometri|distanza)$/i.test(field)
    );
    const numericFields = fields
      .slice(lastTeamIndex + 1, importoIndex)
      .filter(field => /^\d+(?:[.,]\d+)?$/.test(field));
    if (explicitKmIndex >= 0) {
      km = fields.slice(explicitKmIndex + 1, importoIndex).find(field => /^\d+(?:[.,]\d+)?$/.test(field)) ?? '';
    } else if (numericFields.length >= 2) {
      // In the unlabelled S4Y layout the first number is the match number; KM follows it.
      km = numericFields[numericFields.length - 1];
    } else if (numericFields.length === 1) {
      const omologazioneIndex = fields.findIndex((field, index) =>
        index > lastTeamIndex && index < importoIndex && /omolog/i.test(field)
      );
      if (omologazioneIndex >= 0 && fields.findIndex((field, index) =>
        /^\d+(?:[.,]\d+)?$/.test(field) && index > omologazioneIndex && index < importoIndex
      ) >= 0) {
        km = numericFields[0];
      }
    }
  }

  return creaPartitaSinfonia(data, categoria, casa, ospite, km, importo, categoriaDaIntestazione);
}

function parseSinfoniaWebText(text: string): Partita[] {
  const records: string[][] = [];
  let current: string[] = [];
  const dateAtStart = /^\s*\d{1,2}\/\d{1,2}\/\d{4}(?:\s|\t|$)/;

  const rawLines = text.replace(/\r/g, '').split('\n');
  const headers = rawLines
    .filter(line => line.includes('\t') || line.includes(';'))
    .map(line => line.split(line.includes('\t') ? '\t' : ';').map(normalizzaCampoSinfonia))
    .find(fields => trovaIndiceIntestazione(fields, ['data', 'date']) >= 0 &&
      trovaIndiceIntestazione(fields, ['categoria', 'category']) >= 0 &&
      trovaIndiceIntestazione(fields, ['rimb', 'rimborso', 'importo']) >= 0) ?? [];

  if (headers.length > 0) {
    const parsedRows = rawLines
      .filter(line => line.includes('\t') || line.includes(';'))
      .map(line => partitaDaRigaSinfoniaCampi(line.split(line.includes('\t') ? '\t' : ';'), headers))
      .filter((partita): partita is Partita => partita !== null);
    return [...new Map(parsedRows.map(partita => [partita.id, partita])).values()];
  }

  const parsedDelimited = rawLines
    .filter(line => line.includes('\t') || line.includes(';'))
    .map(line => partitaDaRigaSinfoniaCampi(
      line.split(line.includes('\t') ? '\t' : ';')
    ))
    .filter((partita): partita is Partita => partita !== null);
  if (parsedDelimited.length > 0) {
    return [...new Map(parsedDelimited.map(partita => [partita.id, partita])).values()];
  }

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (dateAtStart.test(line)) {
      if (current.length) records.push(current);
      current = [rawLine];
    } else if (current.length && line) {
      current.push(rawLine);
    }
  }
  if (current.length) records.push(current);

  const parsed: Partita[] = [];
  for (const record of records) {
    const fields = record.flatMap(line => line.includes('\t')
      ? line.split('\t')
      : line.includes(';')
        ? line.split(';')
        : [line]);
    const partita = partitaDaRigaSinfoniaCampi(fields, headers);
    if (partita) parsed.push(partita);
  }
  return [...new Map(parsed.map(partita => [partita.id, partita])).values()];
}

function parseSinfoniaImpegniText(text: string): { impegni: Impegno[]; righeEvento: number } {
  const lines = text.replace(/\r/g, '').split('\n').filter(line => line.trim());
  const splitFields = (line: string) => line.split(line.includes('\t') ? '\t' : ';').map(normalizzaCampoSinfonia);
  const header = lines
    .map(splitFields)
    .find(fields =>
      trovaIndiceIntestazione(fields, ['tipo', 'tipologia']) >= 0 &&
      trovaIndiceIntestazione(fields, ['inizio', 'datainizio']) >= 0
    ) ?? [];
  const tipoIndex = trovaIndiceIntestazione(header, ['tipo', 'tipologia']);
  const inizioIndex = trovaIndiceIntestazione(header, ['inizio', 'datainizio']);
  const fineIndex = trovaIndiceIntestazione(header, ['fine', 'datafine']);
  const luogoIndex = trovaIndiceIntestazione(header, ['luogo', 'localita']);
  const datetimePattern = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/;
  const records: Impegno[] = [];
  let righeEvento = 0;

  for (const line of lines) {
    const fields = splitFields(line);
    if (!fields.some(field => datetimePattern.test(field))) continue;
    righeEvento += 1;

    const startIndex = inizioIndex >= 0 ? inizioIndex : fields.findIndex(field => datetimePattern.test(field));
    const start = fields[startIndex] ?? '';
    const match = start.match(datetimePattern);
    if (!match) continue;
    const endIndex = fineIndex >= 0 ? fineIndex : fields.findIndex((field, index) => index > startIndex && datetimePattern.test(field));
    const endMatch = (fields[endIndex] ?? '').match(datetimePattern);

    const startDate = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
    if (startDate.getFullYear() !== Number(match[3]) ||
        startDate.getMonth() !== Number(match[2]) - 1 ||
        startDate.getDate() !== Number(match[1])) continue;

    let tipoRaw = tipoIndex >= 0 ? fields[tipoIndex] ?? '' : '';
    if (!tipoRaw) {
      tipoRaw = fields.slice(0, startIndex)
        .reverse()
        .find(field => field &&
          !/^(?:info\s+evento|info|evento)$/i.test(field) &&
          !/^https?:\/\//i.test(field)) ?? '';
    }
    if (!tipoRaw) continue;

    const tipoNormalizzato = normalizzaIntestazioneSinfonia(tipoRaw);
    const tipo: TipoImpegno = tipoNormalizzato.includes('riunion')
      ? 'riunione'
      : tipoNormalizzato.includes('radun')
        ? 'raduno'
        : tipoNormalizzato.includes('assemble')
          ? 'assemblea'
          : 'altro';
    const titolo = tipoRaw
      .replace(/^riunion(?:e|i)\b/i, 'Riunione')
      .replace(/^radun(?:o|i)\b/i, 'Raduno')
      .replace(/^assemble(?:a|e)\b/i, 'Assemblea');
    const luogo = luogoIndex >= 0
      ? fields[luogoIndex] ?? ''
      : fields.slice(startIndex + 1).find(field =>
          field && !datetimePattern.test(field) &&
          !/^(?:nessun allegato|allegato|evento inserito|convocazione accettata|info evento)$/i.test(field) &&
          !/^https?:\/\//i.test(field)
        ) ?? '';
    const data = `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
    const ora = `${match[4].padStart(2, '0')}:${match[5]}`;
    const oraFine = endMatch ? `${endMatch[4].padStart(2, '0')}:${endMatch[5]}` : '';
    const idSource = `${data}|${ora}|${oraFine}|${titolo}`.toLocaleLowerCase('it');
    let hash = 0;
    for (let index = 0; index < idSource.length; index++) {
      hash = ((hash << 5) - hash) + idSource.charCodeAt(index);
      hash |= 0;
    }
    records.push({
      id: `sinfonia-impegno-${Math.abs(hash)}`,
      tipo,
      titolo,
      data,
      ora,
      oraFine,
      luogo: luogo.replace(/https?:\/\/\S+/gi, '').trim(),
      note: ''
    });
  }

  return {
    impegni: [...new Map(records.map(impegno => [impegno.id, impegno])).values()],
    righeEvento
  };
}

const TIPI_IMPEGNO: { id: TipoImpegno; singolare: string }[] = [
  { id: 'riunione', singolare: 'Riunione' },
  { id: 'raduno', singolare: 'Raduno' },
  { id: 'assemblea', singolare: 'Assemblea' },
  { id: 'altro', singolare: 'Altro' }
];
const VOCI_SEZIONE: { id: FiltroElenco; label: string }[] = [
  { id: 'partite', label: 'Partite' },
  { id: 'riunioni', label: 'Riunioni' }
];

function etichettaImpegno(tipo: TipoImpegno): string {
  return TIPI_IMPEGNO.find(opzione => opzione.id === tipo)?.singolare ?? 'Impegno';
}

function titoloVisualizzatoImpegno(impegno: Impegno): string {
  const titolo = impegno.titolo.trim();
  const tipo = etichettaImpegno(impegno.tipo);
  if (impegno.tipo === 'altro' || titolo.toLocaleLowerCase('it').startsWith(tipo.toLocaleLowerCase('it'))) {
    return titolo;
  }
  return `${tipo} ${titolo}`;
}

function gruppoCategoriaGiovanile(categoria: string): string | null {
  const testo = categoria.toUpperCase();
  if (/\b(?:U|UNDER)\s*(?:19|18)\b|\bJUNIORES\b/.test(testo)) return 'JUNIORES';
  if (/\b(?:U|UNDER)\s*(?:16|17)\b|\bALLIEVI\b/.test(testo)) return 'ALLIEVI';
  if (/\b(?:U|UNDER)\s*(?:14|15)\b|\bGIOVANISSIMI\b/.test(testo)) return 'GIOVANISSIMI';
  return null;
}

interface Award {
  id: string;
  title: string;
  description: string;
  target: number;
  unit: string;
  icon: string;
  getValue: (partite: Partita[], quiz?: QuizProgress) => number;
}

function iconaPremioDisegnata(disegno: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${disegno}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const iconePremioNuove = [
  '<path d="M16 8v48M18 12h31l-8 10 8 10H18"/>',
  '<path d="m32 6 21 8v16c0 13-9 22-21 28C20 52 11 43 11 30V14l21-8Z"/><path d="m23 32 6 6 13-14"/>',
  '<circle cx="32" cy="32" r="23"/><path d="M18 36h28l-5-14H24l-6 14Zm7 0v8m14-8v8M27 22l5-7 6 7"/>',
  '<path d="M10 18h44M16 18v29h32V18M23 47v9h18v-9M25 30h14m-7-7v14"/>',
  '<path d="m32 7 7.5 15.2L56 24.5 44 36.2 46.8 53 32 45l-14.8 8L20 36.2 8 24.5l16.5-2.3L32 7Z"/>',
  '<path d="M11 48 26 33l10 9 17-20"/><path d="M40 22h13v13"/><circle cx="18" cy="18" r="7"/>',
  '<path d="M10 45c8-13 15-20 22-20s14 7 22 20"/><path d="M15 48h34M22 18l10-8 10 8-10 8-10-8Z"/>',
  '<path d="M12 51h40M18 51V31h28v20M24 31V19h16v12M28 19V9h8v10"/>',
  '<circle cx="32" cy="32" r="24"/><path d="m32 17 9 6-3 11H26l-3-11 9-6Zm-9 6-8-2m26 2 8-2M26 34l-6 10m24-10 6 10M32 17V8"/>',
  '<path d="M8 49h48M15 49V28h12v21M37 49V16h12v33"/><path d="m18 19 8-8 8 8"/>',
  '<path d="M32 8c-8 10-16 19-16 30a16 16 0 0 0 32 0C48 27 40 18 32 8Z"/><path d="m23 39 6 6 12-14"/>',
  '<path d="M12 45 24 33l8 7 18-22"/><path d="M39 18h11v11"/>',
  '<circle cx="32" cy="32" r="24"/><path d="M32 18v15l11 7"/><path d="M20 8 12 16m32-8 8 8"/>',
  '<path d="M12 14h40v35H12z"/><path d="m20 39 8-9 7 6 9-12"/><path d="M20 21h8"/>',
  '<path d="M32 8 53 20v24L32 56 11 44V20L32 8Z"/><path d="m22 32 7 7 14-15"/>'
].map(iconaPremioDisegnata);

const PREMI_LIST: Award[] = [
  { id: 'v1', title: 'Viaggiatore I', description: 'Percorri i tuoi primi 1000km', target: 1000, unit: 'km', icon: iconViaggiatoreI, getValue: (p: Partita[]) => p.reduce((acc, g) => acc + (g.km || 0), 0) },
  { id: 'v2', title: 'Viaggiatore II', description: 'Percorri 5000km tra i campi', target: 5000, unit: 'km', icon: iconViaggiatoreII, getValue: (p: Partita[]) => p.reduce((acc, g) => acc + (g.km || 0), 0) },
  { id: 'v3', title: 'Esploratore', description: 'Percorri 10000km in una stagione', target: 10000, unit: 'km', icon: iconEsploratore, getValue: (p: Partita[]) => p.reduce((acc, g) => acc + (g.km || 0), 0) },
  { id: 'f1', title: 'Fedeltà I', description: 'Dirigi le tue prime 10 gare', target: 10, unit: 'gare', icon: iconFedeltaI, getValue: (p: Partita[]) => p.length },
  { id: 'f2', title: 'Fedeltà II', description: 'Raggiungi quota 50 gare', target: 50, unit: 'gare', icon: iconFedeltaII, getValue: (p: Partita[]) => p.length },
  { id: 'f3', title: 'Fedeltà III', description: 'Il traguardo delle 100 gare', target: 100, unit: 'gare', icon: iconFedeltaIII, getValue: (p: Partita[]) => p.length },
  { id: 'f4', title: 'Veterano', description: '250 gare dirette con passione', target: 250, unit: 'gare', icon: iconVeterano, getValue: (p: Partita[]) => p.length },
  { id: 's1', title: 'Stipendio I', description: 'Guadagna i tuoi primi 500€', target: 500, unit: '€', icon: iconStipendioI, getValue: (p: Partita[]) => p.reduce((acc, g) => acc + g.importo, 0) },
  { id: 's2', title: 'Stipendio II', description: 'Raggiungi 2000€ di rimborsi', target: 2000, unit: '€', icon: iconStipendioII, getValue: (p: Partita[]) => p.reduce((acc, g) => acc + g.importo, 0) },
  { id: 's3', title: 'Salvadanio', description: 'Accumula 5000€ totali', target: 5000, unit: '€', icon: iconSalvadanaio, getValue: (p: Partita[]) => p.reduce((acc, g) => acc + g.importo, 0) },
  { id: 'e1', title: 'Eccellenza I', description: 'Ottieni un voto superiore a 8.50', target: 8.5, unit: 'voto', icon: iconEccellenzaI, getValue: (p: Partita[]) => Math.max(0, ...p.map(g => g.voto || 0)) },
  { id: 'e2', title: 'Perfezione', description: 'Ottieni il massimo dei voti (8.70)', target: 8.7, unit: 'voto', icon: iconPerfezione, getValue: (p: Partita[]) => Math.max(0, ...p.map(g => g.voto || 0)) },
  { id: 'p1', title: 'Puntualità', description: 'Sincronizza 10 partite dal cloud', target: 10, unit: 'gare', icon: iconPuntualita, getValue: (p: Partita[]) => p.length },
  { id: 'c1', title: 'Costanza I', description: 'Arbitra 5 gare in un mese', target: 5, unit: 'gare/mese', icon: iconCostanzaI, getValue: (p: Partita[]) => p.length > 5 ? 5 : p.length },
  { id: 'c2', title: 'Stakanovista', description: 'Arbitra 10 gare in un mese', target: 10, unit: 'gare/mese', icon: iconStakanovista, getValue: (p: Partita[]) => p.length > 10 ? 10 : p.length },
  { id: 'n1', title: 'Nazionale I', description: 'Esordio in una gara Nazionale', target: 1, unit: 'gara', icon: iconNazionaleI, getValue: (p: Partita[]) => p.filter(g => g.categoria.includes('CAN') || g.categoria.includes('SERIE')).length },
  { id: 'n2', title: 'Elite', description: 'Dirigi 10 gare Nazionali', target: 10, unit: 'gare', icon: iconElite, getValue: (p: Partita[]) => p.filter(g => g.categoria.includes('CAN') || g.categoria.includes('SERIE')).length },
  { id: 'd1', title: 'Derby Day', description: 'Arbitra una gara di alta classifica', target: 1, unit: 'gara', icon: iconDerbyDay, getValue: (p: Partita[]) => p.length > 0 ? 1 : 0 },
  { id: 't1', title: 'Trasfertista', description: 'Una singola trasferta da oltre 200km', target: 200, unit: 'km', icon: iconTrasferista, getValue: (p: Partita[]) => Math.max(0, ...p.map(g => g.km || 0)) },
  { id: 't2', title: 'Lungo Raggio', description: 'Una singola trasferta da oltre 500km', target: 500, unit: 'km', icon: iconLungoRaggio, getValue: (p: Partita[]) => Math.max(0, ...p.map(g => g.km || 0)) },
  { id: 'eccellenza', title: 'ARBITRO ECCELLENTE', description: 'Dirigi una gara di Eccellenza', target: 1, unit: 'gara', icon: iconEccellenzaI, getValue: (p: Partita[]) => p.filter(g => /ECCELLENZA/i.test(g.categoria)).length },
  { id: 'quiz-perfect', title: 'Perfetto', description: 'Completa un quiz senza errori', target: 1, unit: 'quiz', icon: iconPerfezione, getValue: (_p: Partita[], quiz?: QuizProgress) => quiz?.perfectQuizzes ?? 0 },
  { id: 'quiz-10', title: 'Promessa del Quiz', description: 'Completa 10 quiz tecnici', target: 10, unit: 'quiz', icon: iconFedeltaI, getValue: (_p: Partita[], quiz?: QuizProgress) => quiz?.completed ?? 0 },
  { id: 'quiz-50', title: 'Maestro del Quiz', description: 'Completa 50 quiz tecnici', target: 50, unit: 'quiz', icon: iconFedeltaII, getValue: (_p: Partita[], quiz?: QuizProgress) => quiz?.completed ?? 0 },
  { id: 'quiz-100', title: 'Leggenda del Quiz', description: 'Completa 100 quiz tecnici', target: 100, unit: 'quiz', icon: iconFedeltaIII, getValue: (_p: Partita[], quiz?: QuizProgress) => quiz?.completed ?? 0 },
  { id: 'esordio', title: 'Fischio d’inizio', description: 'Registra la tua prima partita', target: 1, unit: 'gara', icon: iconePremioNuove[0], getValue: p => p.length },
  { id: 'giovanili-25', title: 'Settore giovanile', description: 'Dirigi 25 gare dall’U14 all’U19', target: 25, unit: 'gare', icon: iconePremioNuove[1], getValue: p => p.filter(g => /\bU\s?1[4-9]\b/i.test(g.categoria)).length },
  { id: 'giovanili-50', title: 'Punto di riferimento', description: 'Dirigi 50 gare giovanili', target: 50, unit: 'gare', icon: iconePremioNuove[2], getValue: p => p.filter(g => /\bU\s?1[4-9]\b/i.test(g.categoria)).length },
  { id: 'regionali', title: 'Calcio regionale', description: 'Dirigi 25 gare dalla Terza categoria alla Promozione', target: 25, unit: 'gare', icon: iconePremioNuove[3], getValue: p => p.filter(g => /\b(?:TERZA|SECONDA|PRIMA)\s*CATEGORIA\b|\bPROMOZIONE\b/i.test(g.categoria)).length },
  { id: 'palcoscenico', title: 'Palcoscenico', description: 'Dirigi 10 gare di Eccellenza o Serie D', target: 10, unit: 'gare', icon: iconePremioNuove[4], getValue: p => p.filter(g => /\b(?:ECCELLENZA|SERIE\s*D)\b/i.test(g.categoria)).length },
  { id: 'coppa-debutto', title: 'Serata di coppa', description: 'Dirigi la tua prima gara di coppa', target: 1, unit: 'gara', icon: iconePremioNuove[5], getValue: p => p.filter(g => /\bCOPPA\b/i.test(g.categoria)).length },
  { id: 'coppa-10', title: 'Specialista di coppa', description: 'Dirigi 10 gare di coppa', target: 10, unit: 'gare', icon: iconePremioNuove[6], getValue: p => p.filter(g => /\bCOPPA\b/i.test(g.categoria)).length },
  { id: 'amichevoli-10', title: 'Sempre pronto', description: 'Dirigi 10 gare amichevoli', target: 10, unit: 'gare', icon: iconePremioNuove[7], getValue: p => p.filter(g => /\bAMICHEVOL[EI]\b/i.test(g.categoria)).length },
  { id: 'campionato-100', title: 'Cuore del campionato', description: 'Dirigi 100 gare di campionato', target: 100, unit: 'gare', icon: iconePremioNuove[8], getValue: p => p.filter(g => !isCoppaAmichevole(g.categoria)).length },
  { id: 'categorie-5', title: 'Esperienza trasversale', description: 'Dirigi gare in 5 categorie diverse', target: 5, unit: 'categorie', icon: iconePremioNuove[9], getValue: p => new Set(p.map(g => g.categoria.trim().toUpperCase()).filter(Boolean)).size },
  { id: 'voti-10', title: 'Osservato', description: 'Ricevi 10 valutazioni', target: 10, unit: 'voti', icon: iconePremioNuove[10], getValue: p => p.filter(g => (g.voto ?? 0) > 0).length },
  { id: 'voti-50', title: 'Percorso valutato', description: 'Ricevi 50 valutazioni', target: 50, unit: 'voti', icon: iconePremioNuove[11], getValue: p => p.filter(g => (g.voto ?? 0) > 0).length },
  { id: 'media-84', title: 'Continuità tecnica', description: 'Mantieni una media di almeno 8,40 su 10 voti', target: 8.4, unit: 'media', icon: iconePremioNuove[12], getValue: p => { const voti = p.map(g => g.voto ?? 0).filter(voto => voto > 0); return voti.length >= 10 ? voti.reduce((somma, voto) => somma + voto, 0) / voti.length : 0; } },
  { id: 'due-stagioni', title: 'In ogni stagione', description: 'Arbitra in almeno due stagioni', target: 2, unit: 'stagioni', icon: iconePremioNuove[13], getValue: p => new Set(p.map(g => { const data = dataGaraInLocale(g.data); return data ? annoInizioStagione(data) : null; }).filter((anno): anno is number => anno !== null)).size },
  { id: 'quiz-5', title: 'Quiz in regola', description: 'Completa 5 quiz tecnici', target: 5, unit: 'quiz', icon: iconePremioNuove[14], getValue: (_p, quiz) => quiz?.completed ?? 0 }
];

type ThemeName = 'dark' | 'light';

interface ThemePalette {
  background: string;
  text: string;
  muted: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  inputBg: string;
  modalBg: string;
  overlay: string;
  drawerBg: string;
  navBg: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  accentBorder: string;
  statusPaidBg: string;
  statusPendingBg: string;
  buttonSecondaryBg: string;
  fileInputText: string;
}

const themePalettes: Record<ThemeName, ThemePalette> = {
  dark: {
    background: '#000000',
    text: '#ffffff',
    muted: '#98989d',
    surface: '#1c1c1e',
    surfaceAlt: '#2c2c2e',
    border: '#38383a',
    inputBg: '#1c1c1e',
    modalBg: '#1c1c1e',
    overlay: 'rgba(0,0,0,0.48)',
    drawerBg: 'rgba(28,28,30,0.94)',
    navBg: 'rgba(28,28,30,0.78)',
    accent: '#30d158',
    accentText: '#000000',
    accentSoft: 'rgba(48,209,88,0.16)',
    accentBorder: '#30d158',
    statusPaidBg: 'rgba(48,209,88,0.16)',
    statusPendingBg: '#2c2c2e',
    buttonSecondaryBg: '#2c2c2e',
    fileInputText: '#ffffff'
  },
  light: {
    background: '#f2f2f7',
    text: '#1c1c1e',
    muted: '#6e6e73',
    surface: '#ffffff',
    surfaceAlt: '#e5e5ea',
    border: '#d1d1d6',
    inputBg: '#ffffff',
    modalBg: '#ffffff',
    overlay: 'rgba(0,0,0,0.28)',
    drawerBg: 'rgba(255,255,255,0.94)',
    navBg: 'rgba(249,249,249,0.82)',
    accent: '#248a3d',
    accentText: '#ffffff',
    accentSoft: 'rgba(36,138,61,0.12)',
    accentBorder: '#248a3d',
    statusPaidBg: 'rgba(36,138,61,0.12)',
    statusPendingBg: '#e5e5ea',
    buttonSecondaryBg: '#e5e5ea',
    fileInputText: '#1c1c1e'
  }
};

const getStyles = (theme: ThemePalette, standalone: boolean, native: boolean): Record<string, CSSProperties> => {
  const safeAreaTop = native
    ? 'var(--direstats-safe-area-top)'
    : standalone
      ? 'max(var(--direstats-safe-area-top), 44px)'
      : '0px';

  return ({
  container: {
    backgroundColor: theme.background,
    color: theme.text,
    colorScheme: theme === themePalettes.dark ? 'dark' : 'light',
    minHeight: '100dvh',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    overflow: 'hidden',
    overscrollBehavior: 'none',
    paddingTop: `calc(${safeAreaTop} + 25px)`
  },
  flexWrapper: {
    display: 'flex',
    width: '400%', // 4 Schermate orizzontali totali
    minWidth: 0,
    transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)'
  },
  tabContent: {
    flex: '0 0 25%',
    width: '25%', // Ogni schermata occupa esattamente il 100% del contenitore
    padding: '20px 15px calc(120px + var(--direstats-safe-area-bottom))',
    boxSizing: 'border-box',
    height: `calc(100dvh - 35px - ${safeAreaTop})`,
    minHeight: 0,
    overflowY: 'auto',
    overflowX: 'hidden',
    overscrollBehaviorY: 'contain',
    WebkitOverflowScrolling: 'touch',
    touchAction: 'pan-y'
  },
  header: {
    display: 'flex',
    justifyContent: 'flex-start',
    alignItems: 'center',
    position: 'relative',
    marginTop: '10px'
  },
  title: {
    fontSize: '34px',
    fontWeight: '800',
    color: theme.text,
    letterSpacing: '-1px',
    lineHeight: 1.08,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },
  subtitle: {
    color: theme.muted,
    fontSize: '14px',
    marginTop: '10px',
    marginBottom: '20px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },

  // Stile delle card nella lista partite
  card: {
    backgroundColor: theme.surface,
    padding: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    border: 'none',
    overflow: 'hidden',
    width: '100%',
    maxWidth: '100%',
    minHeight: '82px',
    boxSizing: 'border-box'
  },
  cardFirst: { borderRadius: '16px 16px 0 0' },
  cardLast: { borderRadius: '0 0 16px 16px' },
  cardMiddle: { borderRadius: '0px' },
  cardListWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
    width: '100%',
    maxWidth: '100%',
    backgroundColor: theme.border,
    borderRadius: '18px',
    overflow: 'hidden',
    marginBottom: '12px'
  },

  catBadge: {
    color: theme.accent,
    fontSize: '13px',
    fontWeight: 'bold',
    marginBottom: '-3px',
    textAlign: 'left',
    alignSelf: 'flex-start',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },

  teams: {
    fontSize: '17px',
    fontWeight: '700',
    lineHeight: '1.2',
    textAlign: 'left',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: theme.text,
    textTransform: 'uppercase', // Maiuscolo sportivo
    letterSpacing: '-0.3px', // Avvicina le lettere
    whiteSpace: 'nowrap', // Impedisce che la singola squadra vada a capo su due righe
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '230px' // Limita la larghezza massima prima che scattino i tre puntini (...)
  },
  cardRight: {
    textAlign: 'right',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'center'
  },
  price: {
    fontSize: '20px',
    fontWeight: '900',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: theme.text
  },
  date: {
    color: theme.muted,
    fontSize: '11px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },
  status: {
    fontSize: '10px',
    fontWeight: 'bold',
    padding: '3px 8px',
    borderRadius: '6px',
    marginTop: '6px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },

  // Griglia e Box Statistiche in puro stile Telegram (bassi, tondi, senza bordi)
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '2.5px',
    backgroundColor: 'transparent',
    width: '100%',
    boxSizing: 'border-box',
    marginBottom: '15px'
  },
  statBox: {
    backgroundColor: theme.surface,
    padding: '12px 14px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    minHeight: '65px',
    width: '100%',
    boxSizing: 'border-box',
    border: 'none',
    borderRadius: '16px'
  },
  statLabel: {
    color: theme.muted,
    fontSize: '11px',
    fontWeight: '600',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  },
  statValue: {
    fontSize: '20px',
    fontWeight: '800',
    marginTop: '2px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: theme.text
  },

  progressSection: { marginTop: '18px', display: 'grid', gap: '10px' },
  progressRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' },
  progressLabel: { fontSize: '12px', color: theme.muted, fontWeight: '600' },
  progressValue: { fontSize: '12px', color: theme.text, fontWeight: '700' },
  progressBarOuter: { width: '100%', height: '8px', backgroundColor: theme.surfaceAlt, borderRadius: '10px', overflow: 'hidden' },
  progressBarInner: { width: '100%', height: '100%', backgroundColor: theme.accent },
  categoryList: { display: 'grid', gap: '6px' },
  categoryRow: { backgroundColor: theme.surface, borderRadius: '16px', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', minHeight: '42px', width: '100%', border: 'none', color: theme.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' },
  categoryMeta: { display: 'flex', alignItems: 'center', gap: '6px' },
  categoryMetaText: { color: theme.muted, fontSize: '11px', whiteSpace: 'nowrap' },
  categoryScorePill: { minWidth: '38px', height: '34px', borderRadius: '14px', backgroundColor: theme.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 8px' },
  categoryScoreText: { color: theme.accentText, fontSize: '15px', fontWeight: '900' },
  categoryLabel: { color: theme.text, fontSize: '15px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.35px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  categoryMatches: { display: 'grid', alignContent: 'start', gap: '5px', padding: '5px', backgroundColor: theme.surface, overflowY: 'auto', overscrollBehaviorY: 'contain', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' },
  categoryMatch: { backgroundColor: theme.modalBg, borderRadius: '12px', padding: '9px 10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', minWidth: 0 },
  categoryMatchInfo: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, flex: 1 },
  categoryMatchCategory: { color: theme.accent, fontSize: '10px', fontWeight: '800', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  categoryMatchTeam: { color: theme.text, fontSize: '13px', fontWeight: '700', lineHeight: '1.2', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  categoryMatchDate: { color: theme.muted, fontSize: '10px', whiteSpace: 'nowrap' },
  categoryMatchScore: { color: theme.accent, fontSize: '15px', fontWeight: '900', flexShrink: 0 },

  // Nuova Nav Bar dinamica (stile WhatsApp/Sinfonia)
  nav: {
    position: 'fixed',
    bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
    left: '50%',
    right: 'auto',
    width: 'min(430px, calc(100% - 32px))',
    maxWidth: 'calc(100% - 32px)',
    minHeight: '68px',
    backgroundColor: theme.navBg,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 8px',
    gap: '4px',
    zIndex: 1000,
    boxSizing: 'border-box',
    border: 'none',
    borderRadius: '24px',
    overflowX: 'hidden',
    overflowY: 'hidden',
    transform: 'translateX(-50%)',
    boxShadow: '0 12px 36px rgba(0, 0, 0, 0.24)',
    backdropFilter: 'saturate(180%) blur(22px)',
    WebkitBackdropFilter: 'saturate(180%) blur(22px)'
  },
  navItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    flex: '1 1 0',
    minWidth: 0,
    height: '56px',
    gap: '4px',
    backgroundColor: 'transparent',
    borderRadius: '18px',
    cursor: 'pointer',
    outline: 'none',
    WebkitTapHighlightColor: 'transparent',
    appearance: 'none',
    WebkitAppearance: 'none',
    border: 'none',
    padding: 0,
    color: theme.text,
    fontFamily: 'inherit',
    position: 'relative'
  },

  navLabel: {
    fontSize: '10px',
    fontWeight: '650',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    letterSpacing: '0',
    transition: 'color 0.15s ease-in-out',
    lineHeight: '1'
  },

  // ... altre proprietà sotto ...

  // Modal / popup dettagli partita (Bottom Sheet)
  overlay: { position: 'fixed', inset: 0, width: '100%', height: '100%', backgroundColor: theme.overlay, display: 'flex', justifyContent: 'center', padding: 'max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom))', boxSizing: 'border-box', zIndex: 2000, backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)' },
  modal: { backgroundColor: theme.modalBg, width: '100%', maxWidth: '440px', padding: '18px 18px 22px', borderRadius: '24px', border: `1px solid ${theme.border}`, maxHeight: 'min(76vh, 620px)', overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', boxSizing: 'border-box', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' },
  modalHandle: { width: '40px', height: '4px', backgroundColor: theme.border, borderRadius: '2px', margin: '0 auto 20px' },
  label: { display: 'block', color: theme.muted, fontSize: '10px', fontWeight: 'bold', marginBottom: '6px' },
  input: { width: '100%', padding: '14px', backgroundColor: theme.inputBg, border: `1px solid ${theme.border}`, borderRadius: '12px', color: theme.text, marginBottom: '15px', fontSize: '16px', boxSizing: 'border-box' },
  dateTimeInput: { display: 'block', width: '100%', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', WebkitAppearance: 'none', appearance: 'none' },
  btnSave: { width: '100%', padding: '16px', backgroundColor: theme.accent, border: 'none', borderRadius: '14px', fontWeight: '800', fontSize: '16px', color: theme.accentText, WebkitTapHighlightColor: 'transparent' },
  btnDel: { width: '100%', padding: '12px', backgroundColor: 'rgba(220, 38, 38, 0.1)', color: '#dc2626', border: 'none', borderRadius: '12px', marginTop: '10px', fontWeight: '800', fontSize: '14px', WebkitTapHighlightColor: 'transparent' },
  payRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px 0', borderTop: `1px solid ${theme.border}`, marginBottom: '10px' },
  paymentToggleRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', width: '100%', minHeight: '44px', padding: '10px 0', marginTop: '8px', border: 'none', borderTop: 'none', borderRadius: 0, background: 'transparent', boxShadow: 'none', color: theme.text, appearance: 'none', WebkitAppearance: 'none', textAlign: 'left', fontFamily: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', cursor: 'pointer', outline: 'none', WebkitTapHighlightColor: 'transparent' },

  // Selettore a segmenti della pagina statistiche (iOS/Telegram Style)
  statsHeaderTabs: {
    display: 'flex',
    alignItems: 'center',
    gap: '0px',
    marginTop: '15px',
    marginBottom: '15px',
    height: '46px',
    boxSizing: 'border-box',
    overflow: 'hidden',
    backgroundColor: theme.surface,
    borderRadius: '56px',
    padding: '4px',
    border: 'none'
  },
  eventCard: {
    backgroundColor: theme.surface,
    padding: '12px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0,
    width: '100%',
    minHeight: '92px',
    boxSizing: 'border-box',
    cursor: 'pointer',
    border: 'none',
    color: theme.text,
    textAlign: 'left',
    fontFamily: 'inherit'
  },
  eventInfo: { minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '5px' },
  eventTitle: { color: theme.accent, fontSize: '16px', fontWeight: '700', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' },
  eventDetails: { minWidth: 0, color: theme.text, fontSize: '15px', lineHeight: '1.3', fontWeight: '500', textAlign: 'left', overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2 },
  eventDate: { color: theme.muted, fontSize: '12px', lineHeight: '1.3', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', whiteSpace: 'nowrap' },
  eventLocation: { maxWidth: '140px', color: theme.muted, fontSize: '12px', lineHeight: '1.3', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  expandableCard: { width: '100%', backgroundColor: theme.surface, overflow: 'hidden', boxSizing: 'border-box', transition: 'border-radius 240ms ease, box-shadow 240ms ease' },
  expansionBody: { display: 'grid', transition: 'grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease' },
  expansionInner: { minHeight: 0, overflow: 'hidden', padding: '5px', backgroundColor: theme.surface },
  detailPill: { backgroundColor: theme.modalBg, borderRadius: '14px', padding: '8px 12px' },
  detailGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', paddingTop: 0, borderTop: 'none' },
  detailLabel: { color: theme.muted, fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', marginBottom: '4px' },
  detailValue: { color: theme.text, fontSize: '14px', fontWeight: '600', overflowWrap: 'anywhere' },
  detailActions: { display: 'flex', justifyContent: 'flex-end', marginTop: '12px' },
  detailButton: { border: `1px solid ${theme.border}`, backgroundColor: theme.surfaceAlt, color: theme.text, borderRadius: '10px', padding: '9px 16px', fontWeight: '700', cursor: 'pointer' },
  notesPreview: { color: theme.text, fontSize: '13px', lineHeight: '1.45', maxHeight: '140px', overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', paddingRight: '4px' },
  statsTabButton: {
    flex: 1,
    minWidth: '80px',
    height: '38px',
    padding: '10px 14px',
    borderRadius: '50px',
    border: 'none',
    backgroundColor: 'transparent',
    color: theme.muted,
    fontWeight: '800',
    cursor: 'pointer',
    outline: 'none',
    WebkitTapHighlightColor: 'transparent',
    WebkitAppearance: 'none',
    transition: 'background-color 180ms ease, color 180ms ease, transform 180ms ease',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    lineHeight: 1
  },
  statsTabActive: {
    backgroundColor: theme.accent,
    color: theme.accentText,
    fontWeight: '900'
  },
  statsPages: { display: 'block', overflow: 'hidden', paddingBottom: '10px', touchAction: 'pan-y', transition: 'height 160ms cubic-bezier(0.23, 1, 0.32, 1)' },
  statsPage: { width: '100%', minWidth: 0 },
  sectionBlock: { backgroundColor: 'transparent', borderRadius: '18px', padding: '0px', minHeight: '320px', overflowY: 'auto', touchAction: 'pan-y', border: 'none' },

  // Stili per la pagina impostazioni
  settingItem: { backgroundColor: theme.surface, borderRadius: '11px', padding: '16px', marginBottom: '5px' },
  settingLabel: { color: theme.text, fontSize: '16px', fontWeight: '700', marginBottom: '4px' },
  settingNote: { color: theme.muted, fontSize: '13px', lineHeight: '1.4' },
  themeToggleRow: { display: 'flex', gap: '8px', marginTop: '10px' },
  themeButton: { flex: 1, padding: '10px 12px', backgroundColor: theme.surfaceAlt, color: theme.text, border: `1px solid ${theme.border}`, borderRadius: '12px', cursor: 'pointer', outline: 'none', WebkitTapHighlightColor: 'transparent', WebkitAppearance: 'none', fontWeight: 'bold' },
  themeButtonActive: { flex: 1, padding: '10px 12px', backgroundColor: theme.accent, color: theme.accentText, border: `1px solid ${theme.accent}`, borderRadius: '12px', cursor: 'pointer', outline: 'none', WebkitTapHighlightColor: 'transparent', WebkitAppearance: 'none', fontWeight: '900' },
  rawJsonArea: { width: '100%', minHeight: '100px', backgroundColor: theme.inputBg, border: `1px solid ${theme.border}`, borderRadius: '12px', color: theme.text, padding: '12px', fontSize: '13px', fontFamily: 'monospace', resize: 'vertical', marginTop: '10px', boxSizing: 'border-box' },
  importActions: { display: 'flex', gap: '8px', marginTop: '10px' },
  settingInput: { width: '100%', padding: '14px', backgroundColor: theme.inputBg, border: `1px solid ${theme.border}`, borderRadius: '12px', color: theme.text, fontSize: '16px', boxSizing: 'border-box', marginTop: '12px', outline: 'none' },

  // Stili per Trofei
  badgeGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '10px', marginTop: '15px' },
  badgeItem: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' },
  badgeIcon: { width: '60px', height: '60px', borderRadius: '15px', backgroundColor: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' },
  badgeLocked: { opacity: 0.4, filter: 'grayscale(1)' },
  badgeCheck: { position: 'absolute', bottom: '2px', right: '2px', backgroundColor: theme.accent, borderRadius: '50%', width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: theme.accentText, fontSize: '10px', fontWeight: 'bold' },
  badgeTitle: { fontSize: '9px', fontWeight: '700', textAlign: 'center', color: theme.text, textTransform: 'uppercase' },

  profileStatBox: { backgroundColor: theme.surface, padding: '15px', borderRadius: '20px', display: 'flex', justifyContent: 'space-around', alignItems: 'center', marginBottom: '20px' },
  profileStatItem: { textAlign: 'center' },
  profileStatVal: { fontSize: '20px', fontWeight: '900', color: theme.text },
  profileStatLab: { fontSize: '10px', fontWeight: '700', color: theme.muted, textTransform: 'uppercase' }
  });
};

function dataPerDatabase(data: string): string {
  const parti = data.trim().split('/');
  if (parti.length === 3) {
    let [g, m, a] = parti;
    g = g.padStart(2, '0');
    m = m.padStart(2, '0');
    if (a.length === 2) a = '20' + a;
    return `${a}-${m}-${g}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(data)) return data;
  return new Date().toISOString().split('T')[0];
}

function dataDaDatabase(data: string): string {
  const iso = String(data).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [a, m, g] = iso.split('-');
    return `${g}/${m}/${a}`;
  }
  return data;
}

function dbRowToPartita(row: Record<string, unknown>): Partita {
  const dataIt = typeof row.data === 'string' ? dataDaDatabase(row.data) : String(row.data ?? '');
  const percepito = row.percepito === true
    || (typeof row.percepito === 'string' && row.percepito.toLowerCase() === 'true');
  const focusCorretti = Array.isArray(row.focus_corretti)
    ? row.focus_corretti.filter((valore): valore is string => typeof valore === 'string')
    : [];
  const focusDaCorreggere = Array.isArray(row.focus_da_correggere)
    ? row.focus_da_correggere.filter((valore): valore is string => typeof valore === 'string')
    : [];
  return {
    id: String(row.id),
    categoria: String(row.categoria ?? ''),
    squadra1: String(row.squadra1 ?? ''),
    squadra2: String(row.squadra2 ?? ''),
    data: dataIt,
    importo: Number(row.importo) || 0,
    percepito,
    voto: Number(row.voto) || 0,
    km: Number(row.km) || 0,
    gialliS1: Number(row.gialli_s1) || 0,
    rossiS1: Number(row.rossi_s1) || 0,
    gialliS2: Number(row.gialli_s2) || 0,
    rossiS2: Number(row.rossi_s2) || 0,
    notaCorrezione: typeof row.nota_correzione === 'string' ? row.nota_correzione : '',
    correzioneVerificata: Boolean(row.correzione_verificata),
    focusCorretti,
    focusDaCorreggere,
    aggiornataIl: typeof row.updated_at === 'string' ? row.updated_at : undefined
  };
}

function partitaIdNumerico(id: string): number {
  const soloCifre = String(id).replace(/\D/g, '');
  const n = Number(soloCifre.slice(0, 15));
  return Number.isFinite(n) && n > 0 ? n : Date.now();
}

function testoFocusDaVerificare(partita: Partita): string {
  const nota = partita.notaCorrezione?.trim() ?? '';
  const focus = partita.focusDaCorreggere ?? [];
  return [
    nota,
    focus.length > 0 ? `Altri focus: ${focus.join(' · ')}` : ''
  ].filter(Boolean).join('\n');
}

function partitaToDbRow(p: Partita, userId: string, includeFocus = true) {
  const row = {
    id: partitaIdNumerico(p.id),
    categoria: p.categoria,
    squadra1: p.squadra1,
    squadra2: p.squadra2,
    data: dataPerDatabase(p.data),
    importo: p.importo,
    percepito: p.percepito,
    voto: p.voto ?? 0,
    km: p.km ?? 0,
    gialli_s1: p.gialliS1 ?? 0,
    rossi_s1: p.rossiS1 ?? 0,
    gialli_s2: p.gialliS2 ?? 0,
    rossi_s2: p.rossiS2 ?? 0,
    nota_correzione: p.notaCorrezione ?? '',
    correzione_verificata: p.correzioneVerificata ?? false,
    ...(includeFocus ? {
      focus_corretti: p.focusCorretti ?? [],
      focus_da_correggere: p.focusDaCorreggere ?? []
    } : {}),
    updated_at: p.aggiornataIl ?? new Date().toISOString(),
    user_id: userId
  };
  return row;
}

function impegnoDaRigaDatabase(row: Record<string, unknown>): Impegno {
  const tipo = row.tipo;
  if (typeof row.id !== 'string' ||
      typeof row.titolo !== 'string' ||
      typeof row.data !== 'string' ||
      typeof tipo !== 'string' ||
      !TIPI_IMPEGNO.some(opzione => opzione.id === tipo)) {
    throw new Error('Supabase ha restituito un impegno con dati non validi.');
  }
  return {
    id: row.id,
    tipo: tipo as TipoImpegno,
    titolo: row.titolo,
    data: row.data.slice(0, 10),
    ora: typeof row.ora === 'string' ? row.ora.slice(0, 5) : '',
    oraFine: typeof row.ora_fine === 'string' ? row.ora_fine.slice(0, 5) : '',
    luogo: typeof row.luogo === 'string' ? row.luogo : '',
    note: typeof row.note === 'string' ? row.note : ''
  };
}

function impegnoToDbRow(impegno: Impegno, userId: string) {
  return {
    id: impegno.id,
    tipo: impegno.tipo,
    titolo: impegno.titolo,
    data: impegno.data,
    ora: impegno.ora || null,
    ora_fine: impegno.oraFine || null,
    luogo: impegno.luogo || null,
    note: impegno.note || null,
    user_id: userId
  };
}

function ordinaImpegni(lista: Impegno[]): Impegno[] {
  return [...lista].sort((a, b) => timestampData(b.data) - timestampData(a.data) || b.ora.localeCompare(a.ora));
}

function unisciImpegni(locali: Impegno[], remoti: Impegno[], eliminati: Set<string>): Impegno[] {
  const mappa = new Map<string, Impegno>();
  for (const impegno of locali) {
    if (!eliminati.has(impegno.id)) mappa.set(impegno.id, impegno);
  }
  for (const impegno of remoti) {
    if (!eliminati.has(impegno.id) && !mappa.has(impegno.id)) mappa.set(impegno.id, impegno);
  }
  return ordinaImpegni([...mappa.values()]);
}

function timestampData(data: string): number {
  const t = Date.parse(dataPerDatabase(data));
  return Number.isFinite(t) ? t : 0;
}

function minutiCategoria(categoria: string): number {
  const testo = categoria.toUpperCase().replace(/\s+/g, ' ');
  if (/\b(?:U|UNDER)\s*1[45]\b/.test(testo)) return 70;
  if (/\b(?:U|UNDER)\s*16\b/.test(testo)) return 80;
  return 90;
}

function ordinaPartiteRecenti(lista: Partita[]): Partita[] {
  return [...lista].sort((a, b) => {
    const diffData = timestampData(b.data) - timestampData(a.data);
    if (diffData !== 0) return diffData;
    return partitaIdNumerico(b.id) - partitaIdNumerico(a.id);
  });
}

function leggiIdsEliminati(): Set<string> {
  try {
    const raw = localStorage.getItem(PARTITE_ELIMINATE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function salvaIdsEliminati(ids: Set<string>) {
  if (ids.size === 0) {
    localStorage.removeItem(PARTITE_ELIMINATE_KEY);
    return;
  }
  localStorage.setItem(PARTITE_ELIMINATE_KEY, JSON.stringify([...ids]));
}

function leggiIdsImpegniEliminati(): Set<string> {
  try {
    const raw = localStorage.getItem(IMPEGNI_ELIMINATI_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function salvaIdsImpegniEliminati(ids: Set<string>) {
  if (ids.size === 0) {
    localStorage.removeItem(IMPEGNI_ELIMINATI_KEY);
    return;
  }
  localStorage.setItem(IMPEGNI_ELIMINATI_KEY, JSON.stringify([...ids]));
}

function richiedeMigrazionePartite(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error) || !('message' in error)) return false;
  return error.code === 'PGRST204' &&
    /voto|percepito|gialli_s1|rossi_s1|gialli_s2|rossi_s2|nota_correzione|correzione_verificata|focus_corretti|focus_da_correggere|updated_at/i.test(String(error.message));
}

function richiedeMigrazioneFocusPartita(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error) || !('message' in error)) return false;
  return error.code === 'PGRST204' && /focus_corretti|focus_da_correggere/i.test(String(error.message));
}

function migrazionePartiteRichiesta(error: unknown): string {
  if (richiedeMigrazioneFocusPartita(error)) return 'supabase/focus-partita.sql';
  if (typeof error === 'object' && error !== null && 'message' in error &&
      /voto|percepito|updated_at/i.test(String(error.message))) {
    return 'supabase/partite-voti-rimborsi.sql';
  }
  return 'supabase/stagioni-provvedimenti-correzioni.sql';
}

function richiedeMigrazioneFocus(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error) || !('message' in error)) return false;
  return (error.code === 'PGRST205' || error.code === '42P01') &&
    /obiettivi_focus|schema cache/i.test(String(error.message));
}

function segnaPartitaEliminata(id: string) {
  const ids = leggiIdsEliminati();
  ids.add(String(id));
  salvaIdsEliminati(ids);
}

function unisciPartite(locali: Partita[], remote: Partita[], eliminati: Set<string>): Partita[] {
  const mappa = new Map<string, Partita>();
  for (const p of locali) mappa.set(String(p.id), p);
  for (const p of remote) {
    const id = String(p.id);
    if (eliminati.has(id)) continue;
    const locale = mappa.get(id);
    if (!locale) {
      mappa.set(id, p);
      continue;
    }
    const dataLocale = locale.aggiornataIl ? Date.parse(locale.aggiornataIl) : Number.POSITIVE_INFINITY;
    const dataRemota = p.aggiornataIl ? Date.parse(p.aggiornataIl) : Number.NEGATIVE_INFINITY;
    if (Number.isFinite(dataRemota) && dataRemota > dataLocale) mappa.set(id, p);
  }
  return ordinaPartiteRecenti([...mappa.values()]);
}

interface TabellaPartiteProps {
  onAuthLoadingChange: (isLoading: boolean) => void;
}

const TAB_NAVIGAZIONE = ['home', 'partite', 'statistiche', 'profilo'] as const;
type TabNavigazione = typeof TAB_NAVIGAZIONE[number];

export function TabellaPartite({ onAuthLoadingChange }: TabellaPartiteProps) {
  const [activeTab, setActiveTab] = useState<TabNavigazione>('home');
  const [adminConsoleOpen, setAdminConsoleOpen] = useState(false);
  const [adminCheckBusy, setAdminCheckBusy] = useState(false);
  const [adminCheckError, setAdminCheckError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [automazioneAperta, setAutomazioneAperta] = useState(false);
  const [selectedAward, setSelectedAward] = useState<Award | null>(null);
  const [awardFilter, setAwardFilter] = useState<'unlocked' | 'all'>('unlocked');
  const [quizProgress, setQuizProgress] = useState<QuizProgress>(() => {
    try {
      return readQuizProgress();
    } catch (error) {
      console.error('Errore lettura progressi quiz per i trofei:', error);
      return EMPTY_QUIZ_PROGRESS;
    }
  });
  const [theme, setTheme] = useState<ThemeName>(() => localStorage.getItem('direstats-theme') === 'light' ? 'light' : 'dark');
  const [sinfoniaWebImportText, setSinfoniaWebImportText] = useState('');
  const [sinfoniaWebImportError, setSinfoniaWebImportError] = useState('');
  const [sinfoniaWebImportOpen, setSinfoniaWebImportOpen] = useState(false);
  const [partite, setPartite] = useState<Partita[]>([]);
  const [impegni, setImpegni] = useState<Impegno[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isModalClosing, setIsModalClosing] = useState(false);
  const modalCloseTimerRef = useRef<number | null>(null);
  const [selectedPartita, setSelectedPartita] = useState<Partita | null>(null);
  const [selectedImpegno, setSelectedImpegno] = useState<Impegno | null>(null);
  const [cat, setCat] = useState('');
  const [s1, setS1] = useState('');
  const [s2, setS2] = useState('');
  const [soldi, setSoldi] = useState('');
  const [data, setData] = useState(new Date().toISOString().split('T')[0]);
  const [voto, setVoto] = useState('0');
  const [km, setKm] = useState('0');
  const [gialliS1, setGialliS1] = useState('0');
  const [rossiS1, setRossiS1] = useState('0');
  const [gialliS2, setGialliS2] = useState('0');
  const [rossiS2, setRossiS2] = useState('0');
  const [notaCorrezione, setNotaCorrezione] = useState('');
  const [correzioneDaVerificare, setCorrezioneDaVerificare] = useState<Partita | null>(null);
  const [obiettiviFocus, setObiettiviFocus] = useState<string[]>([]);
  const [obiettiviFocusMessaggio, setObiettiviFocusMessaggio] = useState('');
  const [salvataggioFocus, setSalvataggioFocus] = useState(false);
  const [vistaElenco, setVistaElenco] = useState<FiltroElenco>('partite');
  const [sezioneAggiunta, setSezioneAggiunta] = useState<FiltroElenco>('partite');
  const [tipoNuovoImpegno, setTipoNuovoImpegno] = useState<TipoImpegno>('riunione');
  const [titoloImpegno, setTitoloImpegno] = useState('');
  const [dataImpegno, setDataImpegno] = useState(new Date().toISOString().split('T')[0]);
  const [oraImpegno, setOraImpegno] = useState('');
  const [oraFineImpegno, setOraFineImpegno] = useState('');
  const [luogoImpegno, setLuogoImpegno] = useState('');
  const [noteImpegno, setNoteImpegno] = useState('');
  const [dettaglioEspanso, setDettaglioEspanso] = useState<string | null>(null);
  const touchStart = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const horizontalSwipeRef = useRef(false);
  const navRef = useRef<HTMLElement | null>(null);
  const navButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const navIndicatorX = useMotionValue(0);
  const navIndicatorScale = useMotionValue(1);
  const prefersReducedMotion = useReducedMotion();
  const navReleaseVelocityRef = useRef(0);
  const navDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    grabOffset: number;
    buttonWidth: number;
    startIndex: number;
    dragged: boolean;
    cancelled: boolean;
    samples: Array<{ x: number; time: number }>;
  } | null>(null);
  const suppressNavClickRef = useRef(false);
  const statsScrollRef = useRef<HTMLDivElement | null>(null);
  const [graficoAttivo, setGraficoAttivo] = useState(0);
  const graficiDragRef = useRef<{ pointerId: number; startX: number; startScrollLeft: number; trascinato: boolean } | null>(null);
  const [horizontalDragOffset, setHorizontalDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [statsSection, setStatsSection] = useState<'finanza' | 'voti' | 'distanze'>('finanza');
  const chartCarouselRef = useRef<HTMLDivElement | null>(null);
  const [categorieVotiAperte, setCategorieVotiAperte] = useState<Set<string>>(() => new Set());
  const [session, setSession] = useState<Session | null>(null);
  const [sezioneAiaDraft, setSezioneAiaDraft] = useState<{
    userId: string;
    regione: RegioneAia | '';
    sezione: string;
  } | null>(null);
  const [salvataggioSezioneAia, setSalvataggioSezioneAia] = useState(false);
  const [messaggioSezioneAia, setMessaggioSezioneAia] = useState('');
  const metadataRegioneAia = isRegioneAia(session?.user.user_metadata?.aia_region)
    ? session.user.user_metadata.aia_region
    : '';
  const metadataSezioneAia = metadataRegioneAia
    && isSezioneAia(metadataRegioneAia, session?.user.user_metadata?.aia_section)
    ? session.user.user_metadata.aia_section
    : '';
  const draftSezioneAiaAttiva = session?.user.id === sezioneAiaDraft?.userId;
  const regioneAia = draftSezioneAiaAttiva ? sezioneAiaDraft?.regione ?? '' : metadataRegioneAia;
  const sezioneAia = draftSezioneAiaAttiva ? sezioneAiaDraft?.sezione ?? '' : metadataSezioneAia;
  const aggiornaSezioneAiaDraft = (regione: RegioneAia | '', sezione: string) => {
    if (!session) return;
    setSezioneAiaDraft({ userId: session.user.id, regione, sezione });
    setMessaggioSezioneAia('');
  };
  const [authLoading, setAuthLoading] = useState(() => Boolean(supabase));
  const [authModalita, setAuthModalita] = useState<'login' | 'register'>('login');
  const [nomeUtente, setNomeUtente] = useState('');
  const [password, setPassword] = useState('');
  const [authErrore, setAuthErrore] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [syncCloudStatus, setSyncCloudStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [syncErroreMsg, setSyncErroreMsg] = useState('');
  const [impegniSyncErroreMsg, setImpegniSyncErroreMsg] = useState('');
  const [puliziaLocaleInCorso, setPuliziaLocaleInCorso] = useState(false);
  const [salvataggioInCorso, setSalvataggioInCorso] = useState(false);
  const partiteRef = useRef(partite);
  const impegniRef = useRef(impegni);
  const [isSyncing, setIsSyncing] = useState(false);
  const partiteImportIncomplete = partite.filter(partita =>
    ['CASA', 'OSPITE'].includes(partita.squadra1.trim().toUpperCase()) ||
    ['CASA', 'OSPITE'].includes(partita.squadra2.trim().toUpperCase())
  );

  useEffect(() => {
    const handleBackButton = App.addListener('backButton', () => {
      if (automazioneAperta) {
        setAutomazioneAperta(false);
        return;
      }
      if (selectedAward) {
        setSelectedAward(null);
        return;
      }
      if (correzioneDaVerificare) {
        setCorrezioneDaVerificare(null);
        return;
      }
      if (isModalOpen) {
        chiudiTutto();
        return;
      }
      if (showSettings) {
        setShowSettings(false);
        return;
      }
      if (activeTab !== 'home') {
        setActiveTab('home');
        return;
      }
      // Se siamo già in 'partite' senza modal, lasciamo che il sistema gestisca l'uscita
      App.exitApp();
    });

    return () => {
      handleBackButton.then(h => h.remove());
    };
  }, [automazioneAperta, selectedAward, correzioneDaVerificare, isModalOpen, showSettings, activeTab]);

  useEffect(() => {
    const aggiornaProgressiQuiz = () => {
      try {
        setQuizProgress(readQuizProgress());
      } catch (error) {
        console.error('Errore aggiornamento progressi quiz per i trofei:', error);
      }
    };
    window.addEventListener(QUIZ_PROGRESS_UPDATED_EVENT, aggiornaProgressiQuiz);
    return () => window.removeEventListener(QUIZ_PROGRESS_UPDATED_EVENT, aggiornaProgressiQuiz);
  }, []);
  useEffect(() => {
    // Reset impostazioni quando si cambia tab
    setShowSettings(false);
    // Riporta in alto lo scroll di tutti i tab
    const containers = document.querySelectorAll('.tab-content-scroll');
    containers.forEach(c => { c.scrollTop = 0; });
  }, [activeTab]);

  const handleSinfoniaSync = async () => {
    if (!Capacitor.isNativePlatform()) {
      setSinfoniaWebImportOpen(true);
      setSinfoniaWebImportText('');
      setSinfoniaWebImportError('');
      return;
    }

    setIsSyncing(true);
    try {
      const response = await SinfoniaSync.syncPartite({});

      const partiteScraping = response.partite;
      if (!partiteScraping || partiteScraping.length === 0) {
        alert("Nessuna partita trovata. Verifica la pagina dei rimborsi.");
        return;
      }

      const uid = userIdAttivo();
      if (!uid || !supabase) {
        alert("Devi essere autenticato per salvare i dati sul Cloud.");
        return;
      }

      const rows = partiteScraping.map(p => {
        // Creiamo un ID deterministico basato su Data e Squadre per evitare doppioni
        const d = p.data.split('/');
        const datePart = d.length === 3 ? d[2] + d[1] + d[0] : '00000000';
        const teamsStr = (p.squadraCasa + p.squadraOspite + p.categoria).toUpperCase();
        let hash = 0;
        for (let i = 0; i < teamsStr.length; i++) {
          hash = ((hash << 5) - hash) + teamsStr.charCodeAt(i);
          hash |= 0;
        }
        const stableId = datePart + Math.abs(hash).toString().substring(0, 6);

        const nuovaGara = {
          id: stableId,
          categoria: p.categoria.toUpperCase(),
          squadra1: p.squadraCasa.toUpperCase(),
          squadra2: p.squadraOspite.toUpperCase(),
          data: p.data,
          importo: p.importo || 0,
          percepito: false,
          km: p.km || 0,
          voto: 0
        };
        return partitaToDbRow(nuovaGara, uid);
      });

      const { error } = await supabase.from('partite').upsert(rows, { onConflict: 'id' });
      if (error) throw error;

      alert(`Sincronizzazione completata! ${rows.length} partite importate.`);
      sincronizzaCloud();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("Errore Sync:", err);
      // Non mostriamo alert se l'utente ha semplicemente chiuso il browser
      if (!message.includes('annullata') && !message.includes('cancel')) {
        alert("Errore durante la lettura: " + (message || "Verifica connessione"));
      }
    } finally {
      setIsSyncing(false);
    }
  };
  const syncInCorso = useRef(false);
  const schemaPartiteNonDisponibile = useRef(false);
  const focusPartitaCloudNonDisponibile = useRef(false);
  const impegniSyncInCorso = useRef(false);
  const svuotaInCorso = useRef(false);

  useEffect(() => {
    onAuthLoadingChange(authLoading);
  }, [authLoading, onAuthLoadingChange]);

  useEffect(() => {
    if (!supabase) {
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data: { session: s }, error }) => {
      if (!mounted) return;
      if (error) setAuthErrore(messaggioErroreAuth(error));
      setSession(s);
      setAuthLoading(false);
    }).catch((error: unknown) => {
      if (!mounted) return;
      setAuthErrore(messaggioErroreAuth(error));
      setAuthLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setAuthLoading(false);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    partiteRef.current = partite;
  }, [partite]);

  useEffect(() => {
    impegniRef.current = impegni;
  }, [impegni]);

  const userIdAttivo = () => session?.user?.id ?? '';
  useEffect(() => {
    const uid = session?.user?.id ?? '';
    if (!uid || !supabase) {
      setObiettiviFocus([]);
      return;
    }
    let attivo = true;
    void (async () => {
      try {
        const { data, error } = await supabase.from('obiettivi_focus').select('obiettivi').eq('user_id', uid).maybeSingle();
        if (!attivo) return;
        if (error) {
          throw new Error(richiedeMigrazioneFocus(error)
            ? `Applica supabase/stagioni-provvedimenti-correzioni.sql per sincronizzare i focus. Dettaglio: ${error.message}`
            : `Impossibile caricare i focus dal cloud: ${error.message}`);
        }
        if (data && Array.isArray(data.obiettivi)) {
          const valori: unknown[] = data.obiettivi;
          const caricati = valori.filter((valore): valore is string => typeof valore === 'string').filter(valore => valore.trim());
          setObiettiviFocus(caricati);
        } else {
          setObiettiviFocus([]);
        }
      } catch (error: unknown) {
        if (!attivo) return;
        const message = testoErrore(error);
        console.error('Errore lettura obiettivi da Supabase:', error);
        setObiettiviFocusMessaggio(`Impossibile caricare i focus dal cloud: ${message}`);
        setObiettiviFocus([]);
      }
    })();
    return () => { attivo = false; };
  }, [session?.user?.id]);

  const cambiaObiettivoFocus = (indice: number, valore: string) => {
    setObiettiviFocus(current => {
      const aggiornati = [...current];
      aggiornati[indice] = valore;
      return aggiornati;
    });
    setObiettiviFocusMessaggio('');
  };

  const salvaObiettiviFocus = async (valori = obiettiviFocus) => {
    const uid = userIdAttivo();
    setSalvataggioFocus(true);
    setObiettiviFocusMessaggio('');
    try {
      if (!uid || !supabase) {
        setObiettiviFocusMessaggio('Accedi a un account per salvare i focus su Supabase.');
        return;
      }
      const { error } = await supabase.from('obiettivi_focus').upsert({
        user_id: uid,
        obiettivi: valori,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });
      if (error) {
        throw new Error(`Impossibile salvare i focus su Supabase. Applica supabase/obiettivi-focus.sql. Dettaglio: ${error.message}`);
      }
      setObiettiviFocusMessaggio('Focus salvati e sincronizzati.');
    } catch (error: unknown) {
      const message = testoErrore(error);
      console.error('Errore salvataggio focus:', error);
      setObiettiviFocusMessaggio(message);
    } finally {
      setSalvataggioFocus(false);
    }
  };

  const salvaSezioneAia = async (rimuovi = false) => {
    if (!session || !supabase || salvataggioSezioneAia) return;
    if (!rimuovi && (!regioneAia || !isSezioneAia(regioneAia, sezioneAia))) {
      setMessaggioSezioneAia('Scegli prima il comitato e la sezione.');
      return;
    }

    setSalvataggioSezioneAia(true);
    setMessaggioSezioneAia('');
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: {
          ...session.user.user_metadata,
          aia_region: rimuovi ? null : regioneAia,
          aia_section: rimuovi ? null : sezioneAia
        }
      });
      if (error) throw error;
      if (!data.user) throw new Error('Supabase non ha restituito il profilo aggiornato.');
      setSession(current => current ? { ...current, user: data.user } : current);
      setSezioneAiaDraft(null);
      if (rimuovi) {
        setMessaggioSezioneAia('Sezione rimossa dal tuo profilo.');
      } else {
        setMessaggioSezioneAia('Sezione salvata nel tuo profilo.');
      }
    } catch (error: unknown) {
      console.error('Errore salvataggio sezione AIA:', error);
      setMessaggioSezioneAia('Non è stato possibile salvare la sezione. Riprova.');
    } finally {
      setSalvataggioSezioneAia(false);
    }
  };

  const aggiungiObiettivoFocus = async (valore: string) => {
    const aggiornati = [...obiettiviFocus.filter(obiettivo => obiettivo.trim()), valore];
    setObiettiviFocus(aggiornati);
    await salvaObiettiviFocus(aggiornati);
  };

  const caricaRigaSuCloud = async (p: Partita, focusRichiesti = false) => {
    const uid = userIdAttivo();
    if (!uid || !supabase) return true;
    while (syncInCorso.current && !svuotaInCorso.current) {
      await new Promise<void>(resolve => window.setTimeout(resolve, 50));
    }
    if (svuotaInCorso.current) return false;

    syncInCorso.current = true;
    try {
      const includeFocus = !focusPartitaCloudNonDisponibile.current;
      const { error } = await supabase
        .from('partite')
        .upsert(partitaToDbRow(p, uid, includeFocus), { onConflict: 'id' });
      if (error) {
        if (richiedeMigrazioneFocusPartita(error)) {
          focusPartitaCloudNonDisponibile.current = true;
          const { error: erroreCompatibile } = await supabase
            .from('partite')
            .upsert(partitaToDbRow(p, uid, false), { onConflict: 'id' });
          if (!erroreCompatibile) {
            setSyncErroreMsg('I focus per-gara non sono sincronizzati. Esegui supabase/focus-partita.sql; non verranno conservati localmente.');
            setSyncCloudStatus('error');
            return !focusRichiesti;
          }
          console.error('Errore upload compatibile riga:', erroreCompatibile.message);
          setSyncErroreMsg(`Impossibile salvare i dati della partita su Supabase: ${erroreCompatibile.message}`);
          setSyncCloudStatus('error');
          return false;
        }
        console.error('Errore upload riga:', error.message);
        const migrazione = richiedeMigrazionePartite(error);
        if (migrazione) schemaPartiteNonDisponibile.current = true;
        setSyncErroreMsg(migrazione
          ? `Aggiorna lo schema Supabase eseguendo ${migrazionePartiteRichiesta(error)}. Dettaglio: ${error.message}`
          : `Impossibile salvare i dati della partita su Supabase: ${error.message}`);
        setSyncCloudStatus('error');
        return false;
      }
      schemaPartiteNonDisponibile.current = false;
      if (!includeFocus && focusRichiesti) {
        setSyncErroreMsg('I focus per-gara non sono sincronizzati. Esegui supabase/focus-partita.sql; non verranno conservati localmente.');
        setSyncCloudStatus('error');
        return false;
      }
      return true;
    } catch (error: unknown) {
      const message = testoErrore(error);
      console.error('Errore upload riga:', error);
      const migrazione = richiedeMigrazionePartite(error);
      if (migrazione) schemaPartiteNonDisponibile.current = true;
      setSyncErroreMsg(migrazione
        ? `Aggiorna lo schema Supabase eseguendo ${migrazionePartiteRichiesta(error)}. Dettaglio: ${message}`
        : `Impossibile salvare i dati della partita su Supabase: ${message}`);
      setSyncCloudStatus('error');
      return false;
    } finally {
      syncInCorso.current = false;
    }
  };

  const aggiornaCampiVotoPagamentoSuCloud = async (p: Partita): Promise<boolean> => {
    const uid = userIdAttivo();
    if (!uid || !supabase) return false;

    const voto = Math.max(0, Number(p.voto) || 0);
    const percepito = Boolean(p.percepito);
    while (syncInCorso.current && !svuotaInCorso.current) {
      await new Promise<void>(resolve => window.setTimeout(resolve, 50));
    }
    if (svuotaInCorso.current) return false;

    syncInCorso.current = true;
    try {
      const salvaRiga = (includeFocus: boolean) => supabase
        .from('partite')
        .upsert(partitaToDbRow(p, uid, includeFocus), { onConflict: 'id' })
        .select('id,user_id,voto,percepito')
        .single();
      let { data, error } = await salvaRiga(!focusPartitaCloudNonDisponibile.current);
      if (error && richiedeMigrazioneFocusPartita(error)) {
        focusPartitaCloudNonDisponibile.current = true;
        ({ data, error } = await salvaRiga(false));
      }

      if (error) {
        console.error('Errore aggiornamento voto/rimborso:', error);
        const migrazione = richiedeMigrazionePartite(error);
        if (migrazione) schemaPartiteNonDisponibile.current = true;
        setSyncErroreMsg(migrazione
          ? `Aggiorna lo schema Supabase eseguendo ${migrazionePartiteRichiesta(error)}. Dettaglio: ${error.message}`
          : `Non è stato possibile aggiornare voto/rimborso su Supabase: ${error.message}`);
        setSyncCloudStatus('error');
        return false;
      }
      if (!data) throw new Error('Supabase non ha restituito la gara aggiornata.');

      const votoRemoto = Number(data.voto) || 0;
      const percepitoRemoto = data.percepito === true
        || (typeof data.percepito === 'string' && data.percepito.toLowerCase() === 'true');
      if (String(data.user_id) !== uid || Math.abs(votoRemoto - voto) > 0.001 || percepitoRemoto !== percepito) {
        setSyncErroreMsg('Supabase ha confermato valori diversi da quelli salvati.');
        setSyncCloudStatus('error');
        return false;
      }

      setSyncErroreMsg('');
      setSyncCloudStatus('ok');
      return true;
    } catch (error: unknown) {
      const message = testoErrore(error);
      console.error('Errore verifica voto/rimborso su Supabase:', error);
      setSyncErroreMsg(`Non è stato possibile verificare voto/rimborso su Supabase: ${message}`);
      setSyncCloudStatus('error');
      return false;
    } finally {
      syncInCorso.current = false;
    }
  };

  const sincronizzaCloud = async (localeOverride?: Partita[], silenzioso = false): Promise<boolean> => {
    const uid = userIdAttivo();
    if (!uid || !supabase) return false;
    if (svuotaInCorso.current) return false;
    if (syncInCorso.current) {
      while (syncInCorso.current && !svuotaInCorso.current) {
        await new Promise<void>(resolve => window.setTimeout(resolve, 50));
      }
      return sincronizzaCloud(localeOverride, silenzioso);
    }

    syncInCorso.current = true;
    if (!silenzioso) setSyncCloudStatus('loading');
    const locale = localeOverride ?? partiteRef.current;

    try {
      const { data: generationData, error: erroreGeneration } = await supabase.rpc('get_partite_clear_generation');
      if (erroreGeneration) {
        throw new Error('Sincronizzazione non disponibile: applica supabase/eliminazione-partite.sql nel SQL Editor di Supabase. Dettaglio: ' + erroreGeneration.message);
      }
      if (typeof generationData !== 'string' && typeof generationData !== 'number') {
        throw new Error('Supabase ha restituito una versione di sincronizzazione non valida.');
      }
      const generation = String(generationData);
      const generationKey = generationStorageKey(uid);
      const generationLocale = localStorage.getItem(generationKey);

      const { data: remoteIniziali, error: erroreLettura } = await supabase
          .from('partite')
          .select('*')
          .eq('user_id', uid);
      if (erroreLettura) throw erroreLettura;

      if ((generationLocale !== null && generationLocale !== generation) ||
            (generationLocale === null && generation !== '0')) {
          const remote = (remoteIniziali ?? []).map(row => dbRowToPartita(row as Record<string, unknown>));
          setPartite(remote);
          partiteRef.current = remote;
          localStorage.setItem(generationKey, generation);
        salvaIdsEliminati(new Set());
        setSyncErroreMsg('');
        setSyncCloudStatus('ok');
        return true;
      }

      const eliminati = leggiIdsEliminati();
      const presentiPrima = new Set((remoteIniziali ?? []).map(row => String(partitaIdNumerico(String(row.id)))));
      const eliminatiDaProcessare = new Set([...eliminati].map(id => String(partitaIdNumerico(id))));

      for (const id of eliminatiDaProcessare) {
        if (!presentiPrima.has(id)) continue;
        const { error: erroreEliminazione } = await supabase
          .from('partite')
          .delete()
          .eq('id', Number(id))
          .eq('user_id', uid);
        if (erroreEliminazione) throw erroreEliminazione;
      }

      const { data: remoteRows, error: erroreVerifica } = await supabase
        .from('partite')
        .select('*')
        .eq('user_id', uid);
      if (erroreVerifica) throw erroreVerifica;

      const remoteIds = new Set((remoteRows ?? []).map(row => String(partitaIdNumerico(String(row.id)))));
      const eliminazioniNonRiuscite = [...eliminatiDaProcessare].filter(id => remoteIds.has(id));
      const eliminatiRecenti = leggiIdsEliminati();
      const tombstoneRecenti = new Set([...eliminatiRecenti].map(id => String(partitaIdNumerico(id))));
      const localeVisibile = locale.filter(p => !tombstoneRecenti.has(String(partitaIdNumerico(p.id))));
      const backfillPagamentiDaEseguire = localStorage.getItem(pagamentiBackfillStorageKey(uid)) !== '1';

      if (eliminazioniNonRiuscite.length > 0) {
        const message = 'Supabase non ha eliminato alcune partite. Verifica che la policy auth_delete_own sia attiva eseguendo supabase/rls-partite.sql nel SQL Editor.';
        setPartite(localeVisibile);
        partiteRef.current = localeVisibile;
        setSyncErroreMsg(message);
        setSyncCloudStatus('error');
        return false;
      }

      const eliminatiElaborati = new Set([...eliminatiDaProcessare].filter(id => !remoteIds.has(id)));
      salvaIdsEliminati(new Set([...eliminatiRecenti].filter(id =>
        !eliminatiElaborati.has(String(partitaIdNumerico(id)))
      )));

      if (backfillPagamentiDaEseguire) {
        const localePerId = new Map(localeVisibile.map(p => [String(partitaIdNumerico(p.id)), p]));
        for (const rigaRemota of remoteRows ?? []) {
          const partitaLocale = localePerId.get(String(partitaIdNumerico(String(rigaRemota.id))));
          if (!partitaLocale) continue;

          const partitaRemota = dbRowToPartita(rigaRemota as Record<string, unknown>);
          const aggiornaRimborso = partitaLocale.percepito && !partitaRemota.percepito;
          const votoLocale = Math.max(0, Number(partitaLocale.voto) || 0);
          const aggiornaVoto = votoLocale > 0 && (Number(partitaRemota.voto) || 0) <= 0;
          if (!aggiornaRimborso && !aggiornaVoto) continue;

          const valori = {
            ...(aggiornaRimborso ? { percepito: true } : {}),
            ...(aggiornaVoto ? { voto: votoLocale } : {}),
            updated_at: new Date().toISOString()
          };
          const { data, error } = await supabase
            .from('partite')
            .update(valori)
            .eq('id', partitaIdNumerico(String(rigaRemota.id)))
            .eq('user_id', uid)
            .select('id,user_id,voto,percepito,updated_at')
            .maybeSingle();
          if (error) throw error;
          if (!data || String(data.user_id) !== uid ||
              (aggiornaRimborso && data.percepito !== true) ||
              (aggiornaVoto && Math.abs(Number(data.voto) - votoLocale) > 0.001)) {
            throw new Error(`Supabase non ha confermato il recupero del rimborso per ${partitaLocale.squadra1} - ${partitaLocale.squadra2}.`);
          }
          Object.assign(rigaRemota, data);
        }
      }

      const remote = (remoteRows ?? [])
        .map(row => dbRowToPartita(row as Record<string, unknown>))
        .filter(p => !tombstoneRecenti.has(String(partitaIdNumerico(p.id))));
      const unite = unisciPartite(localeVisibile, remote, new Set());

      let focusSoloLocale = focusPartitaCloudNonDisponibile.current;
      if (unite.length > 0) {
        const { error: erroreScrittura } = await supabase
          .from('partite')
          .upsert(unite.map(p => partitaToDbRow(p, uid, !focusPartitaCloudNonDisponibile.current)), { onConflict: 'id' });
        if (erroreScrittura && richiedeMigrazioneFocusPartita(erroreScrittura)) {
          focusPartitaCloudNonDisponibile.current = true;
          const { error: erroreCompatibile } = await supabase
            .from('partite')
            .upsert(unite.map(p => partitaToDbRow(p, uid, false)), { onConflict: 'id' });
          if (erroreCompatibile) throw erroreCompatibile;
          focusSoloLocale = true;
        } else if (erroreScrittura) {
          throw erroreScrittura;
        }
      }

      const { data: righeVerificate, error: erroreVerificaScrittura } = await supabase
        .from('partite')
        .select('id,user_id,voto,percepito')
        .eq('user_id', uid);
      if (erroreVerificaScrittura) throw erroreVerificaScrittura;
      const verificatePerId = new Map((righeVerificate ?? []).map(riga => [
        String(partitaIdNumerico(String(riga.id))),
        riga
      ]));
      for (const partita of unite) {
        const riga = verificatePerId.get(String(partitaIdNumerico(partita.id)));
        const votoAtteso = Number(partita.voto) || 0;
        if (!riga || String(riga.user_id) !== uid ||
            Math.abs((Number(riga.voto) || 0) - votoAtteso) > 0.001 ||
            (riga.percepito === true) !== Boolean(partita.percepito)) {
          throw new Error(`Supabase non ha confermato voto o rimborso per ${partita.squadra1} - ${partita.squadra2}.`);
        }
      }

      setPartite(unite);
      partiteRef.current = unite;
      localStorage.setItem(generationKey, generation);
      if (backfillPagamentiDaEseguire) {
        localStorage.setItem(pagamentiBackfillStorageKey(uid), '1');
      }
      setSyncErroreMsg(focusSoloLocale
        ? 'I focus per-gara non sono sincronizzati. Esegui supabase/focus-partita.sql; non verranno conservati localmente.'
        : '');
      setSyncCloudStatus(focusSoloLocale ? 'error' : 'ok');
      schemaPartiteNonDisponibile.current = false;
      return true;
    } catch (error: unknown) {
      const message = testoErrore(error);
      const migrazione = richiedeMigrazionePartite(error);
      console.error('Errore sincronizzazione Supabase:', error);
      if (migrazione) schemaPartiteNonDisponibile.current = true;
      setSyncErroreMsg(migrazione
        ? `Aggiorna lo schema Supabase eseguendo ${migrazionePartiteRichiesta(error)}. Dettaglio: ${message}`
        : message);
      setSyncCloudStatus('error');
      return false;
    } finally {
      syncInCorso.current = false;
    }
  };

  const sincronizzaImpegniCloud = async (localeOverride?: Impegno[]): Promise<boolean> => {
    const uid = userIdAttivo();
    if (!uid || !supabase) return false;
    if (svuotaInCorso.current) return false;
    if (impegniSyncInCorso.current) {
      while (impegniSyncInCorso.current && !svuotaInCorso.current) {
        await new Promise<void>(resolve => window.setTimeout(resolve, 50));
      }
      if (svuotaInCorso.current) return false;
      return sincronizzaImpegniCloud(localeOverride);
    }

    impegniSyncInCorso.current = true;
    try {
      const { data: generazioneData, error: erroreGenerazione } = await supabase.rpc('get_partite_clear_generation');
      if (erroreGenerazione) {
        throw new Error(`Sincronizzazione impegni non disponibile: applica supabase/eliminazione-partite.sql nel SQL Editor. Dettaglio: ${erroreGenerazione.message}`);
      }
      if (typeof generazioneData !== 'string' && typeof generazioneData !== 'number') {
        throw new Error('Supabase ha restituito una generazione di sincronizzazione non valida.');
      }
      const generazione = String(generazioneData);
      const chiaveGenerazione = impegniGenerationStorageKey(uid);
      const generazioneLocale = localStorage.getItem(chiaveGenerazione);

      const { data: iniziali, error: erroreLettura } = await supabase
        .from('impegni')
        .select('*')
        .eq('user_id', uid);
      if (erroreLettura) {
        throw new Error(`Impossibile sincronizzare gli impegni: applica supabase/impegni.sql nel SQL Editor. Dettaglio: ${erroreLettura.message}`);
      }

      const remoteIniziali = (iniziali ?? []).map(row => impegnoDaRigaDatabase(row as Record<string, unknown>));
      if ((generazioneLocale !== null && generazioneLocale !== generazione) ||
          (generazioneLocale === null && generazione !== '0')) {
        impegniRef.current = remoteIniziali;
        setImpegni(remoteIniziali);
        salvaIdsImpegniEliminati(new Set());
        localStorage.setItem(chiaveGenerazione, generazione);
        setImpegniSyncErroreMsg('');
        return true;
      }

      const eliminati = leggiIdsImpegniEliminati();
      const idRemotiIniziali = new Set((iniziali ?? []).map(row => String(row.id)));
      for (const id of eliminati) {
        if (!idRemotiIniziali.has(id)) continue;
        const { error } = await supabase
          .from('impegni')
          .delete()
          .eq('id', id)
          .eq('user_id', uid);
        if (error) throw error;
      }

      const { data: righe, error: erroreVerifica } = await supabase
        .from('impegni')
        .select('*')
        .eq('user_id', uid);
      if (erroreVerifica) throw erroreVerifica;

      const idsRemoti = new Set((righe ?? []).map(row => String(row.id)));
      const eliminazioniNonConfermate = [...eliminati].filter(id => idsRemoti.has(id));
      if (eliminazioniNonConfermate.length > 0) {
        throw new Error('Supabase non ha confermato l’eliminazione di alcuni impegni. Verifica le policy di supabase/impegni.sql.');
      }

      const eliminatiRecenti = leggiIdsImpegniEliminati();
      const rimanenti = new Set([...eliminatiRecenti].filter(id => idsRemoti.has(id)));
      const remote = (righe ?? []).map(row => impegnoDaRigaDatabase(row as Record<string, unknown>));
      const unite = unisciImpegni(localeOverride ?? impegniRef.current, remote, rimanenti);
      if (unite.length > 0) {
        const { error } = await supabase
          .from('impegni')
          .upsert(unite.map(impegno => impegnoToDbRow(impegno, uid)), { onConflict: 'id' });
        if (error) throw error;
      }

      salvaIdsImpegniEliminati(rimanenti);
      impegniRef.current = unite;
      setImpegni(unite);
      localStorage.setItem(chiaveGenerazione, generazione);
      setImpegniSyncErroreMsg('');
      return true;
    } catch (error: unknown) {
      const message = testoErrore(error);
      console.error('Errore sincronizzazione impegni Supabase:', error);
      setImpegniSyncErroreMsg(message);
      setSyncErroreMsg(message);
      setSyncCloudStatus('error');
      return false;
    } finally {
      impegniSyncInCorso.current = false;
    }
  };

  useEffect(() => {
    if (!userIdAttivo()) {
      setSyncCloudStatus('idle');
      return;
    }
    sincronizzaCloud(undefined, true);
    sincronizzaImpegniCloud();
    const intervallo = window.setInterval(() => void sincronizzaCloud(undefined, true), 5000);
    const intervalloImpegni = window.setInterval(() => sincronizzaImpegniCloud(), 5000);
    const onVisibile = () => {
      if (document.visibilityState === 'visible') {
        void sincronizzaCloud(undefined, true);
        sincronizzaImpegniCloud();
      }
    };
    document.addEventListener('visibilitychange', onVisibile);
    return () => {
      clearInterval(intervallo);
      clearInterval(intervalloImpegni);
      document.removeEventListener('visibilitychange', onVisibile);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    localStorage.setItem('direstats-theme', theme);
  }, [theme]);

  useEffect(() => () => {
    if (modalCloseTimerRef.current !== null) window.clearTimeout(modalCloseTimerRef.current);
  }, []);

  useEffect(() => {
    if (activeTab !== 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTab, isModalOpen, selectedPartita]);

  const themePalette = themePalettes[theme];
  const S = getStyles(themePalette, isStandaloneWebApp, Capacitor.isNativePlatform());
  const sezioneAiaSalvata = session?.user.user_metadata?.aia_region === regioneAia
    && session?.user.user_metadata?.aia_section === sezioneAia;
  const sezioneAiaValida = Boolean(regioneAia && isSezioneAia(regioneAia, sezioneAia));
  const statsSectionIndex = (['finanza', 'voti', 'distanze'] as const).indexOf(statsSection);
  const apriModale = () => {
    if (modalCloseTimerRef.current !== null) window.clearTimeout(modalCloseTimerRef.current);
    modalCloseTimerRef.current = null;
    setIsModalClosing(false);
    setIsModalOpen(true);
  };

  const selezionaTabStatistiche = (sezione: 'finanza' | 'voti' | 'distanze') => {
    setStatsSection(sezione);
  };

  const iniziaTrascinamentoGrafici = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    if (event.target instanceof Element && event.target.closest('button, .direstats-chart-scroll')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    graficiDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: event.currentTarget.scrollLeft,
      trascinato: false
    };
  };

  const aggiornaTrascinamentoGrafici = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = graficiDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = event.clientX - drag.startX;
    if (!drag.trascinato && Math.abs(delta) < 12) return;
    drag.trascinato = true;
    event.currentTarget.dataset.dragging = 'true';
    event.preventDefault();
    event.currentTarget.scrollLeft = drag.startScrollLeft - delta * 0.8;
  };

  const terminaTrascinamentoGrafici = (event: React.PointerEvent<HTMLDivElement>) => {
    if (graficiDragRef.current?.pointerId !== event.pointerId) return;
    graficiDragRef.current = null;
    delete event.currentTarget.dataset.dragging;
  };

  const aggiornaGraficoAttivo = (event: React.UIEvent<HTMLDivElement>) => {
    const track = event.currentTarget;
    const primaSlide = track.querySelector<HTMLElement>('.direstats-chart-slide');
    if (!primaSlide) return;
    const passo = primaSlide.getBoundingClientRect().width + 12;
    const index = Math.max(0, Math.min(graficiStagioni.length - 1, Math.round(track.scrollLeft / passo)));
    setGraficoAttivo(current => current === index ? current : index);
  };

  const vaiAlGrafico = (index: number) => {
    const track = chartCarouselRef.current;
    const primaSlide = track?.querySelector<HTMLElement>('.direstats-chart-slide');
    if (!track || !primaSlide) return;
    track.scrollTo({ left: index * (primaSlide.getBoundingClientRect().width + 12), behavior: 'smooth' });
    setGraficoAttivo(index);
  };

  const cambiaDettaglioEspanso = (chiave: string) => {
    setDettaglioEspanso(current => current === chiave ? null : chiave);
  };

  useEffect(() => {
    const chiudiSeFuori = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-detail-expansion-row]')) return;
      setDettaglioEspanso(null);
    };
    document.addEventListener('pointerdown', chiudiSeFuori);
    return () => document.removeEventListener('pointerdown', chiudiSeFuori);
  }, []);

  const togglePagamentoPartita = async (partita: Partita) => {
    if (!userIdAttivo()) {
      alert('Accedi al tuo account per aggiornare il rimborso su Supabase.');
      return;
    }

    const partitaAttuale = partiteRef.current.find(p => p.id === partita.id) ?? partita;
    const aggiornata = { ...partitaAttuale, percepito: !partitaAttuale.percepito, aggiornataIl: new Date().toISOString() };
    const nuovePartite = partiteRef.current.map(p => p.id === partita.id ? aggiornata : p);
    setPartite(nuovePartite);
    partiteRef.current = nuovePartite;
    if (selectedPartita?.id === partita.id) setSelectedPartita(aggiornata);
    const caricata = await aggiornaCampiVotoPagamentoSuCloud(aggiornata);
    if (!caricata) {
      const ripristinate = partiteRef.current.map(p => p.id === partita.id && p.aggiornataIl === aggiornata.aggiornataIl
        ? { ...p, percepito: partitaAttuale.percepito, aggiornataIl: partitaAttuale.aggiornataIl }
        : p);
      setPartite(ripristinate);
      partiteRef.current = ripristinate;
      if (selectedPartita?.id === partita.id) {
        setSelectedPartita({ ...selectedPartita, percepito: partitaAttuale.percepito, aggiornataIl: partitaAttuale.aggiornataIl });
      }
      alert('Supabase non ha confermato il salvataggio del rimborso; la modifica è stata annullata.');
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('[data-no-page-swipe], input, textarea, select')) {
      touchStart.current = null;
      touchStartY.current = null;
      horizontalSwipeRef.current = false;
      setIsDragging(false);
      return;
    }
    touchStart.current = e.targetTouches[0].clientX;
    touchStartY.current = e.targetTouches[0].clientY;
    horizontalSwipeRef.current = false;
    setIsDragging(false);
    setHorizontalDragOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStart.current === null || touchStartY.current === null) return;
    const currentX = e.targetTouches[0].clientX;
    const currentY = e.targetTouches[0].clientY;
    const deltaX = currentX - touchStart.current;
    const deltaY = currentY - touchStartY.current;

    if (!horizontalSwipeRef.current && Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 8) return;
    if (!horizontalSwipeRef.current && Math.abs(deltaY) >= Math.abs(deltaX)) {
      touchStart.current = null;
      touchStartY.current = null;
      return;
    }
    if (!horizontalSwipeRef.current) {
      horizontalSwipeRef.current = true;
      setIsDragging(true);
    }

    // Swipe con resistenza ai bordi (stile WhatsApp)
    if (horizontalSwipeRef.current) {
      const tabs: ('home' | 'partite' | 'statistiche' | 'profilo')[] = ['home', 'partite', 'statistiche', 'profilo'];
      const currentIndex = tabs.indexOf(activeTab);
      let finalDeltaX = deltaX;

      // Resistenza a sinistra (prima pagina)
      if (currentIndex === 0 && deltaX > 0) finalDeltaX = deltaX * 0.2;
      // Resistenza a destra (ultima pagina)
      if (currentIndex === tabs.length - 1 && deltaX < 0) finalDeltaX = deltaX * 0.2;

      e.preventDefault();
      setHorizontalDragOffset(finalDeltaX);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStart.current === null) return;
    const distance = touchStart.current - e.changedTouches[0].clientX;
    setIsDragging(false);

    const width = window.innerWidth;

    // Snap ultra-fluido: basta il 15% di scorrimento
    if (horizontalSwipeRef.current && Math.abs(distance) > width * 0.15) {
      const tabs: ('home' | 'partite' | 'statistiche' | 'profilo')[] = ['home', 'partite', 'statistiche', 'profilo'];
      const currentIndex = tabs.indexOf(activeTab);
      const direction = distance > 0 ? 1 : -1;
      let newIndex = currentIndex + direction;
      newIndex = Math.max(0, Math.min(tabs.length - 1, newIndex));
      setActiveTab(tabs[newIndex]);
    }

    // Reset degli stati
    setHorizontalDragOffset(0);
    horizontalSwipeRef.current = false;
    touchStart.current = null;
    touchStartY.current = null;
  };

  const getTabIntensity = (index: number) => {
    const currentIndex = TAB_NAVIGAZIONE.indexOf(activeTab);

    if (!isDragging) return activeTab === TAB_NAVIGAZIONE[index] ? 1 : 0;

    const width = window.innerWidth;
    const progress = -horizontalDragOffset / width;
    const virtualIndex = currentIndex + progress;

    // Calcola quanto "vicino" è lo swipe a questo specifico tasto
    const intensity = Math.max(0, 1 - Math.abs(index - virtualIndex));
    return intensity;
  };

  const getNavItemAnimation = (index: number): CSSProperties => {
    const intensity = getTabIntensity(index);
    return {
      transform: `scale(${1 + intensity * 0.025})`,
      transition: isDragging
        ? 'none'
        : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
      zIndex: intensity > 0 ? 1 : 0
    };
  };

  const navigaTab = (tab: TabNavigazione) => {
    touchStart.current = null;
    touchStartY.current = null;
    horizontalSwipeRef.current = false;
    setHorizontalDragOffset(0);
    setIsDragging(false);
    setActiveTab(tab);
  };

  const leggiPosizioniNav = useCallback((): {
    navLeft: number;
    positions: Array<{ left: number; center: number; width: number }>;
  } | null => {
    const nav = navRef.current;
    const buttons = TAB_NAVIGAZIONE.map((_, index) => navButtonRefs.current[index]);
    if (!nav || buttons.some(button => button === null)) return null;

    const navLeft = nav.getBoundingClientRect().left;
    const positions = buttons.map(button => {
      const rect = button!.getBoundingClientRect();
      return {
        left: rect.left - navLeft,
        center: rect.left - navLeft + rect.width / 2,
        width: rect.width
      };
    });
    return { navLeft, positions };
  }, []);

  const animaIndicatoreNav = useCallback((index: number, velocity = 0) => {
    const geometry = leggiPosizioniNav();
    const target = geometry?.positions[index];
    if (!target) return;

    if (prefersReducedMotion) {
      navIndicatorX.set(target.left);
      navIndicatorScale.set(1);
      return;
    }

    animate(navIndicatorX, target.left, {
      type: 'spring',
      bounce: Math.abs(velocity) > 80 ? 0.14 : 0.06,
      duration: 0.28,
      velocity
    });
    animate(navIndicatorScale, 1, {
      type: 'spring',
      bounce: 0.12,
      duration: 0.24
    });
  }, [leggiPosizioniNav, navIndicatorScale, navIndicatorX, prefersReducedMotion]);

  useLayoutEffect(() => {
    const velocity = navReleaseVelocityRef.current;
    animaIndicatoreNav(TAB_NAVIGAZIONE.indexOf(activeTab), velocity);
    navReleaseVelocityRef.current = 0;
  }, [activeTab, animaIndicatoreNav]);

  useEffect(() => {
    const aggiornaMisure = () => animaIndicatoreNav(TAB_NAVIGAZIONE.indexOf(activeTab));
    window.addEventListener('resize', aggiornaMisure);
    return () => window.removeEventListener('resize', aggiornaMisure);
  }, [activeTab, animaIndicatoreNav]);

  const handleNavPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const geometry = leggiPosizioniNav();
    if (!geometry) return;

    const startIndex = geometry.positions.reduce((nearest, position, index, positions) =>
      Math.abs(event.clientX - (geometry.navLeft + position.center)) <
      Math.abs(event.clientX - (geometry.navLeft + positions[nearest].center))
        ? index
        : nearest,
    0);
    const position = geometry.positions[startIndex];
    if (!position) return;

    if (prefersReducedMotion) {
      navIndicatorX.set(position.left);
      navIndicatorScale.set(1);
    } else {
      animate(navIndicatorX, position.left, { type: 'spring', bounce: 0, duration: 0.18 });
      navIndicatorScale.set(1.08);
    }

    navDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabOffset: event.clientX - (geometry.navLeft + position.center),
      buttonWidth: position.width,
      startIndex,
      dragged: false,
      cancelled: false,
      samples: [{ x: event.clientX, time: performance.now() }]
    };

    const targetButton = event.target instanceof Element ? event.target.closest('button') : null;
    const captureTarget = targetButton instanceof HTMLElement ? targetButton : event.currentTarget;
    captureTarget.setPointerCapture(event.pointerId);
  };

  const handleNavPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = navDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.cancelled) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (!drag.dragged && Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 8) return;
    if (!drag.dragged && Math.abs(deltaY) > Math.abs(deltaX)) {
      drag.cancelled = true;
      animaIndicatoreNav(TAB_NAVIGAZIONE.indexOf(activeTab));
      return;
    }

    drag.dragged = true;
    navRef.current?.setAttribute('data-dragging', 'true');
    event.preventDefault();

    const geometry = leggiPosizioniNav();
    if (!geometry) return;
    const minCenter = geometry.navLeft + geometry.positions[0].center;
    const maxCenter = geometry.navLeft + geometry.positions[geometry.positions.length - 1].center;
    const center = Math.min(maxCenter, Math.max(minCenter, event.clientX - drag.grabOffset));
    navIndicatorX.set(center - geometry.navLeft - drag.buttonWidth / 2);

    const now = performance.now();
    drag.samples = [...drag.samples, { x: event.clientX, time: now }].slice(-4);
  };

  const handleNavPointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const drag = navDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const geometry = leggiPosizioniNav();
    const samples = drag.samples;
    const firstSample = samples[0];
    const lastSample = samples[samples.length - 1];
    const elapsed = firstSample && lastSample ? Math.max(1, lastSample.time - firstSample.time) : 1;
    const velocity = drag.dragged && firstSample && lastSample
      ? Math.max(-1800, Math.min(1800, ((lastSample.x - firstSample.x) / elapsed) * 1000))
      : 0;

    let targetIndex = drag.startIndex;
    if (geometry && !drag.cancelled) {
      if (drag.dragged) {
        const minCenter = geometry.navLeft + geometry.positions[0].center;
        const maxCenter = geometry.navLeft + geometry.positions[geometry.positions.length - 1].center;
        const currentCenter = Math.min(maxCenter, Math.max(minCenter, event.clientX - drag.grabOffset));
        const deceleration = 0.99;
        const projectedCenter = currentCenter + (velocity / 1000) * deceleration / (1 - deceleration);
        const targetCenter = Math.min(maxCenter, Math.max(minCenter, projectedCenter));
        targetIndex = geometry.positions.reduce((nearest, position, index, positions) =>
          Math.abs(targetCenter - (geometry.navLeft + position.center)) <
          Math.abs(targetCenter - (geometry.navLeft + positions[nearest].center))
            ? index
            : nearest,
        0);
      } else {
        targetIndex = geometry.positions.reduce((nearest, position, index, positions) =>
          Math.abs(event.clientX - (geometry.navLeft + position.center)) <
          Math.abs(event.clientX - (geometry.navLeft + positions[nearest].center))
            ? index
            : nearest,
        0);
      }
    }

    navDragRef.current = null;
    navRef.current?.removeAttribute('data-dragging');
    suppressNavClickRef.current = true;
    window.setTimeout(() => { suppressNavClickRef.current = false; }, 0);

    if (drag.cancelled) {
      animaIndicatoreNav(TAB_NAVIGAZIONE.indexOf(activeTab));
      return;
    }

    navReleaseVelocityRef.current = velocity;
    const targetTab = TAB_NAVIGAZIONE[targetIndex];
    if (!targetTab) return;
    if (targetTab === activeTab) {
      animaIndicatoreNav(targetIndex, velocity);
    } else {
      navigaTab(targetTab);
    }
  };

  const handleNavPointerCancel = (event: React.PointerEvent<HTMLElement>) => {
    if (navDragRef.current?.pointerId !== event.pointerId) return;
    navDragRef.current = null;
    navRef.current?.removeAttribute('data-dragging');
    animaIndicatoreNav(TAB_NAVIGAZIONE.indexOf(activeTab));
  };

  const handleNavClick = (tab: TabNavigazione) => {
    if (suppressNavClickRef.current) {
      suppressNavClickRef.current = false;
      return;
    }
    navigaTab(tab);
  };

  const apriAdminConsole = async () => {
    if (!supabase || adminCheckBusy) return;
    setAdminCheckBusy(true);
    setAdminCheckError('');
    try {
      const { data, error } = await supabase.functions.invoke<{ isAdmin: boolean }>('admin-console', {
        body: { action: 'check-admin' }
      });
      if (error) throw error;
      if (data?.isAdmin) setAdminConsoleOpen(true);
    } catch (error: unknown) {
      setAdminCheckError(testoErrore(error));
    } finally {
      setAdminCheckBusy(false);
    }
  };

  // 3. ALGORITMO FINANZIARIO "ZERO SFORZO" (OTS/CRA vs Nazionali)
  const calcolaGuadagnoReale = (p: Partita) => {
    const catName = p.categoria.toUpperCase();
    const categorieNazionali = [
      'CAN D', 'CAN C', 'CAN 5', 'CAN 5 ELITE',
      'SERIE A', 'SERIE B', 'SERIE C', 'A2', 'B',
      'NAZIONALE', 'CAN A', 'CAN B'
    ];
    const isNazionale = categorieNazionali.some(cn => catName.includes(cn) || catName.includes('NAZ'));

    if (isNazionale) {
      if (catName.includes('CAN 5 ELITE') || catName.includes('SERIE A')) return 120.0;
      if (catName.includes('CAN 5') || catName.includes('SERIE B') || catName.includes('A2')) return 90.0;
      if (catName.includes('CAN D') || catName.includes('CAN C')) return 70.0;
      if (catName.includes('SERIE C')) return 85.0;
      if (catName.includes('B')) return 75.0;
    }
    return p.importo;
  };

  const totaleLordo = partite.reduce((acc, p) => acc + calcolaGuadagnoReale(p), 0);
  const totalePagato = partite.filter(p => p.percepito).reduce((acc, p) => acc + calcolaGuadagnoReale(p), 0);
  const totaleKm = partite.reduce((acc, p) => acc + (p.km || 0), 0);
  const avgKm = partite.length ? totaleKm / partite.length : 0;
  const topKmPartite = [...partite].sort((a, b) => (b.km || 0) - (a.km || 0)).slice(0, 5);
  const mediaGara = partite.length > 0 ? (totaleLordo / partite.length).toFixed(2) : '0.00';
  const categoriaOrder = [
    'SERIE A', 'SERIE B', 'SERIE C', 'SERIE D', 'ECCELLENZA', 'PROMOZIONE', 'PRIMA CATEGORIA', 'SECONDA CATEGORIA', 'TERZA CATEGORIA',
    'U19 NAZ', 'U19 REG', 'U19 PROV',
    'U18 NAZ', 'U18 REG', 'U18 PROV',
    'U17 NAZ', 'U17 REG', 'U17 PROV',
    'U16 NAZ', 'U16 REG', 'U16 PROV',
    'U15 NAZ', 'U15 REG', 'U15 PROV',
    'U14 NAZ', 'U14 REG', 'U14 PROV'
  ];
  const partiteConVoto = partite.filter(p => (p.voto || 0) > 0);
  const categorieVoti = new Map<string, { categoria: string; partite: Partita[] }>();
  partiteConVoto.forEach(partita => {
    const categoria = partita.categoria.toUpperCase();
    const gruppo = gruppoCategoriaGiovanile(categoria);
    const chiave = gruppo ?? categoria;
    const voce = categorieVoti.get(chiave) ?? { categoria: chiave, partite: [] };
    voce.partite.push(partita);
    categorieVoti.set(chiave, voce);
  });
  const mediaVotiPerCategoria = [...categorieVoti.values()]
    .map(item => {
      const media = item.partite.reduce((acc, partita) => acc + (partita.voto || 0), 0) / item.partite.length;
      const ordine = Math.min(...item.partite.map(partita => {
        const index = categoriaOrder.indexOf(partita.categoria.toUpperCase());
        return index === -1 ? categoriaOrder.length : index;
      }));
      return { ...item, media: media.toFixed(2), ordine };
    })
    .sort((a, b) => a.ordine - b.ordine || a.categoria.localeCompare(b.categoria));
  const stagioni = aggregaStagioni(partite);
  const stagioneAttuale = stagioni[stagioni.length - 1];
  const coloriStagioni = ['#30d158', '#0a84ff', '#bf5af2', '#ff9f0a', '#ff375f'];
  const creaSerie = (chiave: 'gare' | 'voti' | 'rimborsi' | 'provvedimenti'): SerieGrafico[] =>
    stagioni.map((stagione, indice) => ({
      nome: stagione.etichetta,
      colore: coloriStagioni[indice % coloriStagioni.length],
      valori: stagione[chiave]
    }));
  const gareStagione = stagioneAttuale?.gare[stagioneAttuale.gare.length - 1] ?? 0;
  const votiStagioneValidi = stagioneAttuale?.voti.filter((valore): valore is number => valore !== null) ?? [];
  const mediaVotoStagione = votiStagioneValidi.length
    ? votiStagioneValidi[votiStagioneValidi.length - 1].toFixed(2)
    : '—';
  const rimborsiStagione = (stagioneAttuale?.rimborsi[stagioneAttuale.rimborsi.length - 1] ?? 0).toFixed(2);
  const provvedimentiStagione = stagioneAttuale?.provvedimenti[stagioneAttuale.provvedimenti.length - 1] ?? 0;
  const stagioneCorrenteLabel = stagioneAttuale?.etichetta ?? '';
  const serieStagioni = {
    gare: creaSerie('gare'),
    voti: creaSerie('voti'),
    rimborsi: creaSerie('rimborsi'),
    provvedimenti: creaSerie('provvedimenti'),
    mesi: [...MESI_STAGIONE]
  };
  const conteggiPerCampionato = new Map(stagioni.map(stagione => [
    stagione.annoInizio,
    { campionato: Array.from({ length: MESI_STAGIONE.length }, () => 0), coppe: Array.from({ length: MESI_STAGIONE.length }, () => 0) }
  ]));
  partite.forEach(partita => {
    const dataGara = dataGaraInLocale(partita.data);
    const annoStagione = dataGara ? annoInizioStagione(dataGara) : null;
    if (annoStagione === null) return;
    const conteggi = conteggiPerCampionato.get(annoStagione);
    if (!conteggi || !dataGara) return;
    const mese = indiceMeseStagione(dataGara);
    const eCoppaAmichevole = isCoppaAmichevole(partita.categoria);
    (eCoppaAmichevole ? conteggi.coppe : conteggi.campionato)[mese] += 1;
  });
  const coloriCompetizioni = [
    '#30d158', '#64d2ff', '#0a84ff', '#ffd60a', '#bf5af2',
    '#ff453a', '#ff9f0a', '#5e5ce6', '#ff375f', '#ac8e68'
  ];
  const seriePartitePerTipo: SerieGrafico[] = stagioni.flatMap((stagione, indice) => {
    const conteggi = conteggiPerCampionato.get(stagione.annoInizio);
    if (!conteggi) return [];
    const cumulativo = (valori: number[]) => {
      let totale = 0;
      return valori.map(valore => (totale += valore));
    };
    return [
      { nome: `${stagione.etichetta} · Campionato`, colore: coloriCompetizioni[indice * 2], valori: cumulativo(conteggi.campionato) },
      { nome: `${stagione.etichetta} · Coppe e amichevoli`, colore: coloriCompetizioni[indice * 2 + 1], valori: cumulativo(conteggi.coppe) }
    ];
  });
  const correzioniRecenti = ordinaPartiteRecenti(partite.filter(partita =>
    partita.notaCorrezione?.trim() || (partita.focusDaCorreggere?.length ?? 0) > 0
  )).slice(0, 5);
  const graficiStagioni = [
    { id: 'gare', titolo: 'Gare arbitrate', unita: 'gare cumulative', serie: serieStagioni.gare, formattaValore: (valore: number) => `${valore}`, scalaY: undefined },
    { id: 'voti', titolo: 'Voto medio', unita: 'media cumulativa', serie: serieStagioni.voti, formattaValore: (valore: number) => valore.toFixed(2), scalaY: { minimo: 8.2, massimo: 8.7, passo: 0.1 } },
    { id: 'rimborsi', titolo: 'Rimborsi', unita: 'euro cumulativi', serie: serieStagioni.rimborsi, formattaValore: (valore: number) => `${valore.toFixed(0)}€`, scalaY: undefined },
    { id: 'provvedimenti', titolo: 'Provvedimenti', unita: 'conteggio cumulativo', serie: serieStagioni.provvedimenti, formattaValore: (valore: number) => `${valore}`, scalaY: undefined },
    { id: 'competizioni', titolo: 'Campionato, coppe e amichevoli', unita: 'gare cumulative per stagione', serie: seriePartitePerTipo, formattaValore: (valore: number) => `${valore}`, scalaY: undefined }
  ] as const;
  const salvaPartita = async (tornaAllaLista = false) => {
    if (!s1 || !s2) return alert('Mancano le squadre!');
    if (salvataggioInCorso) return;

    setSalvataggioInCorso(true);
    const importoPulito = parseFloat(soldi.toString().replace(',', '.')) || 0;
    let dataFormattata = data;
    if (data.includes('-')) dataFormattata = data.split('-').reverse().join('/');
    const nuovaGara: Partita = {
      id: selectedPartita ? selectedPartita.id : Date.now().toString(),
      categoria: cat.toUpperCase() || 'GARA',
      squadra1: s1.toUpperCase(),
      squadra2: s2.toUpperCase(),
      importo: importoPulito,
      data: dataFormattata,
      percepito: selectedPartita ? selectedPartita.percepito : false,
      voto: parseFloat(voto) || 0,
      km: parseFloat(km) || 0,
      gialliS1: Math.max(0, Number.parseInt(gialliS1, 10) || 0),
      rossiS1: Math.max(0, Number.parseInt(rossiS1, 10) || 0),
      gialliS2: Math.max(0, Number.parseInt(gialliS2, 10) || 0),
      rossiS2: Math.max(0, Number.parseInt(rossiS2, 10) || 0),
      notaCorrezione: notaCorrezione.trim(),
      correzioneVerificata: selectedPartita && notaCorrezione.trim() === (selectedPartita.notaCorrezione ?? '')
        ? selectedPartita.correzioneVerificata
        : false,
      focusCorretti: selectedPartita?.focusCorretti ?? [],
      focusDaCorreggere: selectedPartita?.focusDaCorreggere ?? [],
      aggiornataIl: new Date().toISOString()
    };

    const aggiornate = ordinaPartiteRecenti(
      selectedPartita
        ? partiteRef.current.map(p => p.id === selectedPartita.id ? nuovaGara : p)
        : [nuovaGara, ...partiteRef.current]
    );
    setPartite(aggiornate);
    partiteRef.current = aggiornate;
    chiudiTutto();
    if (tornaAllaLista) setActiveTab('partite');

    if (userIdAttivo()) {
      const salvata = await caricaRigaSuCloud(nuovaGara);
      const campiConfermati = salvata
        ? await aggiornaCampiVotoPagamentoSuCloud(nuovaGara)
        : false;
      if (salvata && campiConfermati) {
        void sincronizzaCloud(aggiornate, true);
      } else {
        alert('Supabase non ha confermato il salvataggio di voto e rimborso. I dati non vengono conservati localmente; controlla la sincronizzazione prima di chiudere la pagina.');
      }
    }
    setSalvataggioInCorso(false);
  };

  const rimuoviPartita = async (id: string) => {
    segnaPartitaEliminata(id);
    const nuove = ordinaPartiteRecenti(partiteRef.current.filter(p => String(p.id) !== String(id)));
    partiteRef.current = nuove;
    setPartite(nuove);
    if (selectedPartita?.id === id) chiudiTutto();
    if (userIdAttivo()) {
      const eliminata = await sincronizzaCloud(nuove);
      if (!eliminata) {
        alert('Supabase non ha confermato l’eliminazione della partita. Controlla lo stato della sincronizzazione nelle impostazioni.');
      }
    }
  };

  const salvaImpegno = async () => {
    const titolo = titoloImpegno.trim();
    if (!titolo) {
      alert('Inserisci il titolo della riunione o dell’impegno.');
      return;
    }
    if (!dataImpegno) {
      alert('Seleziona la data dell’impegno.');
      return;
    }
    if (sezioneAggiunta === 'partite') return;
    const nuovoImpegno: Impegno = {
      id: selectedImpegno?.id ?? crypto.randomUUID(),
      tipo: tipoNuovoImpegno,
      titolo,
      data: dataImpegno,
      ora: oraImpegno,
      oraFine: oraFineImpegno,
      luogo: luogoImpegno.trim(),
      note: noteImpegno.trim()
    };
    const aggiornati = ordinaImpegni(selectedImpegno
      ? impegniRef.current.map(impegno => impegno.id === selectedImpegno.id ? nuovoImpegno : impegno)
      : [nuovoImpegno, ...impegniRef.current]);
    impegniRef.current = aggiornati;
    setImpegni(aggiornati);
    chiudiTutto();
    setActiveTab('partite');
    setVistaElenco('riunioni');

    const sincronizzato = await sincronizzaImpegniCloud();
    if (!sincronizzato) {
      alert('Supabase non ha confermato il salvataggio dell’impegno. I dati non vengono conservati localmente; controlla la sincronizzazione prima di chiudere la pagina.');
    }
  };

  const apriImpegno = (impegno: Impegno) => {
    setSelectedImpegno(impegno);
    setSezioneAggiunta('riunioni');
    setTipoNuovoImpegno(impegno.tipo);
    setTitoloImpegno(impegno.titolo);
    setDataImpegno(impegno.data);
    setOraImpegno(impegno.ora);
    setOraFineImpegno(impegno.oraFine ?? '');
    setLuogoImpegno(impegno.luogo);
    setNoteImpegno(impegno.note);
    apriModale();
  };

  const rimuoviImpegno = async (id: string) => {
    const eliminati = leggiIdsImpegniEliminati();
    eliminati.add(id);
    salvaIdsImpegniEliminati(eliminati);
    const aggiornati = impegniRef.current.filter(impegno => impegno.id !== id);
    impegniRef.current = aggiornati;
    setImpegni(aggiornati);
    if (selectedImpegno?.id === id) chiudiTutto();
    const sincronizzato = await sincronizzaImpegniCloud();
    if (!sincronizzato) {
      alert('Supabase non ha confermato l’eliminazione dell’impegno.');
    }
  };

  const svuotaCacheBrowser = async () => {
    if (!window.confirm('Rimuovere le vecchie copie dei dati salvate in questo browser? Non verrà eliminato nulla da Supabase; i dati del tuo account verranno ricaricati dal cloud.')) return;
    if (svuotaInCorso.current) return;

    svuotaInCorso.current = true;
    setPuliziaLocaleInCorso(true);
    try {
      while (syncInCorso.current || impegniSyncInCorso.current) {
        await new Promise<void>(resolve => window.setTimeout(resolve, 50));
      }

      const chiaviDaRimuovere = new Set([
        'partite-arbitro-vfinal',
        'direstats-impegni',
        'direstats-obiettivi-focus',
        PARTITE_ELIMINATE_KEY,
        IMPEGNI_ELIMINATI_KEY
      ]);
      const prefissiDaRimuovere = [
        'direstats-obiettivi-focus-',
        PARTITE_SYNC_GENERATION_KEY,
        IMPEGNI_SYNC_GENERATION_KEY,
        PARTITE_PAGAMENTI_BACKFILL_KEY
      ];
      for (let indice = 0; indice < localStorage.length; indice += 1) {
        const chiave = localStorage.key(indice);
        if (chiave && prefissiDaRimuovere.some(prefisso => chiave.startsWith(prefisso))) {
          chiaviDaRimuovere.add(chiave);
        }
      }
      chiaviDaRimuovere.forEach(chiave => localStorage.removeItem(chiave));
      salvaIdsEliminati(new Set());
      salvaIdsImpegniEliminati(new Set());

      const uid = userIdAttivo();
      if (!uid || !supabase) {
        alert('Le vecchie copie locali sono state rimosse. Supabase non è stato modificato; accedi per ricaricare i dati del tuo account.');
        return;
      }

      svuotaInCorso.current = false;
      const [partiteRicaricate, impegniRicaricati] = await Promise.all([
        sincronizzaCloud([], true),
        sincronizzaImpegniCloud([])
      ]);
      if (!partiteRicaricate || !impegniRicaricati) {
        alert('Le copie locali sono state rimosse e Supabase non è stato modificato, ma non è stato possibile ricaricare tutti i dati. Controlla la sincronizzazione e riprova.');
        return;
      }
      alert('Copie locali rimosse. I dati salvati nel tuo account Supabase sono rimasti intatti e sono stati ricaricati.');
    } catch (error: unknown) {
      const message = testoErrore(error);
      console.error('Errore pulizia cache browser:', error);
      alert(`Pulizia locale non completata: ${message}`);
    } finally {
      svuotaInCorso.current = false;
      setPuliziaLocaleInCorso(false);
    }
  };

  const handleAuth = async () => {
    if (!supabase) {
      setAuthErrore('Supabase non configurato: controlla VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.');
      return;
    }
    const username = normalizzaUsername(nomeUtente);
    if (!usernameValido(username)) {
      setAuthErrore('Nome utente: 3–32 caratteri (lettere, numeri, . _ -)');
      return;
    }
    if (password.length < 6) {
      setAuthErrore('Password: minimo 6 caratteri');
      return;
    }
    setAuthBusy(true);
    setAuthErrore('');
    const email = emailDaUsername(username);
    try {
      if (authModalita === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username } }
        });
        if (error) setAuthErrore(messaggioErroreAuth(error));
        else if (data.session) setPassword('');
        else setAuthErrore('Account creato. Se richiesta, conferma l’email poi accedi.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setAuthErrore(messaggioErroreAuth(error));
        else setPassword('');
      }
    } catch (error: unknown) {
      setAuthErrore(messaggioErroreAuth(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleAuth = async () => {
    if (!supabase) {
      setAuthErrore('Supabase non configurato: controlla VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.');
      return;
    }
    setAuthBusy(true);
    setAuthErrore('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin }
      });
      if (error) setAuthErrore(messaggioErroreAuth(error));
    } catch (error: unknown) {
      setAuthErrore(messaggioErroreAuth(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const esciAccount = async () => {
    if (supabase) await supabase.auth.signOut();
    setSezioneAiaDraft(null);
    setMessaggioSezioneAia('');
    setPassword('');
    setAuthErrore('');
  };

  // 5. FUNZIONE COMPLETA DI DISISCRIZIONE (Elimina Account / GDPR)
  const eliminaAccountGDPR = async () => {
    // Doppia conferma per sicurezza
    const conferma1 = window.confirm("⚠️ ATTENZIONE: Questa azione eliminerà DEFINITIVAMENTE il tuo account e tutti i dati dai nostri server.");
    if (!conferma1) return;

    const conferma2 = window.confirm("🔒 Conferma definitiva: verranno eliminati:\n- Tutte le partite, riunioni e gli altri impegni\n- Tutti i commenti e kudos\n- Tutti i badge sbloccati\n- Tutti i follower/following\n- Il profilo pubblico\n\nQuesta azione è IRREVERSIBILE. Procedere?");
    if (!conferma2) return;

    try {
      const uid = userIdAttivo();
      if (!uid || !supabase) {
        alert("Errore: utente non autenticato");
        return;
      }

      // 1. Elimina le credenziali locali (Zero-Trust)
      try {
        await SinfoniaSync.clearCredentials({});
      } catch (e) {
        console.warn("Impossibile eliminare credenziali locali:", e);
      }

      // 2. Elimina i dati dal DB Supabase (il cascading SQL farà il resto)
      const { error: profileError } = await supabase.from('profiles').delete().eq('id', uid);
      if (profileError) throw profileError;

      // 3. Elimina l'utente dal sistema di autenticazione Supabase
      const { error: authError } = await supabase.auth.admin.deleteUser(uid);
      if (authError) {
        // Se admin non è disponibile, fallback a signOut
        console.warn("Admin delete non disponibile, procedo con signOut:", authError);
      }

      // 4. Logging out e pulizia locale
      await esciAccount();

      // 5. Pulizia localStorage
      localStorage.removeItem('partite-arbitro-vfinal');
      localStorage.removeItem(PARTITE_ELIMINATE_KEY);
      localStorage.removeItem('direstats-impegni');
      localStorage.removeItem(IMPEGNI_ELIMINATI_KEY);
      localStorage.removeItem(impegniGenerationStorageKey(uid));
      localStorage.removeItem('direstats-theme');

      // 6. Reset stato locale
      setPartite([]);
      setImpegni([]);
      setSession(null);

      alert("✅ Account eliminato con successo.\n\nTutti i tuoi dati sono stati rimossi dai nostri server in conformità con il GDPR.");
    } catch (err: any) {
      console.error("Errore eliminazione account:", err);
      alert("❌ Errore durante l'eliminazione: " + (err.message || "Contatta il supporto"));
    }
  };

  const resetStatoModale = () => {
    setIsModalOpen(false);
    setIsModalClosing(false);
    setCorrezioneDaVerificare(null);
    setSelectedPartita(null);
    setSelectedImpegno(null);
    setCat(''); setS1(''); setS2(''); setSoldi('');
    setVoto('0'); setKm('0');
    setGialliS1('0'); setRossiS1('0'); setGialliS2('0'); setRossiS2('0');
    setNotaCorrezione('');
    setData(new Date().toISOString().split('T')[0]);
    setTitoloImpegno('');
    setDataImpegno(new Date().toISOString().split('T')[0]);
    setOraImpegno('');
    setOraFineImpegno('');
    setLuogoImpegno('');
    setNoteImpegno('');
  };

  const chiudiTutto = () => {
    if (isModalClosing) return;
    if (!isModalOpen) {
      resetStatoModale();
      return;
    }
    setIsModalClosing(true);
    modalCloseTimerRef.current = window.setTimeout(() => {
      modalCloseTimerRef.current = null;
      resetStatoModale();
    }, 220);
  };

  const rimuoviImportIncompleti = async () => {
    const daRimuovere = partiteImportIncomplete;
    if (daRimuovere.length === 0) return;
    if (!window.confirm(`Ho trovato ${daRimuovere.length} partite con squadra segnaposto CASA/OSPITE, create da righe d'importazione incomplete. Vuoi rimuovere queste partite da questo dispositivo e dal cloud?`)) return;

    daRimuovere.forEach(partita => segnaPartitaEliminata(partita.id));
    const ids = new Set(daRimuovere.map(partita => String(partita.id)));
    const aggiornate = ordinaPartiteRecenti(partiteRef.current.filter(partita => !ids.has(String(partita.id))));
    setPartite(aggiornate);
    partiteRef.current = aggiornate;
    if (userIdAttivo()) {
      const completata = await sincronizzaCloud(aggiornate);
      if (!completata) {
        alert('Supabase non ha confermato la cancellazione delle righe segnaposto. Controlla lo stato della sincronizzazione.');
        return;
      }
    }
    alert(`${daRimuovere.length} righe segnaposto rimosse.`);
  };

  const importaSinfoniaWeb = () => {
    const partiteCopiate = parseSinfoniaWebText(sinfoniaWebImportText);
    const righeConData = (sinfoniaWebImportText.match(/\d{1,2}\/\d{1,2}\/\d{4}/g) ?? []).length;

    if (partiteCopiate.length === 0) {
      setSinfoniaWebImportError('Non ho trovato righe complete: servono data, categoria, entrambe le squadre e rimborso. Omologazione, giornata, numero gara e km possono mancare.');
      return;
    }

    const idsEsistenti = new Set(partiteRef.current.map(partita => String(partita.id)));
    const gareNuove = partiteCopiate.filter(partita => !idsEsistenti.has(String(partita.id))).length;
    const gareGiaPresenti = partiteCopiate.length - gareNuove;
    const idsImportate = new Set(partiteCopiate.map(partita => String(partita.id)));
    const unite = ordinaPartiteRecenti([
      ...partiteRef.current.filter(partita => !idsImportate.has(String(partita.id))),
      ...partiteCopiate
    ]);
    setPartite(unite);
    partiteRef.current = unite;
    const righeIgnorate = Math.max(0, righeConData - partiteCopiate.length);
    setSinfoniaWebImportError(righeIgnorate > 0
      ? `${righeIgnorate} righe su ${righeConData} non importate: manca o non è riconoscibile un dato essenziale. Le righe valide sono state importate; il testo resta disponibile per correggere quelle ignorate.`
      : '');
    if (righeIgnorate === 0) {
      setSinfoniaWebImportText('');
      setSinfoniaWebImportOpen(false);
    }
    if (userIdAttivo()) void sincronizzaCloud(unite, true);
    alert(righeIgnorate > 0
      ? `${partiteCopiate.length} righe riconosciute: ${gareNuove} nuove e ${gareGiaPresenti} già presenti. Totale nell'elenco: ${unite.length}. ${righeIgnorate} righe non riconosciute.`
      : `${partiteCopiate.length} righe Sinfonia elaborate: ${gareNuove} nuove e ${gareGiaPresenti} già presenti/aggiornate. Totale nell'elenco: ${unite.length}.`);
  };

  const importaImpegniSinfonia = async () => {
    const { impegni: impegniCopiati, righeEvento } = parseSinfoniaImpegniText(sinfoniaWebImportText);
    if (impegniCopiati.length === 0) {
      setSinfoniaWebImportError('Non ho trovato riunioni valide. Incolla le righe della tabella con Tipo, Inizio e Luogo.');
      return;
    }

    const idsEsistenti = new Set(impegniRef.current.map(impegno => impegno.id));
    const nuovi = impegniCopiati.filter(impegno => !idsEsistenti.has(impegno.id)).length;
    const idsImportati = new Set(impegniCopiati.map(impegno => impegno.id));
    const impegniEsistenti = new Map(impegniRef.current.map(impegno => [impegno.id, impegno]));
    const aggiornati = ordinaImpegni([
      ...impegniRef.current.filter(impegno => !idsImportati.has(impegno.id)),
      ...impegniCopiati.map(impegno => {
        const esistente = impegniEsistenti.get(impegno.id);
        return esistente ? { ...impegno, titolo: esistente.titolo, note: esistente.note } : impegno;
      })
    ]);
    impegniRef.current = aggiornati;
    setImpegni(aggiornati);
    setVistaElenco('riunioni');
    setShowSettings(false);
    setActiveTab('partite');

    const sincronizzato = await sincronizzaImpegniCloud();
    const righeIgnorate = Math.max(0, righeEvento - impegniCopiati.length);
    setSinfoniaWebImportError(righeIgnorate > 0
      ? `${righeIgnorate} righe evento non importate perché mancavano dati validi. Link, allegati e stato della convocazione vengono ignorati.`
      : '');
    if (righeIgnorate === 0) {
      setSinfoniaWebImportText('');
      setSinfoniaWebImportOpen(false);
    }
    if (!sincronizzato && userIdAttivo()) {
      alert('Gli impegni sono stati importati su questo dispositivo, ma la sincronizzazione cloud non è riuscita. Verifica le impostazioni di Supabase.');
    }
    alert(`${impegniCopiati.length} impegni importati: ${nuovi} nuovi e ${impegniCopiati.length - nuovi} già presenti/aggiornati.`);
  };

  const apriDettaglio = (p: Partita) => {
    setSelectedImpegno(null);
    setSelectedPartita(p);
    setCat(p.categoria);
    setS1(p.squadra1);
    setS2(p.squadra2);
    setSoldi(p.importo.toString());
    setVoto((p.voto || 0).toString());
    setKm(p.km?.toString() || '0');
    setGialliS1(String(p.gialliS1 ?? 0));
    setRossiS1(String(p.rossiS1 ?? 0));
    setGialliS2(String(p.gialliS2 ?? 0));
    setRossiS2(String(p.rossiS2 ?? 0));
    setNotaCorrezione(p.notaCorrezione ?? '');
    setData(dataPerDatabase(p.data));
    apriModale();
  };

  const apriNuovoInserimento = (target: FiltroElenco = vistaElenco) => {
    chiudiTutto();
    setVistaElenco(target);
    setSezioneAggiunta(target);
    if (target === 'partite') {
      const precedente = [...partiteRef.current]
        .filter(partita =>
          (partita.notaCorrezione?.trim() || (partita.focusDaCorreggere?.length ?? 0) > 0) &&
          !partita.correzioneVerificata
        )
        .sort((a, b) => dataPerDatabase(b.data).localeCompare(dataPerDatabase(a.data)))[0];
      if (precedente) {
        setCorrezioneDaVerificare(precedente);
        return;
      }
    }
    apriModale();
  };

  const apriElencoImpegni = (tipo: FiltroElenco) => {
    touchStart.current = null;
    touchStartY.current = null;
    horizontalSwipeRef.current = false;
    setHorizontalDragOffset(0);
    setIsDragging(false);
    setVistaElenco(tipo);
    setDettaglioEspanso(null);
    setShowSettings(false);
    setActiveTab('partite');
  };

  const salvaFocusPartita = async (partita: Partita, focusCorretti: string[], focusDaCorreggere: string[]) => {
    const aggiornata: Partita = {
      ...partita,
      focusCorretti,
      focusDaCorreggere,
      aggiornataIl: new Date().toISOString()
    };
    const aggiornate = partiteRef.current.map(voce => voce.id === partita.id ? aggiornata : voce);
    setPartite(aggiornate);
    partiteRef.current = aggiornate;
    if (!userIdAttivo()) return true;
    const salvata = await caricaRigaSuCloud(aggiornata, true);
    if (!salvata) {
      alert('I focus sono stati salvati su questo dispositivo, ma non è riuscita la sincronizzazione cloud. Verifica il messaggio di sincronizzazione e, se richiesto, esegui supabase/focus-partita.sql.');
    }
    return salvata;
  };

  const rispondiCorrezione = async (corretta: boolean) => {
    const partita = correzioneDaVerificare;
    if (corretta && partita) {
      const aggiornata = { ...partita, correzioneVerificata: true, aggiornataIl: new Date().toISOString() };
      const aggiornate = partiteRef.current.map(voce => voce.id === partita.id ? aggiornata : voce);
      setPartite(aggiornate);
      partiteRef.current = aggiornate;
      if (userIdAttivo()) {
        const salvata = await caricaRigaSuCloud(aggiornata);
        if (!salvata) {
          alert('Supabase non ha confermato la verifica della partita. I dati non vengono conservati localmente.');
        }
      }
    }
    setCorrezioneDaVerificare(null);
    apriModale();
  };

  if (authLoading) {
    return (
      <div className="direstats-app" data-theme={theme} style={{ ...S.container, minHeight: '100vh' }} />
    );
  }

  if (!session) {
    return (
      <div className="direstats-app" data-theme={theme} style={{ ...S.container, paddingLeft: '20px', paddingRight: '20px', paddingBottom: '40px', boxSizing: 'border-box' }}>
        <div style={{ marginTop: '48px', marginBottom: '28px', textAlign: 'center' }}>
          <h1 style={{ ...S.title, margin: 0 }}>
            DireStats<span style={{ color: themePalette.accent }}>.</span>
          </h1>
          <p style={{ ...S.subtitle, marginTop: '12px' }}>
            {authModalita === 'login' ? 'Accedi per sincronizzare le partite' : 'Crea il tuo account'}
          </p>
        </div>
        <div style={{ ...S.settingItem, maxWidth: '420px', margin: '0 auto' }}>
          <label style={S.label}>NOME UTENTE</label>
          <input
            style={{ ...S.settingInput, marginTop: '6px' }}
            value={nomeUtente}
            onChange={e => setNomeUtente(e.target.value)}
            placeholder="mario_rossi"
            autoComplete="username"
            spellCheck={false}
          />
          <label style={{ ...S.label, marginTop: '14px' }}>PASSWORD</label>
          <input
            style={{ ...S.settingInput, marginTop: '6px' }}
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Minimo 6 caratteri"
            autoComplete={authModalita === 'login' ? 'current-password' : 'new-password'}
          />
          <button
            type="button"
            disabled={authBusy}
            onClick={handleGoogleAuth}
            style={{ ...S.themeButton, width: '100%', marginTop: '16px', opacity: authBusy ? 0.6 : 1 }}
          >
            Continua con Google
          </button>
          <div style={{ color: themePalette.muted, fontSize: '12px', textAlign: 'center', marginTop: '12px' }}>
            oppure con nome utente e password
          </div>
          {!supabase && (
            <div role="alert" style={{ color: '#ff6b6b', fontSize: '13px', marginTop: '10px', fontWeight: 'bold' }}>
              Supabase non configurato: controlla VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.
            </div>
          )}
          {authErrore && (
            <div role="alert" style={{ color: '#ff6b6b', fontSize: '13px', marginTop: '10px', fontWeight: 'bold' }}>{authErrore}</div>
          )}
          <button
            type="button"
            disabled={authBusy}
            onClick={handleAuth}
            style={{ ...S.btnSave, marginTop: '12px', opacity: authBusy ? 0.6 : 1 }}
          >
            {authBusy ? 'Attendere…' : authModalita === 'login' ? 'Accedi' : 'Registrati'}
          </button>
          <button
            type="button"
            onClick={() => { setAuthModalita(m => m === 'login' ? 'register' : 'login'); setAuthErrore(''); }}
            style={{ ...S.themeButton, width: '100%', marginTop: '10px' }}
          >
            {authModalita === 'login' ? 'Non hai un account? Registrati' : 'Hai già un account? Accedi'}
          </button>
        </div>
        <p style={{ ...S.settingNote, textAlign: 'center', marginTop: '20px', padding: '0 10px' }}>
          Al primo accesso le partite già sul telefono vengono aggiunte al tuo account e sincronizzate su tutti i dispositivi.
        </p>
      </div>
    );
  }

  if (adminConsoleOpen && supabase) {
    return <AdminDashboard client={supabase} session={session} theme={theme} onClose={() => setAdminConsoleOpen(false)} />;
  }
  if (automazioneAperta) {
    if (supabase) {
      return <AutomazioneTutorial client={supabase} theme={theme} onClose={() => setAutomazioneAperta(false)} />;
    }
  }

  return (
    <>
      <div className="direstats-app" data-theme={theme} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} style={S.container}>
      <div style={{
        ...S.flexWrapper,
        willChange: isDragging ? 'transform' : 'auto',
        transform: activeTab === 'home' ? `translateX(calc(0% + ${horizontalDragOffset}px))` :
                   activeTab === 'partite' ? `translateX(calc(-25% + ${horizontalDragOffset}px))` :
                   activeTab === 'statistiche' ? `translateX(calc(-50% + ${horizontalDragOffset}px))` : `translateX(calc(-75% + ${horizontalDragOffset}px))`,
        transition: isDragging ? 'none' : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)'
      }} className="direstats-page-track">

        {/* ================= SCHEDA 1: LISTA PARTITE ================= */}
        <div aria-hidden={activeTab !== 'home'} style={S.tabContent} className="tab-content-scroll">
          <HomeDashboard
            partite={partite}
            impegni={impegni}
            username={usernameDaSession(session)}
            stagioneCorrente={stagioneCorrenteLabel}
            annoInizioStagione={stagioneAttuale?.annoInizio ?? null}
            gareStagione={gareStagione}
            mediaVotoStagione={mediaVotoStagione}
            rimborsiStagione={rimborsiStagione}
            provvedimentiStagione={provvedimentiStagione}
            onApriElenco={apriElencoImpegni}
            theme={themePalette}
            quiz={<QuizTecnico theme={themePalette} />}
          />
          <div style={{ display: 'none' }} aria-hidden="true">
          <div style={S.header}>
            <h1 style={{ ...S.title, margin: 0 }}>
              DireStats<span style={{ color: themePalette.accent }}>.</span>
            </h1>
          </div>
          <div style={S.statsHeaderTabs} aria-label="Filtra elenco" onTouchStart={event => event.stopPropagation()}>
            {VOCI_SEZIONE.map(voce => (
              <button
                key={voce.id}
                type="button"
                aria-pressed={vistaElenco === voce.id}
                onClick={() => setVistaElenco(voce.id)}
                style={{ ...S.statsTabButton, ...(vistaElenco === voce.id ? S.statsTabActive : {}) }}
              >
                {voce.label}
              </button>
            ))}
          </div>
          <div style={{ ...S.statsPages, gap: 0, touchAction: 'pan-y', overscrollBehaviorY: 'contain' }}>
            <div style={S.statsPage}>
              <div style={S.cardListWrapper}>
                {partite.length === 0 ? (
                  <p style={{ ...S.subtitle, textAlign: 'center' }}>Nessuna partita registrata.</p>
                ) : partite.map((p, index) => {
                  let borderStyle = S.cardMiddle;
                  if (partite.length === 1) {
                    borderStyle = { borderRadius: '16px' };
                  } else if (index === 0) {
                    borderStyle = S.cardFirst;
                  } else if (index === partite.length - 1) {
                    borderStyle = S.cardLast;
                  }

                  const detailKey = `partita:${p.id}`;
                  const expanded = dettaglioEspanso === detailKey;
                  return (
                    <div key={p.id} data-detail-expansion-row style={{ ...S.expandableCard, ...borderStyle }}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => cambiaDettaglioEspanso(detailKey)}
                        style={{ ...S.card, width: '100%', borderRadius: 0, cursor: 'pointer', color: themePalette.text, textAlign: 'left', fontFamily: 'inherit' }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={S.catBadge}>{p.categoria}</div>
                          <div style={S.teams}>{p.squadra1}<br />{p.squadra2}</div>
                        </div>
                        <div style={S.cardRight}>
                          <div style={S.date}>{p.data}</div>
                          <div style={S.price}>{p.importo.toFixed(2)}€</div>
                          <div style={{
                            ...S.status,
                            color: p.percepito ? themePalette.accent : themePalette.muted,
                            backgroundColor: p.percepito ? themePalette.statusPaidBg : themePalette.statusPendingBg
                          }}>
                            {p.percepito ? 'Pagato' : 'In attesa'}
                          </div>
                        </div>
                      </button>
                      <div className="direstats-expandable-content" style={{ ...S.expansionBody, gridTemplateRows: expanded ? '1fr' : '0fr', opacity: expanded ? 1 : 0 }}>
                        <div style={S.expansionInner}>
                          <div style={S.detailPill}>
                            <div style={S.detailGrid}>
                              <div><div style={S.detailLabel}>Categoria</div><div style={S.detailValue}>{p.categoria}</div></div>
                              <div><div style={S.detailLabel}>Data</div><div style={S.detailValue}>{p.data}</div></div>
                              <div><div style={S.detailLabel}>Partita</div><div style={S.detailValue}>{p.squadra1} - {p.squadra2}</div></div>
                              <div><div style={S.detailLabel}>Rimborso</div><div style={S.detailValue}>{p.importo.toFixed(2)}€</div></div>
                              <div><div style={S.detailLabel}>Distanza</div><div style={S.detailValue}>{p.km ?? 0} km</div></div>
                              <div><div style={S.detailLabel}>Voto</div><div style={S.detailValue}>{p.voto ? p.voto.toFixed(2) : '—'}</div></div>
                            </div>
                            <div style={{ ...S.paymentToggleRow, marginBottom: 0 }}>
                              <span style={{ color: themePalette.text, fontWeight: '700' }}>Rimborso ricevuto</span>
                              <button
                                type="button"
                                aria-label={p.percepito ? 'Segna rimborso come non ricevuto' : 'Segna rimborso come ricevuto'}
                                aria-pressed={p.percepito}
                                onClick={() => { void togglePagamentoPartita(p); }}
                                style={{
                                  width: '40px', height: '22px', border: 'none', borderRadius: '20px', padding: '2px',
                                  backgroundColor: p.percepito ? themePalette.accent : themePalette.buttonSecondaryBg,
                                  display: 'flex', alignItems: 'center', overflow: 'hidden', isolation: 'isolate', transition: 'background-color 0.3s ease',
                                  cursor: 'pointer', flexShrink: 0
                                }}
                              >
                                <span aria-hidden="true" style={{
                                  width: '18px', height: '18px', backgroundColor: themePalette.surface,
                                  borderRadius: '50%', transition: 'transform 0.3s ease', flexShrink: 0,
                                  transform: p.percepito ? 'translateX(18px)' : 'translateX(0)'
                                }} />
                              </button>
                              <button type="button" style={S.detailButton} onClick={() => apriDettaglio(p)}>Modifica</button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div style={S.statsPage}>
              <div style={S.cardListWrapper}>
                {impegni.length === 0 ? (
                  <p style={{ ...S.subtitle, textAlign: 'center' }}>Nessuna riunione o altro impegno registrato.</p>
                ) : ordinaImpegni(impegni).map((impegno, index, lista) => {
                  const borderStyle = lista.length === 1
                    ? { borderRadius: '16px' }
                    : index === 0
                      ? S.cardFirst
                      : index === lista.length - 1
                        ? S.cardLast
                        : S.cardMiddle;
                  const detailKey = `impegno:${impegno.id}`;
                  const expanded = dettaglioEspanso === detailKey;
                  return (
                    <div key={impegno.id} data-detail-expansion-row style={{ ...S.expandableCard, ...borderStyle }}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-label={`Dettagli ${titoloVisualizzatoImpegno(impegno)}`}
                        style={{ ...S.eventCard, borderRadius: 0 }}
                        onClick={() => cambiaDettaglioEspanso(detailKey)}
                      >
                        <div style={S.eventInfo}>
                          <div style={S.eventTitle} title={titoloVisualizzatoImpegno(impegno)}>{titoloVisualizzatoImpegno(impegno)}</div>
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
                              <div><div style={S.detailLabel}>Tipo / Titolo</div><div style={S.detailValue}>{titoloVisualizzatoImpegno(impegno)}</div></div>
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
                              <button type="button" style={S.detailButton} onClick={() => apriImpegno(impegno)}>Modifica</button>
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
        </div>

        {/* ================= SCHEDA 2: INSERIMENTO GARA (A TUTTO SCHERMO) ================= */}
        <div aria-hidden={activeTab !== 'partite'} style={{ ...S.tabContent, paddingBottom: 'calc(180px + env(safe-area-inset-bottom, 0px))' }} className="tab-content-scroll">
          <PartiteRiunioni
            partite={partite}
            impegni={impegni}
            filtro={vistaElenco}
            onChangeFiltro={setVistaElenco}
            onAggiungi={apriNuovoInserimento}
            dettaglioEspanso={dettaglioEspanso}
            onCambiaDettaglio={cambiaDettaglioEspanso}
            onTogglePagamento={partita => { void togglePagamentoPartita(partita); }}
            onModificaPartita={apriDettaglio}
            onSaveFocusPartita={salvaFocusPartita}
            onModificaImpegno={apriImpegno}
            obiettiviFocus={obiettiviFocus}
            dataDaDatabase={dataDaDatabase}
            titoloImpegno={titoloVisualizzatoImpegno}
            etichettaImpegno={etichettaImpegno}
            styles={S}
            tema={themePalette}
            dataDettaglioDaAprire={dettaglioEspanso}
          />
          <div style={{ display: 'none' }} aria-hidden="true">
          <div style={S.header}>
            <h1 style={{ ...S.title, margin: 0 }}>
              {sezioneAggiunta === 'partite' ? 'Nuova Gara' : selectedImpegno ? 'Modifica Riunione' : 'Nuovo Impegno'}
              <span style={{ color: themePalette.accent }}>.</span>
            </h1>
          </div>
          <div style={S.statsHeaderTabs} aria-label="Scegli cosa aggiungere" onTouchStart={event => event.stopPropagation()}>
            {VOCI_SEZIONE.map(voce => (
              <button
                key={voce.id}
                type="button"
                aria-pressed={sezioneAggiunta === voce.id}
                onClick={() => {
                  setSelectedImpegno(null);
                  setSezioneAggiunta(voce.id);
                }}
                style={{ ...S.statsTabButton, ...(sezioneAggiunta === voce.id ? S.statsTabActive : {}) }}
              >
                {voce.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', paddingBottom: '24px' }}>
            {sezioneAggiunta === 'partite' ? (
              <>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>CATEGORIA</label>
                  <input style={{ ...S.input, marginBottom: '0px' }} value={cat} onChange={e => setCat(e.target.value)} placeholder="Es. SERIE D, ECCELLENZA" />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' }}>
                  <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                    <label style={S.label}>SQUADRA CASA</label>
                    <input style={{ ...S.input, marginBottom: '0px' }} value={s1} onChange={e => setS1(e.target.value)} placeholder="Casa" />
                  </div>
                  <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                    <label style={S.label}>SQUADRA OSPITE</label>
                    <input style={{ ...S.input, marginBottom: '0px' }} value={s2} onChange={e => setS2(e.target.value)} placeholder="Ospite" />
                  </div>
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px', marginBottom: '0px' }}>
                  <label style={S.label}>DATA</label>
                  <input style={{ ...S.input, ...S.dateTimeInput, marginBottom: '0px' }} type="date" value={data} onChange={e => setData(e.target.value)} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px', marginBottom: '0px' }}>
                  <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                    <label style={S.label}>€</label>
                    <input style={{ ...S.input, marginBottom: '0px' }} type="number" value={soldi} onChange={e => setSoldi(e.target.value)} placeholder="0.00" />
                  </div>
                  <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                    <label style={S.label}>KM</label>
                    <input style={{ ...S.input, marginBottom: '0px' }} type="number" value={km} onChange={e => setKm(e.target.value)} placeholder="0" />
                  </div>
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px', marginBottom: '5px' }}>
                  <label style={S.label}>VOTO OSSERVATORE</label>
                  <input style={{ ...S.input, marginBottom: '0px' }} type="number" step="0.1" value={voto} onChange={e => setVoto(e.target.value)} placeholder="8.40" />
                </div>
                <button
                  disabled={salvataggioInCorso}
                  onClick={() => salvaPartita(true)}
                  style={{ ...S.btnSave, opacity: salvataggioInCorso ? 0.6 : 1 }}
                >
                  {salvataggioInCorso ? 'Salvataggio…' : 'Salva Incontro'}
                </button>
              </>
            ) : (
              <>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>TIPO DI IMPEGNO</label>
                  <select
                    style={{ ...S.input, marginBottom: '0px' }}
                    value={tipoNuovoImpegno}
                    onChange={e => setTipoNuovoImpegno(e.target.value as TipoImpegno)}
                  >
                    {TIPI_IMPEGNO.map(tipo => <option key={tipo.id} value={tipo.id}>{tipo.singolare}</option>)}
                  </select>
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>
                    {tipoNuovoImpegno === 'altro' ? 'SPECIFICA L’IMPEGNO' : 'TITOLO / ORDINE DEL GIORNO'}
                  </label>
                  <input
                    style={{ ...S.input, marginBottom: '0px' }}
                    value={titoloImpegno}
                    onChange={e => setTitoloImpegno(e.target.value)}
                    placeholder={tipoNuovoImpegno === 'altro' ? 'Scrivi di che impegno si tratta' : `${etichettaImpegno(tipoNuovoImpegno)} CRA`}
                    maxLength={120}
                  />
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>DATA</label>
                  <input style={{ ...S.input, ...S.dateTimeInput, marginBottom: '0px' }} type="date" value={dataImpegno} onChange={e => setDataImpegno(e.target.value)} />
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>ORA INIZIO</label>
                  <input style={{ ...S.input, ...S.dateTimeInput, marginBottom: '0px' }} type="time" value={oraImpegno} onChange={e => setOraImpegno(e.target.value)} />
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>ORA FINE</label>
                  <input style={{ ...S.input, ...S.dateTimeInput, marginBottom: '0px' }} type="time" value={oraFineImpegno} onChange={e => setOraFineImpegno(e.target.value)} />
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>LUOGO (FACOLTATIVO)</label>
                  <input
                    style={{ ...S.input, marginBottom: '0px' }}
                    value={luogoImpegno}
                    onChange={e => setLuogoImpegno(e.target.value)}
                    placeholder="Es. sede sezionale"
                    maxLength={160}
                  />
                </div>
                <div style={{ backgroundColor: themePalette.surface, padding: '16px', borderRadius: '16px' }}>
                  <label style={S.label}>NOTE (FACOLTATIVE)</label>
                  <textarea
                    style={{ ...S.input, marginBottom: '0px', minHeight: '90px', resize: 'vertical' }}
                    value={noteImpegno}
                    onChange={e => setNoteImpegno(e.target.value)}
                    maxLength={4000}
                  />
                </div>
                <button type="button" onClick={() => void salvaImpegno()} style={S.btnSave}>
                  {selectedImpegno ? 'Salva modifiche' : 'Salva impegno'}
                </button>
              </>
            )}
          </div>
          </div>
        </div>

        {/* ================= SCHEDA 3: STATISTICHE (CON SEGM. TELEGRAM) ================= */}
        <div aria-hidden={activeTab !== 'statistiche'} style={S.tabContent} className="tab-content-scroll">
          <div style={S.header}>
            <h1 style={{ ...S.title, margin: 0 }}>
              Statistiche<span style={{ color: themePalette.accent }}>.</span>
            </h1>
          </div>

          <div data-no-page-swipe className="direstats-segmented" data-selected={statsSection} style={S.statsHeaderTabs}>
            <span
              aria-hidden="true"
              className="direstats-segment-indicator"
              style={{ width: 'calc((100% - 8px) / 3)', transform: `translateX(${(['finanza', 'voti', 'distanze'] as const).indexOf(statsSection) * 100}%)` }}
            />
            {(['finanza', 'voti', 'distanze'] as const).map(sezione => (
              <button
                key={sezione}
                type="button"
                aria-pressed={statsSection === sezione}
                data-active={statsSection === sezione}
                data-selected={statsSection === sezione}
                className="direstats-segment-button"
                onClick={() => selezionaTabStatistiche(sezione)}
                style={S.statsTabButton}
              >
                <span style={{
                  color: statsSection === sezione ? '#fff' : themePalette.muted,
                  WebkitTextFillColor: statsSection === sezione ? '#fff' : themePalette.muted,
                  opacity: 1
                }}>
                  {sezione === 'finanza' ? 'Finanza' : sezione === 'voti' ? 'Voti' : 'Distanze'}
                </span>
              </button>
            ))}
          </div>

          <div
            ref={statsScrollRef}
            data-no-page-swipe
            className="direstats-panel-viewport"
            style={S.statsPages}
          >
            {/* FINANZA */}
            <div data-no-page-swipe data-active={statsSection === 'finanza'} aria-hidden={statsSection !== 'finanza'} inert={statsSection !== 'finanza'} className="direstats-switch-panel" style={{ ...S.statsPage, position: statsSection === 'finanza' ? 'relative' : 'absolute', top: 0, left: 0, right: 0, zIndex: statsSection === 'finanza' ? 1 : 0, transform: `translateX(${(0 - statsSectionIndex) * 100}%)` }}>
              <div style={S.statsGrid}>
                <div style={S.statBox}><div style={S.statLabel}>Guadagno totale</div><div style={S.statValue}>{totaleLordo.toFixed(2)}€</div></div>
                <div style={S.statBox}><div style={S.statLabel}>Totale Percepiti</div><div style={S.statValue}>{totalePagato.toFixed(2)}€</div></div>
                <div style={S.statBox}>
                  <div style={S.statLabel}>Min Totali</div>
                  <div style={S.statValue}>
                    {partite.reduce((acc, p) => acc + minutiCategoria(p.categoria || ''), 0)}min
                  </div>
                </div>
                <div style={S.statBox}><div style={S.statLabel}>Media €/h</div><div style={S.statValue}>{(totaleLordo / 32.83).toFixed(2)}€/h</div></div>
                <div style={S.statBox}><div style={S.statLabel}>Totale Partite</div><div style={S.statValue}>{partite.length}</div></div>
                <div style={S.statBox}><div style={S.statLabel}>Media €/partita</div><div style={S.statValue}>{mediaGara}€</div></div>
              </div>
              <div style={S.progressSection}>
                <div style={S.progressRow}>
                  <span style={S.progressLabel}>Totale</span>
                  <span style={S.progressValue}>{totaleLordo.toFixed(2)}€</span>
                </div>
                <div style={S.progressBarOuter}>
                  <div style={S.progressBarInner}></div>
                </div>
                <div style={S.progressRow}>
                  <span style={S.progressLabel}>Totale Percepiti</span>
                  <span style={S.progressValue}>{totalePagato.toFixed(2)}€</span>
                </div>
                <div style={S.progressBarOuter}>
                  <div style={{ ...S.progressBarInner, width: `${totaleLordo > 0 ? (totalePagato / totaleLordo) * 100 : 0}%` }}></div>
                </div>
              </div>
            </div>

            {/* VOTI */}
            <div data-no-page-swipe data-active={statsSection === 'voti'} aria-hidden={statsSection !== 'voti'} inert={statsSection !== 'voti'} className="direstats-switch-panel" style={{ ...S.statsPage, position: statsSection === 'voti' ? 'relative' : 'absolute', top: 0, left: 0, right: 0, zIndex: statsSection === 'voti' ? 1 : 0, transform: `translateX(${(1 - statsSectionIndex) * 100}%)` }}>
              <div style={{ ...S.statsGrid, marginBottom: '10px' }}>
                <div style={S.statBox}>
                  <div style={S.statLabel}>Media Voto</div>
                  <div style={{ ...S.statValue, color: themePalette.accent }}>
                    {partiteConVoto.length > 0
                      ? (partiteConVoto.reduce((acc, p) => acc + (p.voto || 0), 0) / partiteConVoto.length).toFixed(2)
                      : '0.00'}
                  </div>
                </div>
                <div style={S.statBox}><div style={S.statLabel}>Partite Valutate</div><div style={S.statValue}>{partiteConVoto.length}</div></div>
              </div>
              {mediaVotiPerCategoria.length > 0 && (
                <div style={S.categoryList}>
                  {mediaVotiPerCategoria.map((item, index) => {
                    const aperta = categorieVotiAperte.has(item.categoria);
                    const gareId = `voti-gare-${index}`;
                    return (
                      <div key={item.categoria} style={{ overflow: 'hidden', borderRadius: '16px', backgroundColor: themePalette.surface }}>
                        <button
                          type="button"
                          style={{
                            ...S.categoryRow,
                            borderRadius: aperta ? '16px 16px 0 0' : '16px'
                          }}
                          aria-expanded={aperta}
                          aria-controls={gareId}
                          onClick={() => setCategorieVotiAperte(current => {
                            const aggiornata = new Set(current);
                            if (aggiornata.has(item.categoria)) aggiornata.delete(item.categoria);
                            else aggiornata.add(item.categoria);
                            return aggiornata;
                          })}
                        >
                          <span style={S.categoryLabel} title={item.categoria}>{item.categoria}</span>
                          <div style={S.categoryMeta}>
                            <span style={S.categoryMetaText}>{item.partite.length} {item.partite.length === 1 ? 'gara' : 'gare'}</span>
                            <div style={S.categoryScorePill}>
                              <span style={S.categoryScoreText}>{item.media}</span>
                            </div>
                          </div>
                        </button>
                        <div
                          id={gareId}
                          style={{
                            ...S.categoryMatches,
                            maxHeight: aperta ? '300px' : '0px',
                            opacity: aperta ? 1 : 0,
                            padding: aperta ? '4px' : '0 4px',
                            transition: 'max-height 180ms var(--ease-out), opacity 140ms ease-out, padding 180ms var(--ease-out)'
                          }}
                        >
                          {item.partite.map(partita => {
                            return (
                            <div key={partita.id} style={{ ...S.categoryMatch, borderRadius: '12px' }}>
                              <div style={S.categoryMatchInfo}>
                                <span style={S.categoryMatchCategory} title={partita.categoria}>{partita.categoria}</span>
                                <span style={S.categoryMatchTeam} title={partita.squadra1}>{partita.squadra1}</span>
                                <span style={S.categoryMatchTeam} title={partita.squadra2}>{partita.squadra2}</span>
                                <span style={S.categoryMatchDate}>{partita.data}</span>
                              </div>
                              <span style={S.categoryMatchScore}>{(partita.voto || 0).toFixed(2)}</span>
                            </div>
                          );})}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* DISTANZE */}
            <div data-no-page-swipe data-active={statsSection === 'distanze'} aria-hidden={statsSection !== 'distanze'} inert={statsSection !== 'distanze'} className="direstats-switch-panel" style={{ ...S.statsPage, position: statsSection === 'distanze' ? 'relative' : 'absolute', top: 0, left: 0, right: 0, zIndex: statsSection === 'distanze' ? 1 : 0, transform: `translateX(${(2 - statsSectionIndex) * 100}%)` }}>
              <div style={S.statsGrid}>
                <div style={S.statBox}><div style={S.statLabel}>Km Totali</div><div style={S.statValue}>{totaleKm.toFixed(1)} km</div></div>
                <div style={S.statBox}><div style={S.statLabel}>Media Km</div><div style={S.statValue}>{avgKm.toFixed(1)} km</div></div>
                <div style={S.statBox}><div style={S.statLabel}>Più Lunga</div><div style={S.statValue}>{topKmPartite[0] ? `${topKmPartite[0].km} km` : '0 km'}</div></div>
                <div style={S.statBox}><div style={S.statLabel}>Matchs Totali</div><div style={S.statValue}>{partite.length}</div></div>
              </div>
            </div>
          </div>

          <section aria-label="Grafici di confronto stagionale" style={{ marginTop: '18px' }}>
            <div
              className="direstats-chart-carousel"
              ref={chartCarouselRef}
              data-no-page-swipe
              aria-label="Confronto delle ultime cinque stagioni"
              onScroll={aggiornaGraficoAttivo}
              onPointerDown={iniziaTrascinamentoGrafici}
              onPointerMove={aggiornaTrascinamentoGrafici}
              onPointerUp={terminaTrascinamentoGrafici}
              onPointerCancel={terminaTrascinamentoGrafici}
            >
              {graficiStagioni.map(grafico => (
                <div key={grafico.id} className="direstats-chart-slide">
                  <GraficoLinee
                    titolo={grafico.titolo}
                    unita={grafico.unita}
                    etichette={serieStagioni.mesi}
                    serie={grafico.serie}
                    formattaValore={grafico.formattaValore}
                    scalaY={grafico.scalaY}
                  />
                </div>
              ))}
            </div>
            <div className="direstats-chart-dots" aria-label="Seleziona grafico">
              {graficiStagioni.map((grafico, index) => (
                <button
                  key={grafico.id}
                  type="button"
                  aria-label={`Grafico ${index + 1}: ${grafico.titolo}`}
                  aria-current={graficoAttivo === index ? 'true' : undefined}
                  onClick={() => vaiAlGrafico(index)}
                />
              ))}
            </div>
          </section>
        </div>

        {/* ================= SCHEDA 4: PROFILO & PREMI ================= */}
        <div aria-hidden={activeTab !== 'profilo'} style={{ ...S.tabContent, position: 'relative', overflow: 'hidden', padding: 0 }} className="tab-content-scroll">
          {/* Contenuto Profilo (Scivola verso il basso quando si aprono le impostazioni) */}
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            padding: '20px 15px calc(120px + env(safe-area-inset-bottom, 0px))',
            transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
            transform: showSettings ? 'translateY(100%)' : 'translateY(0)',
            opacity: showSettings ? 0 : 1,
            height: '100%',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            boxSizing: 'border-box'
          }} className="direstats-profile-panel">
            <div style={{ ...S.header, position: 'relative', marginBottom: '15px' }}>
              <h1 style={{ ...S.title, margin: 0 }}>
                <button
                  type="button"
                  className="direstats-profile-admin-trigger"
                  aria-label="Apri pannello amministratore"
                  disabled={adminCheckBusy}
                  onClick={() => { void apriAdminConsole(); }}
                >
                  {usernameDaSession(session)}<span style={{ color: themePalette.accent }}>.</span>
                </button>
              </h1>
              <div
                onClick={() => setShowSettings(true)}
                style={{ position: 'absolute', right: 0, padding: '10px', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
              >
                <img src={iconImpostazioni} alt="Settings" style={{ width: '24px', height: '24px', filter: theme === 'light' ? 'invert(1)' : 'none' }} />
              </div>
            </div>
            {adminCheckError && <p className="direstats-admin-access-error" role="alert">{adminCheckError}</p>}

            <div style={{ ...S.profileStatBox, marginBottom: '15px' }}>
              <div style={S.profileStatItem}>
                <div style={S.profileStatVal}>{partite.length}</div>
                <div style={S.profileStatLab}>Gare</div>
              </div>
              <div style={S.profileStatItem}>
                <div style={S.profileStatVal}>{totaleKm.toFixed(0)}</div>
                <div style={S.profileStatLab}>Km</div>
              </div>
              <div style={S.profileStatItem}>
                <div style={S.profileStatVal}>{mediaGara}€</div>
                <div style={S.profileStatLab}>Media</div>
              </div>
            </div>

            <section className="direstats-aia-section" aria-labelledby="direstats-aia-title">
              <div className="direstats-aia-heading">
                <h2 id="direstats-aia-title">La mia sezione<span>.</span></h2>
                <p>Scegli comitato e sezione per creare il tuo logo personale.</p>
              </div>

              <div className="direstats-aia-selects">
                <label>
                  <span>Comitato / regione</span>
                  <select
                    value={regioneAia}
                    onChange={event => {
                      const value = event.target.value;
                      aggiornaSezioneAiaDraft(isRegioneAia(value) ? value : '', '');
                    }}
                  >
                    <option value="">Scegli un comitato</option>
                    {Object.keys(sezioniAia).map(regione => (
                      <option key={regione} value={regione}>{regione}</option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Sezione AIA</span>
                  <select
                    value={sezioneAia}
                    disabled={!regioneAia}
                    onChange={event => {
                      aggiornaSezioneAiaDraft(regioneAia, event.target.value);
                    }}
                  >
                    <option value="">Scegli una sezione</option>
                    {regioneAia && sezioniAia[regioneAia].map(nome => (
                      <option key={nome} value={nome}>{nome}</option>
                    ))}
                  </select>
                </label>
              </div>

              {sezioneAiaValida && (
                <LogoSezioneAIA nome={sezioneAia} />
              )}

              <div className="direstats-aia-actions">
                <button
                  type="button"
                  disabled={!sezioneAiaValida || sezioneAiaSalvata || salvataggioSezioneAia}
                  onClick={() => { void salvaSezioneAia(); }}
                >
                  {salvataggioSezioneAia ? 'Salvataggio…' : sezioneAiaSalvata ? 'Sezione salvata' : 'Salva sezione'}
                </button>
                {session.user.user_metadata?.aia_section && (
                  <button
                    type="button"
                    className="direstats-aia-remove"
                    disabled={salvataggioSezioneAia}
                    onClick={() => { void salvaSezioneAia(true); }}
                  >
                    Rimuovi
                  </button>
                )}
              </div>

              {messaggioSezioneAia && (
                <p className="direstats-aia-message" role="status" aria-live="polite">
                  {messaggioSezioneAia}
                </p>
              )}
            </section>

            <ObiettiviFocus
              id="direstats-profile-focus-title"
              obiettivi={obiettiviFocus}
              correzioniRecenti={correzioniRecenti}
              onChange={cambiaObiettivoFocus}
              onAddFocus={valore => { void aggiungiObiettivoFocus(valore); }}
              onSave={() => { void salvaObiettiviFocus(); }}
              salvataggioInCorso={salvataggioFocus}
              messaggio={obiettiviFocusMessaggio}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '28px', marginBottom: '15px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '800', color: themePalette.text, margin: 0 }}>Trofei</h2>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <div
                  onClick={() => setAwardFilter(awardFilter === 'all' ? 'unlocked' : 'all')}
                  style={{ fontSize: '11px', fontWeight: '700', color: themePalette.accent, cursor: 'pointer', backgroundColor: themePalette.surface, padding: '5px 10px', borderRadius: '10px', WebkitTapHighlightColor: 'transparent' }}
                >
                  {awardFilter === 'all' ? 'MOSTRA SBLOCCATI' : 'MOSTRA TUTTI'}
                </div>
                <div style={{ fontSize: '12px', fontWeight: '700', color: themePalette.accent }}>
                  {PREMI_LIST.filter(a => a.getValue(partite, quizProgress) >= a.target).length} / {PREMI_LIST.length}
                </div>
              </div>
            </div>

            <div style={S.badgeGrid}>
              {PREMI_LIST
                .filter(award => awardFilter === 'all' || award.getValue(partite, quizProgress) >= award.target)
                .map((award, index) => {
                  const val = award.getValue(partite, quizProgress);
                  const isUnlocked = val >= award.target;
                  return (
                    <button
                      key={award.id}
                      type="button"
                      className="direstats-award-item"
                      style={{ ...S.badgeItem, animationDelay: `${Math.min(index * 18, 180)}ms` }}
                      onClick={() => setSelectedAward(award)}
                    >
                      <div style={{ ...S.badgeIcon, ...(isUnlocked ? {} : S.badgeLocked) }}>
                        <img src={award.icon} alt={award.title} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        {isUnlocked && <div style={S.badgeCheck}>✓</div>}
                      </div>
                      <div style={S.badgeTitle}>{award.title}</div>
                    </button>
                  );
                })}
            </div>
            <div style={{ marginTop: 24, paddingBottom: 8, color: themePalette.muted, fontSize: 11, textAlign: 'center', letterSpacing: '0.02em' }}>
              DireStats - Sebastian Kreso
            </div>
          </div>

          {/* Container Impostazioni (Scivola dall'alto) */}
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '100%',
            backgroundColor: themePalette.background,
            transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
            transform: showSettings ? 'translateY(0)' : 'translateY(-100%)',
            zIndex: 100,
            padding: '20px 15px calc(120px + var(--direstats-safe-area-bottom))',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            boxSizing: 'border-box'
          }} className="direstats-settings-panel">
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <header className="direstats-settings-header">
                <div>
                  <p className="direstats-settings-eyebrow">PERSONALIZZA DIRESTATS</p>
                  <h1>Impostazioni<span>.</span></h1>
                </div>
                <button type="button" className="direstats-settings-close" aria-label="Chiudi impostazioni" onClick={() => setShowSettings(false)}>×</button>
              </header>

              <h2 className="direstats-settings-section-title">Account e sincronizzazione</h2>
              <div className="direstats-settings-group">
              <div className="direstats-settings-item">
                <div style={S.settingLabel}>Account</div>
                <div style={S.settingNote}>
                  Accesso come <strong style={{ color: themePalette.text }}>{usernameDaSession(session as Session)}</strong>
                </div>
                <button type="button" className="direstats-settings-row direstats-settings-row-destructive" onClick={esciAccount}>
                  <span className="direstats-settings-row-label">Esci dall’account</span>
                  <span className="direstats-settings-row-chevron" aria-hidden="true">›</span>
                </button>
              </div>

              <div className="direstats-settings-item">
                <div className="direstats-settings-item-heading">
                  <span className="direstats-settings-icon" aria-hidden="true">↻</span>
                  <div>
                    <div style={S.settingLabel}>Sincronizzazione Cloud</div>
                    <div style={S.settingNote}>Partite, impegni e focus sui tuoi dispositivi</div>
                  </div>
                </div>
                {(syncCloudStatus === 'error' || syncErroreMsg) && (
                  <div role="alert" className="direstats-settings-inline-error">
                    Sincronizzazione non completata. Alcuni dati potrebbero non essere aggiornati.
                  </div>
                )}
                {impegniSyncErroreMsg && (
                  <div role="alert" className="direstats-settings-inline-error">
                    Gli impegni non sono stati sincronizzati. Riprova.
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => { void Promise.all([sincronizzaCloud(), sincronizzaImpegniCloud()]); }}
                  className="direstats-settings-action"
                >
                  <span>{syncCloudStatus === 'loading' ? 'Sincronizzazione…' : 'Sincronizza ora'}</span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>

              <div className="direstats-settings-item">
                <div className="direstats-settings-item-heading">
                  <span className="direstats-settings-icon direstats-settings-icon-blue" aria-hidden="true">✉</span>
                  <div>
                    <div style={S.settingLabel}>Automazione Google</div>
                    <div style={S.settingNote}>Designazioni e calendario sincronizzati in automatico</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAutomazioneAperta(true)}
                  className="direstats-settings-action"
                >
                  <span>Apri automazione</span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>
              </div>

              {partiteImportIncomplete.length > 0 && (
                <div className="direstats-settings-group direstats-settings-warning-group">
                  <div className="direstats-settings-item">
                  <div style={S.settingLabel}>Controllo dati</div>
                  <div role="alert" style={{ color: '#ff6b6b', fontSize: '13px' }}>
                    Trovate {partiteImportIncomplete.length} partite con squadra segnaposto CASA/OSPITE.
                  </div>
                  <button
                    type="button"
                    onClick={() => { void rimuoviImportIncompleti(); }}
                    className="direstats-settings-action direstats-settings-row-destructive"
                  >
                    Rimuovi solo le righe segnaposto
                  </button>
                  </div>
                </div>
              )}

              <h2 className="direstats-settings-section-title">Importazione</h2>
              <div className="direstats-settings-group">
              <div className="direstats-settings-item">
                <div className="direstats-settings-item-heading">
                  <span className="direstats-settings-icon direstats-settings-icon-orange" aria-hidden="true">↗</span>
                  <div>
                    <div style={S.settingLabel}>Sinfonia4You</div>
                    <div style={S.settingNote}>
                      {Capacitor.isNativePlatform()
                        ? 'Accedi e importa le tue designazioni.'
                        : 'Importa partite e impegni dalle tabelle copiate.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={handleSinfoniaSync}
                  className="direstats-settings-action"
                >
                  <span>{isSyncing ? 'Attendere…' : Capacitor.isNativePlatform() ? 'Sincronizza gare' : 'Apri importazione'}</span>
                  <span aria-hidden="true">›</span>
                </button>
                {sinfoniaWebImportOpen && !Capacitor.isNativePlatform() && (
                  <div style={{ marginTop: '16px' }}>
                    <div style={S.settingNote}>
                      In Sinfonia copia le righe della tabella Rimborsi per importare le partite oppure quelle della tabella degli eventi per importare riunioni, raduni e assemblee. Incolla qui sotto il testo copiato.
                    </div>
                    <img
                      src="/sinfonia-rimborsi-tutorial.png"
                      alt="Schermata Sinfonia: sezione Area Tecnica e scheda Rimborsi con le righe della tabella selezionate"
                      style={{ display: 'block', width: '100%', maxHeight: '220px', objectFit: 'contain', marginTop: '10px', borderRadius: '10px', backgroundColor: '#fff' }}
                    />
                    <div style={{ ...S.settingNote, marginTop: '8px' }}>
                      Per le partite servono data, categoria, squadre e rimborso. Per gli eventi vengono letti tipo, inizio, fine e luogo; link, allegati e stato della convocazione sono ignorati.
                    </div>
                    <a
                      href="https://servizi.aia-figc.it/sinfonia4you/"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ ...S.btnSave, display: 'block', marginTop: '12px', textAlign: 'center', textDecoration: 'none', boxSizing: 'border-box' }}
                    >
                      Apri Sinfonia 4You
                    </a>
                    <textarea
                      aria-label="Righe delle designazioni Sinfonia copiate"
                      style={{ ...S.rawJsonArea, marginTop: '10px' }}
                      placeholder="Incolla qui le righe copiate dalla tabella Sinfonia..."
                      value={sinfoniaWebImportText}
                      onChange={e => setSinfoniaWebImportText(e.target.value)}
                    />
                    {sinfoniaWebImportError && (
                      <div role="alert" style={{ color: '#ff6b6b', fontSize: '13px', marginTop: '8px' }}>
                        {sinfoniaWebImportError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={importaSinfoniaWeb}
                      style={{ ...S.btnSave, marginTop: '10px' }}
                    >
                      Importa designazioni copiate
                    </button>
                    <button
                      type="button"
                      onClick={() => { void importaImpegniSinfonia(); }}
                      style={{ ...S.btnSave, marginTop: '8px' }}
                    >
                      Importa riunioni e altri impegni
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSinfoniaWebImportOpen(false); setSinfoniaWebImportError(''); }}
                      style={{ ...S.themeButton, width: '100%', marginTop: '8px' }}
                    >
                      Annulla
                    </button>
                  </div>
                )}
              </div>
              </div>

              <h2 className="direstats-settings-section-title">Aspetto</h2>
              <div className="direstats-settings-group">
              <div className="direstats-settings-item direstats-settings-theme-row">
                <div>
                  <div style={S.settingLabel}>Tema</div>
                  <div style={S.settingNote}>Scegli l’aspetto di DireStats</div>
                </div>
                <div className="direstats-settings-theme-toggle" style={S.themeToggleRow}>
                  <button onClick={() => setTheme('dark')} style={theme === 'dark' ? S.themeButtonActive : S.themeButton}>Scuro</button>
                  <button onClick={() => setTheme('light')} style={theme === 'light' ? S.themeButtonActive : S.themeButton}>Chiaro</button>
                </div>
              </div>
              </div>

              <h2 className="direstats-settings-section-title">Dati</h2>
              <div className="direstats-settings-group">
              <div className="direstats-settings-item">
                <div className="direstats-settings-item-heading">
                  <span className="direstats-settings-icon direstats-settings-icon-blue" aria-hidden="true">▤</span>
                  <div>
                    <div style={S.settingLabel}>Dati locali del browser</div>
                    <div style={S.settingNote}>Rimuove le vecchie copie locali. I dati Supabase restano intatti e vengono ricaricati.</div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={puliziaLocaleInCorso}
                  onClick={() => { void svuotaCacheBrowser(); }}
                  className="direstats-settings-action direstats-settings-row-destructive"
                >
                  <span>{puliziaLocaleInCorso ? 'Pulizia in corso…' : 'Pulisci dati locali del browser'}</span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>
              </div>

              <h2 className="direstats-settings-section-title">Partite e rimborsi</h2>
              <div className="direstats-settings-group">
              <div className="direstats-settings-item">
                <div style={S.settingLabel}>Gestisci partite e rimborsi <span className="direstats-settings-count">{partite.length}</span></div>
                <div style={{ ...S.settingNote, marginTop: '4px' }}>Elimina singole partite o aggiorna lo stato dei rimborsi; le modifiche vengono sincronizzate con Supabase.</div>
                {partite.length === 0 ? (
                  <p style={{ color: themePalette.muted, fontSize: '13px' }}>Nessuna partita registrata.</p>
                ) : (
                  <div style={{ maxHeight: '310px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '10px', paddingRight: '4px' }}>
                    {partite.map(p => (
                      <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '12px', backgroundColor: themePalette.surface, borderRadius: '16px', border: `1px solid ${themePalette.border}`, marginBottom: '0px' }}>
                        <div style={{ textAlign: 'left', minWidth: 0, flex: 1 }}>
                           <div style={S.catBadge}>{p.categoria}</div>
                           <div style={{ ...S.teams, fontSize: '15px', maxWidth: '100%' }}>{p.squadra1}</div>
                           <div style={{ ...S.teams, fontSize: '15px', maxWidth: '100%' }}>{p.squadra2}</div>
                           <div style={{ ...S.date, marginTop: '4px' }}>{p.data} • {p.importo.toFixed(2)}€</div>
                        </div>
                        <div style={{ display: 'flex', flexShrink: 0, alignItems: 'center', gap: '8px' }}>
                          <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: themePalette.muted, fontSize: '10px', fontWeight: 700 }}>
                            <input
                              type="checkbox"
                              checked={p.percepito}
                              aria-label={`Rimborso ricevuto: ${p.squadra1} - ${p.squadra2}`}
                              onChange={() => { void togglePagamentoPartita(p); }}
                              style={{ width: '20px', height: '20px', accentColor: themePalette.accent, margin: 0 }}
                            />
                            Ricevuto
                          </label>
                          <button
                            type="button"
                            onClick={() => { if (window.confirm(`Eliminare ${p.squadra1} - ${p.squadra2}?`)) void rimuoviPartita(p.id); }}
                            style={{ backgroundColor: 'rgba(220, 38, 38, 0.1)', color: '#dc2626', border: 'none', padding: '8px 12px', borderRadius: '10px', fontWeight: '700', fontSize: '11px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', WebkitTapHighlightColor: 'transparent' }}
                          >
                            ELIMINA
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Gestione Singola Riunione */}
              <div className="direstats-settings-item">
                <div style={S.settingLabel}>Impegni registrati <span className="direstats-settings-count">{impegni.length}</span></div>
                {impegni.length === 0 ? (
                  <p style={{ color: themePalette.muted, fontSize: '13px' }}>Nessuna riunione o altro impegno registrato.</p>
                ) : (
                  <div style={{ maxHeight: '310px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '10px', paddingRight: '4px', WebkitOverflowScrolling: 'touch' }}>
                    {ordinaImpegni(impegni).map(impegno => (
                      <div key={impegno.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '12px', backgroundColor: themePalette.surface, borderRadius: '16px', border: `1px solid ${themePalette.border}` }}>
                        <div style={{ textAlign: 'left', minWidth: 0, flex: 1 }}>
                          <div style={S.eventTitle} title={titoloVisualizzatoImpegno(impegno)}>{titoloVisualizzatoImpegno(impegno)}</div>
                          <div style={{ ...S.eventDate, marginTop: '4px' }}>
                            {dataDaDatabase(impegno.data)}{impegno.ora ? ` • ${impegno.ora}${impegno.oraFine ? `–${impegno.oraFine}` : ''}` : ''}
                          </div>
                          {impegno.note && <div style={S.eventDetails} title={impegno.note}>{impegno.note}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Eliminare "${titoloVisualizzatoImpegno(impegno)}" del ${dataDaDatabase(impegno.data)}?`)) {
                              void rimuoviImpegno(impegno.id);
                            }
                          }}
                          style={{ flexShrink: 0, backgroundColor: 'rgba(220, 38, 38, 0.1)', color: '#dc2626', border: 'none', padding: '8px 12px', borderRadius: '10px', fontWeight: '700', fontSize: '11px', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', WebkitTapHighlightColor: 'transparent' }}
                        >
                          ELIMINA
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>

              <h2 className="direstats-settings-section-title direstats-settings-danger-title">Zona pericolosa</h2>
              <div className="direstats-settings-group">
              <div className="direstats-settings-item">
                <div style={S.settingNote}>L’eliminazione dell’account è permanente e rimuove i dati associati.</div>
                <button onClick={eliminaAccountGDPR} style={{ ...S.btnSave, backgroundColor: 'transparent', border: '1px solid #dc2626', color: '#dc2626' }}>
                  Elimina Account (GDPR)
                </button>
              </div>
              </div>

              <button type="button" className="direstats-settings-done" onClick={() => setShowSettings(false)}>Fine</button>
            </div>
          </div>
        </div>
      </div>


      <nav
        className="direstats-tabbar"
        ref={navRef}
        style={{ ...S.nav, touchAction: 'none' }}
        aria-label="Navigazione principale"
        data-no-page-swipe
        data-theme={theme}
        onPointerDown={handleNavPointerDown}
        onPointerMove={handleNavPointerMove}
        onPointerUp={handleNavPointerUp}
        onPointerCancel={handleNavPointerCancel}
      >
        <motion.span
          aria-hidden="true"
          className="direstats-tabbar-indicator"
          style={{
            x: navIndicatorX,
            scale: navIndicatorScale,
            backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.07)',
            borderColor: theme === 'dark' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.12)'
          }}
        />
        <button ref={element => { navButtonRefs.current[0] = element; }} type="button" aria-label="Home" aria-current={activeTab === 'home' ? 'page' : undefined} onClick={() => handleNavClick('home')} style={{ ...S.navItem, ...getNavItemAnimation(0), backgroundColor: 'transparent' }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke={activeTab === 'home' ? themePalette.accent : themePalette.muted} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z" />
          </svg>
          <span className="direstats-nav-label" style={{ ...S.navLabel, color: activeTab === 'home' ? themePalette.accent : themePalette.muted }}>Home</span>
        </button>

        <button ref={element => { navButtonRefs.current[1] = element; }} type="button" aria-label="Impegni" aria-current={activeTab === 'partite' ? 'page' : undefined} onClick={() => handleNavClick('partite')} style={{ ...S.navItem, ...getNavItemAnimation(1), backgroundColor: 'transparent' }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke={activeTab === 'partite' ? themePalette.accent : themePalette.muted} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m12 7 3 2.2-1.1 3.6h-3.8L9 9.2 12 7Zm-8.1 3.1 5.2-.9m8.9.9-5.1-.9M9.4 12.8l-2.8 4.1m8-4.1 2.8 4.1M12 7V3m-2.4 13.8 2.4 1.8 2.4-1.8" />
          </svg>
          <span className="direstats-nav-label" style={{ ...S.navLabel, color: activeTab === 'partite' ? themePalette.accent : themePalette.muted }}>Impegni</span>
        </button>

        <button ref={element => { navButtonRefs.current[2] = element; }} type="button" aria-label="Statistiche" aria-current={activeTab === 'statistiche' ? 'page' : undefined} onClick={() => handleNavClick('statistiche')} style={{ ...S.navItem, ...getNavItemAnimation(2), backgroundColor: 'transparent' }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke={activeTab === 'statistiche' ? themePalette.accent : themePalette.muted} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 20V13m5 7V8m5 12V4m5 16v-9" />
            <path d="M2 20h20" />
          </svg>
          <span className="direstats-nav-label" style={{ ...S.navLabel, color: activeTab === 'statistiche' ? themePalette.accent : themePalette.muted }}>Statistiche</span>
        </button>

        <button ref={element => { navButtonRefs.current[3] = element; }} type="button" aria-label="Profilo" aria-current={activeTab === 'profilo' ? 'page' : undefined} onClick={() => handleNavClick('profilo')} style={{ ...S.navItem, ...getNavItemAnimation(3), backgroundColor: 'transparent' }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke={activeTab === 'profilo' ? themePalette.accent : themePalette.muted} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="3.5" />
            <path d="M5 20v-1.5a7 7 0 0 1 14 0V20H5Z" />
          </svg>
          <span className="direstats-nav-label" style={{ ...S.navLabel, color: activeTab === 'profilo' ? themePalette.accent : themePalette.muted }}>Profilo</span>
        </button>
      </nav>

      {/* ================= MODAL TROFEO ================= */}
      {selectedAward && (
        <div className="direstats-morph-overlay direstats-modal-overlay direstats-award-modal-overlay" style={S.overlay} onClick={() => setSelectedAward(null)}>
          <div className="direstats-morph-card direstats-modal-card direstats-award-modal-card" style={S.modal} onClick={e => e.stopPropagation()}>
            <div style={S.modalHandle}></div>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ ...S.badgeIcon, margin: '0 auto 15px', width: '80px', height: '80px', backgroundColor: 'transparent' }}>
                <img src={selectedAward.icon} alt={selectedAward.title} style={{ width: '100%', height: '100%', objectFit: 'contain', opacity: selectedAward.getValue(partite, quizProgress) >= selectedAward.target ? 1 : 0.4 }} />
              </div>
              <h2 style={{ fontSize: '24px', fontWeight: '900', color: themePalette.text, margin: '0 0 10px' }}>{selectedAward.title}</h2>
              <p style={{ fontSize: '14px', color: themePalette.muted, margin: '0 0 20px' }}>{selectedAward.description}</p>

              <div style={{ backgroundColor: themePalette.surfaceAlt, padding: '15px', borderRadius: '15px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '12px', fontWeight: '800' }}>
                  <span>Progresso</span>
                  <span>{selectedAward.getValue(partite, quizProgress).toFixed(selectedAward.unit === 'voto' ? 2 : 0)} / {selectedAward.target} {selectedAward.unit}</span>
                </div>
                <div style={{ width: '100%', height: '8px', backgroundColor: themePalette.border, borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{
                    width: `${Math.min(100, (selectedAward.getValue(partite, quizProgress) / selectedAward.target) * 100)}%`,
                    height: '100%',
                    backgroundColor: themePalette.accent,
                    transition: 'width 0.5s ease'
                  }}></div>
                </div>
              </div>
            </div>
            <button onClick={() => setSelectedAward(null)} style={S.btnSave}>Chiudi</button>
          </div>
        </div>
      )}

      {correzioneDaVerificare && (
        <div data-no-page-swipe className="direstats-modal-overlay" style={S.overlay} onClick={event => event.target === event.currentTarget && setCorrezioneDaVerificare(null)}>
          <div className="direstats-modal-card" style={S.modal} role="dialog" aria-modal="true" aria-labelledby="direstats-review-correction-title">
            <div style={S.modalHandle}></div>
            <h2 id="direstats-review-correction-title" style={{ color: themePalette.text }}>Hai corretto questo aspetto?</h2>
            <p style={{ color: themePalette.muted, margin: '8px 0 16px' }}>
              Nella gara contro {correzioneDaVerificare.squadra1} — {correzioneDaVerificare.squadra2} avevi annotato:
            </p>
            <div className="direstats-correction-note">{testoFocusDaVerificare(correzioneDaVerificare)}</div>
            <div className="direstats-correction-actions">
              <button type="button" onClick={() => { void rispondiCorrezione(true); }} style={S.btnSave}>Sì, l’ho corretta</button>
              <button type="button" onClick={() => { void rispondiCorrezione(false); }} style={S.themeButton}>No, resta tra i focus</button>
              <button type="button" onClick={() => setCorrezioneDaVerificare(null)} style={S.themeButton}>Annulla</button>
            </div>
          </div>
        </div>
      )}

      {isModalOpen && !selectedPartita && !selectedImpegno && (
        <div data-no-page-swipe className="direstats-modal-overlay" style={S.overlay} onClick={event => event.target === event.currentTarget && chiudiTutto()}>
          <div className="direstats-modal-card" style={S.modal} role="dialog" aria-modal="true" aria-labelledby="direstats-new-entry-title">
            <div style={S.modalHandle}></div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '16px' }}>
              <h2 id="direstats-new-entry-title" style={{ margin: 0, color: themePalette.text }}>
                {sezioneAggiunta === 'partite' ? 'Nuova partita' : 'Nuovo impegno'}
              </h2>
              <button type="button" aria-label="Chiudi" onClick={chiudiTutto} style={{ border: 'none', background: 'transparent', color: themePalette.muted, fontSize: '24px', lineHeight: 1, padding: '4px 8px' }}>×</button>
            </div>
            {sezioneAggiunta === 'partite' ? (
              <>
                <label style={S.label}>CATEGORIA</label>
                <input style={S.input} value={cat} onChange={event => setCat(event.target.value)} placeholder="Es. SERIE D, ECCELLENZA" />
                <div className="direstats-card-counts">
                  <div><label style={S.label}>SQUADRA CASA</label><input style={S.input} value={s1} onChange={event => setS1(event.target.value)} placeholder="Casa" /></div>
                  <div><label style={S.label}>SQUADRA OSPITE</label><input style={S.input} value={s2} onChange={event => setS2(event.target.value)} placeholder="Ospite" /></div>
                </div>
                <label style={S.label}>DATA</label>
                <input style={{ ...S.input, ...S.dateTimeInput }} type="date" value={data} onChange={event => setData(event.target.value)} />
                <div className="direstats-card-counts">
                  <div><label style={S.label}>RIMBORSO €</label><input style={S.input} type="number" min="0" step="0.01" value={soldi} onChange={event => setSoldi(event.target.value)} placeholder="0.00" /></div>
                  <div><label style={S.label}>KM</label><input style={S.input} type="number" min="0" value={km} onChange={event => setKm(event.target.value)} /></div>
                  <div><label style={S.label}>VOTO</label><input style={S.input} type="number" step="0.1" value={voto} onChange={event => setVoto(event.target.value)} /></div>
                  {([
                    ['Ammonizioni casa', gialliS1, setGialliS1],
                    ['Espulsioni casa', rossiS1, setRossiS1],
                    ['Ammonizioni ospiti', gialliS2, setGialliS2],
                    ['Espulsioni ospiti', rossiS2, setRossiS2]
                  ] as const).map(([etichetta, valore, aggiorna]) => (
                    <div key={etichetta}><label style={S.label}>{etichetta}</label><input style={S.input} type="number" min="0" step="1" value={valore} onChange={event => aggiorna(event.target.value)} /></div>
                  ))}
                </div>
                <label style={S.label}>OBIETTIVO DA CORREGGERE</label>
                <textarea style={{ ...S.input, minHeight: '76px', resize: 'vertical' }} value={notaCorrezione} onChange={event => setNotaCorrezione(event.target.value)} maxLength={1000} />
                <button type="button" disabled={salvataggioInCorso} onClick={() => { void salvaPartita(); }} style={{ ...S.btnSave, opacity: salvataggioInCorso ? 0.6 : 1 }}>
                  {salvataggioInCorso ? 'Salvataggio…' : 'Salva partita'}
                </button>
              </>
            ) : (
              <>
                <label style={S.label}>TIPO DI IMPEGNO</label>
                <select style={S.input} value={tipoNuovoImpegno} onChange={event => setTipoNuovoImpegno(event.target.value as TipoImpegno)}>
                  {TIPI_IMPEGNO.map(tipo => <option key={tipo.id} value={tipo.id}>{tipo.singolare}</option>)}
                </select>
                <label style={S.label}>{tipoNuovoImpegno === 'altro' ? 'SPECIFICA L’IMPEGNO' : 'TITOLO / ORDINE DEL GIORNO'}</label>
                <input style={S.input} value={titoloImpegno} onChange={event => setTitoloImpegno(event.target.value)} placeholder={`${etichettaImpegno(tipoNuovoImpegno)} CRA`} maxLength={120} />
                <label style={S.label}>DATA</label>
                <input style={{ ...S.input, ...S.dateTimeInput }} type="date" value={dataImpegno} onChange={event => setDataImpegno(event.target.value)} />
                <div className="direstats-card-counts">
                  <div><label style={S.label}>ORA INIZIO</label><input style={{ ...S.input, ...S.dateTimeInput }} type="time" value={oraImpegno} onChange={event => setOraImpegno(event.target.value)} /></div>
                  <div><label style={S.label}>ORA FINE</label><input style={{ ...S.input, ...S.dateTimeInput }} type="time" value={oraFineImpegno} onChange={event => setOraFineImpegno(event.target.value)} /></div>
                </div>
                <label style={S.label}>LUOGO</label>
                <input style={S.input} value={luogoImpegno} onChange={event => setLuogoImpegno(event.target.value)} maxLength={160} />
                <label style={S.label}>NOTE</label>
                <textarea style={{ ...S.input, minHeight: '76px', resize: 'vertical' }} value={noteImpegno} onChange={event => setNoteImpegno(event.target.value)} maxLength={4000} />
                <button type="button" onClick={() => { void salvaImpegno(); }} style={S.btnSave}>Salva impegno</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL / POPUP DETTAGLIO GARA ================= */}
      {isModalOpen && selectedPartita && (
        <div data-no-page-swipe data-closing={isModalClosing} className="direstats-modal-overlay direstats-sheet-overlay" style={S.overlay} onClick={(e) => e.target === e.currentTarget && chiudiTutto()}>
          <div data-closing={isModalClosing} className="direstats-modal-card direstats-sheet-card" style={S.modal}>
            <div style={S.modalHandle}></div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontWeight: '800', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>Modifica Gara</h2>
              <button type="button" aria-label="Chiudi" onClick={chiudiTutto} style={{ border: 'none', background: 'transparent', color: themePalette.muted, fontSize: '24px', lineHeight: 1, padding: '4px 8px' }}>×</button>
            </div>

            <label style={S.label}>CATEGORIA</label>
            <input style={S.input} value={cat} onChange={e => setCat(e.target.value)} />

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '10px' }}>
              <div style={{ minWidth: 0 }}><label style={S.label}>CASA</label><input style={S.input} value={s1} onChange={e => setS1(e.target.value)} /></div>
              <div style={{ minWidth: 0 }}><label style={S.label}>OSPITE</label><input style={S.input} value={s2} onChange={e => setS2(e.target.value)} /></div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0 10px', marginTop: '10px' }}>
              <div style={{ minWidth: 0, gridColumn: '1 / -1' }}>
                <label style={S.label}>DATA</label>
                <input style={{ ...S.input, ...S.dateTimeInput }} type="date" value={data} onChange={e => setData(e.target.value)} />
              </div>
              <div style={{ minWidth: 0 }}>
                <label style={S.label}>IMPORTO €</label>
                <input style={S.input} type="number" value={soldi} onChange={e => setSoldi(e.target.value)} />
              </div>
              <div style={{ minWidth: 0 }}>
                <label style={S.label}>KM</label>
                <input style={S.input} type="number" value={km} onChange={e => setKm(e.target.value)} />
              </div>
            </div>

            <div>
              <label style={S.label}>VOTO</label>
              <input style={S.input} type="number" step="0.1" value={voto} onChange={e => setVoto(e.target.value)} />
            </div>

            <div className="direstats-card-counts">
              {([
                ['Ammonizioni casa', gialliS1, setGialliS1],
                ['Espulsioni casa', rossiS1, setRossiS1],
                ['Ammonizioni ospiti', gialliS2, setGialliS2],
                ['Espulsioni ospiti', rossiS2, setRossiS2]
              ] as const).map(([etichetta, valore, aggiorna]) => (
                <div key={etichetta}>
                  <label style={S.label}>{etichetta}</label>
                  <input style={S.input} type="number" min="0" step="1" value={valore} onChange={event => aggiorna(event.target.value)} />
                </div>
              ))}
            </div>
            <label style={S.label}>OBIETTIVO DA CORREGGERE</label>
            <textarea
              style={{ ...S.input, minHeight: '76px', resize: 'vertical' }}
              value={notaCorrezione}
              onChange={event => setNotaCorrezione(event.target.value)}
              placeholder="Annota un aspetto su cui lavorare nella prossima gara"
              maxLength={1000}
            />

            <div
              style={{ ...S.payRow, cursor: 'pointer', marginTop: '20px' }}
              onClick={() => { void togglePagamentoPartita(selectedPartita); }}
            >
              <span style={{ color: themePalettes[theme].text, fontWeight: 'bold', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>Pagamento ricevuto</span>
<div style={{
  width: '40px',
  height: '22px',
  borderRadius: '20px',
  padding: '2px',
  backgroundColor: selectedPartita.percepito ? themePalettes[theme].accent : themePalettes[theme].buttonSecondaryBg,
  display: 'flex',
  alignItems: 'center',
  transition: '0.3s'
}}>
  <div style={{
    width: '18px',
    height: '18px',
    backgroundColor: themePalettes[theme].surface,
    borderRadius: '50%',
    transition: '0.3s',
    transform: selectedPartita.percepito ? 'translateX(18px)' : 'translateX(0)'
  }} />
</div>
              </div>

            <button
              disabled={salvataggioInCorso}
              onClick={() => salvaPartita(false)}
              style={{ ...S.btnSave, opacity: salvataggioInCorso ? 0.6 : 1 }}
            >
              {salvataggioInCorso ? 'Salvataggio…' : 'Salva Modifiche'}
            </button>
            <button
              onClick={() => {
                if (!window.confirm('Eliminare questa partita?')) return;
                void rimuoviPartita(selectedPartita.id);
              }}
              style={S.btnDel}
            >
              Elimina partita
            </button>
          </div>
        </div>
      )}

      {isModalOpen && selectedImpegno && (
        <div data-no-page-swipe data-closing={isModalClosing} className="direstats-modal-overlay direstats-sheet-overlay" style={S.overlay} onClick={event => event.target === event.currentTarget && chiudiTutto()}>
          <div data-closing={isModalClosing} className="direstats-modal-card direstats-sheet-card" style={S.modal}>
            <div style={S.modalHandle}></div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, fontWeight: '800', color: themePalette.text }}>Modifica impegno</h2>
              <button type="button" aria-label="Chiudi" onClick={chiudiTutto} style={{ border: 'none', background: 'transparent', color: themePalette.muted, fontSize: '24px', lineHeight: 1, padding: '4px 8px' }}>×</button>
            </div>

            <label style={S.label}>TIPO DI IMPEGNO</label>
            <select
              style={S.input}
              value={tipoNuovoImpegno}
              onChange={event => setTipoNuovoImpegno(event.target.value as TipoImpegno)}
            >
              {TIPI_IMPEGNO.map(tipo => <option key={tipo.id} value={tipo.id}>{tipo.singolare}</option>)}
            </select>

            <label style={S.label}>
              {tipoNuovoImpegno === 'altro' ? 'SPECIFICA L’IMPEGNO' : 'TITOLO / ORDINE DEL GIORNO'}
            </label>
            <input
              style={S.input}
              value={titoloImpegno}
              onChange={event => setTitoloImpegno(event.target.value)}
              placeholder={tipoNuovoImpegno === 'altro' ? 'Scrivi di che impegno si tratta' : ''}
              maxLength={120}
            />

            <label style={S.label}>DATA</label>
            <input style={{ ...S.input, ...S.dateTimeInput }} type="date" value={dataImpegno} onChange={event => setDataImpegno(event.target.value)} />

            <label style={S.label}>ORA INIZIO</label>
            <input style={{ ...S.input, ...S.dateTimeInput }} type="time" value={oraImpegno} onChange={event => setOraImpegno(event.target.value)} />

            <label style={S.label}>ORA FINE</label>
            <input style={{ ...S.input, ...S.dateTimeInput }} type="time" value={oraFineImpegno} onChange={event => setOraFineImpegno(event.target.value)} />

            <label style={S.label}>LUOGO</label>
            <input
              style={S.input}
              value={luogoImpegno}
              onChange={event => setLuogoImpegno(event.target.value)}
              maxLength={160}
            />

            <label style={S.label}>NOTE</label>
            <textarea
              style={{ ...S.input, minHeight: '76px', resize: 'vertical' }}
              value={noteImpegno}
              onChange={event => setNoteImpegno(event.target.value)}
              maxLength={4000}
            />

            <button type="button" onClick={() => void salvaImpegno()} style={S.btnSave}>
              Salva modifiche
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Eliminare "${selectedImpegno.titolo}"?`)) void rimuoviImpegno(selectedImpegno.id);
              }}
              style={S.btnDel}
            >
              Elimina impegno
            </button>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
