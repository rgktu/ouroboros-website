import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Send } from 'lucide-react';
import { chatChannels } from '../../../shared/chats';
import { useQuery } from '../hooks/useQuery';
import { api, ApiError, post } from '../services/api';
import { Empty, ErrorState, PageHeading, Skeleton, dateTime } from '../components/UI';

interface Channel {
  id: string;
  key: string;
  name: string;
  description: string;
}
interface Message {
  id: string;
  content: string;
  createdAt: string;
  pinned: boolean;
  author: { id: string; icName: string; rankId: number; rank: { name: string } };
}
interface Messages {
  items: Message[];
  nextCursor: string | null;
  hasMore: boolean;
}
const merge = (previous: Message[], next: Message[]) =>
  [...new Map([...previous, ...next].map((m) => [m.id, m])).values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

export function ChatPage() {
  const { channel } = useParams();
  const { data, error, loading, reload } = useQuery<Channel[]>('/chats');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (loading || !data) return <Skeleton />;
  const visibleChannels = data
    .filter((item) =>
      chatChannels.some((channelDefinition) => channelDefinition.key === item.key),
    )
    .map((item) => ({
      ...item,
      name: chatChannels.find((channelDefinition) => channelDefinition.key === item.key)?.name ?? item.name,
    }));
  const selected = channel
    ? visibleChannels.find((c) => c.key.toLowerCase() === channel.toLowerCase())
    : visibleChannels[0];
  return (
    <>
      <PageHeading title="Nachrichten" eyebrow="OUROBOROS" description="Interner Austausch" />
      <div className="chat-layout">
        <nav className="panel chat-channels" aria-label="Chats">
          {visibleChannels.map((c) => (
            <Link
              key={c.key}
              className={selected?.key === c.key ? 'active' : ''}
              to={`/messages/${c.key.toLowerCase()}`}
            >
              # {c.name}
            </Link>
          ))}
        </nav>
        {selected ? (
          <ChatThread key={selected.id} channel={selected} />
        ) : (
          <ErrorState message="Kein Zugriff auf diesen Chat." />
        )}
      </div>
    </>
  );
}
function ChatThread({ channel }: { channel: Channel }) {
  const [items, setItems] = useState<Message[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const newest = useRef<string | null>(null);
  const scroll = useRef<'bottom' | number | null>('bottom');
  const sync = useRef<() => Promise<void>>(async () => {});
  const base = `/chats/${channel.key.toLowerCase()}/messages`;
  useLayoutEffect(() => {
    const el = list.current;
    if (el && scroll.current !== null)
      el.scrollTop =
        scroll.current === 'bottom' ? el.scrollHeight : el.scrollHeight - scroll.current;
    scroll.current = null;
  }, [items]);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let initialized = false;
    sync.current = async () => {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        let more = true;
        while (more && !controller.signal.aborted) {
          const result = await api<Messages>(
            base + (newest.current ? `?after=${newest.current}` : ''),
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          const el = list.current;
          if (!initialized || (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80))
            scroll.current = 'bottom';
          if (!initialized) setBefore(result.nextCursor);
          if (result.items.length) newest.current = result.items.at(-1)!.id;
          setItems((prev) => merge(prev, result.items));
          more = initialized && result.hasMore;
          initialized = true;
        }
        setError('');
      } catch (e) {
        if (!controller.signal.aborted) {
          setError((e as Error).message);
          if (e instanceof ApiError && [401, 403].includes(e.status)) {
            setItems([]);
            setBlocked(true);
          }
        }
      } finally {
        busy = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void sync.current();
    const timer = window.setInterval(() => {
      if (!document.hidden) void sync.current();
    }, 5000);
    const focus = () => {
      if (!document.hidden) void sync.current();
    };
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [base]);
  async function older() {
    if (!before || olderBusy) return;
    setOlderBusy(true);
    try {
      const result = await api<Messages>(`${base}?before=${before}`);
      const el = list.current;
      if (el) scroll.current = el.scrollHeight - el.scrollTop;
      setItems((prev) => merge(prev, result.items));
      setBefore(result.nextCursor);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOlderBusy(false);
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || sending || blocked) return;
    setSending(true);
    try {
      const message = await post<Message>(base, { content: text });
      scroll.current = 'bottom';
      setItems((prev) => merge(prev, [message]));
      setText('');
      setError('');
      await sync.current();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }
  return (
    <section className="panel chat-thread">
      <div className="section-heading">
        <div>
          <h2>{channel.name}</h2>
          <p className="muted">{channel.description}</p>
        </div>
      </div>
      {error && <ErrorState message={error} retry={() => void sync.current()} />}
      <div
        className="chat-messages"
        ref={list}
        aria-label={`Nachrichten in ${channel.name}`}
        aria-busy={loading}
      >
        {before && (
          <button className="button secondary" disabled={olderBusy} onClick={() => void older()}>
            Ältere Nachrichten laden
          </button>
        )}
        {loading ? (
          <Skeleton />
        ) : !items.length ? (
          <Empty title="Noch keine Nachrichten" text="Hier beginnt euer Austausch." />
        ) : (
          items.map((m) => (
            <article className={`chat-message ${m.pinned ? 'pinned' : ''}`} key={m.id}>
              <header>
                <strong>{m.author.icName}</strong>
                <time dateTime={m.createdAt}>{dateTime(m.createdAt)}</time>
              </header>
              {m.pinned && <small className="message-pin">Gepinnt</small>}
              <small>
                {m.author.rank.name} · Rang {m.author.rankId}
              </small>
              <p>{m.content}</p>
            </article>
          ))
        )}
      </div>
      <form className="chat-compose" onSubmit={send}>
        <textarea
          aria-label="Nachricht"
          placeholder="Nachricht schreiben …"
          value={text}
          maxLength={4000}
          rows={3}
          required
          disabled={blocked}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="button primary" disabled={sending || blocked || !text.trim()}>
          <Send size={17} />
          {sending ? 'Wird gesendet …' : 'Senden'}
        </button>
      </form>
    </section>
  );
}
