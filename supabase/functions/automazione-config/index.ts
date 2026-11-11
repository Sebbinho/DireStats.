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

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const accessToken = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return jsonResponse({ error: 'Authentication required' }, 401);

  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const anonClient = createClient(supabaseUrl, requiredEnv('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await anonClient.auth.getUser(accessToken);
  if (authError || !authData.user) return jsonResponse({ error: 'Invalid session' }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }
  if (!body || typeof body !== 'object' || (body as { action?: unknown }).action !== 'genera-token') {
    return jsonResponse({ error: 'Invalid action' }, 400);
  }

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = `ds_${Array.from(tokenBytes, byte => byte.toString(16).padStart(2, '0')).join('')}`;
  const adminClient = createClient(supabaseUrl, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await adminClient
    .from('automazione_tokens')
    .upsert({
      user_id: authData.user.id,
      token_hash: await hashToken(token),
      created_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
  if (error) {
    console.error('Unable to create user automation token', error);
    return jsonResponse({ error: 'Unable to create automation token' }, 500);
  }

  return jsonResponse({ token });
});
