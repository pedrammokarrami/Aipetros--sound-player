// Local audio metadata reader — pure TypeScript, no dependencies.
// Reads ID3v2.3/2.4 (MP3), FLAC metadata blocks and M4A/MPEG-4 atoms
// directly from bytes. Missing values stay null; the UI shows “—”.
// Nothing here guesses: an unreadable file yields nulls, never invented data.

export interface AudioMetadata {
  title: string | null;
  artist: string | null;
  album: string | null;
  durationSec: number | null;
  bpm: number | null;
  /** Camelot notation is rarely tagged; stays null unless a tag carries it. */
  camelotKey: string | null;
  coverMime: string | null;
  coverBlob: Blob | null;
  format: 'mp3' | 'flac' | 'm4a' | 'unknown';
}

const MAX_COVER_BYTES = 12 * 1024 * 1024;
const INITIAL_READ_BYTES = 12 * 1024 * 1024;

function ascii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function syncsafe(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function decodeTagText(bytes: Uint8Array): string | null {
  if (!bytes.length) return null;
  const encoding = bytes[0];
  let text = '';
  try {
    if (encoding === 0) {
      text = new TextDecoder('windows-1252').decode(bytes.subarray(1));
    } else if (encoding === 1) {
      const hasBeBom = bytes[1] === 0xfe && bytes[2] === 0xff;
      const hasLeBom = bytes[1] === 0xff && bytes[2] === 0xfe;
      const label = hasBeBom ? 'utf-16be' : 'utf-16le';
      const body = hasBeBom || hasLeBom ? bytes.subarray(3) : bytes.subarray(1);
      text = new TextDecoder(label).decode(body);
    } else if (encoding === 2) {
      text = new TextDecoder('utf-16be').decode(bytes.subarray(1));
    } else {
      text = new TextDecoder('utf-8').decode(bytes.subarray(1));
    }
  } catch {
    return null;
  }
  const cleaned = text.replace(/\0+$/g, '').replace(/^\uFEFF/, '').trim();
  return cleaned.length ? cleaned : null;
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

function nullTerminated(bytes: Uint8Array, start: number, wide: boolean): { text: string; end: number } {
  let end = start;
  const step = wide ? 2 : 1;
  while (end + step <= bytes.length) {
    if (wide && bytes[end] === 0 && bytes[end + 1] === 0) break;
    if (!wide && bytes[end] === 0) break;
    end += step;
  }
  const text = decodeUtf8(bytes.subarray(start, end));
  return { text, end: end + step };
}

function deUnsync(bytes: Uint8Array): Uint8Array {
  if (!bytes.includes(0xff)) return bytes;
  const out = new Uint8Array(bytes.length);
  let o = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    out[o] = bytes[i];
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) i += 1;
    o += 1;
  }
  return out.subarray(0, o);
}

interface MetadataSink {
  setTitle(v: string | null): void;
  setArtist(v: string | null): void;
  setAlbum(v: string | null): void;
  setBpm(v: number | null): void;
  setDuration(v: number | null): void;
  setCover(mime: string, bytes: Uint8Array): void;
}

function firstDefined<T>(...values: Array<T | null | undefined>): T | null {
  for (const value of values) {
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return null;
}

// ---------------------------------------------------------------- ID3v2 (MP3)

function parseId3(view: DataView, bytes: Uint8Array, sink: MetadataSink): void {
  if (ascii(view, 0, 3) !== 'ID3') return;
  const version = view.getUint8(3);
  const flags = view.getUint8(5);
  const size = syncsafe(view, 6);
  let offset = 10;
  if ((flags & 0x40) !== 0 && offset + 4 <= bytes.length) {
    const extSize = version >= 4 ? syncsafe(view, offset) : view.getUint32(offset);
    offset += version >= 4 ? extSize : extSize + 4;
  }
  const end = Math.min(10 + size, bytes.length);

  while (offset + 10 <= end) {
    const id = ascii(view, offset, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const frameSize = version >= 4 ? syncsafe(view, offset + 4) : view.getUint32(offset + 4);
    const frameFlags = view.getUint16(offset + 8);
    offset += 10;
    if (frameSize <= 0 || offset + frameSize > end) break;
    let data = bytes.subarray(offset, offset + frameSize);
    offset += frameSize;
    if (version >= 4 && (frameFlags & 0x02) !== 0) data = deUnsync(data);

    switch (id) {
      case 'TIT2':
        sink.setTitle(decodeTagText(data));
        break;
      case 'TPE1':
        sink.setArtist(decodeTagText(data));
        break;
      case 'TALB':
        sink.setAlbum(decodeTagText(data));
        break;
      case 'TBPM':
        sink.setBpm(parseBpmText(decodeTagText(data)));
        break;
      case 'APIC': {
        const encoding = data[0];
        let cursor = 1;
        let mimeEnd = cursor;
        while (mimeEnd < data.length && data[mimeEnd] !== 0) mimeEnd += 1;
        const mime = decodeUtf8(data.subarray(cursor, mimeEnd)) || 'image/jpeg';
        cursor = mimeEnd + 1;
        cursor += 1; // picture type
        const desc = nullTerminated(data, cursor, encoding === 1 || encoding === 2);
        cursor = desc.end;
        const imageData = data.subarray(cursor);
        if (imageData.length > 0 && imageData.length <= MAX_COVER_BYTES) {
          sink.setCover(normalizeImageMime(mime), imageData);
        }
        break;
      }
      default:
        break;
    }
  }
}

function parseBpmText(text: string | null): number | null {
  if (!text) return null;
  const match = text.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number.parseFloat(match[0]);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function normalizeImageMime(mime: string): string {
  const clean = mime.trim().toLowerCase();
  if (clean.includes('png')) return 'image/png';
  if (clean.includes('webp')) return 'image/webp';
  if (clean.includes('gif')) return 'image/gif';
  if (clean.includes('bmp')) return 'image/bmp';
  return 'image/jpeg';
}

// ---------------------------------------------------------------- FLAC

function parseFlac(view: DataView, bytes: Uint8Array, sink: MetadataSink): void {
  if (ascii(view, 0, 4) !== 'fLaC') return;
  let offset = 4;
  for (;;) {
    if (offset + 4 > bytes.length) break;
    const header = view.getUint8(offset);
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLength = (view.getUint8(offset + 1) << 16) | (view.getUint8(offset + 2) << 8) | view.getUint8(offset + 3);
    const bodyStart = offset + 4;
    const bodyEnd = Math.min(bodyStart + blockLength, bytes.length);
    const body = bytes.subarray(bodyStart, bodyEnd);

    if (blockType === 0 && body.length >= 18) {
      const bodyView = new DataView(body.buffer, body.byteOffset, body.byteLength);
      const sampleRate = bodyView.getUint32(10) >>> 12;
      const totalSamples = (body[13] & 0x0f) * 4294967296 + bodyView.getUint32(15);
      if (sampleRate > 0 && totalSamples > 0) {
        sink.setDuration(totalSamples / sampleRate);
      }
    } else if (blockType === 4 && body.length > 8) {
      const bodyView = new DataView(body.buffer, body.byteOffset, body.byteLength);
      let cursor = 0;
      const vendorLength = bodyView.getUint32(cursor, true);
      cursor += 4 + vendorLength;
      const count = bodyView.getUint32(cursor, true);
      cursor += 4;
      let artistSet = false;
      for (let i = 0; i < count && cursor + 4 <= body.length; i += 1) {
        const commentLength = bodyView.getUint32(cursor, true);
        cursor += 4;
        if (cursor + commentLength > body.length) break;
        const comment = decodeUtf8(body.subarray(cursor, cursor + commentLength));
        cursor += commentLength;
        const eq = comment.indexOf('=');
        if (eq <= 0) continue;
        const key = comment.slice(0, eq).toUpperCase();
        const value = comment.slice(eq + 1).trim();
        if (!value) continue;
        if (key === 'TITLE') sink.setTitle(value);
        else if (key === 'ARTIST' && !artistSet) {
          sink.setArtist(value);
          artistSet = true;
        } else if (key === 'ALBUMARTIST' && !artistSet) {
          sink.setArtist(value);
          artistSet = true;
        } else if (key === 'ALBUM') sink.setAlbum(value);
        else if (key === 'BPM') sink.setBpm(parseBpmText(value));
      }
    } else if (blockType === 6 && body.length > 32) {
      const bodyView = new DataView(body.buffer, body.byteOffset, body.byteLength);
      let cursor = 4; // picture type
      const mimeLength = bodyView.getUint32(cursor);
      cursor += 4;
      const mime = decodeUtf8(body.subarray(cursor, cursor + mimeLength));
      cursor += mimeLength;
      const descLength = bodyView.getUint32(cursor);
      cursor += 4 + descLength;
      cursor += 16; // width, height, depth, colors
      if (cursor + 4 <= body.length) {
        const dataLength = bodyView.getUint32(cursor);
        cursor += 4;
        const imageData = body.subarray(cursor, cursor + dataLength);
        if (imageData.length > 0 && imageData.length <= MAX_COVER_BYTES) {
          sink.setCover(normalizeImageMime(mime), imageData);
        }
      }
    }

    if (isLast) break;
    offset = bodyStart + blockLength;
  }
}

// ---------------------------------------------------------------- entry point

const M4A_TEXT = {
  title: ['\u00A9nam', 'titl'],
  artist: ['\u00A9ART', 'aART'],
  album: ['\u00A9alb', 'albm'],
};

function parseM4a(view: DataView, bytes: Uint8Array, sink: MetadataSink): void {
  if (ascii(view, 4, 4) !== 'ftyp') return;

  const walk = (start: number, end: number, depth: number): void => {
    if (depth > 8) return;
    let offset = start;
    while (offset + 8 <= end) {
      const size = view.getUint32(offset);
      if (size < 8 || offset + size > end) break;
      const type = ascii(view, offset + 4, 4);

      if (type === 'moov' || type === 'udta' || type === 'trak' || type === 'mdia') {
        walk(offset + 8, offset + size, depth + 1);
      } else if (type === 'meta') {
        walk(offset + 12, offset + size, depth + 1); // version + flags
      } else if (type === 'mvhd') {
        readMvhd(view, offset + 8, size - 8, sink);
      } else if (type === 'ilst') {
        readIlst(view, bytes, offset + 8, offset + size, sink);
      }

      offset += size;
    }
  };

  walk(0, bytes.length, 0);
}

function readMvhd(view: DataView, payloadStart: number, payloadLength: number, sink: MetadataSink): void {
  if (payloadLength < 20) return;
  const version = view.getUint8(payloadStart);
  try {
    if (version === 1 && payloadLength >= 32) {
      const timescale = Number(view.getBigUint64(payloadStart + 20));
      const duration = Number(view.getBigUint64(payloadStart + 28));
      if (timescale > 0 && duration > 0) sink.setDuration(duration / timescale);
    } else {
      const timescale = view.getUint32(payloadStart + 12);
      const duration = view.getUint32(payloadStart + 16);
      if (timescale > 0 && duration > 0) sink.setDuration(duration / timescale);
    }
  } catch {
    // duration stays unknown
  }
}

function readIlst(
  view: DataView,
  bytes: Uint8Array,
  start: number,
  end: number,
  sink: MetadataSink
): void {
  let offset = start;
  while (offset + 8 <= end) {
    const size = view.getUint32(offset);
    if (size < 8 || offset + size > end) break;
    const rawType = view.getUint32(offset + 4);
    const typeName = atomName(rawType);

    // Each ilst entry contains a `data` sub-atom with the value.
    let child = offset + 8;
    const childEnd = offset + size;
    while (child + 8 <= childEnd) {
      const childSize = view.getUint32(child);
      if (childSize < 8 || child + childSize > childEnd) break;
      const childType = ascii(view, child + 4, 4);
      if (childType === 'data') {
        const typeIndicator = view.getUint32(child + 8) >>> 24;
        const payload = bytes.subarray(child + 16, child + childSize);
        applyIlstValue(typeName, typeIndicator, payload, sink);
      }
      child += childSize;
    }

    offset += size;
  }
}

function atomName(raw: number): string {
  const bytes = [
    (raw >>> 24) & 0xff,
    (raw >>> 16) & 0xff,
    (raw >>> 8) & 0xff,
    raw & 0xff,
  ];
  return bytes.map((b) => String.fromCharCode(b)).join('');
}

function applyIlstValue(
  typeName: string,
  typeIndicator: number,
  payload: Uint8Array,
  sink: MetadataSink
): void {
  const isText = typeIndicator === 1;
  if (M4A_TEXT.title.includes(typeName) && isText) {
    sink.setTitle(decodeUtf8(payload).trim() || null);
  } else if (M4A_TEXT.artist.includes(typeName) && isText) {
    sink.setArtist(decodeUtf8(payload).trim() || null);
  } else if (M4A_TEXT.album.includes(typeName) && isText) {
    sink.setAlbum(decodeUtf8(payload).trim() || null);
  } else if (typeName === 'tmpo') {
    const value =
      typeIndicator === 21 && payload.length === 2
        ? (payload[0] << 8) | payload[1]
        : payload.length >= 2
          ? payload[0]
          : null;
    sink.setBpm(typeof value === 'number' && value > 0 ? value : null);
  } else if (typeName === 'covr' && (typeIndicator === 13 || typeIndicator === 14)) {
    if (payload.length > 0 && payload.length <= MAX_COVER_BYTES) {
      sink.setCover(typeIndicator === 14 ? 'image/png' : 'image/jpeg', payload);
    }
  }
}

// ---------------------------------------------------------------- entry point

export async function readAudioMetadata(file: Blob): Promise<AudioMetadata> {
  const head = await file
    .slice(0, Math.min(file.size, INITIAL_READ_BYTES))
    .arrayBuffer();
  const bytes = new Uint8Array(head);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const result: AudioMetadata = {
    title: null,
    artist: null,
    album: null,
    durationSec: null,
    bpm: null,
    camelotKey: null,
    coverMime: null,
    coverBlob: null,
    format: 'unknown',
  };

  const sink: MetadataSink = {
    setTitle: (v) => {
      result.title = firstDefined(v, result.title);
    },
    setArtist: (v) => {
      result.artist = firstDefined(v, result.artist);
    },
    setAlbum: (v) => {
      result.album = firstDefined(v, result.album);
    },
    setBpm: (v) => {
      result.bpm = firstDefined(v, result.bpm);
    },
    setDuration: (v) => {
      result.durationSec = firstDefined(v, result.durationSec);
    },
    setCover: (mime, imageData) => {
      if (result.coverBlob) return;
      result.coverMime = mime;
      result.coverBlob = new Blob([imageData.slice()], { type: mime });
    },
  };

  const signature = ascii(view, 0, 4);
  if (signature === 'fLaC') {
    result.format = 'flac';
    parseFlac(view, bytes, sink);
  } else if (signature.startsWith('ID3')) {
    result.format = 'mp3';
    parseId3(view, bytes, sink);
  } else if (bytes.length > 11 && ascii(view, 4, 4) === 'ftyp') {
    result.format = 'm4a';
    parseM4a(view, bytes, sink);
  } else if (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    // Bare MPEG audio frame sync — a tagless MP3: format known, tags unknown.
    result.format = 'mp3';
  }

  // A cover living beyond the initial read window is fetched separately.
  if (!result.coverBlob && needsLateCoverLookup(view, bytes)) {
    await fetchLateCover(file, view, bytes, sink);
  }

  return result;
}

/** Locates a FLAC PICTURE block whose data extends past the buffered head. */
function findLateFlacPicture(
  view: DataView,
  bytes: Uint8Array
): { dataStart: number; dataLength: number } | null {
  if (ascii(view, 0, 4) !== 'fLaC') return null; // ID3/ilst covers live at the head
  let offset = 4;
  for (;;) {
    if (offset + 4 > bytes.length) return null;
    const header = view.getUint8(offset);
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLength = (view.getUint8(offset + 1) << 16) | (view.getUint8(offset + 2) << 8) | view.getUint8(offset + 3);
    const bodyStart = offset + 4;
    if (blockType === 6 && bodyStart + 4 <= bytes.length) {
      const mimeLength = view.getUint32(bodyStart + 4);
      const cursor = bodyStart + 4 + 4 + mimeLength;
      if (cursor + 4 > bytes.length) return null;
      const descLength = view.getUint32(cursor);
      const dataLengthOffset = cursor + 4 + descLength + 16;
      if (dataLengthOffset + 4 > bytes.length) return null;
      const dataLength = view.getUint32(dataLengthOffset);
      const dataStart = dataLengthOffset + 4;
      if (dataLength > 0 && dataLength <= MAX_COVER_BYTES && dataStart + dataLength > bytes.length) {
        return { dataStart, dataLength };
      }
      return null;
    }
    if (isLast) return null;
    offset = bodyStart + blockLength;
  }
}

function needsLateCoverLookup(view: DataView, bytes: Uint8Array): boolean {
  return findLateFlacPicture(view, bytes) !== null;
}

async function fetchLateCover(
  file: Blob,
  view: DataView,
  bytes: Uint8Array,
  sink: MetadataSink
): Promise<void> {
  try {
    const location = findLateFlacPicture(view, bytes);
    if (!location) return;
    // The PICTURE block itself was partially buffered: read its header range
    // from the file to recover the MIME, then the cover data range.
    let offset = 4;
    for (;;) {
      if (offset + 4 > view.byteLength) return;
      const header = view.getUint8(offset);
      const isLast = (header & 0x80) !== 0;
      const blockType = header & 0x7f;
      const blockLength = (view.getUint8(offset + 1) << 16) | (view.getUint8(offset + 2) << 8) | view.getUint8(offset + 3);
      const bodyStart = offset + 4;
      if (blockType === 6) {
        if (bodyStart + 8 > view.byteLength) return;
        const mimeLength = view.getUint32(bodyStart + 4);
        if (bodyStart + 8 + mimeLength > view.byteLength) return;
        const mime = decodeUtf8(
          bytes.subarray(bodyStart + 8, bodyStart + 8 + mimeLength)
        );
        const slice = await file
          .slice(location.dataStart, location.dataStart + location.dataLength)
          .arrayBuffer();
        sink.setCover(normalizeImageMime(mime), new Uint8Array(slice));
        return;
      }
      if (isLast) return;
      offset = bodyStart + blockLength;
    }
  } catch {
    // cover stays unknown
  }
}
