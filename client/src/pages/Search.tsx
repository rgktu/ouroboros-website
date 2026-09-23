import { Link, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { resources } from '../../../shared/resources';
import { useQuery, useDebounce } from '../hooks/useQuery';
import { Empty, ErrorState, PageHeading, Skeleton } from '../components/UI';
import { useAuth } from '../context/Auth';
export function SearchPage() {
  const { can } = useAuth();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const search = useDebounce(q);
  const { data, loading, error, reload } = useQuery<{ id: string; name: string; area: string }[]>(
    can('search.view') && search.trim().length >= 2 ? `/search?q=${encodeURIComponent(search)}` : null,
  );
  if (!can('search.view')) return <ErrorState message="Keine Berechtigung für diesen Bereich." />;
  return (
    <>
      <PageHeading
        eyebrow="VERWALTUNG · SUCHE"
        title="Im Kreis finden"
        description="Durchsuche die für dich freigegebenen Bereiche."
      />
      <div className="search-input search-large">
        <Search size={20} />
        <input
          aria-label="Suchbegriff"
          placeholder="Mindestens zwei Zeichen eingeben …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : loading ? (
        <Skeleton />
      ) : data?.length ? (
        <section className="panel search-results">
          {data.map((row) => (
            <Link key={`${row.area}-${row.id}`} to={`/${row.area}/${row.id}`}>
              <span>
                <small className="eyebrow">
                  {resources.find((r) => r.key === row.area)?.label}
                </small>
                <strong>{row.name}</strong>
              </span>
              <ArrowUpRight size={18} />
            </Link>
          ))}
        </section>
      ) : (
        <Empty
          title={search.length < 2 ? 'Was möchtest du finden?' : 'Keine passenden Einträge'}
          text="Suche nach Namen, Standorten oder Stichworten. Pro Bereich werden die ersten fünf Treffer angezeigt."
        />
      )}
    </>
  );
}
