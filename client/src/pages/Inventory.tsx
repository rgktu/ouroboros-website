import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import type {
  InventoryItem,
  InventoryMovement,
  InventoryPage as InventoryData,
} from '../../../shared/inventory';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { useDebounce, useQuery } from '../hooks/useQuery';
import { patch, post, queryString } from '../services/api';
import {
  Empty,
  ErrorState,
  Modal,
  PageHeading,
  Pagination,
  Skeleton,
  Spinner,
  dateTime,
} from '../components/UI';

const quantity = (value: string | number) =>
  Number(value).toLocaleString('de-DE', { maximumFractionDigits: 2 });
type Editor = {
  kind: 'create' | 'edit' | 'in' | 'out' | 'minimum' | 'history';
  item?: InventoryItem;
};
export function InventoryPage() {
  const { can } = useAuth();
  const { id } = useParams();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const search = useDebounce(q);
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Editor | null>(null);
  const allowed = can('inventory.view');
  const manage = can('inventory.manage');
  const { data, loading, error, reload } = useQuery<InventoryData>(
    allowed ? `/inventory?${queryString({ q: search, category, status, page })}` : null,
  );
  const detail = useQuery<InventoryItem>(allowed && id ? `/inventory/${id}` : null);
  if (!allowed) return <ErrorState message="Keine Berechtigung für den Lagerbestand." />;
  return (
    <>
      <PageHeading
        title="Lagerbestand"
        eyebrow="LEADERSHIP · LOGISTIK"
        description="Aktueller Lagerbestand der Organisation."
        action={
          manage && (
            <button className="button primary" onClick={() => setEditor({ kind: 'create' })}>
              <Plus size={17} />
              Artikel einlagern
            </button>
          )
        }
      />
      {data && (
        <div className="stats-grid three">
          <div className="stat">
            <span>Artikel</span>
            <strong>{data.summary.articles}</strong>
          </div>
          <div className="stat">
            <span>Kategorien</span>
            <strong>{data.summary.categories}</strong>
          </div>
          <div className="stat">
            <span>Unter Mindestbestand</span>
            <strong className={data.summary.low ? 'stock-warning' : 'green-text'}>
              {data.summary.low}
            </strong>
          </div>
        </div>
      )}
      <section className="list-section">
        <div className="list-toolbar">
          <h2>Bestand</h2>
          <div className="filter-actions">
            <select
              aria-label="Kategorie filtern"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Alle Kategorien</option>
              {data?.categories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
            <input
              aria-label="Artikel suchen"
              placeholder="Artikel suchen …"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
        <div className="tabs inventory-filters">
          {[
            ['', 'Alle'],
            ['low', 'Niedriger Bestand'],
            ['empty', 'Leer'],
          ].map(([value, label]) => (
            <button
              key={value}
              className={status === value ? 'active' : ''}
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <Skeleton />
        ) : !data?.items.length ? (
          <Empty
            title={q || category || status ? 'Keine passenden Artikel' : 'Das Lager ist leer'}
            text={
              q || category || status
                ? 'Passe deine Suche oder die Filter an.'
                : 'Füge den ersten Eintrag hinzu.'
            }
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Bezeichnung</th>
                  <th>Kategorie</th>
                  <th>Menge</th>
                  <th>Einheit</th>
                  <th>Mindestbestand</th>
                  <th>Status</th>
                  <th>Zuletzt geändert</th>
                  <th>Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td>{item.category}</td>
                    <td>{quantity(item.quantity)}</td>
                    <td>{item.unit}</td>
                    <td>{quantity(item.minimumStock)}</td>
                    <td>
                      <span className={`stock-status stock-${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                    </td>
                    <td>{dateTime(item.updatedAt)}</td>
                    <td>
                      <div className="inventory-actions">
                        {manage && (
                          <>
                            <button
                              className="button secondary"
                              onClick={() => setEditor({ kind: 'in', item })}
                            >
                              + Bestand
                            </button>
                            <button
                              className="button secondary"
                              onClick={() => setEditor({ kind: 'out', item })}
                            >
                              − Bestand
                            </button>
                            <button
                              className="text-button"
                              onClick={() => setEditor({ kind: 'edit', item })}
                            >
                              Bearbeiten
                            </button>
                            <button
                              className="text-button"
                              onClick={() => setEditor({ kind: 'minimum', item })}
                            >
                              {Number(item.minimumStock) > 0
                                ? 'Mindestbestand ändern'
                                : 'Mindestbestand festlegen'}
                            </button>
                          </>
                        )}
                        <button
                          className="text-button"
                          onClick={() => setEditor({ kind: 'history', item })}
                        >
                          Bestandsverlauf
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageSize={data?.pageSize ?? 20}
          total={data?.total ?? 0}
          onChange={setPage}
        />
      </section>
      {id &&
        (detail.error ? (
          <ErrorState message={detail.error} retry={detail.reload} />
        ) : detail.loading ? (
          <Skeleton />
        ) : (
          detail.data && (
            <InventoryHistory item={detail.data} onClose={() => navigate('/inventory')} />
          )
        ))}
      {editor?.kind === 'history' ? (
        <InventoryHistory item={editor.item!} onClose={() => setEditor(null)} />
      ) : (
        editor && (
          <InventoryEditor
            editor={editor}
            onClose={() => setEditor(null)}
            onSaved={() => {
              setEditor(null);
              reload();
            }}
          />
        )
      )}
    </>
  );
}

function InventoryEditor({
  editor,
  onClose,
  onSaved,
}: {
  editor: Editor;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { kind, item } = editor;
  const notify = useToast();
  const [name, setName] = useState(item?.name ?? '');
  const [category, setCategory] = useState(item?.category ?? '');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState(item?.unit ?? 'Stück');
  const [minimum, setMinimum] = useState(item?.minimumStock ?? '0');
  const [note, setNote] = useState(kind === 'edit' ? (item?.notes ?? '') : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const movement = kind === 'in' || kind === 'out';
  const details = kind === 'create' || kind === 'edit';
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (movement)
        await post(`/inventory/${item!.id}/movements`, {
          direction: kind,
          amount: Number(amount),
          note,
        });
      else if (kind === 'minimum')
        await patch(`/inventory/${item!.id}`, { minimumStock: Number(minimum) });
      else {
        const body = { name, category, unit, minimumStock: Number(minimum), notes: note };
        if (kind === 'create') await post('/inventory', { ...body, quantity: Number(amount) });
        else await patch(`/inventory/${item!.id}`, body);
      }
      notify(
        movement
          ? 'Bestand aktualisiert.'
          : kind === 'minimum'
            ? 'Mindestbestand gespeichert.'
            : 'Lagerartikel gespeichert.',
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title = {
    create: 'Artikel einlagern',
    edit: 'Artikel bearbeiten',
    in: 'Bestand erhöhen',
    out: 'Bestand reduzieren',
    minimum: 'Mindestbestand ändern',
    history: 'Bestandsverlauf',
  }[kind];
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      <form onSubmit={save}>
        {item && (
          <p>
            <strong>{item.name}</strong> · Aktueller Bestand: {quantity(item.quantity)} {item.unit}
          </p>
        )}
        <fieldset className="contribution-fields" disabled={busy}>
          {details && (
            <>
              <label>
                Bezeichnung *
                <input
                  autoFocus
                  required
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Kategorie
                <input
                  maxLength={100}
                  placeholder="z. B. Ausrüstung"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </label>
            </>
          )}
          {(movement || kind === 'create') && (
            <label>
              Menge *
              <input
                type="number"
                autoFocus={movement}
                required
                min={movement ? '0.01' : '0'}
                max={kind === 'out' ? item!.quantity : '999999999999.99'}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
          )}
          {details && (
            <label>
              Einheit
              <input maxLength={40} value={unit} onChange={(e) => setUnit(e.target.value)} />
            </label>
          )}
          {(details || kind === 'minimum') && (
            <label>
              Mindestbestand
              <input
                type="number"
                autoFocus={kind === 'minimum'}
                required
                min="0"
                max="999999999999.99"
                step="0.01"
                value={minimum}
                onChange={(e) => setMinimum(e.target.value)}
              />
            </label>
          )}
          {kind !== 'minimum' && (
            <label>
              Notiz (optional)
              <textarea
                maxLength={2000}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Abbrechen
          </button>
          <button className="button primary" disabled={busy}>
            {busy && <Spinner />}Speichern
          </button>
        </div>
      </form>
    </Modal>
  );
}

function InventoryHistory({ item, onClose }: { item: InventoryItem; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useQuery<{
    items: InventoryMovement[];
    total: number;
    pageSize: number;
  }>(`/inventory/${item.id}/movements?page=${page}`);
  return (
    <Modal title={`Bestandsverlauf · ${item.name}`} onClose={onClose} wide>
      <p>
        {item.category} · Bestand:{' '}
        <strong>
          {quantity(item.quantity)} {item.unit}
        </strong>{' '}
        · Mindestbestand: {quantity(item.minimumStock)}
      </p>
      {item.notes && <p className="info-text">{item.notes}</p>}
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !data?.items.length ? (
        <Empty title="Keine Bestandsbewegungen" text="Bestandsänderungen erscheinen hier." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Benutzer</th>
                <th>Vorher</th>
                <th>Änderung</th>
                <th>Danach</th>
                <th>Notiz</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((row) => (
                <tr key={row.id}>
                  <td>{dateTime(row.createdAt)}</td>
                  <td>{row.user.icName}</td>
                  <td>{quantity(row.before)}</td>
                  <td>
                    {Number(row.change) > 0 ? '+' : ''}
                    {quantity(row.change)}
                  </td>
                  <td>{quantity(row.after)}</td>
                  <td>{row.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        page={page}
        pageSize={data?.pageSize ?? 20}
        total={data?.total ?? 0}
        onChange={setPage}
      />
    </Modal>
  );
}
