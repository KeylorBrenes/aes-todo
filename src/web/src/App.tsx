import { useEffect, useRef, useState } from 'react';
import { checkHealth } from './api/health';
import { getSession } from './api/session';
import { CreateAccountForm } from './CreateAccountForm';
import { LabelPanel } from './LabelPanel';
import { SignInForm } from './SignInForm';
import { SignOutButton } from './SignOutButton';
import { TaskPanel } from './TaskPanel';
import { texts } from './i18n/es';

type ConnectionState = 'checking' | 'ok' | 'error';

type SessionView = { accountExists: boolean; username: string | null };

const statusText: Record<ConnectionState, string> = {
  checking: texts.checking,
  ok: texts.connected,
  error: '',
};

export function App() {
  const [state, setState] = useState<ConnectionState>('checking');
  const [attempt, setAttempt] = useState(0);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const retryInProgress = useRef(false);
  const changedByForm = useRef(false);
  const [session, setSession] = useState<SessionView>({ accountExists: false, username: null });
  const [focusSignInOnMount, setFocusSignInOnMount] = useState(false);
  const [draft, setDraft] = useState('');
  const [edits, setEdits] = useState<ReadonlyMap<number, string>>(new Map());

  useEffect(() => {
    let active = true;

    async function connect() {
      const healthy = await checkHealth();
      const result = healthy ? await getSession() : null;

      if (!active) {
        return;
      }

      if (result?.kind === 'ok') {
        setSession({ accountExists: result.accountExists, username: result.username });
        setState('ok');
      } else {
        setState('error');
      }
    }

    void connect();

    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (changedByForm.current && session.accountExists) {
      changedByForm.current = false;
      resultRef.current?.focus();
    }
  }, [session]);

  useEffect(() => {
    if (!retryInProgress.current) {
      return;
    }

    if (state === 'error') {
      retryInProgress.current = false;
      retryButtonRef.current?.focus();
    } else if (state === 'ok') {
      retryInProgress.current = false;
      statusRef.current?.focus();
    }
  }, [state]);

  function retry() {
    retryInProgress.current = true;
    statusRef.current?.focus();
    setState('checking');
    setAttempt((value) => value + 1);
  }

  function showSession(next: SessionView) {
    changedByForm.current = next.username !== null;
    setSession(next);
  }

  function showSignIn() {
    setFocusSignInOnMount(true);
    showSession({ accountExists: true, username: null });
  }

  function changeEdit(id: number, text: string | null) {
    setEdits((current) => {
      const next = new Map(current);

      if (text === null) {
        next.delete(id);
      } else {
        next.set(id, text);
      }

      return next;
    });
  }

  function signOutDone() {
    setDraft('');
    setEdits(new Map());
    showSignIn();
  }

  const signedIn = state === 'ok' && session.accountExists && session.username !== null;

  return (
    <main className={signedIn ? 'page page-tasks' : 'page'}>
      <section className="card">
        <h1 className="title">{texts.appName}</h1>

        <p
          className={statusText[state] === '' ? 'status status-empty' : 'status'}
          role="status"
          ref={statusRef}
          tabIndex={-1}
        >
          {statusText[state]}
        </p>

        {state === 'error' && (
          <div className="notice">
            <p className="notice-text" role="alert">
              {texts.disconnected}
            </p>
            <button type="button" className="action-button" onClick={retry} ref={retryButtonRef}>
              {texts.retry}
            </button>
          </div>
        )}

        {state === 'ok' && !session.accountExists && (
          <CreateAccountForm
            onCreated={(username) => showSession({ accountExists: true, username })}
            onExists={showSignIn}
          />
        )}

        {state === 'ok' && session.accountExists && session.username === null && (
          <SignInForm
            focusOnMount={focusSignInOnMount}
            onSignedIn={(username) => showSession({ accountExists: true, username })}
          />
        )}

        {state === 'ok' && session.accountExists && session.username !== null && (
          <>
            <p className="screen-text" tabIndex={-1} ref={resultRef}>
              {texts.signedInAs(session.username)}
            </p>
            <SignOutButton onSignedOut={signOutDone} />
          </>
        )}
      </section>

      {signedIn && (
        <TaskPanel
          draft={draft}
          onDraftChange={setDraft}
          edits={edits}
          onEditChange={changeEdit}
          onSessionLost={showSignIn}
        />
      )}
      {signedIn && <LabelPanel onSessionLost={showSignIn} />}
    </main>
  );
}
