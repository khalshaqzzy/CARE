import { HeartHandshake } from 'lucide-react';

/** Official Time for Team colour (`--tft-warm`). */
export const TFT_LOGO_COLOR = '#f97316';

/**
 * The official Time for Team logo: an orange heart-handshake outline. Every
 * TFT surface (CARE Home card, TFT header) draws it from here so it stays one mark.
 */
export function TftLogo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <HeartHandshake
      className={className}
      size={size}
      color={TFT_LOGO_COLOR}
      strokeWidth={2.25}
      aria-hidden="true"
      focusable="false"
    />
  );
}
