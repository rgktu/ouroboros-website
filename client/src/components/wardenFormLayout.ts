import type { Field } from '../../../shared/resources';

interface Layout {
  title: string;
  fields: string[];
  overrides: Record<string, Partial<Field> & { placeholder?: string }>;
  images?: { label: string; hint: string };
  showExtra?: boolean;
}
const contact = {
  label: 'Kontakt / Erreichbarkeit',
  placeholder: 'z. B. Telefonnummer / Funkkennung',
};
const notes = { label: 'Notiz', placeholder: 'Optional …' };
const clothingImages = {
  label: 'Bilder / Kleidungsbeispiele',
  hint: 'Mehrere Bilder möglich. Beispiele für die Personen auf dieser Route.',
};
export const wardenFormLayouts: Record<string, Layout> = {
  'info-vehicles': {
    title: 'Fahrzeug hinzufügen',
    fields: ['availableFromRank'],
    showExtra: false,
    overrides: {
      availableFromRank: { label: 'Verfügbar ab Rang', placeholder: 'z. B. 8' },
    },
    images: { label: 'Fahrzeugbild', hint: 'Ein Bild des Fahrzeugs.' },
  },
  'info-properties': {
    title: 'Anwesen hinzufügen',
    fields: ['postalCode'],
    showExtra: false,
    overrides: {
      postalCode: { label: 'PLZ', placeholder: 'z. B. 90001' },
    },
    images: { label: 'Bild des Anwesens', hint: 'Ein Bild des Anwesens.' },
  },
  'info-concept': {
    title: 'Konzept hinterlegen',
    fields: ['url'],
    showExtra: false,
    overrides: {
      url: { label: 'Link zum Konzept', placeholder: 'https://...' },
    },
  },
  'warden-tasks': {
    title: 'Neue Aufgabe',
    fields: ['name', 'description'],
    showExtra: false,
    overrides: {
      name: { label: 'Aufgabe', placeholder: 'Was ist zu erledigen?' },
      description: { label: 'Notiz', placeholder: 'Freie Beschreibung …' },
    },
  },
  'money-tasks': {
    title: 'Neue Aufgabe',
    fields: ['name', 'description'],
    showExtra: false,
    overrides: {
      name: { label: 'Aufgabe', placeholder: 'Was ist zu erledigen?' },
      description: { label: 'Notiz', placeholder: 'Freie Beschreibung …' },
    },
  },
  sanctions: {
    title: 'Neue Sanktion',
    fields: ['memberId', 'reason', 'amount'],
    showExtra: false,
    overrides: {
      memberId: { label: 'Person' },
      reason: { label: 'Grund', kind: 'text', placeholder: 'z. B. Wochenabgabe nicht bezahlt' },
      amount: { label: 'Offener Betrag', placeholder: 'z. B. 50.000 $' },
    },
  },
  families: {
    title: 'Familie eintragen',
    fields: ['name', 'routeId', 'contactName', 'phone', 'ourShare', 'theirShare', 'notes'],
    overrides: {
      name: { placeholder: 'Name der Familie' },
      contactName: { placeholder: 'Name' },
      phone: contact,
      ourShare: { label: 'Sie geben euch', placeholder: 'z. B. 20% / 50.000$' },
      theirShare: { label: 'Ihr gebt ihnen', placeholder: 'z. B. Routenzugang' },
      notes: { ...notes, placeholder: 'Besondere Abmachung …' },
    },
  },
  civilians: {
    title: 'Zivilist eintragen',
    fields: ['name', 'routeId', 'phone', 'agreement', 'notes'],
    overrides: {
      name: { placeholder: 'Name' },
      phone: contact,
      agreement: { label: 'Abgabe / Vereinbarung', kind: 'text', placeholder: 'z. B. 10%' },
      notes,
    },
    images: {
      label: 'Ausweis / Personenbilder',
      hint: 'Hier kannst du z. B. den IC-Ausweis oder weitere Bilder der Person hinterlegen.',
    },
  },
  contacts: {
    title: 'Kontakt eintragen',
    fields: ['name', 'affiliation', 'phone', 'notes'],
    overrides: {
      name: { placeholder: 'Name' },
      affiliation: { label: 'Familie / Rolle', placeholder: 'z. B. Leader Familie X' },
      phone: contact,
      notes: { ...notes, placeholder: 'Wofür ist der Kontakt wichtig?' },
    },
  },
  agreements: {
    title: 'Abmachung eintragen',
    fields: ['counterparty', 'routeId', 'ourShare', 'theirShare', 'notes'],
    overrides: {
      counterparty: { label: 'Mit wem?', placeholder: 'Familie / Person' },
      ourShare: { label: 'Ihr bekommt', placeholder: 'z. B. 20%' },
      theirShare: { label: 'Ihr gebt', placeholder: 'z. B. Routenzugang' },
      notes,
      name: { required: false, placeholder: 'Optionaler eigener Titel' },
    },
  },
  'route-rules': {
    title: 'Routenordnung',
    fields: ['name', 'routeId', 'description'],
    overrides: {
      name: { placeholder: 'z. B. Kleidung / Regeln' },
      description: {
        label: 'Regel / Beschreibung',
        placeholder: 'z. B. Schwarze Kleidung, keine Masken …',
      },
    },
    images: clothingImages,
  },
  clothing: {
    title: 'Kleidung eintragen',
    fields: ['name', 'routeId', 'description'],
    overrides: {
      name: { placeholder: 'z. B. Kleidung für Zivilisten' },
      description: {
        label: 'Regel / Beschreibung',
        placeholder: 'z. B. Schwarze Kleidung, keine Masken …',
      },
    },
    images: clothingImages,
  },
};
