// Configuración de tu instancia de Supabase.
// Rellena `url` y `anonKey` (Project Settings → API en Supabase) para activar
// el inicio de sesión (correo, Google, Apple) y la sincronización en la nube.
// Mientras estén vacíos, Norma funciona al 100 % en modo local (invitado).
globalThis.FormaSupabaseConfig = {
  url: '',
  anonKey: '',
  redirectUrl: 'app.normagym.coach://auth-callback',
  webRedirectUrl: '',
  // Client ID de tipo "Aplicación web" en Google Cloud Console (necesario para login nativo en Android e iOS).
  // Si está vacío, la app usa automáticamente el flujo web PKCE como respaldo.
  googleWebClientId: '',
  // Client ID de tipo "iOS" en Google Cloud Console (solo necesario para login nativo en iPhone/iPad).
  googleIosClientId: '',
};
