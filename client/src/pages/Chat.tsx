import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Send, Paperclip, Mic, Square, X } from 'lucide-react';
import type {
  ChatSummary,
  ChatMessageData as Message,
  ChatMessages as Messages,
} from '../../../shared/messenger';
import {
  chatMediaAccept,
  chatMediaLimit,
  chatImageTypes,
  chatAudioTypes,
} from '../../../shared/chat-media';
import { useAuth } from '../context/Auth';
import { useMessenger } from '../context/Messenger';
import { useToast } from '../context/Toast';
import { api, ApiError, post } from '../services/api';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { ImageViewer } from '../components/ImageViewer';
import { Empty, ErrorState, PageHeading, Skeleton, dateTime } from '../components/UI';

const merge = (previous: Message[], next: Message[]) =>
  [...new Map([...previous, ...next].map((m) => [m.id, m])).values()].sort(
    (a, b) => a.sequence - b.sequence,
  );
const mediaUrl = (media: { id: string }) => `/api/chats/attachments/${media.id}/file`;

function NotificationSettings() {
  const messenger = useMessenger();
  const notify = useToast();
  const supported = 'Notification' in window && window.isSecureContext;
  const [permission, setPermission] = useState(supported ? Notification.permission : 'denied');
  const [requesting, setRequesting] = useState(false);
  async function enable() {
    if (!supported || requesting) return;
    setRequesting(true);
    try {
      const value = await Notification.requestPermission();
      setPermission(value);
      notify(
        value === 'granted'
          ? 'Desktop-Benachrichtigungen aktiviert.'
          : 'Benachrichtigungen wurden nicht erlaubt. Die Freigabe lässt sich in den Browser-Einstellungen ändern.',
        value !== 'granted',
      );
    } catch {
      notify('Desktop-Benachrichtigungen sind in diesem Browser nicht verfügbar.', true);
    } finally {
      setRequesting(false);
    }
  }
  return (
    <details className="chat-settings">
      <summary>Benachrichtigungen</summary>
      <label className="chat-toggle">
        <input
          type="checkbox"
          checked={messenger.sound}
          disabled={messenger.saving}
          onChange={(e) => void messenger.setSound(e.target.checked)}
        />
        Nachrichtenton
      </label>
      {supported &&
        (permission === 'granted' ? (
          <p className="muted">Desktop-Benachrichtigungen aktiviert.</p>
        ) : permission === 'denied' ? (
          <p className="muted">Desktop-Benachrichtigungen sind im Browser blockiert.</p>
        ) : (
          <button className="button secondary" disabled={requesting} onClick={() => void enable()}>
            Desktop-Benachrichtigungen aktivieren
          </button>
        ))}
    </details>
  );
}

export function ChatPage() {
  const { channel } = useParams();
  const messenger = useMessenger();
  const data = messenger.inbox?.items;
  if (!data)
    return messenger.error ? (
      <ErrorState message={messenger.error} retry={() => void messenger.refresh()} />
    ) : (
      <Skeleton />
    );
  const selected = channel
    ? data.find((c) => c.id === channel || c.key.toLowerCase() === channel.toLowerCase())
    : data[0];
  return (
    <>
      <PageHeading title="Nachrichten" eyebrow="OUROBOROS" description="Interner Austausch" />
      <NotificationSettings />
      {messenger.error && (
        <ErrorState message={messenger.error} retry={() => void messenger.refresh()} />
      )}
      <div className="chat-layout">
        <nav className="panel chat-channels" aria-label="Chats">
          {(['GROUP', 'DIRECT'] as const).map((kind) => (
            <div key={kind}>
              <h2 className="eyebrow">{kind === 'GROUP' ? 'GRUPPEN' : 'DIREKTNACHRICHTEN'}</h2>
              {kind === 'DIRECT' && !data.some((c) => c.kind === kind) && (
                <p className="muted">Noch keine Direktnachrichten.</p>
              )}
              {data
                .filter((c) => c.kind === kind)
                .map((c) => (
                  <Link
                    key={c.id}
                    className={selected?.id === c.id ? 'active' : ''}
                    to={`/messages/${kind === 'DIRECT' ? c.id : c.key.toLowerCase()}`}
                  >
                    <span className="chat-link-title">
                      {kind === 'GROUP' ? '# ' : ''}
                      {c.name}
                      {c.unread > 0 && <span className="unread-badge">{c.unread}</span>}
                    </span>
                    {c.rank !== null && (
                      <small>
                        Rang {c.rank}
                        {!c.available ? ' · Kein aktiver Zugang' : ''}
                      </small>
                    )}
                    {c.lastMessage && (
                      <>
                        <span className="chat-preview">
                          {c.lastMessage.content ||
                            (c.lastMessage.attachment?.kind === 'IMAGE'
                              ? 'Bild'
                              : 'Audionachricht')}
                        </span>
                        <time>{dateTime(c.lastMessage.createdAt)}</time>
                      </>
                    )}
                  </Link>
                ))}
              {kind === 'DIRECT' && <Link to="/member-info/members">Mitglied anschreiben</Link>}
            </div>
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

function ChatThread({ channel }: { channel: ChatSummary }) {
  const { user } = useAuth();
  const userId = user!.id;
  const messenger = useMessenger();
  const notify = useToast();
  const [items, setItems] = useState<Message[]>([]);
  const [before, setBefore] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [view, setView] = useState<number | null>(null);
  const recorder = useAudioRecorder(setFile);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const newest = useRef<string | null>(null);
  const scroll = useRef<'bottom' | number | null>('bottom');
  const sync = useRef<() => Promise<void>>(async () => {});
  const lastRead = useRef<string | null>(null);
  const reading = useRef(false);
  const base = `/chats/${channel.id}/messages`;
  const latest = useRef<Message | undefined>(undefined);
  latest.current = items.at(-1);
  const freshHandler = useRef(messenger.incoming);
  freshHandler.current = messenger.incoming;
  const images = items.flatMap((m) => (m.attachment?.kind === 'IMAGE' ? [m.attachment] : []));
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function markRead() {
    const el = list.current;
    const message = latest.current;
    if (
      !message ||
      document.hidden ||
      !document.hasFocus() ||
      reading.current ||
      lastRead.current === message.id ||
      !el ||
      el.scrollHeight - el.scrollTop - el.clientHeight > 80
    )
      return;
    reading.current = true;
    try {
      await post(`/chats/${channel.id}/read`, { messageId: message.id });
      lastRead.current = message.id;
      await messenger.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      reading.current = false;
    }
  }
  const read = useRef(markRead);
  read.current = markRead;
  useLayoutEffect(() => {
    const el = list.current;
    if (el && scroll.current !== null)
      el.scrollTop =
        scroll.current === 'bottom' ? el.scrollHeight : el.scrollHeight - scroll.current;
    scroll.current = null;
    const frame = requestAnimationFrame(() => void read.current());
    return () => cancelAnimationFrame(frame);
  }, [items]);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    let initialized = false;
    let timer: number;
    sync.current = async () => {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        for (let batch = 0; batch < 4; batch++) {
          const result = await api<Messages>(
            base + (newest.current ? `?after=${newest.current}` : ''),
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          const el = list.current;
          if (!initialized || (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80))
            scroll.current = 'bottom';
          if (!initialized) setBefore(result.nextCursor);
          if (initialized)
            await freshHandler.current(
              result.items
                .filter((m) => m.author.id !== userId)
                .map((m) => ({
                  id: m.id,
                  sequence: m.sequence,
                  channelId: channel.id,
                  channelKey: channel.key,
                  kind: channel.kind,
                  name: channel.name,
                  authorName: m.author.icName,
                })),
            );
          if (result.items.length) newest.current = result.items.at(-1)!.id;
          setItems((previous) => merge(previous, result.items));
          const more = initialized && result.hasMore;
          initialized = true;
          if (!more) break;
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
    const poll = async () => {
      if (!document.hidden) await sync.current();
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 5000);
    };
    void poll();
    const focus = () => {
      if (!document.hidden) {
        void sync.current();
        void read.current();
      }
    };
    document.addEventListener('visibilitychange', focus);
    window.addEventListener('focus', focus);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener('focus', focus);
    };
  }, [base, channel.id, channel.key, channel.kind, channel.name, userId]);
  async function older() {
    if (!before || olderBusy) return;
    setOlderBusy(true);
    try {
      const result = await api<Messages>(`${base}?before=${before}`);
      const el = list.current;
      if (el) scroll.current = el.scrollHeight - el.scrollTop;
      setItems((previous) => merge(previous, result.items));
      setBefore(result.nextCursor);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setOlderBusy(false);
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (
      (!text.trim() && !file) ||
      sending ||
      blocked ||
      recorder.recording ||
      recorder.requesting ||
      !channel.available
    )
      return;
    setSending(true);
    try {
      let message: Message;
      if (file) {
        const body = new FormData();
        body.append('content', text);
        body.append('file', file);
        message = await api<Message>(base, { method: 'POST', body });
      } else message = await post<Message>(base, { content: text });
      scroll.current = 'bottom';
      setItems((previous) => merge(previous, [message]));
      setText('');
      setFile(null);
      setError('');
      await sync.current();
      await messenger.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSending(false);
    }
  }
  function select(selected: File | undefined) {
    if (!selected) return;
    if (
      selected.size > chatMediaLimit ||
      ![...chatImageTypes, ...chatAudioTypes].includes(selected.type.split(';')[0])
    ) {
      notify('Bitte ein unterstütztes Bild oder Audio mit höchstens 4 MB auswählen.', true);
      return;
    }
    setFile(selected);
  }
  return (
    <section className="panel chat-thread">
      <div className="section-heading">
        <div>
          <h2>
            {channel.kind === 'GROUP' ? '# ' : ''}
            {channel.name}
          </h2>
          <p className="muted">
            {channel.description}
            {channel.rank !== null ? ` · Rang ${channel.rank}` : ''}
          </p>
        </div>
      </div>
      {error && <ErrorState message={error} retry={() => void sync.current()} />}
      <div
        className="chat-messages"
        ref={list}
        onScroll={() => void read.current()}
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
          <Empty
            title="Noch keine Nachrichten – Schreib die erste Nachricht."
            text="Dieser Chat ist bereit für euren Austausch."
          />
        ) : (
          items.map((m) => (
            <article
              className={`chat-message ${m.author.id === userId ? 'own' : ''} ${m.pinned ? 'pinned' : ''}`}
              key={m.id}
            >
              <header>
                <strong>{m.author.icName}</strong>
                <time dateTime={m.createdAt}>{dateTime(m.createdAt)}</time>
              </header>
              <small>
                {m.author.rank.name} · Rang {m.author.rankId}
              </small>
              {m.pinned && <small className="message-pin">Gepinnt</small>}
              {m.content && <p>{m.content}</p>}
              {m.attachment?.kind === 'IMAGE' && (
                <button
                  className="chat-image"
                  type="button"
                  aria-label={`${m.attachment.originalName} vergrößern`}
                  onClick={() =>
                    setView(images.findIndex((image) => image.id === m.attachment!.id))
                  }
                >
                  <img
                    src={mediaUrl(m.attachment)}
                    alt={m.attachment.originalName}
                    loading="lazy"
                    onLoad={() => void read.current()}
                  />
                </button>
              )}
              {m.attachment?.kind === 'AUDIO' && (
                <audio
                  controls
                  preload="metadata"
                  src={mediaUrl(m.attachment)}
                  aria-label={`Audionachricht von ${m.author.icName}`}
                />
              )}
            </article>
          ))
        )}
      </div>
      {!channel.available && (
        <p className="form-hint">
          Dieser Zugang ist nicht mehr aktiv. Der bisherige Verlauf bleibt lesbar.
        </p>
      )}
      <form className="chat-compose" onSubmit={send}>
        <fieldset
          disabled={sending || blocked || !channel.available}
          className="compact-form-fields"
        >
          <textarea
            aria-label="Nachricht"
            placeholder="Nachricht schreiben …"
            value={text}
            maxLength={4000}
            rows={3}
            onChange={(e) => setText(e.target.value)}
          />
          {file && (
            <div className="chat-upload-preview">
              {file.type.startsWith('image/') ? (
                <img src={preview} alt="Anhang-Vorschau" />
              ) : (
                <audio src={preview} controls preload="metadata" aria-label="Aufnahme-Vorschau" />
              )}
              <span>{file.name}</span>
              <button
                type="button"
                className="icon-button"
                aria-label="Anhang entfernen"
                onClick={() => setFile(null)}
              >
                <X size={18} />
              </button>
            </div>
          )}
          <div className="chat-compose-actions">
            <input
              ref={input}
              type="file"
              hidden
              accept={chatMediaAccept}
              aria-label="Chat-Anhang"
              disabled={recorder.recording || recorder.requesting}
              onChange={(e) => {
                select(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              className="button secondary"
              disabled={recorder.recording || recorder.requesting}
              onClick={() => input.current?.click()}
            >
              <Paperclip size={16} />
              Anhang
            </button>
            {recorder.supported && (
              <button
                type="button"
                className="button secondary"
                disabled={recorder.requesting}
                onClick={() => (recorder.recording ? recorder.stop() : void recorder.start())}
              >
                {recorder.recording ? <Square size={16} /> : <Mic size={16} />}
                {recorder.recording
                  ? `Aufnahme stoppen (${recorder.seconds}s)`
                  : recorder.requesting
                    ? 'Mikrofon freigeben …'
                    : 'Audio aufnehmen'}
              </button>
            )}
            <button
              className="button primary"
              disabled={
                sending || (!text.trim() && !file) || recorder.recording || recorder.requesting
              }
            >
              <Send size={17} />
              {sending ? 'Wird gesendet …' : 'Senden'}
            </button>
          </div>
          <p className="form-hint">
            Bilder und Audio · bis 4 MB. Aufnahmen enden nach spätestens 3 Minuten.
          </p>
          {recorder.error && (
            <p className="form-error" role="alert">
              {recorder.error}
            </p>
          )}
        </fieldset>
      </form>
      {view !== null && (
        <ImageViewer
          images={images}
          initial={view}
          imageUrl={mediaUrl}
          onClose={() => setView(null)}
        />
      )}
    </section>
  );
}
