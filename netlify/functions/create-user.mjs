import { createClient } from '@supabase/supabase-js';

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) return Response.json({ error: 'User administration is not configured.' }, { status: 500 });
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const publicClient = createClient(url, anon, { auth: { persistSession: false } });
  const { data: authData, error: authError } = await publicClient.auth.getUser(token);
  if (authError || !authData.user) return Response.json({ error: 'Invalid session.' }, { status: 401 });
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: profile } = await admin.from('profiles').select('role,active').eq('id', authData.user.id).single();
  if (!profile || profile.role !== 'admin' || !profile.active) return Response.json({ error: 'Administrator access required.' }, { status: 403 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: 'Invalid request body.' }, { status: 400 }); }
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const role = body.role === 'admin' ? 'admin' : 'staff';
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12) {
    return Response.json({ error: 'Enter a name, valid email and password of at least 12 characters.' }, { status: 400 });
  }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) return Response.json({ error: error.message }, { status: 400 });
  const { error: profileError } = await admin.from('profiles').upsert({ id: data.user.id, full_name: name, role, active: true });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return Response.json({ error: profileError.message }, { status: 500 });
  }
  return Response.json({ id: data.user.id, name, email, role }, { status: 201 });
};
