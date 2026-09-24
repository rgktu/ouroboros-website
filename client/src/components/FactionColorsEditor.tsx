import { Plus, Trash2 } from 'lucide-react';

export interface FactionColorItem {
  id?: string;
  name: string;
  hex: string;
}

export function FactionColorsEditor({
  colors,
  onChange,
}: {
  colors: FactionColorItem[];
  onChange: (colors: FactionColorItem[]) => void;
}) {
  function addColor() {
    onChange([...colors, { name: '', hex: '#000000' }]);
  }

  function updateColor(index: number, field: 'name' | 'hex', value: string) {
    const next = colors.map((c, i) => (i === index ? { ...c, [field]: value } : c));
    onChange(next);
  }

  function removeColor(index: number) {
    onChange(colors.filter((_, i) => i !== index));
  }

  return (
    <div className="faction-colors-editor form-field full">
      <label>Fraktionsfarben</label>
      <p className="form-hint">Beliebig viele Farben für die Fraktion festlegen.</p>
      <div className="colors-list">
        {colors.map((color, index) => (
          <div key={index} className="color-row">
            <input
              type="color"
              aria-label={`Farbe ${index + 1} Farbauswahl`}
              value={color.hex || '#000000'}
              onChange={(e) => updateColor(index, 'hex', e.target.value)}
              className="color-picker-input"
            />
            <input
              type="text"
              aria-label={`Farbname ${index + 1}`}
              placeholder="Farbname (z. B. Schwarz)"
              value={color.name}
              onChange={(e) => updateColor(index, 'name', e.target.value)}
              className="color-name-input"
            />
            <input
              type="text"
              aria-label={`Hex-Wert ${index + 1}`}
              placeholder="#000000"
              value={color.hex}
              onChange={(e) => updateColor(index, 'hex', e.target.value)}
              className="color-hex-input"
            />
            <button
              type="button"
              className="button secondary"
              onClick={() => removeColor(index)}
            >
              <Trash2 size={15} />
              Entfernen
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="button secondary add-color-button" onClick={addColor}>
        <Plus size={15} />
        Farbe hinzufügen
      </button>
    </div>
  );
}
