import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

export function usePendingImages() {
  const [images, setImages] = useState<{ key: string; file: File; url: string }[]>([]);
  const urls = useRef(new Set<string>());
  const completed = useRef(new Set<string>());
  useEffect(() => {
    const active = urls.current;
    return () => {
      for (const url of active) URL.revokeObjectURL(url);
    };
  }, []);
  function select(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (
      selected.some(
        (file) =>
          !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
          file.size > 10 * 1024 * 1024,
      )
    )
      throw new Error('Erlaubt sind JPEG, PNG und WEBP mit höchstens 10 MB pro Bild.');
    const added = selected.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { key: crypto.randomUUID(), file, url };
    });
    setImages((previous) => [...previous, ...added]);
  }
  function remove(key: string) {
    setImages((previous) => previous.filter((image) => image.key !== key));
  }
  async function upload(entityType: string, entityId: string) {
    for (const image of images) {
      if (completed.current.has(image.key)) continue;
      const body = new FormData();
      body.append('file', image.file);
      await api(`/attachments/${entityType}/${entityId}`, { method: 'POST', body });
      completed.current.add(image.key);
      remove(image.key);
    }
  }
  return { images, select, remove, upload };
}
