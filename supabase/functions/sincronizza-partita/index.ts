import { createClient } from 'npm:@supabase/supabase-js@2';

interface SyncPayload {
  chiave: string;
  data: string;
  gara: string;
  categoria: string;
  rimborso: string;
  distanza: string;
  campi: [string, string][];
}

interface EventPayload {
  chiave: string;
  data: string;
  tipo: string;
  titolo: string;
  ora: string;
  oraFine: string;
  luogo: string;
  note: string;
}

const requiredEnv = (key: string): string => {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`Missing environment variable: ${key}`);
  return value;
};

function parseItalianNumber(raw: string): number {
  const value = raw.trim().replace(/[^\d,.-]/g, '');
  const normalized = value.includes(',')
    ? value.replace(/\./g, '').replace(',', '.')
    : value;
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeCategory(raw: string): string {
  const text = raw
    .replace(/\bC\s*\d+\s*(?:MASCHILE|FEMMINILE)\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  if (/\bTORNEO\b|\bLND\b/.test(text)) return text;
  const level = /\bREG(?:IONALE|IONALI)?\b/.test(text)
    ? 'REG'
    : /\bNAZION/.test(text)
      ? 'NAZ'
      : 'PROV';
  if (/JUNIORES/.test(text)) return `U19 ${level}`;
  if (/ALLIEVI/.test(text)) return `ALLIEVI ${level}`;
  if (/GIOVANISSIMI/.test(text)) return `GIOV ${level}`;
  const under = text.match(/(?:U|UNDER)\s*(\d+)/);
  if (under) return `U${under[1]} ${level}`;
  return text;
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function matchId(data: string, home: string, away: string, category: string, salt = ''): number {
  const [day, month, year] = data.split('/');
  if (!day || !month || !year) throw new Error('Invalid match date');
  const dateId = `${year}${month.padStart(2, '0')}${day.padStart(2, '0')}`;
  const text = `${home}${away}${category}${salt}`.toUpperCase();
  let hash = 0;
  for (let index = 0; index < text.length; index++) {
    hash = ((hash << 5) - hash) + text.charCodeAt(index);
    hash |= 0;
  }
  return Number(dateId + String(Math.abs(hash)).slice(0, 6));
}

function isMatchPayload(value: unknown): value is SyncPayload {
  if (!value || typeof value !== 'object') return false;
  const body = value as Partial<SyncPayload>;
  return typeof body.chiave === 'string'
    && body.chiave.startsWith('GARA|')
    && typeof body.data === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(body.data)
    && typeof body.gara === 'string'
    && typeof body.categoria === 'string'
    && typeof body.rimborso === 'string'
    && typeof body.distanza === 'string'
    && Array.isArray(body.campi)
    && body.campi.every((field) =>
      Array.isArray(field)
      && field.length === 2
      && field.every((part) => typeof part === 'string')
    );
}

function isEventPayload(value: unknown): value is EventPayload {
  if (!value || typeof value !== 'object') return false;
  const body = value as Partial<EventPayload>;
  return typeof body.chiave === 'string'
    && body.chiave.startsWith('EVENTO|')
    && typeof body.data === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(body.data)
    && typeof body.tipo === 'string'
    && body.tipo.trim().length > 0
    && typeof body.titolo === 'string'
    && body.titolo.trim().length > 0
    && body.titolo.length <= 120
    && typeof body.ora === 'string'
    && /^\d{2}:\d{2}$/.test(body.ora)
    && typeof body.oraFine === 'string'
    && (body.oraFine === '' || /^\d{2}:\d{2}$/.test(body.oraFine))
    && typeof body.luogo === 'string'
    && body.luogo.length <= 160
    && typeof body.note === 'string'
    && body.note.length <= 4000;
}

function eventType(raw: string): 'riunione' | 'raduno' | 'assemblea' | 'altro' {
  const normalized = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (normalized.includes('riunion')) return 'riunione';
  if (normalized.includes('radun')) return 'raduno';
  if (normalized.includes('assemble')) return 'assemblea';
  return 'altro';
}

function eventId(payload: EventPayload, salt = ''): string {
  const titleType = payload.tipo.trim()
    .replace(/^riunion(?:e|i)\b/i, 'Riunione')
    .replace(/^radun(?:o|i)\b/i, 'Raduno')
    .replace(/^assemble(?:a|e)\b/i, 'Assemblea');
  const idSource = `${payload.data}|${payload.ora}|${payload.oraFine}|${titleType.toLocaleLowerCase('it-IT')}|${salt}`;
  let hash = 0;
  for (let index = 0; index < idSource.length; index++) {
    hash = ((hash << 5) - hash) + idSource.charCodeAt(index);
    hash |= 0;
  }
  return `sinfonia-impegno-${Math.abs(hash)}`;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  const presentedToken = request.headers.get('x-direstats-token');
  if (!presentedToken || presentedToken.length > 200) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createClient(
    requiredEnv('SUPABASE_URL'),
    requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data: tokenRecord, error: tokenError } = await supabase
    .from('automazione_tokens')
    .select('user_id')
    .eq('token_hash', await hashToken(presentedToken))
    .maybeSingle();
  if (tokenError) {
    console.error('Unable to verify automation token', tokenError);
    return Response.json({ error: 'Automation token verification failed' }, { status: 500 });
  }

  let userId = typeof tokenRecord?.user_id === 'string' ? tokenRecord.user_id : undefined;
  if (!userId) {
    const legacyToken = Deno.env.get('DIRESTATS_TOKEN');
    const legacyUserId = Deno.env.get('DIRESTATS_USER_ID');
    if (legacyToken && legacyUserId && presentedToken === legacyToken) userId = legacyUserId;
  }
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (isEventPayload(body)) {
    let id = eventId(body);
    const { data: existingById, error: lookupError } = await supabase
      .from('impegni')
      .select('id')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (lookupError) {
      console.error('Unable to look up event', lookupError);
      return Response.json({ error: 'Database lookup failed' }, { status: 500 });
    }
    let existing = existingById;
    if (!existing) {
      const { data: existingByDetails, error: detailsError } = await supabase
        .from('impegni')
        .select('id')
        .eq('user_id', userId)
        .eq('data', body.data)
        .eq('ora', body.ora)
        .eq('titolo', body.titolo.trim())
        .limit(1)
        .maybeSingle();
      if (detailsError) {
        console.error('Unable to look up event by details', detailsError);
        return Response.json({ error: 'Database lookup failed' }, { status: 500 });
      }
      existing = existingByDetails;
    }
    if (existing) {
      id = existing.id;
    } else {
      const { data: idOwner, error: idError } = await supabase
        .from('impegni')
        .select('user_id')
        .eq('id', id)
        .maybeSingle();
      if (idError) {
        console.error('Unable to verify event ID', idError);
        return Response.json({ error: 'Database lookup failed' }, { status: 500 });
      }
      if (idOwner && idOwner.user_id !== userId) id = eventId(body, userId);
    }

    const row = {
      id,
      tipo: eventType(body.tipo),
      titolo: body.titolo.trim(),
      data: body.data,
      ora: body.ora,
      ora_fine: body.oraFine || null,
      luogo: body.luogo.trim() || null,
      note: body.note.trim() || null,
      user_id: userId,
    };
    const result = existing
      ? await supabase.from('impegni').update(row).eq('id', id).eq('user_id', userId)
      : await supabase.from('impegni').insert(row);
    if (result.error) {
      console.error('Unable to save event', result.error);
      return Response.json({ error: 'Database write failed' }, { status: 500 });
    }
    return Response.json({ success: true, id, updated: Boolean(existing), type: 'event' });
  }

  if (!isMatchPayload(body)) {
    return Response.json({ error: 'Invalid match or event payload' }, { status: 400 });
  }

  const [home, away] = body.gara.split(/\s+-\s+/, 2).map((team) => team.trim());
  if (!home || !away) {
    return Response.json({ error: 'Could not identify both teams in gara' }, { status: 400 });
  }

  const dateMatch = body.data.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return Response.json({ error: 'Invalid match date' }, { status: 400 });
  const italianDate = `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}`;
  const category = normalizeCategory(body.categoria);
  const homeUpper = home.toUpperCase();
  const awayUpper = away.toUpperCase();
  let id = matchId(italianDate, home, away, category);

  const { data: existingById, error: lookupError } = await supabase
    .from('partite')
    .select('id')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (lookupError) {
    console.error('Unable to look up match', lookupError);
    return Response.json({ error: 'Database lookup failed' }, { status: 500 });
  }
  let existing = existingById;
  if (!existing) {
    const { data: existingByDetails, error: detailsError } = await supabase
      .from('partite')
      .select('id')
      .eq('user_id', userId)
      .eq('data', body.data)
      .eq('squadra1', homeUpper)
      .eq('squadra2', awayUpper)
      .eq('categoria', category)
      .limit(1)
      .maybeSingle();
    if (detailsError) {
      console.error('Unable to look up match by details', detailsError);
      return Response.json({ error: 'Database lookup failed' }, { status: 500 });
    }
    existing = existingByDetails;
  }
  if (existing) {
    id = existing.id;
  } else {
    const { data: idOwner, error: idError } = await supabase
      .from('partite')
      .select('user_id')
      .eq('id', id)
      .maybeSingle();
    if (idError) {
      console.error('Unable to verify match ID', idError);
      return Response.json({ error: 'Database lookup failed' }, { status: 500 });
    }
    if (idOwner && idOwner.user_id !== userId) {
      id = matchId(italianDate, home, away, category, userId);
    }
  }

  const row = {
    id,
    categoria: category,
    squadra1: homeUpper,
    squadra2: awayUpper,
    data: body.data,
    importo: parseItalianNumber(body.rimborso),
    km: parseItalianNumber(body.distanza),
    user_id: userId,
    updated_at: new Date().toISOString(),
  };

  const result = existing
    ? await supabase.from('partite').update(row).eq('id', id).eq('user_id', userId)
    : await supabase.from('partite').insert({
      ...row,
      percepito: false,
      voto: 0,
    });
  if (result.error) {
    console.error('Unable to save match', result.error);
    return Response.json({ error: 'Database write failed' }, { status: 500 });
  }

  return Response.json({ success: true, id, updated: Boolean(existing) });
});
