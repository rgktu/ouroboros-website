import { useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { patch } from '../services/api';
import type { RecordData } from '../../../shared/resources';
import { Spinner } from './UI';
import { optimisticRecord } from '../services/query-cache';

export function CompleteTaskButton({
  resource,
  task,
  onChanged,
}: {
  resource: string;
  task: RecordData;
  onChanged?: () => void;
}) {
  const { can } = useAuth();
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(task.status === 'ERLEDIGT');
  if (done || task.status === 'ERLEDIGT')
    return (
      <span className="task-done">
        <Check size={17} />
        Erledigt
      </span>
    );
  if (!can(`${resource}.manage`)) return null;
  async function complete() {
    if (busy) return;
    setBusy(true);
    setDone(true);
    const rollback = optimisticRecord(resource, task.id, { status: 'ERLEDIGT' });
    try {
      await patch(`/${resource}/${task.id}`, { status: 'ERLEDIGT' });
      setDone(true);
      notify('Aufgabe als erledigt markiert.');
      onChanged?.();
    } catch (error) {
      rollback();
      setDone(false);
      notify((error as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      className="button secondary task-complete"
      aria-label={`${task.name} als erledigt markieren`}
      disabled={busy}
      onClick={() => void complete()}
    >
      {busy ? <Spinner /> : <Check size={17} />}Erledigen
    </button>
  );
}
