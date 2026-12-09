import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { signIn } from './api/signIn';
import { LockoutNotice } from './LockoutNotice';
import { texts } from './i18n/es';

type Props = {
  onSignedIn: (username: string) => void;
  focusOnMount: boolean;
};

type FieldErrors = { username?: boolean; password?: boolean };

type Notice =
  | null
  | { kind: 'rejected' }
  | { kind: 'locked'; retryAfter: number; id: number }
  | { kind: 'failed' };

type NoticeText = Exclude<Notice, null | { kind: 'locked' }>;

function noticeText(notice: NoticeText): string {
  if (notice.kind === 'rejected') {
    return texts.signInRejected;
  }

  return texts.signInFailed;
}

export function SignInForm({ onSignedIn, focusOnMount }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [waitOver, setWaitOver] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const lockouts = useRef(0);

  const finishLockout = useCallback(() => {
    setNotice(null);
    setWaitOver(true);
  }, []);

  useEffect(() => {
    if (focusOnMount) {
      usernameRef.current?.focus();
    }
  }, [focusOnMount]);

  function focusFirstError(nextErrors: FieldErrors) {
    if (nextErrors.username) {
      usernameRef.current?.focus();
    } else if (nextErrors.password) {
      passwordRef.current?.focus();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting.current) {
      return;
    }

    submitting.current = true;
    setNotice((current) => (current?.kind === 'locked' ? current : null));
    setWaitOver(false);

    const nextErrors: FieldErrors = {};
    if (username === '') {
      nextErrors.username = true;
    }
    if (password === '') {
      nextErrors.password = true;
    }

    if (nextErrors.username || nextErrors.password) {
      submitting.current = false;
      setErrors(nextErrors);
      focusFirstError(nextErrors);
      return;
    }

    setErrors({});
    const result = await signIn(username, password);
    submitting.current = false;
    setWaitOver(false);

    if (result.kind === 'signedIn') {
      onSignedIn(result.username);
    } else if (result.kind === 'rejected') {
      setPassword('');
      setNotice({ kind: 'rejected' });
      passwordRef.current?.focus();
    } else if (result.kind === 'locked') {
      setPassword('');
      lockouts.current += 1;
      setNotice({ kind: 'locked', retryAfter: result.retryAfter, id: lockouts.current });
    } else {
      setNotice({ kind: 'failed' });
    }
  }

  return (
    <>
      <h2 className="section-title">{texts.signInHeading}</h2>

      <form className="form" noValidate onSubmit={(event) => void submit(event)}>
        <div className="field">
          <label htmlFor="signin-username">{texts.usernameLabel}</label>
          <input
            id="signin-username"
            ref={usernameRef}
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            aria-invalid={errors.username ? 'true' : undefined}
            aria-describedby={errors.username ? 'signin-username-error' : undefined}
            onChange={(event) => setUsername(event.target.value)}
          />
          {errors.username && (
            <p id="signin-username-error" className="field-error">
              {texts.usernameRequired}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="signin-password">{texts.passwordLabel}</label>
          <input
            id="signin-password"
            ref={passwordRef}
            type={passwordVisible ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            aria-invalid={errors.password ? 'true' : undefined}
            aria-describedby={errors.password ? 'signin-password-error' : undefined}
            onChange={(event) => setPassword(event.target.value)}
          />
          {errors.password && (
            <p id="signin-password-error" className="field-error">
              {texts.passwordRequired}
            </p>
          )}
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={() => setPasswordVisible((visible) => !visible)}
        >
          {passwordVisible ? texts.hidePassword : texts.showPassword}
        </button>

        <button type="submit" className="action-button">
          {texts.signInButton}
        </button>

        {notice?.kind === 'locked' ? (
          <LockoutNotice key={notice.id} seconds={notice.retryAfter} onElapsed={finishLockout} />
        ) : (
          notice && (
            <p role="alert" className="notice-text">
              {noticeText(notice)}
            </p>
          )
        )}

        <p className="visually-hidden" aria-live="polite">
          {waitOver ? texts.signInWaitOver : ''}
        </p>
      </form>
    </>
  );
}
