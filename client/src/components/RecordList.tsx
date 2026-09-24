import { Link } from 'react-router-dom';
import { ArrowUpRight, Route, Users, MapPin } from 'lucide-react';
import type { RecordData, Resource, Field } from '../../../shared/resources';
import { ranks } from '../../../shared/permissions';
import { Badge, dateOnly, money } from './UI';
import { RouteCards } from './RouteCards';
import { FactionLogo } from './FactionLogo';
import { CompleteTaskButton } from './CompleteTaskButton';

export function fieldValue(field: Field, row: RecordData) {
  const value = row[field.key];
  if (field.key === 'owner') return String(value || 'Nicht angegeben');
  if (field.kind === 'reference')
    return (row._labels as Record<string, string> | undefined)?.[field.key] ?? '—';
  if (field.kind === 'money') return money(value);
  if (field.kind === 'date') return dateOnly(value);
  if (field.kind === 'rank') return `${value} · ${ranks[Number(value) - 1] ?? ''}`;
  return value === null || value === undefined || value === '' ? '—' : String(value);
}
export function RecordList({
  resource,
  rows,
  onChanged,
}: {
  resource: Resource;
  rows: RecordData[];
  onChanged?: () => void;
}) {
  if (resource.key === 'routes') return <RouteCards rows={rows} onChanged={onChanged} />;
  if (resource.key === 'sanctions')
    return (
      <div className="record-cards sanction-cards">
        {rows.map((row) => (
          <Link className="record-card sanction-card" key={row.id} to={`/${resource.key}/${row.id}`}>
            <div className="card-body">
              <div className="card-footer">
                <span className="eyebrow">PERSON</span>
                <Badge value={row.status} sanction />
              </div>
              <h3>{(row._labels as Record<string, string> | undefined)?.memberId ?? '—'}</h3>
              <p>{String(row.reason || 'Kein Grund hinterlegt')}</p>
              <strong className="gold-text">{money(row.outstanding ?? row.amount)} offen</strong>
              <div className="card-footer">
                <span>GRUND</span>
                <span>Akte öffnen <ArrowUpRight size={13} /></span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    );
  if (['money-tasks', 'warden-tasks'].includes(resource.key))
    return (
      <div className="todo-list">
        {rows.map((row) => (
          <div className={`todo-item ${row.status === 'ERLEDIGT' ? 'task-completed' : ''}`} key={row.id}>
            <CompleteTaskButton key={`${row.id}:${row.status}`} resource={resource.key} task={row} onChanged={onChanged} />
            <Link className="todo-content" to={`/${resource.key}/${row.id}`}>
              <strong>{row.name}</strong>
              {row.description ? <span>{String(row.description)}</span> : null}
              <small>Fällig am: {dateOnly(row.dueAt)} · {String(row.priority)} · Aktualisiert: {dateOnly(row.updatedAt)}</small>
            </Link>
            <Badge value={row.status} />
            <Link to={`/${resource.key}/${row.id}`} aria-label={`${row.name} öffnen`}><ArrowUpRight size={17} /></Link>
          </div>
        ))}
      </div>
    );
  if (resource.cards)
    return (
      <div className="record-cards">
        {rows.map((row) => (
          <Link className="record-card" key={row.id} to={`/${resource.key}/${row.id}`}>
            <div className={`card-visual ${resource.key === 'factions' ? 'faction-visual' : ''}`}>
              {resource.key === 'factions' ? (
                <FactionLogo id={row.id} name={row.name} logo={typeof row._logo === 'string' ? row._logo : null} />
              ) : row._cover ? (
                <img src={`/api/attachments/${row._cover}/file`} alt={row.name} loading="lazy" />
              ) : (
                <div className="card-emblem">
                  {resource.key === 'routes' ? (
                    <Route size={38} strokeWidth={1} />
                  ) : (
                    <span>
                      {row.name
                        .split(' ')
                        .map((p) => p[0])
                        .slice(0, 3)
                        .join('')}
                    </span>
                  )}
                </div>
              )}
              <Badge value={row.status} />
              <span className="card-arrow">
                <ArrowUpRight size={18} />
              </span>
            </div>
            <div className="card-body">
              <span className="eyebrow">
                {resource.key === 'routes' ? 'ROUTENAKTE' : 'FRAKTIONSAKTE'}
              </span>
              <h3>{row.name}</h3>
              <p>
                {resource.key === 'routes' ? (
                  <>
                    <MapPin size={14} />
                    {String(row.location || 'Standort nicht hinterlegt')}
                  </>
                ) : (
                  <>
                    <Users size={14} />
                    {String(row.leadership || 'Führung nicht hinterlegt')}
                  </>
                )}
              </p>
              {resource.key === 'factions' && (
                <div className="card-counts">
                  <span>{(row._counts as { contacts: number })?.contacts ?? 0} Kontakte</span>
                  <span>
                    {(row._counts as { information: number })?.information ?? 0} Informationen
                  </span>
                </div>
              )}
              <div className="card-footer">
                <span>
                  {resource.key === 'factions' ? String(row.relationship) : dateOnly(row.updatedAt)}
                </span>
                <span>
                  Akte öffnen <ArrowUpRight size={13} />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    );
  let columns = resource.fields
    .filter(
      (f) => !['textarea'].includes(f.kind) && !['notes', 'catalogId', 'userId'].includes(f.key),
    )
    .slice(0, 5);
  if (resource.key === 'contributions')
    columns = ['memberId', 'week', 'year', 'expected', 'received'].map((key) =>
      resource.fields.find((f) => f.key === key)!,
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((f) => (
              <th key={f.key}>{f.label}</th>
            ))}
            {!columns.some((f) => f.key === 'status') && <th>Status</th>}
            {resource.key === 'contributions' && <th>Offen</th>}
            <th>
              <span className="sr-only">Öffnen</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((field, index) => (
                <td key={field.key}>
                  {index === 0 ? (
                    <Link className="row-link" to={`/${resource.key}/${row.id}`}>
                      <span className="row-monogram">
                        {resource.key === 'contributions'
                          ? 'KW'
                          : row.name?.slice(0, 2).toUpperCase()}
                      </span>
                      {fieldValue(field, row)}
                    </Link>
                  ) : field.key === 'status' ? (
                    <Badge value={row.status} />
                  ) : (
                    fieldValue(field, row)
                  )}
                </td>
              ))}
              {!columns.some((f) => f.key === 'status') && (
                <td>
                  <Badge value={row.status} />
                </td>
              )}
              {resource.key === 'contributions' && (
                <td className="gold-text">{money(row.outstanding)}</td>
              )}
              <td>
                <Link
                  className="icon-button"
                  aria-label={`${row.name} öffnen`}
                  to={`/${resource.key}/${row.id}`}
                >
                  <ArrowUpRight size={17} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
