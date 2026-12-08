/**
 * Where TFT data comes from: the CARE API (`VITE_TFT_DATA=api`) or the
 * in-memory preview with sample data (default). With live data the screens
 * drop their "Data contoh" labels and the simulated role and Admin switches.
 */
export const TFT_LIVE_DATA = import.meta.env.VITE_TFT_DATA === 'api';
