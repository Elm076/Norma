# Configuración de Supabase para Forma

La aplicación está lista para funcionar en modo **Local-First** (como invitado sin cuenta) y conectarse a tu instancia de Supabase en cuanto pegues tus claves.

## 1. Crear proyecto y tablas

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Abre **SQL Editor** y ejecuta el contenido completo de `supabase/migrations/001_initial_schema.sql`.
   Esto crea:
   - `public.profiles`
   - `public.routines` (con `deleted_at` para borrado lógico anti-zombi)
   - `public.series_history` (métricas de cámara + `metrics` en `jsonb`, sin vídeos)
   - `public.workout_logs` (entrenamientos completos sin blobs de vídeo)
   - Políticas **RLS** por usuario (`auth.uid() = user_id`), triggers de reloj de servidor y creación automática de perfil.

## 2. Configurar autenticación (Correo, Google y Apple)

En **Authentication → URL Configuration**:
- **Site URL:** la URL donde sirvas la PWA (p. ej. `https://tu-dominio.com` o `http://127.0.0.1:8000` en local).
- **Redirect URLs:** añade:
  - `app.formagym.coach://auth-callback` (para Android e iOS con Capacitor)
  - `http://127.0.0.1:8000/` (desarrollo web local)
  - tu dominio web de producción si aplica.

En **Authentication → Providers**:
- **Email:** activado (puedes desactivar *Confirm email* durante pruebas locales para iniciar sesión al instante).
- **Google:** pega tu Client ID y Client Secret de Google Cloud Console.
- **Apple:** configura Services ID, Key ID, Team ID y Private Key desde Apple Developer (obligatorio en iOS si ofreces acceso con Google).

## 3. Desplegar la función de borrado de cuenta

Con la CLI de Supabase instalada:

```bash
supabase link --project-ref TU_PROJECT_REF
supabase functions deploy delete-account
```

Esta función valida el JWT del usuario y elimina su registro en `auth.users`, borrando en cascada todos sus datos (`ON DELETE CASCADE`), requisito obligatorio de App Store y Google Play.

## 4. Conectar las claves en Forma

Abre `forma/www/supabase-config.js` y rellena `url` y `anonKey` (disponibles en **Project Settings → API**):

```js
globalThis.FormaSupabaseConfig = {
  url: 'https://TU-PROYECTO.supabase.co',
  anonKey: 'TU_ANON_PUBLIC_KEY',
  redirectUrl: 'app.formagym.coach://auth-callback',
  webRedirectUrl: '',
};
```

> Nota: `anonKey` es la clave pública de cliente (nunca pongas la `service_role` key en la app). La seguridad recae en las políticas RLS de PostgreSQL.

## 5. Compilar en Android / iOS con deep links OAuth

Al ejecutar `npm run android` o `npm run ios` dentro de `forma/`, `mobile.mjs` registra automáticamente el esquema `app.formagym.coach://auth-callback` en `AndroidManifest.xml` e `Info.plist`. Si instalas `@capacitor/browser`, el flujo OAuth usará Custom Tabs / ASWebAuthenticationSession del sistema automáticamente.
