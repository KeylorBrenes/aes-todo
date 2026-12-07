import { useRef, useState } from 'react';
import { signOut } from './api/signOut';
import { texts } from './i18n/es';

type Props = {
  onSignedOut: () => void;
};

export function SignOutButton({ onSignedOut }: Props) {
  const [failed, setFailed] = useState(false);
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current) {
      return;
    }

    submitting.current = true;
    setFailed(false);
    const closed = await signOut();
    submitting.current = false;

    if (closed) {
      onSignedOut();
    } else {
      setFailed(true);
    }
  }

  return (
    <>
      <button type="button" className="secondary-button" onClick={() => void submit()}>
        {texts.signOutButton}
      </button>

      {failed && (
        <p role="alert" className="notice-text">
          {texts.signOutFailed}
        </p>
      )}
    </>
  );
}
