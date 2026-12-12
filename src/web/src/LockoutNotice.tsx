import { useEffect, useState } from 'react';
import { texts } from './i18n/es';

type Props = {
  seconds: number;
  onElapsed: () => void;
};

export function LockoutNotice({ seconds, onElapsed }: Props) {
  const [end] = useState(() => Date.now() + seconds * 1000);
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    let finished = false;

    function update() {
      if (finished) {
        return;
      }

      const left = Math.ceil((end - Date.now()) / 1000);

      if (left > 0) {
        setRemaining(left);
      } else {
        finished = true;
        clearInterval(interval);
        onElapsed();
      }
    }

    const interval = setInterval(update, 250);
    document.addEventListener('visibilitychange', update);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [end, onElapsed]);

  return (
    <p role="alert" className="notice-text">
      {texts.signInLockedLead}
      <span aria-live="off" className="countdown">
        {texts.signInLockedTime(remaining)}
      </span>
      .
    </p>
  );
}
