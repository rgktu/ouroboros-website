import { useEffect, useId, useState } from 'react';
import { FactionLogo } from './FactionLogo';

export function FactionLogoEditor({
  id,
  name,
  logo,
  change,
  onChange,
}: {
  id: string;
  name: string;
  logo: string | null;
  change: File | null | undefined;
  onChange: (value: File | null) => void;
}) {
  const inputId = useId();
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!change) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(change);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [change]);
  const hasLogo = Boolean(change || (change === undefined && logo));
  return (
    <section className="faction-logo-editor" aria-labelledby={inputId + '-title'}>
      <div className="section-heading">
        <h2 id={inputId + '-title'}>Fraktionslogo</h2>
      </div>
      <div className="faction-logo-controls">
        <div className="card-visual faction-visual faction-logo-preview">
          {change && preview ? (
            <img className="faction-logo-image" src={preview} alt={`Logo-Vorschau ${name}`} />
          ) : (
            <FactionLogo id={id} name={name} logo={change === undefined ? logo : null} />
          )}
        </div>
        <div className="form-field">
          <label htmlFor={inputId}>{hasLogo ? 'Logo ersetzen' : 'Logo auswählen'}</label>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              if (
                !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
                file.size > 10 * 1024 * 1024
              ) {
                setError('Erlaubt sind JPEG, PNG und WEBP mit höchstens 10 MB.');
                return;
              }
              setError('');
              onChange(file);
            }}
          />
          <p className="form-hint">
            JPEG, PNG oder WEBP · bis 10 MB. Änderungen werden mit „Speichern“ übernommen.
          </p>
          {hasLogo && (
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                onChange(null);
                setError('');
              }}
            >
              Logo entfernen
            </button>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
