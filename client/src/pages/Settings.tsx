import { useEffect, useState, type FormEvent } from 'react';
import { Save, Bell, Volume2, ShieldCheck, Check } from 'lucide-react';
import { useAuth } from '../context/Auth';
import { useQuery } from '../hooks/useQuery';
import { useToast } from '../context/Toast';
import { useMessenger } from '../context/Messenger';
import { api, patch } from '../services/api';
import { deliverNotification, previewSound, isTauriEnv, type NotificationSoundType } from '../services/message-notifications';
import { Confirm, ErrorState, PageHeading, Skeleton, Spinner } from '../components/UI';

export function SettingsPage() {
  const { can } = useAuth();
  const notify = useToast();
  const { preferences, updatePreferences, refreshPreferences, saving: prefsSaving } = useMessenger();
  const [soundBusy, setSoundBusy] = useState(false);
  const [removeSound, setRemoveSound] = useState(false);
  async function uploadSound(file?: File) {
    if (!file || soundBusy) return;
    if (file.size > 1024 * 1024 || !/\.(mp3|wav|ogg)$/i.test(file.name)) { notify('Bitte MP3, WAV oder OGG bis 1 MB auswählen.', true); return; }
    setSoundBusy(true);
    try {
      const body = new FormData(); body.append('file', file);
      await api('/chats/preferences/sound', { method: 'POST', body });
      await refreshPreferences(); notify('Eigener Sound gespeichert.');
    } catch (error) { notify((error as Error).message, true); }
    finally { setSoundBusy(false); }
  }
  async function deleteSound() {
    if (soundBusy) return;
    setSoundBusy(true);
    try {
      await api('/chats/preferences/sound', { method: 'DELETE' });
      await refreshPreferences(); setRemoveSound(false); notify('Eigener Sound entfernt. Standard ist ausgewählt.');
    } catch (error) { notify((error as Error).message, true); }
    finally { setSoundBusy(false); }
  }

  // Desktop notifications permission state
  const [permissionState, setPermissionState] = useState<NotificationPermission>(() => {
    return 'Notification' in window ? Notification.permission : 'default';
  });

  const requestNotificationPermission = async () => {
    if (!('Notification' in window)) {
      notify('Desktop-Benachrichtigungen werden von diesem Browser nicht unterstützt.', true);
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermissionState(result);
      if (result === 'granted') {
        notify('Desktop-Benachrichtigungen wurden im Browser aktiviert.');
        void updatePreferences({ desktopNotificationsEnabled: true });
      } else if (result === 'denied') {
        notify('Benachrichtigungen wurden im Browser blockiert.', true);
      }
    } catch {
      /* ignore */
    }
  };

  // System settings (leadership/settings.view only)
  const canViewSystem = can('settings.view');
  const { data, loading, error, reload } = useQuery<Record<string, string>>(
    canViewSystem ? '/settings' : null,
  );
  const [amount, setAmount] = useState('0');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) {
      setAmount(data.weeklyAmount ?? '0');
      setNotice(data.notice ?? '');
    }
  }, [data]);

  async function saveSystemSettings(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await patch('/settings', { weeklyAmount: Number(amount), notice });
      notify('Grundeinstellungen wurden gespeichert.');
      reload();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="SYSTEM · EINSTELLUNGEN"
        title="Einstellungen"
        description="Persönliche Benachrichtigungseinstellungen und Systemvorgaben."
      />

      {/* Benachrichtigungen Panel */}
      <section className="panel account-panel" style={{ marginBottom: 28 }}>
        <div className="section-heading">
          <h2>
            <Bell size={19} />
            Benachrichtigungen
          </h2>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>Persönlich</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 18 }}>
          {/* Desktop Notifications Toggle */}
          <div className="member-permission-row" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 16 }}>
            <input
              type="checkbox"
              id="desktop-notifications"
              checked={preferences.desktopNotificationsEnabled}
              disabled={prefsSaving}
              onChange={(e) => void updatePreferences({ desktopNotificationsEnabled: e.target.checked })}
            />
            <div style={{ flex: 1 }}>
              <label htmlFor="desktop-notifications" style={{ fontWeight: 600, cursor: 'pointer', display: 'block' }}>
                Desktop-Benachrichtigungen
              </label>
              <small style={{ color: 'var(--muted)' }}>
                {isTauriEnv()
                  ? 'Native Windows-Benachrichtigungen bei neuen Nachrichten oder Sanktionen anzeigen.'
                  : 'Systemweite Browser-Benachrichtigungen bei neuen Nachrichten oder Sanktionen anzeigen.'}
              </small>
              {!isTauriEnv() && permissionState !== 'granted' && 'Notification' in window && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="button secondary"
                    style={{ minHeight: 32, padding: '6px 12px', fontSize: 11 }}
                    onClick={requestNotificationPermission}
                  >
                    <Bell size={13} />
                    Benachrichtigungen im Browser aktivieren
                  </button>
                  {permissionState === 'denied' && (
                    <small style={{ display: 'block', color: 'var(--red)', marginTop: 4 }}>
                      Hinweis: Benachrichtigungen sind in deinen Browser-Einstellungen derzeit blockiert.
                    </small>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Sound Toggle */}
          <div className="member-permission-row" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 16 }}>
            <input
              type="checkbox"
              id="sound-notifications"
              checked={preferences.notificationSoundEnabled}
              disabled={prefsSaving}
              onChange={(e) => void updatePreferences({ notificationSoundEnabled: e.target.checked, messageSound: e.target.checked })}
            />
            <div style={{ flex: 1 }}>
              <label htmlFor="sound-notifications" style={{ fontWeight: 600, cursor: 'pointer', display: 'block' }}>
                Benachrichtigungssound
              </label>
              <small style={{ color: 'var(--muted)' }}>
                Akustisches Signal bei eingehenden Benachrichtigungen abspielen.
              </small>

              {preferences.notificationSoundEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: 'var(--gold-bright)' }}>Sound:</span>
                      <select
                        value={preferences.notificationSound}
                        disabled={prefsSaving}
                        style={{
                          background: '#1a1a1a',
                          border: '1px solid var(--line)',
                          color: '#fff',
                          borderRadius: 6,
                          padding: '6px 12px',
                          fontSize: 12,
                        }}
                        onChange={(e) =>
                          void updatePreferences({
                            notificationSound: e.target.value as NotificationSoundType,
                          })
                        }
                      >
                        <option value="standard">Standard</option>
                        <option value="soft">Sanft</option>
                        <option value="bell">Glocke</option>
                        <option value="minimal">Minimal</option>
                        <option value="digital">Digital</option>
                        {preferences.customSoundVersion && <option value="custom">Eigener Sound</option>}
                      </select>
                    </div>
                  </div>

                  {/* Volume Slider */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 360 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--gold-bright)' }}>Lautstärke</span>
                      <strong style={{ fontSize: 12, color: 'var(--gold)' }}>
                        {preferences.notificationSoundVolume ?? 80} %
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={preferences.notificationSoundVolume ?? 80}
                      disabled={prefsSaving}
                      style={{
                        accentColor: 'var(--gold)',
                        cursor: 'pointer',
                        width: '100%',
                        height: 6,
                        borderRadius: 3,
                        background: '#2a2a2a',
                      }}
                      onChange={(e) =>
                        void updatePreferences({
                          notificationSoundVolume: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div>
                    <button
                      type="button"
                      className="button secondary"
                      style={{ minHeight: 32, padding: '6px 14px', fontSize: 11 }}
                      onClick={() =>
                        void previewSound(
                          preferences.notificationSound,
                          preferences.notificationSoundVolume ?? 80,
                          preferences.customSoundVersion,
                        ).catch(() => notify('Sound konnte nicht abgespielt werden. Bitte Audiowiedergabe im Browser erlauben und eine gültige Audiodatei verwenden.', true))
                      }
                    >
                      <Volume2 size={13} />
                      Sound testen
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="custom-notification-sound">{preferences.customSoundName ? 'Sound ersetzen' : 'Eigenen Sound hochladen'}</label>
            <input id="custom-notification-sound" type="file" accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg" disabled={soundBusy || prefsSaving} onChange={(event) => { void uploadSound(event.target.files?.[0]); event.target.value = ''; }} />
            <small className="muted">MP3, WAV oder OGG · bis 1 MB · Wiedergabe maximal 10 Sekunden</small>
            {preferences.customSoundName && <p>Datei: {preferences.customSoundName} <button className="button secondary" disabled={soundBusy || prefsSaving} onClick={() => setRemoveSound(true)}>Eigenen Sound entfernen</button></p>}
          </div>
          {/* New Messages Toggle */}
          <div className="member-permission-row" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 16 }}>
            <input
              type="checkbox"
              id="message-notifications"
              checked={preferences.messageNotificationsEnabled}
              disabled={prefsSaving}
              onChange={(e) => void updatePreferences({ messageNotificationsEnabled: e.target.checked })}
            />
            <div style={{ flex: 1 }}>
              <label htmlFor="message-notifications" style={{ fontWeight: 600, cursor: 'pointer', display: 'block' }}>
                Neue Nachrichten
              </label>
              <small style={{ color: 'var(--muted)' }}>
                Benachrichtigung bei neuen Direktnachrichten und Gruppenchats einblenden.
              </small>
            </div>
          </div>

          {/* New Sanctions Toggle */}
          <div className="member-permission-row">
            <input
              type="checkbox"
              id="sanction-notifications"
              checked={preferences.sanctionNotificationsEnabled}
              disabled={prefsSaving}
              onChange={(e) => void updatePreferences({ sanctionNotificationsEnabled: e.target.checked })}
            />
            <div style={{ flex: 1 }}>
              <label htmlFor="sanction-notifications" style={{ fontWeight: 600, cursor: 'pointer', display: 'block' }}>
                Neue Sanktionen
              </label>
              <small style={{ color: 'var(--muted)' }}>
                Benachrichtigung erhalten, wenn dir eine neue Sanktion zugewiesen wird.
              </small>
            </div>
          </div>
      <button type="button" className="button secondary" disabled={prefsSaving || soundBusy} onClick={() => deliverNotification({ preferences, notify, kind: 'info', title: 'Test-Benachrichtigung', body: 'Benachrichtigungen funktionieren.', tag: `test-${crypto.randomUUID()}` })}>Test-Benachrichtigung senden</button>
        </div>
      </section>

      {removeSound && <Confirm title="Eigenen Sound entfernen?" text="Der eigene Sound wird gelöscht. Anschließend wird Standard verwendet." busy={soundBusy} onClose={() => setRemoveSound(false)} onConfirm={() => void deleteSound()} />}
      {/* Grundeinstellungen (nur mit settings.view Berechtigung) */}
      {canViewSystem && (
        <>
          <div className="section-heading" style={{ marginTop: 24, marginBottom: 12 }}>
            <h2>Grundeinstellungen</h2>
          </div>

          {error ? (
            <ErrorState message={error} retry={reload} />
          ) : loading ? (
            <Skeleton />
          ) : (
            <section className="panel account-panel">
              <form onSubmit={saveSystemSettings}>
                <label>
                  Standardbetrag für neue Wochenabgaben
                  <input
                    type="number"
                    min={0}
                    step=".01"
                    value={amount}
                    required
                    onChange={(e) => setAmount(e.target.value)}
                    disabled={!can('settings.manage')}
                  />
                </label>
                <p className="form-hint">
                  Gilt als Vorschlag beim Anlegen einer neuen Woche. Bestehende Abgaben bleiben
                  erhalten.
                </p>
                <label>
                  Hinweis der Führung
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={notice}
                    onChange={(e) => setNotice(e.target.value)}
                    disabled={!can('settings.manage')}
                  />
                </label>
                <p className="form-hint">
                  Wird auf der Startseite für angemeldete Mitglieder angezeigt.
                </p>
                {can('settings.manage') && (
                  <button className="button primary" disabled={busy}>
                    {busy ? <Spinner /> : <Save size={16} />}Einstellungen speichern
                  </button>
                )}
              </form>
            </section>
          )}
        </>
      )}
    </>
  );
}
