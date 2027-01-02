import type { AudioMetadata } from '../src/audio/metadata';

// Deterministic binary fixtures for the metadata parser — no external assets.

function utf8(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function utf16le(value: string): Uint8Array {
  const out = new Uint8Array(value.length * 2 + 2);
  out[0] = 0xff; // BOM: little-endian
  out[1] = 0xfe;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[3 + i * 2] = code >>> 8;
  }
  return out;
}

function u32be(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value);
  return out;
}

function u32le(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
}

function concat(parts: Array<Uint8Array>): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// ------------------------------------------------------------------ ID3v2 (MP3)

function id3Frame(id: string, payload: Uint8Array, version: number): Uint8Array {
  const header = new Uint8Array(10);
  for (let i = 0; i < 4; i += 1) header[i] = id.charCodeAt(i);
  if (version >= 4) {
    header[4] = (payload.length >>> 21) & 0x7f;
    header[5] = (payload.length >>> 14) & 0x7f;
    header[6] = (payload.length >>> 7) & 0x7f;
    header[7] = payload.length & 0x7f;
  } else {
    new DataView(header.buffer).setUint32(4, payload.length);
  }
  return concat([header, payload]);
}

function id3TextPayload(encoding: number, value: Uint8Array): Uint8Array {
  return concat([Uint8Array.of(encoding), value]);
}

function id3Header(tagSize: number, version: number): Uint8Array {
  const header = utf8('ID3');
  header[3] = version;
  header[4] = 0;
  header[5] = 0;
  header[6] = (tagSize >>> 21) & 0x7f;
  header[7] = (tagSize >>> 14) & 0x7f;
  header[8] = (tagSize >>> 7) & 0x7f;
  header[9] = tagSize & 0x7f;
  return header;
}

export function buildMp3WithId3(
  version: number,
  tags: { title: string; artist: string; album: string; bpm: number; cover?: Uint8Array }
): Uint8Array {
  const frames: Array<Uint8Array> = [];
  // v2.3 stores text as UTF-16 with BOM; v2.4 commonly uses UTF-8.
  const textEncoding = version >= 4 ? 3 : 1;
  const textValue = (value: string) => (version >= 4 ? utf8(value) : utf16le(value));

  frames.push(id3Frame('TIT2', id3TextPayload(textEncoding, textValue(tags.title)), version));
  frames.push(id3Frame('TPE1', id3TextPayload(textEncoding, textValue(tags.artist)), version));
  frames.push(id3Frame('TALB', id3TextPayload(textEncoding, textValue(tags.album)), version));
  frames.push(id3Frame('TBPM', id3TextPayload(0, utf8(String(tags.bpm))), version));
  if (tags.cover) {
    // enc(0=latin1), mime\0, picture type, desc\0, image data
    const apic = concat([
      Uint8Array.of(0),
      utf8('image/jpeg'),
      Uint8Array.of(0),
      Uint8Array.of(3), // front cover
      utf8('Cover'),
      Uint8Array.of(0),
      tags.cover,
    ]);
    frames.push(id3Frame('APIC', apic, version));
  }

  const framesBytes = concat(frames);
  return concat([id3Header(framesBytes.length, version), framesBytes]);
}

// ------------------------------------------------------------------ FLAC

export function buildFlac(
  tags: { title: string; artist: string; album: string; bpm: number },
  options: { durationSec?: number; cover?: Uint8Array } = {}
): Uint8Array {
  const sampleRate = 44100;
  const totalSamples = options.durationSec
    ? Math.round(options.durationSec * sampleRate)
    : 44100 * 30;

  // STREAMINFO: sample rate 20 bits, channels-1 3 bits, bps-1 5 bits,
  // total samples 36 bits (4 bits in byte 13's low nibble + 32 bits).
  const stream = new Uint8Array(34);
  new DataView(stream.buffer).setUint16(0, 4096); // min block
  new DataView(stream.buffer).setUint16(2, 4096); // max block
  new DataView(stream.buffer).setUint32(
    10,
    (sampleRate << 12) | (1 << 9) | (15 << 4)
  ); // stereo 16-bit
  new DataView(stream.buffer).setUint32(14, totalSamples);

  const block = (type: number, isLast: boolean, body: Uint8Array): Uint8Array =>
    concat([
      Uint8Array.of((isLast ? 0x80 : 0x00) | type),
      Uint8Array.of((body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff),
      body,
    ]);

  const vorbis = concat([
    u32le(4),
    utf8('ref1'),
    u32le(4),
    utf8(`TITLE=${tags.title}`),
    utf8(`ARTIST=${tags.artist}`),
    utf8(`ALBUM=${tags.album}`),
    utf8(`BPM=${tags.bpm}`),
  ]);

  const blocks: Array<Uint8Array> = [block(0, false, stream)];
  if (options.cover) {
    const desc = utf8('Front');
    const picBody = concat([
      u32be(3), // front cover
      u32be(10),
      utf8('image/jpeg'),
      u32be(desc.length),
      desc,
      u32be(256),
      u32be(256),
      u32be(24),
      u32be(0), // colors
      u32be(options.cover.length),
      options.cover,
    ]);
    blocks.push(block(6, false, picBody));
  }
  blocks.push(block(4, true, vorbis));

  return concat([utf8('fLaC'), ...blocks]);
}

// ------------------------------------------------------------------ M4A

export function buildM4a(
  tags: { title: string; artist: string; album: string; bpm: number; durationSec: number },
  cover?: Uint8Array
): Uint8Array {
  const timescale = 44100;
  const duration = Math.round(tags.durationSec * timescale);

  const atom = (type: string, ...payloadParts: Array<Uint8Array>): Uint8Array => {
    const payload = concat(payloadParts);
    const head = new Uint8Array(8);
    new DataView(head.buffer).setUint32(0, 8 + payload.length);
    for (let i = 0; i < 4; i += 1) head[4 + i] = type.charCodeAt(i);
    return concat([head, payload]);
  };

  const dataAtom = (typeIndicator: number, payload: Uint8Array): Uint8Array =>
    atom('data', Uint8Array.of(0, 0, 0, typeIndicator), Uint8Array.of(0, 0, 0, 0), payload);

  const ilstChildren: Array<Uint8Array> = [
    atom('\u00A9nam', dataAtom(1, utf8(tags.title))),
    atom('\u00A9ART', dataAtom(1, utf8(tags.artist))),
    atom('\u00A9alb', dataAtom(1, utf8(tags.album))),
    atom('tmpo', dataAtom(21, Uint8Array.of(0, tags.bpm))),
  ];
  if (cover) ilstChildren.push(atom('covr', dataAtom(13, cover)));

  const mvhd = concat([
    Uint8Array.of(0, 0, 0, 0), // version + flags
    u32be(0), // creation
    u32be(0), // modification
    u32be(timescale),
    u32be(duration),
    u32be(0x00010000), // rate
  ]);
  const moov = atom(
    'moov',
    atom('mvhd', mvhd),
    atom('udta', atom('meta', Uint8Array.of(0, 0, 0, 0), atom('ilst', ...ilstChildren)))
  );

  const ftyp = atom('ftyp', utf8('M4A '), u32be(512), utf8('isom'), utf8('iso2'));
  return concat([ftyp, moov]);
}

export function makeFile(
  bytes: Uint8Array,
  name = 'sample.bin',
  type = 'audio/mpeg'
): File {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], name, { type });
}

export type { AudioMetadata };
