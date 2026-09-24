import { useState, useId, useRef, type FormEvent } from 'react';
import { Save, X } from 'lucide-react';
import { ZodError } from 'zod';
import type { Field, RecordData, Resource } from '../../../shared/resources';
import { resourceSchema } from '../../../shared/validation';
import { ranks } from '../../../shared/permissions';
import { useQuery, useDebounce } from '../hooks/useQuery';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { api, ApiError, post, patch, queryString } from '../services/api';
import { Modal, Spinner } from './UI';
import { RouteForm } from './RouteForm';
import { wardenFormLayouts } from './wardenFormLayout';
import { usePendingImages } from '../hooks/usePendingImages';
import { Attachments } from './Attachments';
import { FactionLogoEditor } from './FactionLogoEditor';
import { FactionColorsEditor, type FactionColorItem } from './FactionColorsEditor';

interface Option {
  id: string;
  name: string;
  rank?: number;
}
export function ReferenceInput({
  field,
  value,
  label,
  fieldId,
  onChange,
  compact = false,
}: {
  field: Field;
  value: string;
  label?: string;
  fieldId?: string;
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [searchOpen, setSearchOpen] = useState(false);
  const search = useDebounce(q);
  const id = useId();
  const { data, loading, error } = useQuery<Option[]>(
    `/options/${field.ref}?${queryString({ q: search, page })}`,
  );
  return (
    <div className="reference-picker">
      {(!compact || searchOpen) && (
        <input
          aria-label={`${field.label} suchen`}
          placeholder={`${field.label} suchen …`}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      )}
      <select
        id={fieldId ?? id}
        aria-label={field.label}
        required={field.required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">
          {loading ? 'Wird geladen …' : compact ? 'Keine / auswählen' : 'Bitte auswählen'}
        </option>
        {value && !data?.some((o) => o.id === value) && (
          <option value={value}>{label ?? 'Zugeordneter Eintrag'}</option>
        )}
        {data?.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
            {option.rank ? ` · Rang ${option.rank}` : ''}
          </option>
        ))}
      </select>
      {compact && !searchOpen && data?.length === 50 && (
        <button type="button" className="text-link" onClick={() => setSearchOpen(true)}>
          Auswahl durchsuchen
        </button>
      )}
      {error && <small className="form-error">{error}</small>}
      {(page > 1 || data?.length === 50) && (
        <div className="reference-pages">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Zurück
          </button>
          <span>Auswahl {page}</span>
          <button type="button" disabled={data?.length !== 50} onClick={() => setPage(page + 1)}>
            Weitere
          </button>
        </div>
      )}
    </div>
  );
}

interface RecordFormProps {
  resource: Resource;
  record?: RecordData;
  defaults?: Record<string, unknown>;
  onClose: () => void;
  onSaved: (record: RecordData) => void;
}
export function RecordForm(props: RecordFormProps) {
  return props.resource.key === 'routes' ? (
    <RouteForm record={props.record} onClose={props.onClose} onSaved={props.onSaved} />
  ) : (
    <StandardRecordForm {...props} />
  );
}
function StandardRecordForm({
  resource,
  record,
  defaults = {},
  onClose,
  onSaved,
}: {
  resource: Resource;
  record?: RecordData;
  defaults?: Record<string, unknown>;
  onClose: () => void;
  onSaved: (record: RecordData) => void;
}) {
  const { can } = useAuth();
  const notify = useToast();
  const prefix = useId();
  const layout = wardenFormLayouts[resource.key];
  const pending = usePendingImages();
  const saved = useRef(record);
  const [persisted, setPersisted] = useState(false);
  const visibleFields = resource.fields.filter(
    (f) =>
      f.kind !== 'reference' ||
      can(`${f.ref}.view`) ||
      (f.ref === 'members' && can('members.lookup')),
  );
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      visibleFields.map((f) => {
        const value = record?.[f.key] ?? defaults[f.key] ?? f.default ?? '';
        return [f.key, f.kind === 'date' && value ? String(value).slice(0, 10) : value];
      }),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [logoChange, setLogoChange] = useState<File | null | undefined>();
  const [colors, setColors] = useState<FactionColorItem[]>(() =>
    Array.isArray(record?.colors) ? (record!.colors as FactionColorItem[]) : [],
  );
  function close() {
    if (busy) return;
    if (persisted && saved.current) onSaved(saved.current);
    else onClose();
  }
  async function change(field: Field, value: string) {
    setValues((prev) => ({ ...prev, [field.key]: value }));
    if (field.key === 'catalogId' && value) {
      try {
        const item = await api<RecordData>(`/sanction-catalog/${value}`);
        setValues((prev) => ({
          ...prev,
          name: item.name,
          description: item.description ?? '',
          amount: item.amount ?? 0,
          reason: item.description ?? '',
        }));
      } catch (e) {
        notify((e as Error).message, true);
      }
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErrors({});
    setFailure('');
    let recordSaved = false;
    try {
      // Validate identically to the server; date transforms are serialized by JSON.
      const input =
        resource.key === 'agreements' && !String(values.name ?? '').trim()
          ? { ...values, name: values.counterparty }
          : values;
      const formInput =
        layout?.showExtra === false
          ? Object.fromEntries(layout.fields.map((key) => [key, values[key]]))
          : input;
      const data =
        layout?.showExtra === false
          ? formInput
          : resourceSchema(resource, Boolean(saved.current)).parse(formInput);
      setBusy(true);
      const payload = resource.key === 'factions' ? { ...data, colors } : data;
      const result = saved.current
        ? await patch<RecordData>(`/${resource.key}/${saved.current.id}`, payload)
        : await post<RecordData>(`/${resource.key}`, payload);
      saved.current = result;
      recordSaved = true;
      setPersisted(true);
      if (layout?.images) await pending.upload(resource.key, result.id);
      if (resource.key === 'factions' && can('factions.manage') && logoChange !== undefined) {
        if (logoChange === null) {
          await api(`/factions/${result.id}/logo`, { method: 'DELETE' });
          result._logo = null;
        } else {
          const body = new FormData();
          body.append('file', logoChange);
          const logo = await api<{ id: string }>(`/factions/${result.id}/logo`, { method: 'POST', body });
          result._logo = logo.id;
        }
        setLogoChange(undefined);
      }
      notify(`${resource.singular} wurde gespeichert.`);
      onSaved(result);
    } catch (e) {
      if (e instanceof ZodError) {
        setErrors(e.flatten().fieldErrors as Record<string, string[]>);
        setFailure('Bitte die markierten Eingaben prüfen.');
        if (layout && e.issues.some((issue) => !layout.fields.includes(String(issue.path[0]))))
          setExpanded(true);
      } else {
        setFailure(
          resource.key === 'factions' && recordSaved && logoChange !== undefined
            ? `Die Fraktion ist gespeichert. Das Logo konnte nicht geändert werden: ${(e as Error).message} Bitte erneut speichern.`
            : saved.current && layout?.images
            ? `Der Eintrag ist gespeichert. ${(e as Error).message} Noch fehlende Bilder bleiben ausgewählt; erneut speichern setzt den Upload fort.`
            : (e as Error).message,
        );
        if (e instanceof ApiError) setErrors(e.fields);
      }
    } finally {
      setBusy(false);
    }
  }
  const renderField = (source: Field) => {
    const field = { ...source, ...layout?.overrides[source.key] };
    const id = `${prefix}-${field.key}`;
    const value = String(values[field.key] ?? '');
    return (
      <div key={field.key} className={`form-field ${field.kind === 'textarea' ? 'full' : ''}`}>
        <label htmlFor={id}>
          {field.label}
          {field.required && (
            <span className="required" aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </label>
        {field.kind === 'reference' ? (
          <ReferenceInput
            compact={Boolean(layout && layout.fields.includes(field.key))}
            fieldId={id}
            field={field}
            value={value}
            label={(record?._labels as Record<string, string> | undefined)?.[field.key]}
            onChange={(v) => void change(field, v)}
          />
        ) : field.kind === 'textarea' ? (
          <textarea
            aria-label={field.label}
            id={id}
            placeholder={field.placeholder}
            rows={3}
            maxLength={20000}
            value={value}
            onChange={(e) => void change(field, e.target.value)}
          />
        ) : field.kind === 'select' || field.kind === 'rank' ? (
          <select
            aria-label={field.label}
            id={id}
            value={value}
            onChange={(e) => void change(field, e.target.value)}
          >
            {field.kind === 'rank'
              ? ranks.map((rank, i) => (
                  <option value={i + 1} key={rank}>
                    {i + 1} · {rank}
                  </option>
                ))
              : field.options?.map((option) => <option key={option}>{option}</option>)}
          </select>
        ) : (
          <input
            aria-label={field.label}
            id={id}
            required={field.required}
            placeholder={field.placeholder}
            type={
              field.kind === 'date'
                ? 'date'
                : ['money', 'number'].includes(field.kind)
                  ? 'number'
                  : field.kind === 'phone'
                    ? 'tel'
                    : field.kind === 'url'
                      ? 'url'
                      : 'text'
            }
            step={field.kind === 'money' ? '.01' : field.kind === 'number' ? '1' : undefined}
            min={field.kind === 'money' ? 0 : field.kind === 'number' ? 1 : undefined}
            max={field.max}
            maxLength={
              source.kind === 'textarea'
                ? 20000
                : field.kind === 'url'
                  ? 2048
                  : field.kind === 'phone'
                    ? 40
                    : 200
            }
            value={value}
            onChange={(e) => void change(field, e.target.value)}
            aria-invalid={Boolean(errors[field.key])}
          />
        )}
        <small className="field-error" id={`${id}-error`}>
          {errors[field.key]?.join(' ')}
        </small>
      </div>
    );
  };
  return (
    <Modal
      title={
        !record && layout
          ? layout.title
          : `${resource.singular} ${record ? 'bearbeiten' : 'anlegen'}`
      }
      onClose={close}
      wide
    >
      <form onSubmit={submit}>
        <fieldset className="compact-form-fields" disabled={busy}>
          {resource.key === 'factions' && can('factions.manage') && (
            <>
              <FactionLogoEditor
                id={saved.current?.id ?? ''}
                name={String(values.name ?? '')}
                logo={typeof saved.current?._logo === 'string' ? saved.current._logo : null}
                change={logoChange}
                onChange={setLogoChange}
              />
              <FactionColorsEditor colors={colors} onChange={setColors} />
            </>
          )}
          <div className="form-grid">
            {(layout
              ? layout.fields
                  .map((key) => visibleFields.find((f) => f.key === key))
                  .filter((f): f is Field => Boolean(f))
              : visibleFields
            ).map(renderField)}
          </div>
          {layout?.images && (
            <div className="form-field compact-image-field">
              <label htmlFor={prefix + '-images'}>{layout.images.label}</label>
              <input
                id={prefix + '-images'}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  try {
                    pending.select(e.target.files);
                    setFailure('');
                  } catch (error) {
                    setFailure((error as Error).message);
                  }
                  e.target.value = '';
                }}
              />
              <p className="form-hint">{layout.images.hint} JPEG, PNG oder WEBP ? bis 10 MB.</p>
              <div className="route-image-selection">
                {pending.images.map((image) => (
                  <div key={image.key}>
                    <img src={image.url} alt={image.file.name} />
                    <span>{image.file.name}</span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={image.file.name + ' aus Auswahl entfernen'}
                      onClick={() => pending.remove(image.key)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {layout?.showExtra !== false && layout && (
            <details
              className="route-extra"
              open={expanded}
              onToggle={(e) => setExpanded(e.currentTarget.open)}
            >
              <summary>Weitere Angaben</summary>
              <div className="form-grid">
                {visibleFields.filter((f) => !layout.fields.includes(f.key)).map(renderField)}
              </div>
            </details>
          )}
        </fieldset>
        {resource.key === 'contributions' && (
          <p className="form-hint">
            Offener Betrag und Zahlungsstatus werden automatisch berechnet. Eine Befreiung bleibt
            bestehen, bis du sie aufhebst.
          </p>
        )}
        {failure && (
          <p role="alert" className="form-error">
            {failure}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={close}>
            Abbrechen
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? <Spinner /> : <Save size={16} />}
            {resource.key === 'sanctions' ? 'Sanktion speichern' : 'Speichern'}
          </button>
        </div>
      </form>
      {layout?.images && record && (
        <Attachments entityType={resource.key} entityId={record.id} manage={!busy} />
      )}
    </Modal>
  );
}
