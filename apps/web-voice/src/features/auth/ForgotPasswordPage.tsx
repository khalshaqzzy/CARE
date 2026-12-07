import { useAuth } from '@care/frontend-core';
import { Alert, Button, Card, Input, Stack } from '@care/ui';
import { ArrowLeft, ArrowRight, LockKeyhole, Shield, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthReveal } from './AuthReveal';
import {
  BirthDateFields,
  birthDateIso,
  emptyBirthDate,
  type BirthDateValue,
} from './BirthDateFields';
import { authFailureMessage } from './messages';

export function ForgotPasswordPage() {
  const { transport, clearAfterReset } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [noReg, setNoReg] = useState((location.state as { noReg?: string } | null)?.noReg ?? '');
  const [eligible, setEligible] = useState<boolean | null>(null);
  const [birthDate, setBirthDate] = useState<BirthDateValue>(emptyBirthDate);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const identifierRef = useRef<HTMLInputElement>(null);
  const version = useRef(0);
  useEffect(
    () => () => {
      version.current += 1;
    },
    [],
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const requestVersion = ++version.current;
    setPending(true);
    try {
      if (eligible !== true) {
        const result = await transport.resetEligibility(noReg);
        if (version.current === requestVersion) setEligible(result.eligible);
        return;
      }
      const date = birthDateIso(birthDate);
      if (!date) {
        setError('Pilih tanggal lahir yang valid.');
        return;
      }
      await transport.resetPassword(noReg, date);
      await clearAfterReset();
      if (version.current !== requestVersion) return;
      void navigate('/login', { replace: true, state: { noReg, resetSuccess: true } });
    } catch (cause) {
      if (version.current === requestVersion) setError(authFailureMessage(cause, 'reset'));
    } finally {
      setPending(false);
    }
  }
  function editIdentifier() {
    version.current += 1;
    // Commit the reset before focusing so the identifier is editable when the
    // focus lands; iOS/Safari will not raise the keyboard on a read-only field.
    flushSync(() => {
      setEligible(null);
      setBirthDate(emptyBirthDate);
      setError('');
    });
    identifierRef.current?.focus();
  }
  return (
    <main className="auth-layout auth-layout--recovery auth-layout--password">
      <section className="auth-brand auth-brand--security">
        <span className="auth-brand__badge" aria-hidden="true">
          <LockKeyhole size={22} />
        </span>
        <h1>Keamanan akun</h1>
        <p>Atur ulang password dengan No. Reg dan tanggal lahir.</p>
        <Shield className="auth-brand__watermark" aria-hidden="true" />
      </section>
      <Card variant="raised" className="auth-card">
        <Stack gap="lg">
          <div>
            <Link
              to="/login"
              state={{ noReg }}
              className="auth-back auth-back--login auth-text-link"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              Kembali ke halaman masuk
            </Link>
            <h2>Lupa password</h2>
          </div>
          {error ? (
            <Alert tone="danger" title="Password belum direset">
              {error}
            </Alert>
          ) : null}
          <form className="auth-form" onSubmit={submit}>
            <Input
              ref={identifierRef}
              label="No. Reg"
              placeholder="Masukkan No. Reg Anda"
              leading={<UserRound size={18} />}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={64}
              required
              value={noReg}
              readOnly={eligible !== null || pending}
              onChange={(event) => setNoReg(event.target.value)}
            />
            {eligible !== null ? (
              <div className="auth-step-heading">
                <Button type="button" variant="ghost" disabled={pending} onClick={editIdentifier}>
                  Ubah No. Reg
                </Button>
              </div>
            ) : null}
            {eligible === false ? (
              <Alert tone="info" title="Reset belum tersedia">
                Reset Password belum tersedia untuk akun Anda.
              </Alert>
            ) : null}
            <AuthReveal open={eligible === true}>
              <BirthDateFields value={birthDate} onChange={setBirthDate} disabled={pending} />
            </AuthReveal>
            {eligible !== false ? (
              <Button className="auth-submit" type="submit" loading={pending}>
                {eligible ? 'Reset password' : 'Lanjutkan'}
                <ArrowRight size={18} aria-hidden="true" />
              </Button>
            ) : null}
          </form>
        </Stack>
      </Card>
    </main>
  );
}
