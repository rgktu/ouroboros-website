import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus, RotateCcw, X } from 'lucide-react';
import type { Attachment } from '../../../shared/resources';
export function ImageViewer({
  images,
  initial,
  onClose,
  imageUrl = (image: Attachment) => `/api/attachments/${image.id}/file`,
}: {
  images: Attachment[];
  initial: number;
  onClose: () => void;
  imageUrl?: (image: Attachment) => string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(initial);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const ownsFullscreen = useRef(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const reset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const change = (delta: number) => {
    setIndex((prev) => (prev + delta + images.length) % images.length);
    reset();
  };
  useEffect(() => {
    const el = dialog.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      if (ownsFullscreen.current && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);
  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((prev) => Math.min(5, Math.max(1, prev + (e.deltaY < 0 ? 0.25 : -0.25))));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  return (
    <dialog
      ref={dialog}
      className="image-viewer"
      aria-label="Bildbetrachter"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') change(1);
        if (e.key === 'ArrowLeft') change(-1);
        if (e.key === '+') setZoom(Math.min(5, zoom + 0.5));
        if (e.key === '-') setZoom(Math.max(1, zoom - 0.5));
      }}
    >
      <div className="viewer-toolbar">
        <span>
          {images[index].originalName}{' '}
          <small>
            {index + 1} / {images.length}
          </small>
        </span>
        <div>
          <button
            className="icon-button"
            aria-label="Verkleinern"
            disabled={zoom <= 1}
            onClick={() => setZoom(Math.max(1, zoom - 0.5))}
          >
            <Minus />
          </button>
          <span aria-live="polite">{Math.round(zoom * 100)} %</span>
          <button
            className="icon-button"
            aria-label="Vergrößern"
            disabled={zoom >= 5}
            onClick={() => setZoom(Math.min(5, zoom + 0.5))}
          >
            <Plus />
          </button>
          <button className="icon-button" aria-label="Auf 100 Prozent zurücksetzen" onClick={reset}>
            <RotateCcw />
          </button>
          <button
            className="icon-button"
            aria-label="Vollbild"
            onClick={() => {
              setFullscreenError('');
              ownsFullscreen.current = !document.fullscreenElement;
              const promise = document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen();
              void promise.catch(() =>
                setFullscreenError('Vollbild ist in diesem Fenster nicht verfügbar.'),
              );
            }}
          >
            <Maximize />
          </button>
          <button className="icon-button" aria-label="Bildbetrachter schließen" onClick={onClose}>
            <X />
          </button>
        </div>
      </div>
      {fullscreenError && <p role="alert">{fullscreenError}</p>}
      <div
        className="viewer-stage"
        ref={stage}
        onPointerDown={(e) => {
          if (zoom > 1) {
            drag.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setPan({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <img
          draggable={false}
          src={imageUrl(images[index])}
          alt={images[index].originalName}
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        />
      </div>
      <div className="viewer-navigation">
        <button
          className="button secondary"
          onClick={() => change(-1)}
          disabled={images.length < 2}
        >
          <ChevronLeft />
          Vorheriges Bild
        </button>
        <span>Mausrad zum Zoomen · Ziehen zum Verschieben</span>
        <button className="button secondary" onClick={() => change(1)} disabled={images.length < 2}>
          Nächstes Bild
          <ChevronRight />
        </button>
      </div>
    </dialog>
  );
}
