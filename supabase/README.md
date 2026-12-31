# Configuración de Supabase para Norma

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
3. Ejecuta [002_sync_permissions.sql](migrations/002_sync_permissions.sql) en el mismo proyecto. El resultado debe mostrar cuatro filas con todos los indicadores en `true`.
4. Ejecuta [003_profile_details.sql](migrations/003_profile_details.sql). Si ya aplicaste las dos primeras migraciones, basta con ejecutar esta última en el [SQL Editor](https://supabase.com/dashboard/project/_/sql/new). Comprueba que devuelve cinco columnas nuevas de `public.profiles`.

### Datos personales y foto

El nombre de usuario es el alias visible de Norma (`display_name`). El inicio de sesión sigue usando el proveedor de identidad o el correo. El editor permite modificar el nombre completo, el sexo, la altura y el peso. Al vaciar un valor opcional se guarda `null`.

La app convierte el recorte elegido por el usuario a JPEG de 320 × 320 píxeles. La copia reducida se guarda en `avatar_data_url` dentro de la fila privada del perfil, con la política `own_profile`. Se sincroniza únicamente cuando cambia el perfil. El archivo original permanece en el dispositivo. Si falta la migración 003, los datos nuevos quedan pendientes en el dispositivo y la app sigue sincronizando los entrenamientos.

### Si ya funciona el acceso con Google y aparece `permission denied for table profiles`

Si ya aplicaste la migración 001, abre el [SQL Editor de Supabase](https://supabase.com/dashboard/project/_/sql/new) del proyecto configurado en `www/supabase-config.js`, pega **solo el contenido completo del archivo 002** y pulsa **Run**. Se puede ejecutar de nuevo sin borrar datos. Si falta alguna tabla o la columna `politica` muestra `false`, revisa que sea el proyecto correcto y que [001_initial_schema.sql](migrations/001_initial_schema.sql) se haya aplicado por completo.

El rol `authenticated` necesita permisos de lectura, inserción y actualización en las cuatro tablas. Las políticas por fila limitan el acceso a los datos del usuario conectado. La migración retira los permisos directos a `anon` y reserva los borrados físicos para el servidor. Consulta los [permisos de la API de Supabase](https://supabase.com/docs/guides/api/securing-your-api).

Vuelve a la app con la sesión iniciada y abre **Perfil**. El estado debe pasar a **Sincronizado**. Si mantienes la app en primer plano, un fallo de permisos se vuelve a intentar al cabo de un minuto. Mientras haya cambios pendientes, conserva la sesión y los datos de la app en el dispositivo.

## 2. Configurar autenticación (Correo, Google y Apple)

En **Authentication → URL Configuration**:
- **Site URL:** la URL donde sirvas la PWA (p. ej. `https://tu-dominio.com` o `http://127.0.0.1:8000` en local).
- **Redirect URLs:** añade:
  - `app.normagym.coach://auth-callback` (para Android e iOS con Capacitor)
  - `http://127.0.0.1:8000/` (desarrollo web local)
  - tu dominio web de producción si aplica.

En **Authentication → Providers**:
- **Email:** activado (puedes desactivar *Confirm email* durante pruebas locales para iniciar sesión al instante).
- **Google:**
  - En **Client IDs** pega tu **Web Client ID** (y si compilas en iOS, añade también el **iOS Client ID** separado por comas).
  - En **Client Secret** pega el secreto del cliente web (solo requerido para el flujo web/navegador; el flujo nativo usa `id_token`).
- **Apple:** configura Services ID, Key ID, Team ID y Private Key desde Apple Developer (obligatorio en iOS si ofreces acceso con Google).

### Inicio de sesión nativo con Google (Android e iOS sin dominio propio)

Para que el selector nativo de Google muestre **Norma** y su logotipo (en lugar de `*.supabase.co`) incluso en el plan gratuito de Supabase, Norma usa `@capgo/capacitor-social-login` + `grant_type=id_token` con verificación criptográfica de `nonce` (SHA-256).

1. **Google Cloud Console → Pantalla de consentimiento de OAuth / Branding:**
   - Configura el nombre **Norma** y sube el logotipo.
   - Si está en modo *Prueba*, añade tus correos de prueba en **Público → Usuarios de prueba**.
2. **Cliente OAuth de tipo "Aplicación web"** (obligatorio en Android e iOS):
   - Copia su `Client ID` (`*.apps.googleusercontent.com`) y pégalo en `googleWebClientId` dentro de `forma/www/supabase-config.js` y en Supabase (**Providers → Google → Client IDs**).
3. **Cliente OAuth de tipo "Android"** (en el **mismo** proyecto de Google Cloud):
   - Obtén el `SHA-1` de tu keystore de desarrollo (y del de release / Play App Signing cuando publiques):
     ```bash
     cd forma/android && ./gradlew signingReport
     ```
   - Crea un ID de cliente OAuth de tipo **Android** con el nombre de paquete exacto de `forma/android/app/build.gradle` (`applicationId`) y ese `SHA-1`.
   - Este ID de Android solo vive en Google Cloud Console (no se pega en `googleWebClientId`).
4. **Cliente OAuth de tipo "iOS"** (solo si compilas en iOS):
   - Crea un ID de cliente OAuth de tipo **iOS** con el Bundle ID de la app.
   - Pega ese ID en `googleIosClientId` dentro de `forma/www/supabase-config.js` y añádelo también en Supabase (**Providers → Google → Client IDs**).
   - Al ejecutar `npm run ios`, `mobile.mjs` registra automáticamente `GIDClientID` y el esquema invertido en `Info.plist`.

> Si `googleWebClientId` está vacío (o en navegador web), Norma usa automáticamente el flujo OAuth PKCE por navegador como respaldo.

## 3. Desplegar la función de borrado de cuenta

Con la CLI de Supabase instalada:

```bash
supabase link --project-ref TU_PROJECT_REF
supabase functions deploy delete-account
```

Esta función valida el JWT del usuario y elimina su registro en `auth.users`, borrando en cascada todos sus datos (`ON DELETE CASCADE`), requisito obligatorio de App Store y Google Play.

## 4. Conectar las claves en Norma

Abre `forma/www/supabase-config.js` y rellena `url`, `anonKey` (disponibles en **Project Settings → API**) y `googleWebClientId` (tu Client ID web de Google Cloud):

```js
globalThis.FormaSupabaseConfig = {
  url: 'https://TU-PROYECTO.supabase.co',
  anonKey: 'TU_ANON_PUBLIC_KEY',
  redirectUrl: 'app.normagym.coach://auth-callback',
  webRedirectUrl: '',
  googleWebClientId: 'TU-WEB-CLIENT-ID.apps.googleusercontent.com',
  googleIosClientId: '',
};
```

> Nota: `anonKey` es la clave pública de cliente (nunca pongas la `service_role` key en la app). La seguridad recae en las políticas RLS de PostgreSQL.

## 5. Compilar en Android / iOS

Al ejecutar `npm run android` o `npm run ios` dentro de `forma/`, `mobile.mjs` sincroniza el plugin nativo de Google Sign-In (`@capgo/capacitor-social-login`), registra el esquema `app.normagym.coach://auth-callback` y, en iOS, añade automáticamente `GIDClientID` y el esquema inverso de Google si `googleIosClientId` está configurado.
