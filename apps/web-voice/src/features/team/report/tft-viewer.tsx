import { createContext, useContext } from 'react';
import type { TftViewer } from './tft-records';

const ViewerContext = createContext<TftViewer | null>(null);

/**
 * The signed-in account TFT screens decide ownership with, plus the
 * SIMULATED Admin flag (preview only). The service enforces the same rules
 * again on every change.
 */
export const TftViewerProvider = ViewerContext.Provider;

export function useTftViewer() {
  return useContext(ViewerContext);
}
