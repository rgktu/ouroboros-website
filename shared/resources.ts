export type FieldKind =
  | 'text'
  | 'textarea'
  | 'phone'
  | 'number'
  | 'money'
  | 'date'
  | 'select'
  | 'reference'
  | 'rank'
  | 'url';
export interface Field {
  key: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: string[];
  ref?: string;
  default?: string | number;
  max?: number;
}
export interface Resource {
  key: string;
  model: string;
  label: string;
  singular: string;
  group: 'warden' | 'money' | 'leadership' | 'info';
  description: string;
  fields: Field[];
  cards?: boolean;
  images?: boolean;
  hidden?: boolean;
}
const text = (key: string, label: string, required = false): Field => ({
  key,
  label,
  kind: 'text',
  required,
});
const long = (key: string, label: string): Field => ({ key, label, kind: 'textarea' });
const ref = (key: string, label: string, target: string, required = false): Field => ({
  key,
  label,
  kind: 'reference',
  ref: target,
  required,
});
const money = (key: string, label: string): Field => ({ key, label, kind: 'money', default: 0 });
const date = (key: string, label: string, required = false): Field => ({
  key,
  label,
  kind: 'date',
  required,
});
const select = (key: string, label: string, options: string[]): Field => ({
  key,
  label,
  kind: 'select',
  options,
  default: options[0],
});
const state = (values = ['AKTIV', 'INAKTIV', 'ARCHIVIERT']) => select('status', 'Status', values);
const note = long('notes', 'Notizen');
const description = long('description', 'Beschreibung');
const phone: Field = { key: 'phone', label: 'Telefonnummer', kind: 'phone' };
const route = () => ref('routeId', 'Route', 'routes');
const member = (required = false) => ref('memberId', 'Mitglied', 'members', required);
const faction = () => ref('factionId', 'Fraktion', 'factions', true);
const priority = select('priority', 'Priorität', ['NORMAL', 'HOCH', 'DRINGEND', 'NIEDRIG']);
const tasks = [
  text('name', 'Titel', true),
  description,
  priority,
  date('dueAt', 'Fällig am'),
  state(['OFFEN', 'IN ARBEIT', 'ERLEDIGT']),
  note,
];

const resourceDefinitions: Resource[] = [
  {
    key: 'inventory', model: 'InventoryItem', label: 'Lagerbestand', singular: 'Lagerartikel', group: 'leadership',
    description: 'Aktueller Lagerbestand der Organisation.',
    fields: [text('name', 'Bezeichnung', true), text('category', 'Kategorie'), text('unit', 'Einheit'), note],
  },
  {
    key: 'info-rules',
    model: 'MemberRule',
    label: 'Regelwerk',
    singular: 'Regel',
    group: 'info',
    description: 'Regeln und interne Vorgaben.',
    fields: [
      text('name', 'Titel', true),
      select('category', 'Kategorie', [
        'ALLGEMEIN',
        'VERHALTEN',
        'INTERN',
        'ROUTEN',
        'FAHRZEUGE',
        'ANWESEN',
        'GESCHÄFTE',
        'SONSTIGES',
      ]),
      { ...long('description', 'Regeltext'), required: true },
      priority,
      { key: 'position', label: 'Reihenfolge', kind: 'number', default: 1 },
      state(['AKTIV', 'ENTWURF', 'INAKTIV']),
      note,
    ],
  },
  {
    key: 'info-vehicles',
    model: 'MemberVehicle',
    label: 'Fahrzeuge',
    singular: 'Fahrzeug',
    group: 'info',
    description: 'Unsere Fahrzeuge und deren Informationen.',
    images: true,
    cards: true,
    fields: [
      { key: 'availableFromRank', label: 'Verfügbar ab Rang', kind: 'number', max: 12 },
    ],
  },
  {
    key: 'info-properties',
    model: 'MemberProperty',
    label: 'Anwesen',
    singular: 'Anwesen',
    group: 'info',
    description: 'Informationen über unsere Anwesen.',
    images: true,
    cards: true,
    fields: [
      text('postalCode', 'PLZ', true),
    ],
  },
  {
    key: 'info-concept',
    model: 'MemberConcept',
    label: 'Konzept',
    singular: 'Konzept',
    group: 'info',
    description: 'Unser Organisationskonzept.',
    fields: [
      { key: 'url', label: 'Link zum Konzept', kind: 'url', required: true },
    ],
  },
  {
    key: 'routes',
    model: 'Route',
    label: 'Routen',
    singular: 'Route',
    group: 'warden',
    description: 'Alle Routen und ihre Standorte.',
    cards: true,
    images: true,
    fields: [
      text('name', 'Routenname', true),
      text('location', 'Standort'),
      text('owner', 'Routenbesitzer'),
      state(),
      description,
      note,
    ],
  },
  {
    key: 'families',
    model: 'Family',
    label: 'Familien',
    singular: 'Familie',
    group: 'warden',
    description: 'Unsere Partner und ihre Vereinbarungen.',
    images: true,
    fields: [
      text('name', 'Familienname', true),
      text('contactName', 'Ansprechpartner'),
      phone,
      route(),
      date('since', 'Seit wann'),
      state(),
      long('agreement', 'Vereinbarung'),
      money('incomingAmount', 'Sie zahlen uns'),
      money('outgoingAmount', 'Wir zahlen ihnen'),
      text('ourShare', 'Unser Anteil / wir erhalten'),
      text('theirShare', 'Ihr Anteil / sie erhalten'),
      text('rhythm', 'Rhythmus'),
      note,
    ],
  },
  {
    key: 'civilians',
    model: 'Civilian',
    label: 'Zivilisten',
    singular: 'Zivilist',
    group: 'warden',
    description: 'Personen und Tätigkeiten auf unseren Routen.',
    images: true,
    fields: [
      text('name', 'Name', true),
      phone,
      route(),
      text('activity', 'Tätigkeit'),
      date('since', 'Seit wann'),
      state(),
      money('contribution', 'Abgabe'),
      long('agreement', 'Vereinbarung'),
      note,
    ],
  },
  {
    key: 'contacts',
    model: 'Contact',
    label: 'Kontakte',
    singular: 'Kontakt',
    group: 'warden',
    description: 'Die richtigen Ansprechpartner, direkt erreichbar.',
    fields: [
      text('name', 'Name', true),
      text('affiliation', 'Zugehörigkeit'),
      text('role', 'Funktion'),
      phone,
      text('radio', 'Funkkennung'),
      route(),
      ref('factionId', 'Fraktion', 'factions'),
      state(),
      note,
    ],
  },
  {
    key: 'route-rules',
    model: 'RouteRule',
    label: 'Routenordnung',
    singular: 'Routenregel',
    group: 'warden',
    description: 'Klare Regeln. Für jede Route.',
    images: true,
    fields: [
      text('name', 'Titel', true),
      route(),
      text('category', 'Kategorie'),
      description,
      long('rules', 'Regeln'),
      state(),
      note,
    ],
  },
  {
    key: 'clothing',
    model: 'ClothingRule',
    label: 'Kleidung',
    singular: 'Kleidungsordnung',
    group: 'warden',
    description: 'Ein gemeinsames Auftreten.',
    images: true,
    fields: [
      text('name', 'Titel', true),
      route(),
      description,
      long('rules', 'Regeln'),
      state(),
      note,
    ],
  },
  {
    key: 'agreements',
    model: 'Agreement',
    label: 'Abmachungen',
    singular: 'Abmachung',
    group: 'warden',
    hidden: true,
    description: 'Jede Zusage an einem Ort.',
    fields: [
      text('name', 'Titel', true),
      text('counterparty', 'Gegenpartei', true),
      route(),
      ref('familyId', 'Familie', 'families'),
      ref('civilianId', 'Zivilist', 'civilians'),
      ref('factionId', 'Fraktion', 'factions'),
      text('type', 'Art'),
      text('ourShare', 'Unser Anteil'),
      text('theirShare', 'Deren Anteil'),
      money('amount', 'Betrag'),
      text('rhythm', 'Rhythmus'),
      date('startsAt', 'Beginn'),
      date('endsAt', 'Ende'),
      state(['OFFEN', 'AKTIV', 'BEENDET']),
      description,
      note,
    ],
  },
  {
    key: 'warden-tasks',
    model: 'WardenTask',
    label: 'Warden-Aufgaben',
    singular: 'Aufgabe',
    group: 'warden',
    description: 'Alles, was auf den Routen ansteht.',
    fields: [
      ...tasks,
      route(),
      ref('familyId', 'Familie', 'families'),
      ref('civilianId', 'Zivilist', 'civilians'),
    ],
  },
  {
    key: 'contributions',
    model: 'WeeklyContribution',
    label: 'Wochenabgaben',
    singular: 'Wochenabgabe',
    group: 'money',
    description: 'Verbindlichkeit beginnt bei jedem Einzelnen.',
    fields: [
      member(true),
      { key: 'week', label: 'Kalenderwoche', kind: 'number', required: true, max: 53 },
      { key: 'year', label: 'Jahr', kind: 'number', required: true, max: 2200 },
      money('expected', 'Sollbetrag'),
      money('received', 'Erhaltener Betrag'),
      state(['OFFEN', 'TEILWEISE', 'ERHALTEN', 'BEFREIT']),
      note,
    ],
  },
  {
    key: 'sanctions',
    model: 'Sanction',
    label: 'Sanktionen',
    singular: 'Sanktion',
    group: 'money',
    description: 'Entscheidungen konsequent nachhalten.',
    fields: [
      text('name', 'Sanktion'),
      member(true),
      ref('catalogId', 'Aus dem Sanktionskatalog', 'sanction-catalog'),
      long('reason', 'Grund'),
      description,
      money('amount', 'Betrag'),
      money('received', 'Bereits bezahlt'),
      date('dueAt', 'Fällig am'),
      state(['OFFEN', 'BEZAHLT', 'ERLEDIGT', 'AUFGEHOBEN']),
      note,
    ],
  },
  {
    key: 'sanction-catalog',
    model: 'SanctionCatalogEntry',
    label: 'Sanktionsliste',
    singular: 'Katalogeintrag',
    group: 'money',
    description: 'Einheitliche Maßstäbe für klare Entscheidungen.',
    fields: [
      text('name', 'Regel / Verstoß', true),
      text('category', 'Kategorie'),
      description,
      money('amount', 'Betrag'),
      text('measure', 'Konsequenz / Zusatz'),
      select('severity', 'Schweregrad', ['LEICHT', 'MITTEL', 'SCHWER']),
      state(['AKTIV', 'INAKTIV']),
      note,
    ],
  },
  {
    key: 'money-tasks',
    model: 'MoneyTakerTask',
    label: 'Money-Taker-Aufgaben',
    singular: 'Aufgabe',
    group: 'money',
    description: 'Offene Aufgaben und Notizen festhalten.',
    fields: tasks,
  },
  {
    key: 'members',
    model: 'Member',
    label: 'Mitglieder',
    singular: 'Mitglied',
    group: 'leadership',
    description: 'Die Menschen hinter Ouroboros.',
    fields: [
      text('name', 'IC-Name', true),
      { key: 'rank', label: 'Rang', kind: 'rank', required: true, default: 1 },
      phone,
      date('joinedAt', 'Eintrittsdatum'),
      state(['AKTIV', 'ABWESEND', 'SUSPENDIERT', 'AUSGETRETEN']),
      ref('userId', 'Zugang verknüpfen', 'users'),
      note,
    ],
  },
  {
    key: 'factions',
    model: 'Faction',
    label: 'Fraktionen',
    singular: 'Fraktion',
    group: 'leadership',
    description: 'Wissen schafft Überblick. Jede Verbindung zählt.',
    cards: true,
    images: true,
    fields: [
      text('name', 'Fraktionsname', true),
      text('leadership', 'Führung'),
      text('deputy', 'Stellvertretung'),
      state(),
      description,
      select('relationship', 'Beziehung', [
        'UNBEKANNT',
        'NEUTRAL',
        'GUT',
        'GESCHÄFTSPARTNER',
        'ANGESPANNT',
        'KONFLIKT',
      ]),
      long('relationshipDescription', 'Zur Beziehung'),
      date('relationshipSince', 'Beziehung seit'),
      long('lastIncident', 'Letzter Vorfall'),
      note,
    ],
  },
  {
    key: 'faction-contacts',
    model: 'FactionContact',
    label: 'Fraktionskontakte',
    singular: 'Fraktionskontakt',
    group: 'leadership',
    description: 'Ansprechpartner der Fraktion.',
    fields: [
      text('name', 'Name', true),
      faction(),
      text('role', 'Funktion'),
      phone,
      text('radio', 'Funkkennung'),
      state(),
      note,
    ],
  },
  {
    key: 'faction-businesses',
    model: 'FactionBusiness',
    label: 'Geschäfte',
    singular: 'Geschäft',
    group: 'leadership',
    description: 'Bekannte Geschäfte und Anteile.',
    fields: [
      text('name', 'Geschäftsart', true),
      faction(),
      description,
      route(),
      ref('agreementId', 'Abmachung', 'agreements'),
      money('amount', 'Betrag'),
      text('share', 'Anteil'),
      state(),
      note,
    ],
  },
  {
    key: 'faction-information',
    model: 'FactionInformation',
    label: 'Weitere Informationen',
    singular: 'Information',
    group: 'leadership',
    description: 'Freies Wissen für eine vollständige Akte.',
    fields: [
      text('name', 'Titel', true),
      faction(),
      long('value', 'Wert / Text'),
      text('category', 'Kategorie'),
      state(),
      note,
    ],
  },
  {
    key: 'faction-routes',
    model: 'FactionRoute',
    label: 'Fraktionsrouten',
    singular: 'Routenverbindung',
    group: 'leadership',
    description: 'Bekannte Routen der Fraktion.',
    fields: [
      text('name', 'Bezeichnung', true),
      faction(),
      ref('routeId', 'Route', 'routes', true),
      select('type', 'Nutzung', ['NUTZT', 'BESITZT']),
      state(),
      note,
    ],
  },
  {
    key: 'faction-members',
    model: 'FactionMember',
    label: 'Fraktionsmitglieder',
    singular: 'Fraktionsmitglied',
    group: 'leadership',
    description: 'Bekannte Mitglieder der Fraktion.',
    images: true,
    hidden: true,
    fields: [
      text('firstName', 'Vorname', true),
      text('lastName', 'Nachname', true),
      faction(),
      phone,
      text('rank', 'Rang'),
      note,
    ],
  },
  {
    key: 'faction-clothing',
    model: 'FactionClothing',
    label: 'Kleidung',
    singular: 'Kleidungsstück',
    group: 'leadership',
    description: 'Kleidung der Fraktion.',
    images: true,
    hidden: true,
    fields: [
      text('name', 'Bezeichnung', true),
      faction(),
      long('description', 'Beschreibung / Notiz'),
      note,
    ],
  },
];
// Retain legacy model definitions for schema tooling; they are no longer application resources.
export const retiredResources = resourceDefinitions.filter((r) => ['route-rules', 'clothing'].includes(r.key));
export const resources = resourceDefinitions.filter((r) => !retiredResources.includes(r));
export const resourceMap = Object.fromEntries(resources.map((r) => [r.key, r])) as Record<
  string,
  Resource
>;
export const resourceFor = (key: string) => resourceMap[key];
export const mainResources = resources.filter((r) => !r.key.startsWith('faction-') && !r.hidden);

export type RecordData = Record<string, unknown> & {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  updatedAt: string;
};
export interface PageData {
  items: RecordData[];
  total: number;
  page: number;
  pageSize: number;
  summary?: { open: number; completed: number; outstanding: string; received: string; expected: string; fulfilled: number; weekTotal: number };
}
export interface Attachment {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
}
