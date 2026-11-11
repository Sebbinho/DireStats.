import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const requiredEnv = (key: string): string => {
  const value = Deno.env.get(key);
  if (!value) throw new Error(`Missing environment variable: ${key}`);
  return value;
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const authorization = request.headers.get('Authorization');
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return jsonResponse({ error: 'Authentication required' }, 401);

  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const anonKey = requiredEnv('SUPABASE_ANON_KEY');
  const adminUserId = requiredEnv('DIRESTATS_ADMIN_USER_ID');
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);
  if (authError || !authData.user) return jsonResponse({ error: 'Invalid session' }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }
  if (!body || typeof body !== 'object') return jsonResponse({ error: 'Invalid request' }, 400);

  const action = (body as { action?: unknown }).action;
  const isAdmin = authData.user.id === adminUserId;
  if (action === 'check-admin') return jsonResponse({ isAdmin });
  if (!isAdmin) return jsonResponse({ error: 'Forbidden' }, 403);

  const adminClient = createClient(supabaseUrl, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (action === 'list-users') {
    const users: {
      id: string;
      email: string;
      username: string;
      createdAt: string;
      lastSignInAt: string | null;
    }[] = [];
    for (let page = 1; page <= 100; page++) {
      const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) {
        console.error('Admin user listing failed', error);
        return jsonResponse({ error: 'Unable to load users' }, 500);
      }
      users.push(...data.users.map((user) => ({
        id: user.id,
        email: user.email ?? '',
        username: typeof user.user_metadata?.username === 'string'
          ? user.user_metadata.username
          : typeof user.user_metadata?.name === 'string'
            ? user.user_metadata.name
            : '',
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
      })));
      if (data.users.length < 1000) break;
      if (page === 100) return jsonResponse({ error: 'Too many users to load in one request' }, 413);
    }
    console.info('Administrator listed accounts', { adminUserId, count: users.length });
    return jsonResponse({ users });
  }

  const userId = (body as { userId?: unknown }).userId;
  if (!isUuid(userId)) return jsonResponse({ error: 'Invalid user ID' }, 400);
  if (userId === adminUserId && action === 'delete-user') {
    return jsonResponse({ error: 'The administrator account cannot be deleted here' }, 400);
  }

  if (action === 'user-data') {
    const [matchesResult, eventsResult, profileResult, goalsResult] = await Promise.all([
      adminClient.from('partite').select('*').eq('user_id', userId).order('data', { ascending: false }).limit(1000),
      adminClient.from('impegni').select('*').eq('user_id', userId).order('data', { ascending: false }).limit(1000),
      adminClient.from('profiles').select('*').eq('id', userId).maybeSingle(),
      adminClient.from('obiettivi_focus').select('*').eq('user_id', userId).maybeSingle(),
    ]);
    const isMissingOptionalTable = (error: { code?: string } | null) =>
      error !== null && ['42P01', 'PGRST205'].includes(error.code ?? '');
    const optionalFailure = [profileResult.error, goalsResult.error]
      .find((error) => error && !isMissingOptionalTable(error));
    if (matchesResult.error || eventsResult.error || optionalFailure) {
      console.error('Admin user data lookup failed', matchesResult.error ?? eventsResult.error ?? optionalFailure);
      return jsonResponse({ error: 'Unable to load this user’s data. Verify that database migrations are installed.' }, 500);
    }
    console.info('Administrator viewed account data', { adminUserId, targetUserId: userId });
    return jsonResponse({
      matches: matchesResult.data ?? [],
      events: eventsResult.data ?? [],
      profile: profileResult.error ? null : profileResult.data,
      goals: goalsResult.error ? null : goalsResult.data,
      truncated: (matchesResult.data?.length ?? 0) === 1000 || (eventsResult.data?.length ?? 0) === 1000,
    });
  }

  if (action === 'delete-user') {
    const confirmation = (body as { confirmation?: unknown }).confirmation;
    if (typeof confirmation !== 'string') {
      return jsonResponse({ error: 'Type the account email to confirm deletion' }, 400);
    }
    const { data: userData, error: lookupError } = await adminClient.auth.admin.getUserById(userId);
    if (lookupError || !userData.user) return jsonResponse({ error: 'User not found' }, 404);
    if (!userData.user.email || confirmation !== userData.user.email) {
      return jsonResponse({ error: 'Confirmation does not match the account email' }, 400);
    }
    const { error } = await adminClient.auth.admin.deleteUser(userId);
    if (error) {
      console.error('Admin account deletion failed', error);
      return jsonResponse({ error: 'Account deletion failed. Related database records may need cleanup.' }, 500);
    }
    const [matchesCleanup, eventsCleanup] = await Promise.all([
      adminClient.from('partite').delete().eq('user_id', userId),
      adminClient.from('impegni').delete().eq('user_id', userId),
    ]);
    if (matchesCleanup.error || eventsCleanup.error) {
      console.error('Account removed but user data cleanup failed', {
        adminUserId,
        targetUserId: userId,
        matchesError: matchesCleanup.error,
        eventsError: eventsCleanup.error,
      });
      return jsonResponse({ error: 'Account removed, but some associated records could not be cleaned up.' }, 500);
    }
    console.info('Administrator deleted account', { adminUserId, targetUserId: userId });
    return jsonResponse({ success: true });
  }

  return jsonResponse({ error: 'Unknown action' }, 400);
});
