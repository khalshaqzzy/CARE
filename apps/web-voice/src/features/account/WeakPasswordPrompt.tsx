import { useAuth } from '@care/frontend-core';
import { Button, Dialog } from '@care/ui';
import { Check, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PASSWORD_RULES } from './password-strength';

const SNOOZE_KEY_PREFIX = 'care.weak-password-snooze.';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

function snoozedUntil(accountId: string) {
  try {
    return Number(window.localStorage.getItem(SNOOZE_KEY_PREFIX + accountId) ?? 0);
  } catch {
    return 0;
  }
}

function snooze(accountId: string) {
  try {
    window.localStorage.setItem(SNOOZE_KEY_PREFIX + accountId, String(Date.now() + SNOOZE_MS));
  } catch {
    // Best-effort: without storage the prompt simply returns next visit.
  }
}

/**
 * The last password sign-in used a password the policy now refuses
 * (ADR-0089 §7). Existing passwords are never force-reset, so this only
 * suggests a change; "Nanti saja" hides it for 7 days on this device.
 */
export function WeakPasswordPrompt() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const accountId = session?.account.id;
  const [open, setOpen] = useState(
    () =>
      !!session?.passwordUpdateSuggested &&
      !session.passwordChangeRequired &&
      !!accountId &&
      snoozedUntil(accountId) < Date.now(),
  );
  if (!accountId) return null;
  const later = () => {
    snooze(accountId);
    setOpen(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : later())}
      title="Perbarui password Anda"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={later}>
            Nanti saja
          </Button>
          <Button
            onClick={() => {
              setOpen(false);
              void navigate('/change-password');
            }}
          >
            Ganti password
          </Button>
        </>
      }
    >
      <p className="dialog-copy weak-password-copy">
        <ShieldAlert size={20} aria-hidden="true" />
        Password Anda mudah ditebak. Ganti agar akun lebih aman.
      </p>
      <p className="weak-password-rules__title">Password baru harus:</p>
      <ul className="password-rules password-rules--static">
        {PASSWORD_RULES.map((rule) => (
          <li key={rule}>
            <Check size={14} aria-hidden="true" />
            {rule}
          </li>
        ))}
      </ul>
      <p className="weak-password-rules__note">Kekuatan password terlihat saat Anda mengetik.</p>
    </Dialog>
  );
}
