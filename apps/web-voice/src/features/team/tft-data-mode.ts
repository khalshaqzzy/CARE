/**
 * Where TFT data comes from: the CARE API (every production build, and
 * development with `VITE_TFT_DATA=api`) or the in-memory preview with sample
 * data (development only). With live data the screens drop their "Data contoh"
 * labels and the simulated role and Admin switches.
 */
export const TFT_LIVE_DATA = import.meta.env.PROD || import.meta.env.VITE_TFT_DATA === 'api';
