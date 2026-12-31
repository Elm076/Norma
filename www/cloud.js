// Cliente ligero de autenticación (Email, Google nativo por id_token y OAuth PKCE S256)
// y motor de sincronización Local-First contra Supabase (PostgREST + GoTrue + Edge Functions).
// Cero dependencias externas: funciona en navegador, Capacitor (Android/iOS) y Node.js.
globalThis.FormaCloud = (() => {
  const authKey = 'forma.auth.v1';
  const syncKey = 'forma.sync.v1';
  const pkceKey = 'forma.auth.pkce.v1';
  const defaultNativeRedirect = 'app.normagym.coach://auth-callback';
  const initialRetryMs = 2_000;
  const maxRetryMs = 60_000;
  const foregroundRefreshMs = 5 * 60_000;

  function toHex(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  }

  async function generateNoncePair() {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    const rawNonce = toHex(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
    const nonceDigest = toHex(new Uint8Array(digest));
    return { rawNonce, nonceDigest };
  }

  function isCancellationError(err) {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    if (code === 'USER_CANCELLED' || code === 'CANCELED' || code === 'CANCELLED') return true;
    const msg = String(err.message || err || '').toLowerCase();
    return msg.includes('cancelled by user')
      || msg.includes('canceled by user')
      || msg.includes('user_cancelled')
      || msg.includes('the user canceled');
  }

  function toBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function generatePkce() {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    const verifier = toBase64Url(bytes);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = toBase64Url(new Uint8Array(digest));
    return { verifier, challenge, method: 'S256' };
  }

  function cleanUrl(url) {
    return String(url ?? '').trim().replace(/\/+$/, '');
  }

  function buildAuthorizeUrl(baseUrl, provider, redirectTo, codeChallenge) {
    const params = new URLSearchParams({
      provider,
      redirect_to: redirectTo,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${cleanUrl(baseUrl)}/auth/v1/authorize?${params.toString()}`;
  }

  function parseAuthCallbackUrl(urlString) {
    if (!urlString || typeof urlString !== 'string') return {};
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch {
      return {};
    }
    const query = parsed.searchParams;
    const hash = new URLSearchParams(parsed.hash ? parsed.hash.replace(/^#/, '') : '');
    const pick = key => query.get(key) || hash.get(key) || '';
    return {
      code: pick('code'),
      accessToken: pick('access_token'),
      refreshToken: pick('refresh_token'),
      expiresIn: Number(pick('expires_in') || 0) || 3600,
      error: pick('error_description') || pick('error'),
    };
  }

  function isoFromMs(ms) {
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
  }

  function maxIso(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return Date.parse(b) > Date.parse(a) ? b : a;
  }

  function mapErrorMessage(raw) {
    const text = String(raw || '').toLowerCase();
    if (!text) return 'No se pudo completar la operación. Inténtalo de nuevo.';
    const denied = text.match(/permission denied for (?:table|schema) (\w+)/);
    if (denied) return `Faltan permisos en Supabase (${denied[1]}). Tus cambios siguen guardados en este dispositivo.`;
    if (text.includes('invalid login credentials')) return 'Correo o contraseña incorrectos.';
    if (text.includes('email not confirmed')) return 'Confirma tu correo electrónico antes de iniciar sesión.';
    if (text.includes('already registered') || text.includes('already exists')) return 'Ya existe una cuenta con ese correo electrónico.';
    if (text.includes('password') && text.includes('6')) return 'La contraseña debe tener al menos 6 caracteres.';
    if (text.includes('provider is not enabled')) return 'Este proveedor OAuth aún no está activado en tu proyecto de Supabase.';
    if (text.includes('nonce') && (text.includes('mismatch') || text.includes('id_token'))) {
      return 'Error de seguridad (nonce) al validar el acceso con Google. Inténtalo de nuevo.';
    }
    if (text.includes('google cloud oauth is not configured') || text.includes('developer console') || text.includes('28404') || text.includes('28444') || text.includes('10:')) {
      return 'Falta configurar el cliente Android (paquete y SHA-1) o el Web Client ID en Google Cloud Console.';
    }
    if (text.includes('unacceptable audience') || (text.includes('audience') && text.includes('client'))) {
      return 'El Client ID de Google no está autorizado en Supabase (Authentication → Providers → Google → Client IDs).';
    }
    if (text.includes('no credentials available') || text.includes('no google accounts')) {
      return 'No se encontró ninguna cuenta de Google disponible en este dispositivo.';
    }
    if (text.includes('account reauth failed')) {
      return 'Google solicitó volver a verificar tu cuenta en este dispositivo. Revisa tus cuentas de Google o los usuarios de prueba en Google Cloud.';
    }
    if (text.includes('network') || text.includes('failed to fetch')) return 'Sin conexión con el servidor. Tus cambios siguen guardados en este dispositivo.';
    return String(raw);
  }

  function extractSession(payload, fallbackProvider = 'email') {
    if (!payload?.access_token || !payload?.user?.id) return null;
    const user = payload.user;
    const meta = user.user_metadata || {};
    const appMeta = user.app_metadata || {};
    const provider = appMeta.provider || fallbackProvider || 'email';
    const expiresAt = payload.expires_at
      ? payload.expires_at * 1000
      : Date.now() + (Number(payload.expires_in) || 3600) * 1000;
    return {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token || '',
      expiresAt,
      user: {
        id: user.id,
        email: user.email || '',
        provider,
        displayName: meta.display_name || meta.full_name || meta.name || '',
      },
    };
  }

  function createClient({
    config = globalThis.FormaSupabaseConfig || {},
    storage = globalThis.localStorage,
    seriesStorage = storage,
    fetchImpl = globalThis.fetch?.bind(globalThis),
    routinesStore = null,
    seriesApi = globalThis.FormaSeries || null,
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    isNative = () => Boolean(globalThis.Capacitor?.isNativePlatform?.()),
    platform = () => (globalThis.Capacitor?.getPlatform?.() || (isNative() ? 'android' : 'web')),
    nativeGoogleSignIn = null,
    nativeGoogleSignOut = null,
    openExternalUrl = null,
    closeExternalUrl = null,
    onRemoteChange = null,
    debounceMs = 500,
  } = {}) {
    const listeners = new Set();
    let session = null;
    let syncState = {
      userId: null,
      lastPullAt: null,
      lastSyncAt: null,
      profile: { displayName: '', activeRoutineId: null, updatedAt: 0 },
      pendingProfile: false,
    };
    let status = 'idle'; // idle | syncing | synced | offline | error
    let lastError = '';
    let activeSync = null;
    let lifecycleAttached = false;
    let retryDelay = initialRetryMs;
    let syncTimer = null;
    let currentRoutinesStore = routinesStore;
    let storeUnsub = null;

    function getConfig() {
      const live = typeof config === 'function' ? config() : config;
      return {
        url: cleanUrl(live?.url),
        anonKey: String(live?.anonKey ?? '').trim(),
        redirectUrl: String(live?.redirectUrl ?? defaultNativeRedirect).trim() || defaultNativeRedirect,
        webRedirectUrl: String(live?.webRedirectUrl ?? '').trim(),
        googleWebClientId: String(live?.googleWebClientId ?? '').trim(),
        googleIosClientId: String(live?.googleIosClientId ?? '').trim(),
      };
    }

    function isConfigured() {
      const cfg = getConfig();
      return Boolean(cfg.url && cfg.anonKey);
    }

    function readJson(key, fallback) {
      if (!storage) return fallback;
      try {
        const raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    }

    function writeJson(key, value) {
      if (!storage) return;
      try {
        if (value == null) storage.removeItem(key);
        else storage.setItem(key, JSON.stringify(value));
      } catch {}
    }

    function loadLocalState() {
      const storedAuth = readJson(authKey, null);
      session = storedAuth?.accessToken && storedAuth?.user?.id ? storedAuth : null;
      const storedSync = readJson(syncKey, null);
      if (storedSync && typeof storedSync === 'object') {
        syncState = {
          userId: storedSync.userId ?? null,
          lastPullAt: storedSync.lastPullAt ?? null,
          lastSyncAt: Number.isFinite(storedSync.lastSyncAt) ? storedSync.lastSyncAt : null,
          profile: {
            displayName: String(storedSync.profile?.displayName ?? ''),
            activeRoutineId: storedSync.profile?.activeRoutineId ?? null,
            updatedAt: Number.isFinite(storedSync.profile?.updatedAt) ? storedSync.profile.updatedAt : 0,
          },
          pendingProfile: Boolean(storedSync.pendingProfile),
        };
      }
      if (!isOnline() && session) status = 'offline';
    }

    function saveSession(next) {
      session = next;
      writeJson(authKey, next);
      if (next && !syncState.profile.displayName && next.user?.displayName) {
        syncState.profile.displayName = next.user.displayName;
        writeJson(syncKey, syncState);
      }
    }

    function saveSyncState() {
      writeJson(syncKey, syncState);
    }

    function getPendingCount() {
      const rPending = currentRoutinesStore?.getPendingCount?.() ?? 0;
      const sPending = seriesApi?.getPendingCount?.(seriesStorage) ?? 0;
      const pPending = syncState.pendingProfile ? 1 : 0;
      return rPending + sPending + pPending;
    }

    function getState() {
      return {
        configured: isConfigured(),
        online: Boolean(isOnline()),
        status: !isOnline() && session ? 'offline' : status,
        error: lastError,
        session: session ? JSON.parse(JSON.stringify(session)) : null,
        sync: JSON.parse(JSON.stringify(syncState)),
        pendingCount: getPendingCount(),
        localCounts: {
          routines: currentRoutinesStore?.list?.().length ?? 0,
          workouts: currentRoutinesStore?.getHistory?.().length ?? 0,
          series: seriesApi?.countLocal?.(seriesStorage) ?? 0,
        },
      };
    }

    function emit() {
      const snapshot = getState();
      for (const listener of listeners) {
        try { listener(snapshot); } catch {}
      }
    }

    function subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    async function request(path, { method = 'GET', body, token, headers = {}, signal } = {}) {
      const cfg = getConfig();
      if (!cfg.url || !cfg.anonKey) {
        return { ok: false, status: 0, error: 'Configura tus claves de Supabase en www/supabase-config.js.' };
      }
      if (!fetchImpl) {
        return { ok: false, status: 0, error: 'Cliente HTTP no disponible.' };
      }
      const reqHeaders = {
        apikey: cfg.anonKey,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      };
      try {
        const res = await fetchImpl(cfg.url + path, {
          method,
          signal,
          headers: reqHeaders,
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        const text = await res.text();
        let data = null;
        if (text) {
          try { data = JSON.parse(text); } catch { data = text; }
        }
        const serverDate = res.headers?.get?.('date') || null;
        if (!res.ok) {
          const message = (typeof data === 'object' && data)
            ? (data.msg || data.error_description || data.message || data.error || ('HTTP ' + res.status))
            : ('HTTP ' + res.status);
          return { ok: false, status: res.status, data, serverDate, error: mapErrorMessage(message) };
        }
        return { ok: true, status: res.status, data, serverDate };
      } catch (err) {
        return { ok: false, status: 0, error: mapErrorMessage(err?.message || 'network error') };
      }
    }

    async function ensureValidSession(signal) {
      if (!session) return null;
      if (session.expiresAt - Date.now() > 60_000) return session;
      if (!session.refreshToken) return session;
      const res = await request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        signal,
        body: { refresh_token: session.refreshToken },
      });
      if (signal?.aborted) throw new Error('Se agotó el tiempo de sincronización.');
      if (!res.ok) {
        if (res.status === 400 || res.status === 401) {
          saveSession(null);
          status = 'error';
          lastError = 'Tu sesión ha caducado. Inicia sesión de nuevo.';
          emit();
          return null;
        }
        if (signal) throw new Error(res.error);
        return session;
      }
      const refreshed = extractSession(res.data, session.user.provider);
      if (refreshed) {
        saveSession(refreshed);
        emit();
      }
      return session;
    }

    async function onSignedIn(nextSession) {
      stopSync();
      saveSession(nextSession);
      lastError = '';
      // Fusión invitado → cuenta: migra IDs heredados a UUID y sube datos locales + baja nube.
      if (syncState.userId !== nextSession.user.id) {
        currentRoutinesStore?.migrateForSync?.({ markAllPending: true });
        seriesApi?.exportForSync?.({ markAllPending: true, storage: seriesStorage });
        syncState = {
          userId: nextSession.user.id,
          lastPullAt: null,
          lastSyncAt: null,
          profile: {
            displayName: nextSession.user.displayName || syncState.profile.displayName || '',
            activeRoutineId: currentRoutinesStore?.getActiveId?.() ?? null,
            updatedAt: 0,
          },
          pendingProfile: true,
        };
        saveSyncState();
      }
      emit();
      await sync({ reason: 'signin' });
    }

    async function signUpWithEmail({ email, password, displayName = '' }) {
      if (!isConfigured()) {
        return { ok: false, error: 'Añade tu URL y anonKey de Supabase en www/supabase-config.js para crear cuentas.' };
      }
      const cleanEmail = String(email ?? '').trim().toLowerCase();
      const cleanPass = String(password ?? '');
      const cleanName = String(displayName ?? '').trim().slice(0, 60);
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'Introduce un correo electrónico válido.' };
      }
      if (cleanPass.length < 6) {
        return { ok: false, error: 'La contraseña debe tener al menos 6 caracteres.' };
      }
      const res = await request('/auth/v1/signup', {
        method: 'POST',
        body: {
          email: cleanEmail,
          password: cleanPass,
          data: cleanName ? { display_name: cleanName } : {},
        },
      });
      if (!res.ok) return { ok: false, error: res.error };
      const nextSession = extractSession(res.data, 'email');
      if (nextSession) {
        if (cleanName && !nextSession.user.displayName) nextSession.user.displayName = cleanName;
        await onSignedIn(nextSession);
        return { ok: true, session: getState().session };
      }
      return {
        ok: true,
        needsConfirmation: true,
        message: 'Cuenta creada. Revisa tu correo para confirmar el acceso y luego inicia sesión.',
      };
    }

    async function signInWithEmail({ email, password }) {
      if (!isConfigured()) {
        return { ok: false, error: 'Añade tu URL y anonKey de Supabase en www/supabase-config.js para iniciar sesión.' };
      }
      const cleanEmail = String(email ?? '').trim().toLowerCase();
      const cleanPass = String(password ?? '');
      if (!cleanEmail || !cleanPass) {
        return { ok: false, error: 'Introduce tu correo y contraseña.' };
      }
      const res = await request('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: { email: cleanEmail, password: cleanPass },
      });
      if (!res.ok) return { ok: false, error: res.error };
      const nextSession = extractSession(res.data, 'email');
      if (!nextSession) return { ok: false, error: 'Respuesta de autenticación incompleta.' };
      await onSignedIn(nextSession);
      return { ok: true, session: getState().session };
    }

    function oauthRedirectTarget() {
      const cfg = getConfig();
      if (isNative()) return cfg.redirectUrl;
      if (cfg.webRedirectUrl) return cfg.webRedirectUrl;
      if (typeof location !== 'undefined' && location.origin && location.origin !== 'null') {
        return location.origin + location.pathname;
      }
      return cfg.redirectUrl;
    }

    function canUseNativeGoogle(cfg) {
      if (!isNative() || typeof nativeGoogleSignIn !== 'function') return false;
      const currentPlatform = String(platform() || '').toLowerCase();
      if (currentPlatform === 'ios') return Boolean(cfg.googleIosClientId);
      return Boolean(cfg.googleWebClientId);
    }

    async function signInWithIdToken({ provider = 'google', idToken, accessToken = '', nonce = '' } = {}) {
      if (!['google', 'apple'].includes(provider)) {
        return { ok: false, error: 'Proveedor OAuth no admitido.' };
      }
      if (!isConfigured()) {
        return { ok: false, error: 'Añade tu URL y anonKey de Supabase en www/supabase-config.js para iniciar sesión.' };
      }
      const cleanToken = String(idToken ?? '').trim();
      if (!cleanToken) {
        return { ok: false, error: 'El proveedor no devolvió un token de identidad válido.' };
      }
      const body = {
        provider,
        id_token: cleanToken,
        ...(nonce ? { nonce: String(nonce) } : {}),
        ...(accessToken ? { access_token: String(accessToken) } : {}),
      };
      const res = await request('/auth/v1/token?grant_type=id_token', {
        method: 'POST',
        body,
      });
      if (!res.ok) {
        lastError = res.error;
        status = 'error';
        emit();
        return { ok: false, error: res.error };
      }
      const nextSession = extractSession(res.data, provider);
      if (!nextSession) return { ok: false, error: 'No se pudo iniciar sesión con el proveedor.' };
      await onSignedIn(nextSession);
      return { ok: true, native: true, provider, session: getState().session };
    }

    async function startOAuth(provider) {
      if (!['google', 'apple'].includes(provider)) {
        return { ok: false, error: 'Proveedor OAuth no admitido.' };
      }
      if (!isConfigured()) {
        return { ok: false, error: 'Añade tu URL y anonKey de Supabase en www/supabase-config.js para activar Google y Apple.' };
      }
      const cfg = getConfig();
      if (provider === 'google' && canUseNativeGoogle(cfg)) {
        try {
          const { rawNonce, nonceDigest } = await generateNoncePair();
          const nativeRes = await nativeGoogleSignIn({
            webClientId: cfg.googleWebClientId,
            iosClientId: cfg.googleIosClientId,
            nonce: nonceDigest,
            platform: String(platform() || '').toLowerCase(),
          });
          if (nativeRes?.cancelled) return { ok: false, cancelled: true, error: '' };
          const idToken = nativeRes?.idToken || nativeRes?.result?.idToken || '';
          const accessToken = typeof nativeRes?.accessToken === 'string'
            ? nativeRes.accessToken
            : (nativeRes?.accessToken?.token || nativeRes?.result?.accessToken?.token || '');
          if (!idToken) {
            const msg = 'Google no devolvió un token de identidad válido.';
            lastError = msg;
            status = 'error';
            emit();
            return { ok: false, error: msg };
          }
          return await signInWithIdToken({ provider: 'google', idToken, accessToken, nonce: rawNonce });
        } catch (err) {
          if (isCancellationError(err)) return { ok: false, cancelled: true, error: '' };
          const message = mapErrorMessage(err?.message || err);
          lastError = message;
          status = 'error';
          emit();
          return { ok: false, error: message };
        }
      }
      const pkce = await generatePkce();
      const redirectTo = oauthRedirectTarget();
      writeJson(pkceKey, { verifier: pkce.verifier, provider, redirectTo, createdAt: Date.now() });
      const url = buildAuthorizeUrl(cfg.url, provider, redirectTo, pkce.challenge);
      if (openExternalUrl) {
        await openExternalUrl(url);
      } else if (isNative() && globalThis.Capacitor?.Plugins?.Browser?.open) {
        await globalThis.Capacitor.Plugins.Browser.open({ url, presentationStyle: 'popover' });
      } else if (isNative() && typeof window !== 'undefined') {
        window.open(url, '_system');
      } else if (typeof location !== 'undefined') {
        location.assign(url);
      }
      return { ok: true, url, redirectTo, provider };
    }

    async function handleAuthCallback(callbackUrl) {
      const parsed = parseAuthCallbackUrl(callbackUrl);
      if (parsed.error) {
        writeJson(pkceKey, null);
        lastError = mapErrorMessage(parsed.error);
        status = 'error';
        emit();
        return { ok: false, handled: true, error: lastError };
      }
      if (!parsed.code && !parsed.accessToken) {
        return { ok: true, handled: false };
      }
      const savedPkce = readJson(pkceKey, null);
      writeJson(pkceKey, null);

      if (closeExternalUrl) {
        try { await closeExternalUrl(); } catch {}
      } else if (isNative() && globalThis.Capacitor?.Plugins?.Browser?.close) {
        try { await globalThis.Capacitor.Plugins.Browser.close(); } catch {}
      }

      if (parsed.code) {
        if (!savedPkce?.verifier) {
          return { ok: false, handled: true, error: 'Falta el verificador PKCE para completar el inicio de sesión.' };
        }
        const res = await request('/auth/v1/token?grant_type=pkce', {
          method: 'POST',
          body: { auth_code: parsed.code, code_verifier: savedPkce.verifier },
        });
        if (!res.ok) {
          lastError = res.error;
          status = 'error';
          emit();
          return { ok: false, handled: true, error: res.error };
        }
        const nextSession = extractSession(res.data, savedPkce.provider || 'oauth');
        if (!nextSession) return { ok: false, handled: true, error: 'No se pudo iniciar sesión con el proveedor.' };
        await onSignedIn(nextSession);
        return { ok: true, handled: true, session: getState().session };
      }

      // Respaldo para callbacks implícitos (#access_token=...)
      const userRes = await request('/auth/v1/user', { token: parsed.accessToken });
      if (!userRes.ok || !userRes.data?.id) {
        return { ok: false, handled: true, error: userRes.error || 'No se pudo verificar la sesión.' };
      }
      const nextSession = extractSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken,
        expires_in: parsed.expiresIn,
        user: userRes.data,
      }, savedPkce?.provider || 'oauth');
      if (!nextSession) return { ok: false, handled: true, error: 'Sesión inválida.' };
      await onSignedIn(nextSession);
      return { ok: true, handled: true, session: getState().session };
    }

    function updateDisplayName(name) {
      const clean = String(name ?? '').trim().slice(0, 60);
      syncState.profile.displayName = clean;
      syncState.profile.updatedAt = Date.now();
      syncState.pendingProfile = true;
      if (session) {
        session.user.displayName = clean;
        writeJson(authKey, session);
      }
      saveSyncState();
      scheduleSync();
      return { ok: true, displayName: clean };
    }

    function routineToRemote(routine, userId) {
      return {
        id: routine.id,
        user_id: userId,
        name: routine.name,
        items: routine.items,
        created_at: isoFromMs(routine.createdAt),
        updated_at: isoFromMs(routine.updatedAt),
        deleted_at: isoFromMs(routine.deletedAt),
      };
    }

    function seriesToRemote(entry, userId) {
      const r = entry.record;
      return {
        id: r.id,
        user_id: userId,
        exercise_id: entry.exercise,
        goal: entry.goal,
        pulley_ratio: entry.ratio,
        performed_at: isoFromMs(r.at),
        kg: r.kg,
        body_kg: r.bodyKg ?? 0,
        reps_count: r.count ?? 0,
        matches_count: r.matches ?? 0,
        rir: r.rir == null ? null : r.rir,
        estimated_1rm: r.rm == null ? null : r.rm,
        held_seconds: r.held ?? 0,
        best_hold_seconds: r.best ?? 0,
        metrics: {
          duration: r.duration ?? 0,
          tempo: r.tempo ?? 0,
          pause: r.pause ?? 0,
          concentric: r.concentric ?? {},
          eccentric: r.eccentric ?? {},
          repetitions: Array.isArray(r.repetitions) ? r.repetitions : [],
        },
        updated_at: isoFromMs(r.updatedAt ?? r.at),
        deleted_at: isoFromMs(r.deletedAt),
      };
    }

    function workoutToRemote(workout, userId) {
      return {
        id: workout.id,
        user_id: userId,
        routine_id: workout.routineId,
        name: String(workout.name || 'Entrenamiento').slice(0, 80),
        started_at: isoFromMs(workout.startedAt),
        saved_at: isoFromMs(workout.savedAt),
        duration_ms: workout.durationMs == null ? null : Math.max(0, Math.round(workout.durationMs)),
        sets_count: workout.count ?? 0,
        volume: workout.volume ?? 0,
        record_count: workout.recordCount ?? 0,
        payload: {
          setsBySlot: workout.setsBySlot ?? {},
          notes: workout.notes ?? {},
          comment: typeof workout.comment === 'string' ? workout.comment : '',
          records: workout.records ?? {},
          total: workout.total ?? workout.count ?? 0,
        },
        updated_at: isoFromMs(workout.updatedAt ?? workout.savedAt),
        deleted_at: isoFromMs(workout.deletedAt),
      };
    }

    function clearSyncTimer() {
      if (syncTimer !== null) clearTimeout(syncTimer);
      syncTimer = null;
    }

    function stopSync() {
      clearSyncTimer();
      if (activeSync) {
        clearTimeout(activeSync.timeout);
        activeSync.controller.abort();
      }
      activeSync = null;
      retryDelay = initialRetryMs;
    }

    // Un único temporizador agrupa escrituras, reintentos y consultas entre dispositivos.
    function armSync(delay, reason) {
      clearSyncTimer();
      if (!session || !isOnline() || globalThis.document?.hidden) return;
      syncTimer = setTimeout(() => sync({ reason }), delay);
      syncTimer.unref?.();
    }

    function scheduleSync(delay = debounceMs, reason = 'mutation') {
      if (session && isConfigured()) {
        if (activeSync) {
          if (reason === 'mutation') activeSync.edited = true;
        } else {
          if (reason === 'mutation') status = 'idle';
          armSync(delay, reason);
        }
      }
      emit();
    }

    async function sync({ reason = 'automatic' } = {}) {
      clearSyncTimer();
      if (!isConfigured() || !session) return { ok: false, skipped: true };
      if (!isOnline()) {
        status = 'offline';
        lastError = '';
        emit();
        return { ok: false, offline: true, pendingCount: getPendingCount() };
      }
      if (activeSync) return activeSync.promise;
      const job = { controller: new AbortController(), edited: false };
      activeSync = job;
      job.promise = performSync(job, reason);
      return job.promise;
    }

    async function performSync(job, reason) {
      const { signal } = job.controller;
      job.timeout = setTimeout(() => job.controller.abort(), 30_000);
      status = 'syncing';
      lastError = '';
      emit();

      try {
        const activeSession = await ensureValidSession(signal);
        if (activeSync !== job) return { ok: false, skipped: true };
        if (!activeSession) return { ok: false, error: lastError || 'Sesión no disponible.' };
        const token = activeSession.accessToken;
        const userId = activeSession.user.id;
        const upsertHeaders = { Prefer: 'resolution=merge-duplicates,return=representation' };
        async function syncRequest(path, options) {
          const res = await request(path, { ...options, token, signal });
          if (signal.aborted) throw new Error('Se agotó el tiempo de sincronización.');
          if (!res.ok) throw Object.assign(new Error(res.error), { status: res.status });
          return res;
        }

        // Garantiza UUID válidos antes de cualquier push.
        currentRoutinesStore?.migrateForSync?.({ markAllPending: false });

        // --- A. PUSH ---
        const activeRoutineId = currentRoutinesStore?.getActiveId?.() ?? null;
        const validActiveRoutine = activeRoutineId && FormaRoutines?.isUuid?.(activeRoutineId) ? activeRoutineId : null;
        if (syncState.pendingProfile || !syncState.lastPullAt) {
          const { displayName, updatedAt } = syncState.profile;
          // Un inicio de sesión en otro dispositivo no debe sobrescribir el nombre elegido.
          await syncRequest('/rest/v1/profiles?on_conflict=user_id', {
            method: 'POST',
            headers: updatedAt ? upsertHeaders : { Prefer: 'resolution=ignore-duplicates' },
            body: [{
              user_id: userId,
              display_name: displayName || activeSession.user.displayName || null,
              active_routine_id: validActiveRoutine,
            }],
          });
          syncState.pendingProfile = syncState.profile.displayName !== displayName;
          syncState.profile.activeRoutineId = validActiveRoutine;
        }

        const pendingRoutines = currentRoutinesStore?.getPendingRoutines?.() ?? [];
        if (pendingRoutines.length) {
          const pushedAtById = new Map(pendingRoutines.map(r => [r.id, r.updatedAt]));
          const res = await syncRequest('/rest/v1/routines?on_conflict=id', {
            method: 'POST',
            headers: upsertHeaders,
            body: pendingRoutines.map(r => routineToRemote(r, userId)),
          });
          const returned = Array.isArray(res.data) ? res.data : [];
          const acks = pendingRoutines.map(r => {
            const match = returned.find(row => row.id === r.id);
            return {
              id: r.id,
              pushedUpdatedAt: pushedAtById.get(r.id),
              serverUpdatedAt: match?.updated_at ? Date.parse(match.updated_at) : undefined,
            };
          });
          currentRoutinesStore.markRoutinesSynced(acks);
        }

        const pendingSeries = seriesApi?.exportForSync?.({ markAllPending: false, storage: seriesStorage }) ?? [];
        if (pendingSeries.length) {
          const res = await syncRequest('/rest/v1/series_history?on_conflict=id', {
            method: 'POST',
            headers: upsertHeaders,
            body: pendingSeries.map(entry => seriesToRemote(entry, userId)),
          });
          const returned = Array.isArray(res.data) ? res.data : [];
          const acks = pendingSeries.map(entry => {
            const match = returned.find(row => row.id === entry.record.id);
            return {
              id: entry.record.id,
              serverUpdatedAt: match?.updated_at ? Date.parse(match.updated_at) : undefined,
            };
          });
          seriesApi.markSynced(acks, seriesStorage);
        }

        const pendingWorkouts = currentRoutinesStore?.getPendingWorkouts?.() ?? [];
        if (pendingWorkouts.length) {
          const pushedAtById = new Map(pendingWorkouts.map(w => [w.id, w.updatedAt]));
          const res = await syncRequest('/rest/v1/workout_logs?on_conflict=id', {
            method: 'POST',
            headers: upsertHeaders,
            body: pendingWorkouts.map(w => workoutToRemote(w, userId)),
          });
          const returned = Array.isArray(res.data) ? res.data : [];
          const acks = pendingWorkouts.map(w => {
            const match = returned.find(row => row.id === w.id);
            return {
              id: w.id,
              pushedUpdatedAt: pushedAtById.get(w.id),
              serverUpdatedAt: match?.updated_at ? Date.parse(match.updated_at) : undefined,
            };
          });
          currentRoutinesStore.markWorkoutsSynced(acks);
        }

        // --- B. PULL (incremental usando hora del servidor) ---
        const sinceFilter = syncState.lastPullAt
          ? '&updated_at=gt.' + encodeURIComponent(syncState.lastPullAt)
          : '';
        const uidFilter = 'user_id=eq.' + encodeURIComponent(userId);

        const [profPull, routinesPull, seriesPull, workoutsPull] = await Promise.all([
          syncRequest(`/rest/v1/profiles?select=*&${uidFilter}`),
          syncRequest(`/rest/v1/routines?select=*&${uidFilter}${sinceFilter}&order=updated_at.asc`),
          syncRequest(`/rest/v1/series_history?select=*&${uidFilter}${sinceFilter}&order=updated_at.asc`),
          syncRequest(`/rest/v1/workout_logs?select=*&${uidFilter}${sinceFilter}&order=updated_at.asc`),
        ]);

        // Si hubo ediciones durante la petición, conserva la versión local y repite la lectura.
        if (job.edited) {
          status = 'idle';
          emit();
          return { ok: true, queued: true };
        }

        let serverWatermark = syncState.lastPullAt;
        for (const res of [profPull, routinesPull, seriesPull, workoutsPull]) {
          if (res.serverDate) {
            const parsedDate = Date.parse(res.serverDate);
            if (Number.isFinite(parsedDate)) {
              serverWatermark = maxIso(serverWatermark, new Date(parsedDate).toISOString());
            }
          }
          if (Array.isArray(res.data)) {
            for (const row of res.data) {
              if (row?.updated_at) serverWatermark = maxIso(serverWatermark, row.updated_at);
            }
          }
        }

        const remoteProfile = Array.isArray(profPull.data) ? profPull.data[0] : null;
        if (remoteProfile && !syncState.pendingProfile) {
          const remoteUpdated = remoteProfile.updated_at ? Date.parse(remoteProfile.updated_at) : 0;
          if (remoteUpdated >= (syncState.profile.updatedAt || 0)) {
            if (remoteProfile.display_name != null) {
              syncState.profile.displayName = remoteProfile.display_name;
              if (session) {
                session.user.displayName = remoteProfile.display_name;
                writeJson(authKey, session);
              }
            }
            syncState.profile.activeRoutineId = remoteProfile.active_routine_id ?? null;
            syncState.profile.updatedAt = remoteUpdated || syncState.profile.updatedAt;
          }
        }

        const routinesChanged = currentRoutinesStore?.applyRemoteRoutines?.(routinesPull.data)?.changed ?? false;
        const seriesChanged = seriesApi?.mergeRemote?.(seriesPull.data, seriesStorage)?.changed ?? false;
        const workoutsChanged = currentRoutinesStore?.applyRemoteWorkouts?.(workoutsPull.data)?.changed ?? false;

        if (currentRoutinesStore?.commit) {
          const saved = await currentRoutinesStore.commit({ ok: true });
          if (activeSync !== job) return { ok: false, skipped: true };
          if (saved?.ok === false) throw new Error(saved.error);
        }

        syncState.userId = userId;
        if (serverWatermark) syncState.lastPullAt = serverWatermark;
        syncState.lastSyncAt = Date.now();
        saveSyncState();
        status = getPendingCount() ? 'idle' : 'synced';
        retryDelay = initialRetryMs;
        lastError = '';
        if (routinesChanged || seriesChanged || workoutsChanged) {
          try { onRemoteChange?.({ routinesChanged, seriesChanged, workoutsChanged }); } catch {}
        }
        emit();
        return {
          ok: true,
          reason,
          pushed: { routines: pendingRoutines.length, series: pendingSeries.length, workouts: pendingWorkouts.length },
          pulled: {
            routines: Array.isArray(routinesPull.data) ? routinesPull.data.length : 0,
            series: Array.isArray(seriesPull.data) ? seriesPull.data.length : 0,
            workouts: Array.isArray(workoutsPull.data) ? workoutsPull.data.length : 0,
          },
          lastPullAt: syncState.lastPullAt,
        };
      } catch (err) {
        if (activeSync !== job) return { ok: false, skipped: true };
        status = isOnline() ? 'error' : 'offline';
        lastError = mapErrorMessage(err?.message);
        if (err.status === 403) retryDelay = maxRetryMs;
        emit();
        return { ok: false, error: lastError };
      } finally {
        clearTimeout(job.timeout);
        if (activeSync === job) {
          activeSync = null;
          if (status === 'error' && lifecycleAttached) {
            armSync(retryDelay, 'retry');
            retryDelay = Math.min(maxRetryMs, retryDelay * 2);
          } else if (job.edited) {
            armSync(debounceMs, 'mutation');
          } else if (lifecycleAttached) {
            armSync(foregroundRefreshMs, 'refresh');
          }
        }
      }
    }

    async function wipeLocalAccountData() {
      stopSync();
      saveSession(null);
      writeJson(pkceKey, null);
      syncState = {
        userId: null,
        lastPullAt: null,
        lastSyncAt: null,
        profile: { displayName: '', activeRoutineId: null, updatedAt: 0 },
        pendingProfile: false,
      };
      writeJson(syncKey, null);
      currentRoutinesStore?.clearUserData?.();
      if (currentRoutinesStore?.commit) {
        await currentRoutinesStore.commit({ ok: true });
      }
      seriesApi?.clearLocal?.(seriesStorage);
      status = 'idle';
      lastError = '';
      try { onRemoteChange?.({ routinesChanged: true, seriesChanged: true, workoutsChanged: true, signedOut: true }); } catch {}
      emit();
    }

    async function signOut({ force = false } = {}) {
      if (!session) return { ok: true };
      const pendingBefore = getPendingCount();
      if (pendingBefore > 0 && !force) {
        if (isOnline() && isConfigured()) {
          if (activeSync) await activeSync.promise;
          if (getPendingCount()) await sync({ reason: 'signout' });
        }
        const remaining = getPendingCount();
        if (remaining > 0) {
          return {
            ok: false,
            needsConfirmation: true,
            pendingCount: remaining,
            error: `Hay ${remaining} ${remaining === 1 ? 'cambio pendiente' : 'cambios pendientes'} sin subir a la nube.`,
          };
        }
      }
      stopSync();
      if (!session) return { ok: true };
      const token = session.accessToken;
      const provider = session.user?.provider;
      if (token && isOnline() && isConfigured()) {
        await request('/auth/v1/logout', { method: 'POST', token });
      }
      if (provider === 'google' && typeof nativeGoogleSignOut === 'function') {
        try { await nativeGoogleSignOut(); } catch {}
      }
      await wipeLocalAccountData();
      return { ok: true };
    }

    async function deleteAccount() {
      if (!session) return { ok: false, error: 'No hay ninguna sesión iniciada.' };
      if (!isConfigured()) return { ok: false, error: 'Instancia de Supabase no configurada.' };
      if (!isOnline()) return { ok: false, error: 'Necesitas conexión a internet para eliminar tu cuenta.' };
      const activeSession = await ensureValidSession();
      if (!activeSession) return { ok: false, error: 'Inicia sesión de nuevo antes de eliminar tu cuenta.' };
      const provider = activeSession.user?.provider;
      const res = await request('/functions/v1/delete-account', {
        method: 'POST',
        token: activeSession.accessToken,
        body: {},
      });
      if (!res.ok) return { ok: false, error: res.error };
      if (provider === 'google' && typeof nativeGoogleSignOut === 'function') {
        try { await nativeGoogleSignOut(); } catch {}
      }
      await wipeLocalAccountData();
      return { ok: true };
    }

    function subscribeStore() {
      if (storeUnsub) {
        storeUnsub();
        storeUnsub = null;
      }
      if (currentRoutinesStore?.subscribe) {
        storeUnsub = currentRoutinesStore.subscribe(() => scheduleSync());
      }
    }

    function bindRoutinesStore(store) {
      currentRoutinesStore = store;
      subscribeStore();
      emit();
    }

    function attachLifecycle() {
      lifecycleAttached = true;
      const cleanups = [];
      subscribeStore();
      cleanups.push(() => {
        lifecycleAttached = false;
        stopSync();
        if (storeUnsub) {
          storeUnsub();
          storeUnsub = null;
        }
      });
      if (seriesApi?.onSave) {
        cleanups.push(seriesApi.onSave(() => scheduleSync()));
      }
      if (typeof window !== 'undefined') {
        const onOnline = () => scheduleSync(150, 'online');
        const onOffline = () => {
          clearSyncTimer();
          if (session) status = 'offline';
          lastError = '';
          emit();
        };
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        cleanups.push(() => {
          window.removeEventListener('online', onOnline);
          window.removeEventListener('offline', onOffline);
        });
      }
      if (typeof document !== 'undefined') {
        const onVis = () => {
          if (document.hidden) clearSyncTimer();
          else if (session) scheduleSync(150, 'resume');
        };
        document.addEventListener('visibilitychange', onVis);
        cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
      }
      return () => cleanups.forEach(fn => { try { fn(); } catch {} });
    }

    loadLocalState();
    return {
      isConfigured,
      getState,
      getSession: () => (session ? JSON.parse(JSON.stringify(session)) : null),
      getPendingCount,
      subscribe,
      bindRoutinesStore,
      attachLifecycle,
      signUpWithEmail,
      signInWithEmail,
      signInWithIdToken,
      startOAuth,
      handleAuthCallback,
      updateDisplayName,
      sync,
      scheduleSync,
      signOut,
      deleteAccount,
    };
  }

  return {
    createClient,
    generatePkce,
    generateNoncePair,
    buildAuthorizeUrl,
    parseAuthCallbackUrl,
    authKey,
    syncKey,
    pkceKey,
  };
})();
