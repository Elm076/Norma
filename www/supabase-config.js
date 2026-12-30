// Configuración de tu instancia de Supabase.
// Rellena `url` y `anonKey` (Project Settings → API en Supabase) para activar
// el inicio de sesión (correo, Google, Apple) y la sincronización en la nube.
// Mientras estén vacíos, Forma funciona al 100 % en modo local (invitado).
globalThis.FormaSupabaseConfig = {
  url: '',
  anonKey: '',
  redirectUrl: 'app.formagym.coach://auth-callback',
  webRedirectUrl: '',
};
