import { useEffect, useRef, useState } from 'react';
import { listLabels } from './api/listLabels';
import type { Label } from './api/label';
import { NewLabelForm } from './NewLabelForm';
import { texts } from './i18n/es';
import { sortLabels } from './labelRules';

type Props = {
  onSessionLost: () => void;
};

type LoadState = 'loading' | 'loaded' | 'failed' | 'retrying';

/** Las etiquetas creadas mientras cargaba se conservan, sin repetir ninguna de la respuesta. */
function mergeLoaded(current: Label[], loaded: Label[]): Label[] {
  const added = current.filter((label) => !loaded.some((other) => other.id === label.id));

  return [...added, ...loaded];
}

export function LabelPanel({ onSessionLost }: Props) {
  const [labels, setLabels] = useState<Label[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const retrying = useRef(false);
  const sessionLost = useRef(onSessionLost);

  useEffect(() => {
    sessionLost.current = onSessionLost;
  }, [onSessionLost]);

  useEffect(() => {
    let active = true;

    async function load() {
      const result = await listLabels();

      if (!active) {
        return;
      }

      const fromRetry = retrying.current;
      retrying.current = false;

      if (result.kind === 'ok') {
        setLabels((current) => mergeLoaded(current, result.labels));
        setLoadState('loaded');
        if (fromRetry) {
          headingRef.current?.focus();
        }
      } else if (result.kind === 'unauthorized') {
        sessionLost.current();
      } else {
        setLoadState('failed');
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [attempt]);

  function retry() {
    if (retrying.current) {
      return;
    }

    retrying.current = true;
    setLoadState('retrying');
    setAttempt((value) => value + 1);
  }

  function showCreated(label: Label) {
    setLabels((current) =>
      current.some((other) => other.id === label.id) ? current : [...current, label],
    );
  }

  return (
    <section className="labels" aria-labelledby="labels-heading">
      <h2 className="section-title" id="labels-heading" tabIndex={-1} ref={headingRef}>
        {texts.labelsHeading}
      </h2>

      <NewLabelForm onCreated={showCreated} onSessionLost={onSessionLost} />

      {(loadState === 'failed' || loadState === 'retrying') && (
        <div className="notice">
          {loadState === 'failed' && (
            <p role="alert" className="notice-text">
              {texts.loadLabelsFailed}
            </p>
          )}
          <button type="button" className="secondary-button" onClick={retry}>
            {texts.retry}
          </button>
        </div>
      )}

      {loadState === 'loaded' && labels.length === 0 && (
        <p className="empty-text">{texts.noLabels}</p>
      )}

      {labels.length > 0 && (
        <ul className="label-list" role="list" aria-labelledby="labels-heading">
          {sortLabels(labels).map((label) => (
            <li key={label.id} className="label-pill" data-color={label.color}>
              <span className="label-dot" aria-hidden="true" />
              {label.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
