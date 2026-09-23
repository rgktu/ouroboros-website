// Leave room for multipart headers/text below Vercel's 4.5 MB request limit.
export const chatMediaLimit = 4 * 1024 * 1024;
export const chatImageTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const chatAudioTypes = [
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/flac',
];
export const chatMediaAccept = [...chatImageTypes, ...chatAudioTypes].join(',');
