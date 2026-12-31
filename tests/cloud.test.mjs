import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import '../www/hevy.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/hevy-routines.js';
import '../www/workout.js';
import '../www/series.js';
import '../www/routines.js';
import '../www/cloud.js';
import '../www/photo-crop.js';
import '../www/profile.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() { return data.size; },
    key(index) { return [...data.keys()][index] ?? null; },
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

// Servidor Supabase simulado en memoria (GoTrue Auth + PKCE + PostgREST + Edge Function delete-account).
function createMockSupabase() {
  let clock = Date.parse('2026-12-30T10:00:00.000Z');
  const tick = () => {
    clock += 1000;
    return new Date(clock).toISOString();
  };

  const users = new Map(); // id -> { id, email, password, provider, user_metadata }
  const tokens = new Map(); // accessToken -> userId
  const refreshTokens = new Map(); // refreshToken -> userId
  const pkceCodes = new Map(); // code -> { userId, challenge, provider }
  const tables = {
    profiles: new Map(), // user_id -> row
    routines: new Map(), // id -> row
    series_history: new Map(), // id -> row
    workout_logs: new Map(), // id -> row
  };
  const calls = [];

  function issueSession(user) {
    const accessToken = 'tok-' + crypto.randomUUID();
    const refreshToken = 'ref-' + crypto.randomUUID();
    tokens.set(accessToken, user.id);
    refreshTokens.set(refreshToken, user.id);
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: 3600,
      user: {
        id: user.id,
        email: user.email,
        app_metadata: { provider: user.provider },
        user_metadata: user.user_metadata,
      },
    };
  }

  function jsonResponse(status, data, serverIso = new Date(clock).toISOString()) {
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get(name) {
          return name.toLowerCase() === 'date' ? new Date(serverIso).toUTCString() : null;
        },
      },
      async text() { return data == null ? '' : JSON.stringify(data); },
    };
  }

  function authUser(headers) {
    const auth = headers?.Authorization || headers?.authorization || '';
    const token = auth.replace(/^Bearer\s+/i, '');
    const uid = tokens.get(token);
    return uid ? users.get(uid) : null;
  }

  function seedUser({ id = crypto.randomUUID(), email = 'user@forma.app', password = 'secret123', provider = 'email', displayName = '' } = {}) {
    const user = { id, email, password, provider, user_metadata: displayName ? { display_name: displayName } : {} };
    users.set(id, user);
    tables.profiles.set(id, { user_id: id, display_name: displayName || null, active_routine_id: null, updated_at: tick() });
    return user;
  }

  function registerOAuthCode(code, user, challenge) {
    pkceCodes.set(code, { userId: user.id, challenge, provider: user.provider });
  }

  function makeFakeIdToken({ sub, email, name = '', nonce = '', aud = '' }) {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub, email, name, nonce, aud })).toString('base64url');
    return `${header}.${payload}.fake-signature`;
  }

  async function fetchImpl(rawUrl, options = {}) {
    const url = new URL(rawUrl);
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ method, path: url.pathname + url.search, body });

    // --- GoTrue Auth ---
    if (url.pathname === '/auth/v1/signup' && method === 'POST') {
      const existing = [...users.values()].find(u => u.email === body.email);
      if (existing) return jsonResponse(400, { msg: 'User already registered' });
      const user = seedUser({ email: body.email, password: body.password, provider: 'email', displayName: body.data?.display_name || '' });
      return jsonResponse(200, issueSession(user));
    }
    if (url.pathname === '/auth/v1/token' && method === 'POST') {
      const grant = url.searchParams.get('grant_type');
      if (grant === 'password') {
        const user = [...users.values()].find(u => u.email === body.email && u.password === body.password);
        if (!user) return jsonResponse(400, { error_description: 'Invalid login credentials' });
        return jsonResponse(200, issueSession(user));
      }
      if (grant === 'refresh_token') {
        const uid = refreshTokens.get(body.refresh_token);
        const user = uid && users.get(uid);
        if (!user) return jsonResponse(401, { error_description: 'Invalid refresh token' });
        return jsonResponse(200, issueSession(user));
      }
      if (grant === 'pkce') {
        const entry = pkceCodes.get(body.auth_code);
        if (!entry) return jsonResponse(400, { error_description: 'Invalid auth code' });
        const digest = crypto.createHash('sha256').update(body.code_verifier).digest('base64url');
        if (digest !== entry.challenge) return jsonResponse(400, { error_description: 'Invalid code verifier' });
        pkceCodes.delete(body.auth_code);
        return jsonResponse(200, issueSession(users.get(entry.userId)));
      }
      if (grant === 'id_token') {
        const parts = String(body.id_token || '').split('.');
        if (parts.length !== 3) return jsonResponse(400, { error_description: 'Invalid id_token' });
        let claims;
        try {
          claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        } catch {
          return jsonResponse(400, { error_description: 'Invalid id_token payload' });
        }
        if (claims.nonce || body.nonce) {
          const expectedDigest = body.nonce
            ? crypto.createHash('sha256').update(String(body.nonce)).digest('hex')
            : '';
          if (!body.nonce || !claims.nonce || expectedDigest !== claims.nonce) {
            return jsonResponse(400, { msg: 'Passed nonce and nonce in id_token mismatch' });
          }
        }
        let user = [...users.values()].find(u => u.email === claims.email);
        if (!user) {
          user = seedUser({
            email: claims.email || 'native@gmail.com',
            provider: body.provider || 'google',
            displayName: claims.name || '',
          });
        }
        return jsonResponse(200, issueSession(user));
      }
    }
    if (url.pathname === '/auth/v1/logout' && method === 'POST') {
      return jsonResponse(204, null);
    }

    // --- Edge Function delete-account ---
    if (url.pathname === '/functions/v1/delete-account' && method === 'POST') {
      const user = authUser(options.headers);
      if (!user) return jsonResponse(401, { error: 'Unauthorized' });
      users.delete(user.id);
      tables.profiles.delete(user.id);
      for (const tbl of ['routines', 'series_history', 'workout_logs']) {
        for (const [key, row] of tables[tbl]) {
          if (row.user_id === user.id) tables[tbl].delete(key);
        }
      }
      return jsonResponse(200, { ok: true, deletedUserId: user.id });
    }

    // --- PostgREST tables (RLS por auth.uid() = user_id) ---
    const restMatch = url.pathname.match(/^\/rest\/v1\/(profiles|routines|series_history|workout_logs)$/);
    if (restMatch) {
      const tableName = restMatch[1];
      const user = authUser(options.headers);
      if (!user) return jsonResponse(401, { message: 'JWT required' });
      const table = tables[tableName];

      if (method === 'POST') {
        const rows = Array.isArray(body) ? body : [body];
        const saved = [];
        for (const row of rows) {
          if (row.user_id !== user.id) return jsonResponse(403, { message: 'RLS violation' });
          const serverNow = tick();
          const key = tableName === 'profiles' ? row.user_id : row.id;
          if (table.has(key) && options.headers.Prefer?.includes('resolution=ignore-duplicates')) continue;
          const stored = { ...table.get(key), ...row, updated_at: serverNow };
          table.set(key, stored);
          saved.push(stored);
        }
        return jsonResponse(201, saved, new Date(clock).toISOString());
      }

      if (method === 'GET') {
        const updatedFilter = url.searchParams.get('updated_at');
        const gtMs = updatedFilter?.startsWith('gt.') ? Date.parse(updatedFilter.slice(3)) : -Infinity;
        const rows = [...table.values()]
          .filter(row => row.user_id === user.id && Date.parse(row.updated_at) > gtMs)
          .sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at));
        return jsonResponse(200, rows, new Date(clock).toISOString());
      }
    }

    return jsonResponse(404, { error: 'Not found: ' + url.pathname });
  }

  return { fetchImpl, tables, users, calls, tick, seedUser, registerOAuthCode, makeFakeIdToken };
}

function automaticClient(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = createMockSupabase();
  const storage = memoryStorage();
  const routines = FormaRoutines.createStore(storage, FormaExercises);
  const client = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage,
    routinesStore: routines,
    fetchImpl: (...args) => server.fetchImpl(...args),
    ...options,
  });
  const detach = client.attachLifecycle();
  t.after(detach);
  async function advance(ms) {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  }
  return { client, routines, server, storage, advance, detach };
}

function mountProfileScreen(t, client) {
  const html = readFileSync(new URL('../www/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /syncNowBtn|>Sincronizar<\/span>/);
  const elements = new Map(Array.from(html.matchAll(/\bid="([^"]+)"/g), ([, id]) => [id, {
    dataset: {}, setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; },
    focus() {}, scrollIntoView() {}, reset() {}, querySelector() { return {}; },
    showModal() { this.open = true; }, close() { this.open = false; this.onclose?.(); },
  }]));
  globalThis.document = Object.assign(new EventTarget(), { getElementById: id => elements.get(id) });
  t.after(() => { delete globalThis.document; });
  FormaProfile.mount({ cloud: client });
  return elements;
}

const avatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

test('el editor conserva el borrador durante la sincronización y permite guardar, cancelar y quitar la foto', async t => {
  const { client, server, advance } = automaticClient(t);
  const elements = mountProfileScreen(t, client);
  const el = id => elements.get(id);
  const submit = () => el('profileForm').onsubmit({ preventDefault() {} });
  const user = server.seedUser({ displayName: 'Ana' });
  await client.signInWithEmail(user);
  el('editProfileBtn').onclick();
  el('displayNameInput').value = '  ana.fit ';
  el('profileFullName').value = 'Ana García';
  el('profileSex').value = 'female';
  el('profileHeight').value = '170';
  el('profileWeight').value = '70,33';
  submit();
  assert.equal(el('profileEditor').open, true);
  assert.equal(el('profileWeight')['aria-invalid'], 'true');
  assert.equal(client.getPendingCount(), 0);
  el('profileWeight').value = '70,3';
  const crop = t.mock.method(FormaPhotoCrop, 'edit', async (file, { owner, size, round }) => {
    assert.equal(owner, el('profileEditor'));
    assert.equal(size, 320);
    assert.equal(round, true);
    return avatar;
  });
  el('profilePhotoGallery').files = [{ type: 'image/jpeg', size: 2048 }];
  await el('profilePhotoGallery').onchange();
  assert.equal(el('profilePreview').src, avatar);
  await advance(300000);
  assert.equal(el('displayNameInput').value, '  ana.fit ');
  assert.equal(el('accountTitle').textContent, 'Ana');
  submit();
  assert.equal(el('profileEditor').open, false);
  assert.equal(el('accountTitle').textContent, 'ana.fit');
  assert.equal(el('accountFullName').textContent, 'Ana García');
  assert.equal(el('accountSex').textContent, 'Mujer');
  assert.equal(el('accountHeight').textContent, '170 cm');
  assert.equal(el('accountWeight').textContent, '70,3 kg');
  assert.equal(el('accountAvatar').src, avatar);
  el('viewProfilePhoto').onclick();
  assert.equal(el('profilePhotoDialog').open, true);
  assert.equal(el('profilePhotoFull').src, avatar);
  el('closeProfilePhoto').onclick();
  assert.equal(el('profilePhotoDialog').open, false);
  assert.equal(el('profilePhotoFull').src, undefined);
  await advance(500);
  assert.equal(server.tables.profiles.get(user.id).avatar_data_url, avatar);
  el('editProfileBtn').onclick();
  crop.mock.mockImplementationOnce(async () => null);
  await el('profilePhotoGallery').onchange();
  assert.equal(el('profilePreview').src, avatar);
  el('removeProfilePhoto').onclick();
  el('profileHeight').value = '180';
  el('cancelProfileEditor').onclick();
  assert.equal(client.getPendingCount(), 0);
  el('editProfileBtn').onclick();
  assert.equal(el('profilePreview').src, avatar);
  assert.equal(el('profileHeight').value, '170');
  el('removeProfilePhoto').onclick();
  el('profileWeight').value = '';
  submit();
  await advance(500);
  assert.equal(server.tables.profiles.get(user.id).avatar_data_url, null);
  assert.equal(server.tables.profiles.get(user.id).weight_kg, null);
  assert.equal(el('accountInitials').hidden, false);
  assert.equal(el('viewProfilePhoto').disabled, true);
});

test('el perfil sobrevive al reinicio sin conexión y fusiona cambios independientes de dos móviles', async () => {
  const server = createMockSupabase();
  const user = server.seedUser({ displayName: 'Usuario anterior' });
  const a = memoryStorage();
  const b = memoryStorage();
  const config = { url: 'https://demo.supabase.co', anonKey: 'anon-key' };
  let online = true;
  const device = storage => FormaCloud.createClient({ storage, config, fetchImpl: server.fetchImpl, isOnline: () => online });
  const first = device(a);
  await first.signInWithEmail(user);
  const data = { displayName: 'luna', fullName: 'Luna López', avatar, heightCm: 172.5, weightKg: 61, sex: 'female' };
  assert.equal(first.updateProfile(data).ok, true);
  await first.sync();
  const other = device(b);
  await other.signInWithEmail(user);
  for (const [field, value] of Object.entries(data)) assert.equal(other.getState().sync.profile[field], value);
  online = false;
  other.updateProfile({ weightKg: '62,5' });
  const restarted = device(b);
  assert.equal(restarted.getState().sync.profile.weightKg, 62.5);
  assert.equal(restarted.getPendingCount(), 1);
  online = true;
  first.updateProfile({ fullName: 'Luna Pérez', avatar: null });
  await first.sync();
  await restarted.sync();
  const lastPost = server.calls.filter(c => c.method === 'POST' && c.path.includes('profiles')).at(-1);
  assert.deepEqual(lastPost.body, [{ user_id: user.id, weight_kg: 62.5 }]);
  assert.equal(restarted.getState().sync.profile.fullName, 'Luna Pérez');
  assert.equal(restarted.getState().sync.profile.avatar, null);
  await first.sync();
  assert.equal(first.getState().sync.profile.weightKg, 62.5);
  await restarted.signOut();
  assert.equal(b.getItem(FormaCloud.syncKey), null);
  const secondUser = server.seedUser({ email: 'otro@forma.app' });
  await restarted.signInWithEmail(secondUser);
  assert.equal(restarted.getState().sync.profile.fullName, '');
  assert.equal(restarted.getState().sync.profile.weightKg, null);
});

test('rechaza valores de perfil inválidos y avisa si falla el almacenamiento local', async t => {
  const { client, server, storage } = automaticClient(t);
  assert.equal(client.updateProfile({ displayName: 'Sin cuenta' }).ok, false);
  await client.signInWithEmail(server.seedUser());
  const before = client.getState().sync;
  for (const [field, value] of [
    ['displayName', '   '], ['fullName', 'x'.repeat(121)], ['heightCm', '180 cm'], ['heightCm', '301'],
    ['weightKg', '-1'], ['weightKg', '1e2'], ['weightKg', '0'], ['sex', 'invalid'],
    ['avatar', 'https://example.org/avatar.jpg'], ['avatar', 'data:image/svg+xml;base64,AAAA'],
    ['avatar', avatar + 'A'.repeat(160000)],
  ]) {
    const result = client.updateProfile({ [field]: value });
    assert.equal(result.ok, false);
    assert.equal(result.field, field);
  }
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  const failed = client.updateProfile({ displayName: 'Prueba', avatar });
  assert.equal(failed.ok, false);
  assert.deepEqual(client.getState().sync, before);
});

test('una migración de perfil pendiente no bloquea la subida de rutinas y se reintenta automáticamente', async t => {
  const { client, server, routines, advance } = automaticClient(t);
  const user = server.seedUser();
  await client.signInWithEmail(user);
  const fetchImpl = server.fetchImpl;
  server.fetchImpl = (url, opts) => url.includes('profiles') && opts.method === 'POST'
    ? Response.json({ code: 'PGRST204', message: 'missing height_cm' }, { status: 400 })
    : fetchImpl(url, opts);
  client.updateProfile({ heightCm: '175,4' });
  routines.save({ name: 'Fuerza', items: [{ exercise: 'bench', sets: 3, kg: 55 }] });
  await advance(500);
  assert.equal(server.tables.routines.size, 1);
  assert.match(client.getState().error, /003/);
  assert.equal(client.getPendingCount(), 1);
  server.fetchImpl = fetchImpl;
  await advance(60000);
  assert.equal(server.tables.profiles.get(user.id).height_cm, 175.4);
  assert.equal(client.getPendingCount(), 0);
  assert.equal(client.getState().status, 'synced');
});

test('Google inicia sesión aunque profiles devuelva 42501 y la sincronización se recupera sola', async t => {
  const { client, routines, server, advance } = automaticClient(t);
  const elements = mountProfileScreen(t, client);
  const user = server.seedUser({ provider: 'google', displayName: 'Google' });
  server.tables.profiles.get(user.id).display_name = 'Alias de la cuenta';
  routines.save({ name: 'Empuje', items: [{ exercise: 'bench', sets: 3, kg: 60 }] });
  const fetchImpl = server.fetchImpl;
  let forbidden = 0;
  server.fetchImpl = (url, opts) => {
    if (!url.includes('/rest/v1/profiles')) return fetchImpl(url, opts);
    assert.equal(opts.headers.Authorization, 'Bearer ' + client.getSession().accessToken);
    forbidden++;
    return Response.json({ code: '42501', message: 'permission denied for table profiles' }, { status: 403 });
  };
  const result = await client.signInWithIdToken({ idToken: server.makeFakeIdToken({ sub: user.id, email: user.email }) });
  assert.equal(result.ok, true);
  assert.equal(client.getState().status, 'error');
  assert.equal(client.getPendingCount(), 2);
  assert.match(elements.get('syncErrorText').textContent, /permisos.*profiles/);
  assert.match(elements.get('syncStatusLabel').textContent, /automáticamente/);
  assert.equal(client.getState().sync.lastSyncAt, null);
  await advance(59999);
  assert.equal(forbidden, 1);
  server.fetchImpl = fetchImpl;
  await advance(1);
  assert.equal(server.tables.routines.size, 1);
  assert.equal(client.getPendingCount(), 0);
  assert.equal(client.getState().sync.profile.displayName, 'Alias de la cuenta');
  assert.equal(elements.get('syncStatusLabel').textContent, 'Sincronizado');
  assert.equal(elements.get('syncErrorText').hidden, true);
});

test('agrupa ediciones sin conexión, reanuda una sola vez y comprueba cambios de otros dispositivos', async t => {
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { hidden: false, getElementById() {} });
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  let online = true;
  const { client, routines, server, advance, detach } = automaticClient(t, { isOnline: () => online });
  const user = server.seedUser();
  await client.signInWithEmail(user);
  const before = server.calls.length;
  online = false;
  window.dispatchEvent(new Event('offline'));
  client.updateDisplayName('Nuevo nombre');
  const routine = routines.save({ name: 'Torso', items: [{ exercise: 'bench', sets: 1, kg: 60 }] }).routine;
  const session = FormaWorkout.start(routine, routines, 1000);
  session.items[0].rows[0].reps = '8';
  FormaWorkout.toggleSet(session, session.items[0], session.items[0].rows[0], 2000);
  routines.persistSession(session);
  assert.equal(routines.finishSession(session, 60000).ok, true);
  await advance(300000);
  assert.equal(client.getPendingCount(), 3);
  assert.equal(server.calls.length, before);
  assert.equal(client.getState().status, 'offline');
  online = true;
  window.dispatchEvent(new Event('online'));
  document.dispatchEvent(new Event('visibilitychange'));
  client.scheduleSync(150, 'resume');
  await advance(150);
  assert.equal(client.getPendingCount(), 0);
  assert.equal(server.tables.profiles.get(user.id).display_name, 'Nuevo nombre');
  assert.equal(server.tables.workout_logs.size, 1);
  assert.equal(server.calls.slice(before).filter(c => c.method === 'GET').length, 4);
  const remote = server.tables.routines.get(routine.id);
  remote.name = 'Torso remoto';
  remote.updated_at = server.tick();
  await advance(300000);
  assert.equal(routines.get(routine.id).name, 'Torso remoto');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  const hiddenAt = server.calls.length;
  await advance(300000);
  assert.equal(server.calls.length, hiddenAt);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await advance(150);
  assert.equal(server.calls.length, hiddenAt + 4);
  detach();
  window.dispatchEvent(new Event('online'));
  await advance(300000);
  assert.equal(server.calls.length, hiddenAt + 4);
});

test('reintenta errores transitorios con espera creciente y conserva ediciones durante una subida', async t => {
  const { client, server, advance } = automaticClient(t);
  const user = server.seedUser();
  await client.signInWithEmail(user);
  const fetchImpl = server.fetchImpl;
  let attempts = 0;
  let release;
  server.fetchImpl = async (url, opts) => {
    if (url.includes('/rest/v1/profiles') && opts.method === 'POST') {
      attempts++;
      if (attempts <= 2) throw new Error('Failed to fetch');
      if (attempts === 3) await new Promise(resolve => { release = resolve; });
    }
    return fetchImpl(url, opts);
  };
  client.updateDisplayName('Uno');
  client.updateDisplayName('Dos');
  await advance(499);
  assert.equal(attempts, 0);
  await advance(1);
  assert.equal(client.getState().status, 'error');
  await advance(2000);
  await advance(3999);
  assert.equal(attempts, 2);
  await advance(1);
  assert.equal(client.getState().status, 'syncing');
  client.updateDisplayName('Tres');
  release();
  await advance(0);
  assert.equal(client.getPendingCount(), 1);
  await advance(500);
  assert.equal(attempts, 4);
  assert.equal(client.getPendingCount(), 0);
  assert.equal(server.tables.profiles.get(user.id).display_name, 'Tres');
  assert.equal(client.getState().status, 'synced');
  await client.signOut();
  const end = server.calls.length;
  await advance(300000);
  assert.equal(server.calls.length, end);
});

test('una consulta bloqueada caduca y el cierre de sesión cancela cualquier lectura pendiente', async t => {
  const { client, server, advance } = automaticClient(t);
  const user = server.seedUser();
  await client.signInWithEmail(user);
  const fetchImpl = server.fetchImpl;
  let blockedSignal;
  function blockProfile(url, opts) {
    if (!url.includes('/rest/v1/profiles')) return fetchImpl(url, opts);
    blockedSignal = opts.signal;
    return new Promise((resolve, reject) => {
      opts.signal.addEventListener('abort', () => reject(opts.signal.reason), { once: true });
    });
  }
  server.fetchImpl = blockProfile;
  await advance(300000);
  assert.equal(client.getState().status, 'syncing');
  await advance(30000);
  assert.equal(blockedSignal.aborted, true);
  assert.equal(client.getState().status, 'error');
  assert.equal(client.getPendingCount(), 0);
  server.fetchImpl = fetchImpl;
  await advance(2000);
  assert.equal(client.getState().status, 'synced');
  server.fetchImpl = blockProfile;
  await advance(300000);
  assert.equal(blockedSignal.aborted, false);
  await client.signOut();
  assert.equal(blockedSignal.aborted, true);
  await advance(300000);
  assert.equal(client.getState().status, 'idle');
  assert.equal(client.getSession(), null);
  assert.equal(client.getState().sync.lastSyncAt, null);
});

test('modo invitado sin configurar Supabase funciona en local y avisa limpiamente al intentar acceder', async () => {
  const storage = memoryStorage();
  const routines = FormaRoutines.createStore(storage, FormaExercises);
  const client = FormaCloud.createClient({
    config: { url: '', anonKey: '' },
    storage,
    routinesStore: routines,
    seriesApi: FormaSeries,
  });

  assert.equal(client.isConfigured(), false);
  assert.equal(client.getSession(), null);
  assert.equal(routines.save({ name: 'Empuje local', items: [{ exercise: 'bench', sets: 3, kg: 60 }] }).ok, true);
  assert.equal(client.getState().localCounts.routines, 1);

  const loginAttempt = await client.signInWithEmail({ email: 'a@b.com', password: 'secret' });
  assert.equal(loginAttempt.ok, false);
  assert.match(loginAttempt.error, /supabase-config\.js/);

  const oauthAttempt = await client.startOAuth('google');
  assert.equal(oauthAttempt.ok, false);
  assert.match(oauthAttempt.error, /supabase-config\.js/);
});

test('invitado → cuenta migra IDs heredados a UUID, fusiona nube + local sin vídeos y conserva deduplicación Hevy', async () => {
  const server = createMockSupabase();
  const storage = memoryStorage({
    // Rutina heredada con ID rt-* y rutina importada de Hevy
    [FormaRoutines.storageKey]: JSON.stringify([
      { id: 'rt-legacy-1', name: 'Torso invitado', items: [{ exercise: 'bench', goal: 0, sets: 3, kg: 70 }], createdAt: 1000, updatedAt: 1000 },
    ]),
    // Historial de cámara heredado sin UUID
    'forma.series.v1.bench.0.0': JSON.stringify([
      { at: 1700000000000, kg: 70, bodyKg: 0, count: 8, matches: 8, rir: 2, rm: 93.3, held: 0, best: 0, duration: 22, tempo: 2.7, pause: 0, concentric: {}, eccentric: {}, repetitions: [] },
    ]),
  });

  const routines = FormaRoutines.createStore(storage, FormaExercises);
  assert.equal(routines.importHevy([{ id: 'hevy1', title: 'Hevy Push', exercises: [{ title: 'EMOM Fondos', exercise_template_id: 'custom', sets: [{ reps: 8 }] }] }]).ok, true);

  // Guarda un entrenamiento con una referencia de vídeo local que NO debe subir a Supabase.
  const hevyRoutine = routines.get('hevy-hevy1');
  const workoutRes = routines.finishSession;
  assert.ok(typeof workoutRes === 'function');
  const session = {
    id: crypto.randomUUID(),
    routineId: hevyRoutine.id,
    name: hevyRoutine.name,
    startedAt: 1700000001000,
    pausedAt: null,
    pausedMs: 0,
    rest: null,
    occurrences: { dip: 1 },
    items: [{
      ...hevyRoutine.items[0],
      slot: 'dip#0',
      rows: [{ id: crypto.randomUUID(), done: true, kg: '10', reps: '8', rir: '1', order: 1, analysis: { score: 100, video: 'local-clip-id-123' } }],
    }],
  };
  routines.persistSession(session);
  assert.equal(routines.finishSession(session, 1700000060000).ok, true);

  // Usuario que ya tenía una rutina y una serie previa en la nube.
  const existingUser = server.seedUser({ email: 'adrian@forma.app', password: 'password123', displayName: 'Adrián' });
  const remoteRoutineId = crypto.randomUUID();
  const remoteSeriesId = crypto.randomUUID();
  server.tables.routines.set(remoteRoutineId, {
    id: remoteRoutineId,
    user_id: existingUser.id,
    name: 'Pierna en la nube',
    items: [{ exercise: 'squat', goal: 0, sets: 4, kg: 100, bodyKg: 0, ratio: 0, notes: '', restSeconds: 90 }],
    created_at: '2026-12-29T09:00:00.000Z',
    updated_at: server.tick(),
    deleted_at: null,
  });
  server.tables.series_history.set(remoteSeriesId, {
    id: remoteSeriesId,
    user_id: existingUser.id,
    exercise_id: 'bench',
    goal: 0,
    pulley_ratio: 0,
    performed_at: '2026-12-29T09:30:00.000Z',
    kg: 80,
    body_kg: 0,
    reps_count: 6,
    matches_count: 6,
    rir: 1,
    estimated_1rm: 98.7,
    held_seconds: 0,
    best_hold_seconds: 0,
    metrics: { duration: 18, tempo: 3, pause: 0, concentric: {}, eccentric: {}, repetitions: [] },
    updated_at: server.tick(),
    deleted_at: null,
  });

  const client = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-demo-key' },
    storage,
    fetchImpl: server.fetchImpl,
    routinesStore: routines,
    seriesApi: FormaSeries,
  });

  const login = await client.signInWithEmail({ email: 'adrian@forma.app', password: 'password123' });
  assert.equal(login.ok, true);
  assert.equal(client.getState().status, 'synced');
  assert.equal(client.getPendingCount(), 0);

  // Todas las rutinas locales tienen UUID válido y están fusionadas (2 locales + 1 remota = 3).
  const mergedRoutines = routines.list();
  assert.equal(mergedRoutines.length, 3);
  assert.ok(mergedRoutines.every(r => FormaRoutines.isUuid(r.id)));
  assert.equal(server.tables.routines.size, 3);

  // Reimportar la misma rutina de Hevy NO crea duplicado pese a la migración a UUID.
  const reimport = routines.importHevy([{ id: 'hevy1', title: 'Hevy Push', exercises: [{ title: 'EMOM Fondos', exercise_template_id: 'custom', sets: [{ reps: 8 }] }] }]);
  assert.deepEqual(reimport, { ok: true, added: 0, existing: 1 });

  // El historial de series se fusionó sin duplicados (1 local + 1 remota = 2).
  assert.equal(FormaSeries.countLocal(storage), 2);
  assert.equal(server.tables.series_history.size, 2);

  // El entrenamiento subió a workout_logs SIN la referencia de vídeo local, pero en local se conserva.
  assert.equal(server.tables.workout_logs.size, 1);
  const uploadedWorkout = [...server.tables.workout_logs.values()][0];
  assert.equal(uploadedWorkout.payload.setsBySlot['dip#0'][0].analysis.video, undefined);
  const localWorkout = routines.getHistory()[0];
  assert.equal(localWorkout.items[0].sets[0].analysis.video, 'local-clip-id-123');
});

test('OAuth PKCE S256 (Google nativo y Apple web) construye URL correcta e intercambia el código', async () => {
  const server = createMockSupabase();
  const googleUser = server.seedUser({ email: 'oauth@gmail.com', provider: 'google', displayName: 'Google Athlete' });
  const storage = memoryStorage();
  const routines = FormaRoutines.createStore(storage, FormaExercises);
  let openedUrl = '';
  let browserClosed = false;

  const nativeClient = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key', redirectUrl: 'app.normagym.coach://auth-callback' },
    storage,
    fetchImpl: server.fetchImpl,
    routinesStore: routines,
    seriesApi: FormaSeries,
    isNative: () => true,
    openExternalUrl: async url => { openedUrl = url; },
    closeExternalUrl: async () => { browserClosed = true; },
  });

  const startRes = await nativeClient.startOAuth('google');
  assert.equal(startRes.ok, true);
  assert.equal(openedUrl, startRes.url);
  const authUrl = new URL(openedUrl);
  assert.equal(authUrl.pathname, '/auth/v1/authorize');
  assert.equal(authUrl.searchParams.get('provider'), 'google');
  assert.equal(authUrl.searchParams.get('redirect_to'), 'app.normagym.coach://auth-callback');
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  const challenge = authUrl.searchParams.get('code_challenge');
  assert.ok(challenge && challenge.length >= 40);

  // Simula el retorno por deep link desde el navegador del sistema.
  server.registerOAuthCode('code-google-999', googleUser, challenge);
  const cb = await nativeClient.handleAuthCallback('app.normagym.coach://auth-callback?code=code-google-999');
  assert.equal(cb.ok, true);
  assert.equal(cb.handled, true);
  assert.equal(browserClosed, true);
  assert.equal(nativeClient.getSession().user.provider, 'google');
  assert.equal(nativeClient.getSession().user.email, 'oauth@gmail.com');

  // Verifica también el inicio OAuth con Apple en web.
  let webOpened = '';
  const webClient = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key', webRedirectUrl: 'https://forma.app/' },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => false,
    openExternalUrl: async url => { webOpened = url; },
  });
  const appleRes = await webClient.startOAuth('apple');
  assert.equal(appleRes.ok, true);
  const appleUrl = new URL(webOpened);
  assert.equal(appleUrl.searchParams.get('provider'), 'apple');
  assert.equal(appleUrl.searchParams.get('redirect_to'), 'https://forma.app/');
});

test('sincronización offline, resolución LWW y borrado lógico anti-zombi entre dos dispositivos', async () => {
  const server = createMockSupabase();
  server.seedUser({ email: 'sync@forma.app', password: 'password123', displayName: 'Atleta' });

  const storageA = memoryStorage();
  const routinesA = FormaRoutines.createStore(storageA, FormaExercises);
  let onlineA = true;
  const deviceA = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage: storageA,
    fetchImpl: server.fetchImpl,
    routinesStore: routinesA,
    seriesApi: FormaSeries,
    isOnline: () => onlineA,
  });

  const storageB = memoryStorage();
  const routinesB = FormaRoutines.createStore(storageB, FormaExercises);
  const deviceB = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage: storageB,
    fetchImpl: server.fetchImpl,
    routinesStore: routinesB,
    seriesApi: FormaSeries,
    isOnline: () => true,
  });

  await deviceA.signInWithEmail({ email: 'sync@forma.app', password: 'password123' });
  await deviceB.signInWithEmail({ email: 'sync@forma.app', password: 'password123' });

  // Dispositivo A crea dos rutinas online y B las recibe.
  const r1 = routinesA.save({ name: 'Empuje A', items: [{ exercise: 'bench', sets: 3, kg: 75 }] }).routine;
  const r2 = routinesA.save({ name: 'Tirón A', items: [{ exercise: 'pulldown', sets: 3, kg: 60 }] }).routine;
  assert.equal((await deviceA.sync()).ok, true);
  assert.equal((await deviceB.sync()).ok, true);
  assert.equal(routinesB.list().length, 2);

  // Dispositivo A queda sin cobertura: edita r1 y borra r2 (soft delete).
  onlineA = false;
  routinesA.save({ ...r1, name: 'Empuje A · Pesado' });
  routinesA.remove(r2.id);
  const offlineSync = await deviceA.sync();
  assert.equal(offlineSync.offline, true);
  assert.equal(deviceA.getPendingCount(), 2);

  // Dispositivo A recupera conexión y sincroniza; B recibe actualización y borrado sin efecto zombi.
  onlineA = true;
  assert.equal((await deviceA.sync()).ok, true);
  assert.equal(deviceA.getPendingCount(), 0);
  assert.equal(server.tables.routines.get(r2.id).deleted_at !== null, true);

  assert.equal((await deviceB.sync()).ok, true);
  assert.equal(routinesB.list().length, 1);
  assert.equal(routinesB.get(r1.id).name, 'Empuje A · Pesado');
  assert.equal(routinesB.get(r2.id), null);

  // Renovación automática de token caducado antes de sincronizar.
  const expiredAuth = JSON.parse(storageB.getItem(FormaCloud.authKey));
  expiredAuth.expiresAt = Date.now() - 5000;
  storageB.setItem(FormaCloud.authKey, JSON.stringify(expiredAuth));
  const reloadedB = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage: storageB,
    fetchImpl: server.fetchImpl,
    routinesStore: routinesB,
    seriesApi: FormaSeries,
  });
  assert.equal((await reloadedB.sync()).ok, true);
  assert.notEqual(reloadedB.getSession().accessToken, expiredAuth.accessToken);
});

test('cierre de sesión avisa si hay cambios offline pendientes y eliminar cuenta borra en cascada y limpia local', async () => {
  const server = createMockSupabase();
  server.seedUser({ email: 'clean@forma.app', password: 'password123' });
  const storage = memoryStorage();
  const routines = FormaRoutines.createStore(storage, FormaExercises);
  let online = true;
  const client = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage,
    fetchImpl: server.fetchImpl,
    routinesStore: routines,
    seriesApi: FormaSeries,
    isOnline: () => online,
  });

  await client.signInWithEmail({ email: 'clean@forma.app', password: 'password123' });
  routines.save({ name: 'Rutina sincronizada', items: [{ exercise: 'squat', sets: 3, kg: 90 }] });
  await client.sync();

  // Offline con un cambio nuevo: signOut sin force avisa y NO borra datos.
  online = false;
  routines.save({ name: 'Pendiente offline', items: [{ exercise: 'bench', sets: 3, kg: 60 }] });
  const cautious = await client.signOut();
  assert.equal(cautious.ok, false);
  assert.equal(cautious.needsConfirmation, true);
  assert.equal(cautious.pendingCount, 1);
  assert.ok(client.getSession());
  assert.equal(routines.list().length, 2);

  // Al confirmar force: true cierra sesión y limpia datos locales para no mezclar usuarios.
  const forced = await client.signOut({ force: true });
  assert.equal(forced.ok, true);
  assert.equal(client.getSession(), null);
  assert.equal(routines.list().length, 0);

  // Inicia sesión de nuevo y elimina cuenta definitivamente vía Edge Function delete-account.
  online = true;
  await client.signInWithEmail({ email: 'clean@forma.app', password: 'password123' });
  assert.equal(routines.list().length, 1);
  const del = await client.deleteAccount();
  assert.equal(del.ok, true);
  assert.equal(client.getSession(), null);
  assert.equal(routines.list().length, 0);
  assert.equal(server.users.size, 0);
  assert.equal(server.tables.routines.size, 0);
});

test('comentario de entrenamiento y ediciones posteriores se sincronizan entre dispositivos sin perder vídeos locales', async () => {
  const server = createMockSupabase();
  server.seedUser({ email: 'edit-sync@forma.app', password: 'password123', displayName: 'Atleta' });

  const storageA = memoryStorage();
  const routinesA = FormaRoutines.createStore(storageA, FormaExercises);
  const deviceA = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage: storageA,
    fetchImpl: server.fetchImpl,
    routinesStore: routinesA,
    seriesApi: FormaSeries,
  });

  const storageB = memoryStorage();
  const routinesB = FormaRoutines.createStore(storageB, FormaExercises);
  const deviceB = FormaCloud.createClient({
    config: { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    storage: storageB,
    fetchImpl: server.fetchImpl,
    routinesStore: routinesB,
    seriesApi: FormaSeries,
  });

  await deviceA.signInWithEmail({ email: 'edit-sync@forma.app', password: 'password123' });
  await deviceB.signInWithEmail({ email: 'edit-sync@forma.app', password: 'password123' });

  const r = routinesA.save({
    name: 'Torso Sync',
    items: [
      { exercise: 'bench', sets: 2, kg: 70 },
      { exercise: 'curl', sets: 1, kg: 14 },
    ],
  }).routine;
  const session = FormaWorkout.start(r, routinesA, 1000);
  session.items[0].rows[0].reps = '8';
  session.items[0].rows[0].rir = '2';
  session.items[0].rows[0].analysis = { exercise: 'bench', goal: 0, video: 'local/video-1', stats: { count: 8 } };
  FormaWorkout.toggleSet(session, session.items[0], session.items[0].rows[0], 2000);
  session.items[1].rows[0].reps = '10';
  FormaWorkout.toggleSet(session, session.items[1], session.items[1].rows[0], 3000);
  routinesA.persistSession(session);

  const fin = routinesA.finishSession(session, 1801000, 'Muy buena sesión de fuerza');
  assert.equal(fin.ok, true);
  assert.equal((await deviceA.sync()).ok, true);
  assert.equal((await deviceB.sync()).ok, true);

  assert.equal(routinesB.getHistory()[0].comment, 'Muy buena sesión de fuerza');
  assert.equal(routinesB.getHistory()[0].durationMs, 1800000);

  // Dispositivo A edita duración, comentario, cambia peso/reps/RIR de banca y elimina curl.
  const [w] = routinesA.getHistory();
  const edited = routinesA.updateWorkout(w.id, {
    durationMs: 2400000,
    comment: 'Ajustado a 40 min exactos',
    items: [{
      slot: w.items[0].slot,
      exercise: 'bench',
      sets: [{ kg: '75', reps: '6', rir: '1', analysis: w.items[0].sets[0].analysis }],
    }],
  });
  assert.equal(edited.ok, true);
  assert.equal((await deviceA.sync()).ok, true);
  assert.equal((await deviceB.sync()).ok, true);

  const syncedB = routinesB.getHistory()[0];
  assert.equal(syncedB.durationMs, 2400000);
  assert.equal(syncedB.comment, 'Ajustado a 40 min exactos');
  assert.equal(syncedB.items.length, 1);
  assert.equal(syncedB.items[0].sets[0].kg, 75);
  assert.equal(syncedB.items[0].sets[0].reps, 6);
  assert.equal(syncedB.items[0].sets[0].rir, '1');
  // El vídeo sigue sin subirse al servidor, pero se conserva localmente en A.
  assert.equal(server.tables.workout_logs.get(w.id).payload.setsBySlot['bench#0'][0].analysis.video, undefined);
  assert.equal(routinesA.getHistory()[0].items[0].sets[0].analysis.video, 'local/video-1');

  // Dispositivo A elimina el entreno del historial; el borrado lógico se propaga a B sin resucitarlo.
  const deleted = routinesA.deleteWorkout(w.id);
  assert.equal(deleted.ok, true);
  assert.deepEqual(deleted.removedVideos, ['local/video-1']);
  assert.equal((await deviceA.sync()).ok, true);
  assert.equal(server.tables.workout_logs.get(w.id).deleted_at !== null, true);
  assert.equal((await deviceB.sync()).ok, true);
  assert.equal(routinesB.getHistory().length, 0);
});

test('Google Sign-In nativo usa id_token + nonce SHA-256, migra datos de invitado y cierra sesión nativa', async () => {
  const pair = await FormaCloud.generateNoncePair();
  assert.match(pair.rawNonce, /^[0-9a-f]{64}$/);
  assert.equal(pair.nonceDigest, crypto.createHash('sha256').update(pair.rawNonce).digest('hex'));

  const server = createMockSupabase();
  const storage = memoryStorage({
    [FormaRoutines.storageKey]: JSON.stringify([
      { id: 'rt-guest-google', name: 'Full Body Invitado', items: [{ exercise: 'squat', goal: 0, sets: 3, kg: 80 }], createdAt: 1000, updatedAt: 1000 },
    ]),
  });
  const routines = FormaRoutines.createStore(storage, FormaExercises);
  let browserOpened = false;
  let receivedNativeArgs = null;
  let nativeSignedOut = false;

  const client = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      redirectUrl: 'app.normagym.coach://auth-callback',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
    },
    storage,
    fetchImpl: server.fetchImpl,
    routinesStore: routines,
    seriesApi: FormaSeries,
    isNative: () => true,
    platform: () => 'android',
    openExternalUrl: async () => { browserOpened = true; },
    nativeGoogleSignIn: async args => {
      receivedNativeArgs = args;
      return {
        idToken: server.makeFakeIdToken({
          sub: 'google-sub-1',
          email: 'norma.athlete@gmail.com',
          name: 'Adrián Norma',
          nonce: args.nonce,
          aud: args.webClientId,
        }),
        accessToken: 'ya29.fake-access-token',
      };
    },
    nativeGoogleSignOut: async () => { nativeSignedOut = true; },
  });

  const res = await client.startOAuth('google');
  assert.equal(res.ok, true);
  assert.equal(res.native, true);
  assert.equal(browserOpened, false);
  assert.equal(receivedNativeArgs.webClientId, '123456-web.apps.googleusercontent.com');
  assert.equal(receivedNativeArgs.platform, 'android');
  assert.match(receivedNativeArgs.nonce, /^[0-9a-f]{64}$/);

  const tokenCall = server.calls.find(c => c.path === '/auth/v1/token?grant_type=id_token');
  assert.ok(tokenCall);
  assert.equal(tokenCall.body.provider, 'google');
  assert.equal(crypto.createHash('sha256').update(tokenCall.body.nonce).digest('hex'), receivedNativeArgs.nonce);
  assert.equal(client.getSession().user.email, 'norma.athlete@gmail.com');
  assert.equal(client.getSession().user.provider, 'google');
  assert.equal(client.getPendingCount(), 0);
  assert.equal(server.tables.routines.size, 1);
  assert.ok(FormaRoutines.isUuid(routines.list()[0].id));

  const out = await client.signOut();
  assert.equal(out.ok, true);
  assert.equal(nativeSignedOut, true);
  assert.equal(client.getSession(), null);
});

test('Google Sign-In nativo gestiona cancelación sin error, rechaza nonce inválido, mapea SHA-1 y cae a PKCE si falta config', async () => {
  const server = createMockSupabase();

  // 1. Cancelación del usuario en el selector nativo -> sin mensaje de error ni estado error.
  const cancelledClient = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
    },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => true,
    platform: () => 'android',
    nativeGoogleSignIn: async () => {
      const err = new Error('Google Sign-In cancelled by user');
      err.code = 'USER_CANCELLED';
      throw err;
    },
  });
  const cancelRes = await cancelledClient.startOAuth('google');
  assert.deepEqual(cancelRes, { ok: false, cancelled: true, error: '' });
  assert.equal(cancelledClient.getState().status, 'idle');
  assert.equal(cancelledClient.getState().error, '');

  // 2. Nonce manipulado -> Supabase lo rechaza con mensaje claro en español.
  const badNonceClient = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
    },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => true,
    platform: () => 'android',
    nativeGoogleSignIn: async () => ({
      idToken: server.makeFakeIdToken({ sub: 's2', email: 'bad@gmail.com', nonce: 'wrong-digest' }),
    }),
  });
  const badNonceRes = await badNonceClient.startOAuth('google');
  assert.equal(badNonceRes.ok, false);
  assert.match(badNonceRes.error, /nonce/i);

  // 3. Error de Google Cloud Console (28444 / SHA-1) -> mensaje claro de configuración.
  const misconfigClient = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
    },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => true,
    platform: () => 'android',
    nativeGoogleSignIn: async () => {
      throw new Error('Google Sign-In failed: Google Cloud OAuth is not configured for this installed build ([28444])');
    },
  });
  const misconfigRes = await misconfigClient.startOAuth('google');
  assert.equal(misconfigRes.ok, false);
  assert.match(misconfigRes.error, /SHA-1/i);

  // 4. En iOS sin googleIosClientId, o en web aunque exista googleWebClientId -> usa respaldo PKCE.
  let iosFallbackUrl = '';
  const iosNoClient = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      redirectUrl: 'app.normagym.coach://auth-callback',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
      googleIosClientId: '',
    },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => true,
    platform: () => 'ios',
    nativeGoogleSignIn: async () => { throw new Error('No debería invocarse sin googleIosClientId'); },
    openExternalUrl: async url => { iosFallbackUrl = url; },
  });
  const iosRes = await iosNoClient.startOAuth('google');
  assert.equal(iosRes.ok, true);
  assert.match(iosFallbackUrl, /\/auth\/v1\/authorize/);

  let webFallbackUrl = '';
  const webClient = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      webRedirectUrl: 'http://127.0.0.1:8000/',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
    },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => false,
    platform: () => 'web',
    nativeGoogleSignIn: async () => { throw new Error('No debería invocarse en web'); },
    openExternalUrl: async url => { webFallbackUrl = url; },
  });
  const webRes = await webClient.startOAuth('google');
  assert.equal(webRes.ok, true);
  assert.match(webFallbackUrl, /\/auth\/v1\/authorize/);

  // 5. En iOS CON googleIosClientId -> usa flujo nativo pasando iosClientId + webClientId.
  let iosNativeArgs = null;
  const iosNativeClient = FormaCloud.createClient({
    config: {
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      googleWebClientId: '123456-web.apps.googleusercontent.com',
      googleIosClientId: '999999-ios.apps.googleusercontent.com',
    },
    storage: memoryStorage(),
    fetchImpl: server.fetchImpl,
    isNative: () => true,
    platform: () => 'ios',
    nativeGoogleSignIn: async args => {
      iosNativeArgs = args;
      return {
        idToken: server.makeFakeIdToken({ sub: 'ios-1', email: 'ios@gmail.com', nonce: args.nonce }),
      };
    },
  });
  const iosNativeRes = await iosNativeClient.startOAuth('google');
  assert.equal(iosNativeRes.ok, true);
  assert.equal(iosNativeRes.native, true);
  assert.equal(iosNativeArgs.iosClientId, '999999-ios.apps.googleusercontent.com');
  assert.equal(iosNativeArgs.webClientId, '123456-web.apps.googleusercontent.com');
});
