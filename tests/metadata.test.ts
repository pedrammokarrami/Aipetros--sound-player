import { describe, expect, it } from 'vitest';
import { readAudioMetadata } from '../src/audio/metadata';
import {
  buildFlac,
  buildM4a,
  buildMp3WithId3,
  makeFile,
} from './metadataFixtures';

const jpegBytes = new Uint8Array(1024).map((_, i) => (i * 7) & 0xff);

describe('ID3v2 metadata (MP3)', () => {
  it('reads v2.3 UTF-16 tags and the embedded cover', async () => {
    const metadata = await readAudioMetadata(
      makeFile(
        buildMp3WithId3(3, {
          title: 'Night Drive',
          artist: 'Kora Vance',
          album: 'Nocturne Architecture',
          bpm: 122,
          cover: jpegBytes,
        })
      )
    );
    expect(metadata.format).toBe('mp3');
    expect(metadata.title).toBe('Night Drive');
    expect(metadata.artist).toBe('Kora Vance');
    expect(metadata.album).toBe('Nocturne Architecture');
    expect(metadata.bpm).toBe(122);
    expect(metadata.coverMime).toBe('image/jpeg');
    expect(metadata.coverBlob?.size).toBe(jpegBytes.length);
  });

  it('reads v2.4 UTF-8 tags without a cover', async () => {
    const metadata = await readAudioMetadata(
      makeFile(
        buildMp3WithId3(4, {
          title: 'Submerged Light',
          artist: 'Soren Lindqvist',
          album: 'Bathymetry',
          bpm: 96,
        })
      )
    );
    expect(metadata.format).toBe('mp3');
    expect(metadata.title).toBe('Submerged Light');
    expect(metadata.artist).toBe('Soren Lindqvist');
    expect(metadata.bpm).toBe(96);
    expect(metadata.coverBlob).toBeNull();
  });

  it('treats a truncated ID3 tag as unknown instead of crashing', async () => {
    const good = buildMp3WithId3(3, {
      title: 'X',
      artist: 'Y',
      album: 'Z',
      bpm: 90,
    });
    const corrupted = good.slice(0, 14); // header claims a tag that is missing
    const metadata = await readAudioMetadata(makeFile(corrupted));
    expect(metadata.format).toBe('mp3');
    expect(metadata.title).toBeNull();
    expect(metadata.artist).toBeNull();
    expect(metadata.bpm).toBeNull();
  });
});

describe('FLAC metadata blocks', () => {
  it('reads STREAMINFO duration, VORBIS comments and the PICTURE block', async () => {
    const metadata = await readAudioMetadata(
      makeFile(
        buildFlac(
          { title: 'Velvet Meridian', artist: 'Kora Vance', album: 'Nocturne Architecture', bpm: 118 },
          { durationSec: 30, cover: jpegBytes }
        ),
        'sample.flac',
        'audio/flac'
      )
    );
    expect(metadata.format).toBe('flac');
    expect(metadata.title).toBe('Velvet Meridian');
    expect(metadata.artist).toBe('Kora Vance');
    expect(metadata.album).toBe('Nocturne Architecture');
    expect(metadata.bpm).toBe(118);
    expect(metadata.durationSec).toBeCloseTo(30, 1);
    expect(metadata.coverBlob?.size).toBe(jpegBytes.length);
  });

  it('reads FLAC without a cover', async () => {
    const metadata = await readAudioMetadata(
      makeFile(
        buildFlac({ title: 'Glass Horizon', artist: 'Aether & Tide', album: 'Solstice', bpm: 110 }),
        'sample.flac',
        'audio/flac'
      )
    );
    expect(metadata.durationSec).toBeCloseTo(30, 1);
    expect(metadata.coverBlob).toBeNull();
  });
});

describe('M4A / MPEG-4 atoms', () => {
  it('reads ilst tags, mvhd duration and the cover atom', async () => {
    const metadata = await readAudioMetadata(
      makeFile(
        buildM4a(
          { title: 'Prism Drift', artist: 'Neon Atlas', album: 'Chromatic', bpm: 124, durationSec: 200.5 },
          jpegBytes
        ),
        'sample.m4a',
        'audio/mp4'
      )
    );
    expect(metadata.format).toBe('m4a');
    expect(metadata.title).toBe('Prism Drift');
    expect(metadata.artist).toBe('Neon Atlas');
    expect(metadata.album).toBe('Chromatic');
    expect(metadata.bpm).toBe(124);
    expect(metadata.durationSec).toBeCloseTo(200.5, 1);
    expect(metadata.coverBlob?.size).toBe(jpegBytes.length);
  });
});

describe('hostile inputs', () => {
  it('returns nulls for random garbage without throwing', async () => {
    const garbage = new Uint8Array(4096).map((_, i) => (i * 31 + 17) & 0xff);
    const metadata = await readAudioMetadata(makeFile(garbage));
    expect(metadata.format).toBe('unknown');
    expect(metadata.title).toBeNull();
    expect(metadata.artist).toBeNull();
    expect(metadata.durationSec).toBeNull();
    expect(metadata.coverBlob).toBeNull();
  });

  it('handles a large embedded cover inside the limit', async () => {
    const bigCover = new Uint8Array(3 * 1024 * 1024).fill(0x42);
    const metadata = await readAudioMetadata(
      makeFile(
        buildMp3WithId3(3, {
          title: 'Big Art',
          artist: 'A',
          album: 'B',
          bpm: 100,
          cover: bigCover,
        })
      )
    );
    expect(metadata.coverBlob?.size).toBe(bigCover.length);
  });
});
