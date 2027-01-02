import type { AudioMetadata } from './metadata';

// Reading tags off the main thread would stall the UI on big files; the parse
// happens here and a structured-cloned result goes back. Failures resolve to
// ok:false so the caller can fall back to “unknown” labels.

self.onmessage = async (event: MessageEvent<{ file: File }>) => {
  const file = event.data?.file;
  if (!(file instanceof File) && !(file instanceof Blob)) {
    (self as unknown as Worker).postMessage({ ok: false, metadata: null });
    return;
  }
  try {
    const metadata = await readAudioMetadata(file);
    (self as unknown as Worker).postMessage({ ok: true, metadata });
  } catch {
    (self as unknown as Worker).postMessage({ ok: false, metadata: null });
  }
};
