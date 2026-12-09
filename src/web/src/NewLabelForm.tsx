import { useRef, useState, type FormEvent } from 'react';
import { createLabel } from './api/createLabel';
import { LABEL_COLORS, type Label, type LabelColor } from './api/label';
import { texts } from './i18n/es';
import { checkLabelName, type LabelNameError } from './labelRules';

type Props = {
  onCreated: (label: Label) => void;
  onSessionLost: () => void;
};

type FieldError = LabelNameError | 'taken';

const DEFAULT_COLOR: LabelColor = 'tomato';

const errorText: Record<FieldError, string> = {
  required: texts.labelRequired,
  length: texts.labelTooLong,
  taken: texts.labelTaken,
};

export function NewLabelForm({ onCreated, onSessionLost }: Props) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<LabelColor>(DEFAULT_COLOR);
  const [error, setError] = useState<FieldError | null>(null);
  const [failed, setFailed] = useState(false);
  const [announced, setAnnounced] = useState(false);
  const [sending, setSending] = useState(false);
  const fieldRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting.current) {
      return;
    }

    setError(null);
    setFailed(false);
    setAnnounced(false);

    const invalid = checkLabelName(name);
    if (invalid !== null) {
      setError(invalid);
      fieldRef.current?.focus();
      return;
    }

    submitting.current = true;
    setSending(true);
    const result = await createLabel(name, color);
    submitting.current = false;
    setSending(false);

    if (result.kind === 'created') {
      onCreated(result.label);
      setName('');
      setColor(DEFAULT_COLOR);
      setAnnounced(true);
      fieldRef.current?.focus();
    } else if (result.kind === 'taken') {
      setError('taken');
      fieldRef.current?.focus();
    } else if (result.kind === 'unauthorized') {
      onSessionLost();
    } else {
      setFailed(true);
    }
  }

  return (
    <form className="card form" noValidate onSubmit={(event) => void submit(event)}>
      <div className="field">
        <label htmlFor="new-label">{texts.newLabelLabel}</label>
        <input
          id="new-label"
          type="text"
          ref={fieldRef}
          value={name}
          readOnly={sending}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'new-label-error' : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {error && (
          <p id="new-label-error" className="field-error">
            {errorText[error]}
          </p>
        )}
      </div>

      <fieldset className="color-options">
        <legend>{texts.labelColorLegend}</legend>
        {LABEL_COLORS.map((key) => (
          <label key={key} className="color-option" data-color={key}>
            <input
              type="radio"
              name="label-color"
              value={key}
              checked={color === key}
              onChange={() => setColor(key)}
            />
            <span className="label-dot" aria-hidden="true" />
            <span className="color-name">{texts.labelColorNames[key]}</span>
          </label>
        ))}
      </fieldset>

      <button type="submit" className="action-button">
        {texts.createLabelButton}
      </button>

      {failed && (
        <p role="alert" className="notice-text">
          {texts.createLabelFailed}
        </p>
      )}

      <p aria-live="polite" className="visually-hidden">
        {announced ? texts.labelCreated : ''}
      </p>
    </form>
  );
}
