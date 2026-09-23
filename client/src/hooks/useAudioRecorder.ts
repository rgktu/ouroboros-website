import { useEffect, useRef, useState } from 'react';
import { chatMediaLimit } from '../../../shared/chat-media';

export function useAudioRecorder(onFile: (file: File) => void) {
  const [recording, setRecording] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const callback = useRef(onFile);
  callback.current = onFile;
  const supported =
    typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    const limit = window.setTimeout(() => recorder.current?.stop(), 180000);
    return () => {
      clearInterval(timer);
      clearTimeout(limit);
    };
  }, [recording]);
  async function start() {
    if (!supported || recording || requesting) return;
    setRequesting(true);
    setError('');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      const mimeType = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType)
        throw new Error(
          'Dein Browser unterstützt kein passendes Aufnahmeformat. Bitte eine Audiodatei hochladen.',
        );
      const current = new MediaRecorder(media, { mimeType, audioBitsPerSecond: 64000 });
      recorder.current = current;
      const chunks: Blob[] = [];
      let size = 0;
      let failed = false;
      current.ondataavailable = (event) => {
        size += event.data.size;
        if (size > chatMediaLimit) {
          failed = true;
          if (current.state === 'recording') current.stop();
          if (mounted.current) setError('Die Aufnahme überschreitet 4 MB. Bitte kürzer aufnehmen.');
        } else chunks.push(event.data);
      };
      current.onerror = () => {
        failed = true;
        media.getTracks().forEach((track) => track.stop());
        if (mounted.current) {
          setRecording(false);
          setError('Die Aufnahme ist fehlgeschlagen. Bitte erneut versuchen.');
        }
      };
      current.onstop = () => {
        media.getTracks().forEach((track) => track.stop());
        if (!mounted.current) return;
        setRecording(false);
        if (!failed && size) {
          const type = current.mimeType.split(';')[0];
          const ext = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm';
          callback.current(new File(chunks, `Sprachnachricht.${ext}`, { type }));
        }
      };
      current.start(500);
      setSeconds(0);
      setRecording(true);
    } catch (e) {
      stream.current?.getTracks().forEach((track) => track.stop());
      if (mounted.current)
        setError(
          e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Mikrofonzugriff wurde nicht erlaubt. Du kannst die Freigabe im Browser ändern oder eine Audiodatei hochladen.'
            : e instanceof DOMException && e.name === 'NotFoundError'
              ? 'Kein Mikrofon gefunden. Bitte eine Audiodatei hochladen.'
              : (e as Error).message,
        );
    } finally {
      if (mounted.current) setRequesting(false);
    }
  }
  return {
    supported,
    recording,
    requesting,
    seconds,
    error,
    start,
    stop: () => {
      if (recorder.current?.state === 'recording') recorder.current.stop();
    },
  };
}
