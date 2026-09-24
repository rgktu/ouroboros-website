import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface FactionColorItem {
  id?: string;
  name: string;
  hex: string;
}

export function FactionColorViewer({
  colors,
  initial,
  onClose,
}: {
  colors: FactionColorItem[];
  initial: number;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(initial);

  const change = (delta: number) => {
    setIndex((prev) => (prev + delta + colors.length) % colors.length);
  };

  useEffect(() => {
    const el = dialog.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  const currentColor = colors[index];

  return (
    <dialog
      ref={dialog}
      className="color-viewer-dialog"
      aria-label="Farben-Vorschau"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') change(1);
        if (e.key === 'ArrowLeft') change(-1);
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="color-viewer-card">
        <div className="color-viewer-header">
          <span className="color-viewer-counter">
            {index + 1} / {colors.length}
          </span>
          <button
            className="icon-button"
            aria-label="Schließen"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="color-viewer-body">
          <div
            className="color-viewer-box"
            style={{ backgroundColor: currentColor?.hex ?? '#000000' }}
            title={currentColor?.name || currentColor?.hex}
          />
          <div className="color-viewer-info">
            <h3 className="color-viewer-title">{currentColor?.name || 'Fraktionsfarbe'}</h3>
            <span className="color-viewer-hex">{currentColor?.hex || '#000000'}</span>
          </div>
        </div>

        {colors.length > 1 && (
          <div className="color-viewer-navigation">
            <button
              className="button secondary"
              onClick={() => change(-1)}
              aria-label="Vorherige Farbe"
            >
              <ChevronLeft size={16} />
              Vorherige Farbe
            </button>
            <button
              className="button secondary"
              onClick={() => change(1)}
              aria-label="Nächste Farbe"
            >
              Nächste Farbe
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
