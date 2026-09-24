import { useState } from 'react';
import { Plus, X, Palette, Trash2 } from 'lucide-react';

export interface FactionColorItem {
  id?: string;
  name: string;
  hex: string;
}

export const PRESET_COLORS: { name: string; hex: string }[] = [
  { name: 'Schwarz', hex: '#000000' },
  { name: 'Weiß', hex: '#ffffff' },
  { name: 'Grau', hex: '#808080' },
  { name: 'Rot', hex: '#ff0000' },
  { name: 'Dunkelrot', hex: '#8b0000' },
  { name: 'Blau', hex: '#0000ff' },
  { name: 'Dunkelblau', hex: '#00008b' },
  { name: 'Hellblau', hex: '#87ceeb' },
  { name: 'Grün', hex: '#008000' },
  { name: 'Dunkelgrün', hex: '#006400' },
  { name: 'Gelb', hex: '#ffff00' },
  { name: 'Gold', hex: '#d0b46c' },
  { name: 'Orange', hex: '#ffa500' },
  { name: 'Lila', hex: '#800080' },
  { name: 'Pink', hex: '#ffc0cb' },
  { name: 'Braun', hex: '#8b4513' },
  { name: 'Türkis', hex: '#40e0d0' },
];

export function FactionColorsEditor({
  colors,
  onChange,
}: {
  colors: FactionColorItem[];
  onChange: (colors: FactionColorItem[]) => void;
}) {
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customHex, setCustomHex] = useState('#000000');

  function addPreset(preset: { name: string; hex: string }) {
    onChange([...colors, { name: preset.name, hex: preset.hex }]);
  }

  function addCustomColor(e: React.FormEvent) {
    e.preventDefault();
    if (!customHex) return;
    const name = customName.trim() || 'Farbe';
    onChange([...colors, { name, hex: customHex }]);
    setCustomName('');
    setCustomHex('#000000');
    setShowCustom(false);
  }

  function removeColor(index: number) {
    onChange(colors.filter((_, i) => i !== index));
  }

  function updateColor(index: number, field: 'name' | 'hex', value: string) {
    const next = colors.map((c, i) => (i === index ? { ...c, [field]: value } : c));
    onChange(next);
  }

  return (
    <div className="faction-colors-editor form-field full">
      <label>Fraktionsfarben</label>
      <p className="form-hint">
        Klicke auf eine Farbe aus der Palette oder erstelle eine eigene Farbe. Kombinationen aus mehreren Farben werden unterstützt.
      </p>

      {/* Selected Colors Preview */}
      <div className="selected-colors-preview">
        {colors.length === 0 ? (
          <span className="muted">Noch keine Farben ausgewählt.</span>
        ) : (
          colors.map((color, index) => (
            <div key={index} className="selected-color-pill">
              <input
                type="color"
                aria-label={`Farbe ${color.name || index + 1} ändern`}
                value={color.hex || '#000000'}
                onChange={(e) => updateColor(index, 'hex', e.target.value)}
                className="color-pill-picker"
              />
              <span
                className="color-pill-box"
                style={{ backgroundColor: color.hex }}
              />
              <input
                type="text"
                aria-label={`Farbname ${index + 1}`}
                className="color-pill-name-input"
                value={color.name}
                onChange={(e) => updateColor(index, 'name', e.target.value)}
                placeholder="Farbname"
              />
              <button
                type="button"
                className="color-pill-remove"
                onClick={() => removeColor(index)}
                title="Farbe entfernen"
                aria-label={`${color.name} entfernen`}
              >
                <X size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Color Palette Presets */}
      <div className="color-palette-heading">Farbpalette auswählen:</div>
      <div className="color-palette-grid">
        {PRESET_COLORS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            className="color-preset-button"
            onClick={() => addPreset(preset)}
            title={`${preset.name} (${preset.hex}) hinzufügen`}
          >
            <span className="preset-box" style={{ backgroundColor: preset.hex }} />
            <span className="preset-name">{preset.name}</span>
          </button>
        ))}
        <button
          type="button"
          className={`color-preset-button custom-toggle ${showCustom ? 'active' : ''}`}
          onClick={() => setShowCustom(!showCustom)}
        >
          <Palette size={14} />
          <span>Eigene Farbe</span>
        </button>
      </div>

      {/* Custom Color Form */}
      {showCustom && (
        <div className="custom-color-form">
          <div className="custom-color-inputs">
            <input
              type="color"
              aria-label="Eigene Farbe wählen"
              value={customHex}
              onChange={(e) => setCustomHex(e.target.value)}
              className="color-picker-input"
            />
            <input
              type="text"
              aria-label="Farbname für eigene Farbe"
              placeholder="Farbname (z. B. Bronze)"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="color-name-input"
            />
            <input
              type="text"
              aria-label="Hex-Wert für eigene Farbe"
              placeholder="#000000"
              value={customHex}
              onChange={(e) => setCustomHex(e.target.value)}
              className="color-hex-input"
            />
            <button
              type="button"
              className="button secondary"
              onClick={addCustomColor}
            >
              <Plus size={15} />
              Hinzufügen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
