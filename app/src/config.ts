// Solo valores públicos: acaban dentro del build (PRD 10.6).
// Expo sustituye únicamente las lecturas literales `process.env.EXPO_PUBLIC_X`.
export const config = {
  apiUrl: (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, ''),
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
  modoSimulado: process.env.EXPO_PUBLIC_MODO_SIMULADO === '1',
};

export const faltaConfig =
  !config.modoSimulado && (!config.apiUrl || !config.googleWebClientId);
