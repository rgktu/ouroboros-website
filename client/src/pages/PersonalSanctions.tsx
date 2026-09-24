import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '../hooks/useQuery';
import { usePersonalSanctions } from '../context/PersonalSanctions';
import {
  Badge,
  Empty,
  ErrorState,
  PageHeading,
  Pagination,
  Skeleton,
  dateOnly,
  money,
} from '../components/UI';

interface PersonalSanction {
  id: string;
  name: string;
  reason: string | null;
  description: string | null;
  amount: string;
  received: string;
  createdAt: string;
  dueAt: string | null;
  status: string;
  notes: string | null;
  catalog: { name: string; measure: string | null } | null;
}
export function PersonalSanctions({ id }: { id?: string }) {
  const [page, setPage] = useState(1);
  const { refresh } = usePersonalSanctions();
  const { data, loading, error, reload } = useQuery<
    PersonalSanction | { items: PersonalSanction[]; total: number; pageSize: number }
  >(`/member-info/my-sanctions${id ? `/${id}` : `?page=${page}`}`);
  useEffect(() => {
    refresh();
  }, [data, refresh]);
  const list = data && 'items' in data ? data : undefined;
  const rows = list?.items ?? (data && 'id' in data ? [data] : []);
  return (
    <>
      <Link className="text-link" to={id ? '/member-info/my-sanctions' : '/member-info'}>
        ← {id ? 'Meine Sanktionen' : 'Mitgliederbereich'}
      </Link>
      <PageHeading
        title="Meine Sanktionen"
        eyebrow="MITGLIEDERBEREICH"
        description="Deine persönlichen Sanktionen und ihr aktueller Status."
      />
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : !rows.length ? (
        <Empty
          title="Keine persönlichen Sanktionen"
          text="Für dein verknüpftes Mitglied sind keine Sanktionen vorhanden."
        />
      ) : (
        <div className="info-articles">
          {rows.map((item) => (
            <article className="panel info-article" key={item.id}>
              <Badge value={item.status} sanction />
              <h2>{item.reason || item.name}</h2>
              <dl className="detail-grid">
                <div>
                  <dt>Sanktion / Maßnahme</dt>
                  <dd>
                    {item.catalog?.measure ||
                      item.catalog?.name ||
                      item.description ||
                      'Geldsanktion'}
                  </dd>
                </div>
                <div>
                  <dt>Betrag</dt>
                  <dd>{money(item.amount)}</dd>
                </div>
                <div>
                  <dt>Bereits bezahlt</dt>
                  <dd>{money(item.received)}</dd>
                </div>
                <div>
                  <dt>Erstellt am</dt>
                  <dd>{dateOnly(item.createdAt)}</dd>
                </div>
                <div>
                  <dt>Fällig am</dt>
                  <dd>{dateOnly(item.dueAt)}</dd>
                </div>
              </dl>
              {item.description && <p className="info-text">{item.description}</p>}
              {item.notes && <p className="info-text muted">{item.notes}</p>}
            </article>
          ))}
        </div>
      )}
      {list && (
        <Pagination page={page} pageSize={list.pageSize} total={list.total} onChange={setPage} />
      )}
    </>
  );
}
