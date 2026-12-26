/** MX06 command builder. Pure functions: no Bluetooth or React in this file. */

export const PAPER_WIDTH = 384; // dots per row
export const ROW_BYTES = PAPER_WIDTH / 8; // 48

/** 1 bit per dot, 1 = black, leftmost dot = highest bit. */
export type Bitmap = { height: number; data: Uint8Array };

export type Darkness = 'light' | 'normal' | 'dark';
const ENERGY: Record<Darkness, number> = { light: 0x4000, normal: 0x6000, dark: 0xa000 };

const FEED_ROWS = 128;

export function crc8(data: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let b = 0; b < 8; b++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

/** 51 78 [cmd] 00 [length lo] [length hi] [payload] [crc8] FF */
export function command(cmd: number, payload: ArrayLike<number>): number[] {
  const p = Array.from(payload);
  return [0x51, 0x78, cmd, 0x00, p.length & 0xff, p.length >> 8, ...p, crc8(p), 0xff];
}

/** The printer reads each byte with the leftmost dot in the LOWEST bit. */
export function reverseBits(b: number): number {
  b = ((b & 0xaa) >> 1) | ((b & 0x55) << 1);
  b = ((b & 0xcc) >> 2) | ((b & 0x33) << 2);
  return ((b & 0xf0) >> 4) | ((b & 0x0f) << 4);
}

const LATTICE_START = [0xaa, 0x55, 0x17, 0x38, 0x44, 0x5f, 0x5f, 0x5f, 0x44, 0x38, 0x2c];
const LATTICE_END = [0xaa, 0x55, 0x17, 0, 0, 0, 0, 0, 0, 0, 0x17];

/** Everything the printer needs for one print, as one byte stream. */
export function buildPrintJob(bitmap: Bitmap, darkness: Darkness = 'normal'): Uint8Array {
  if (bitmap.data.length !== bitmap.height * ROW_BYTES) {
    throw new Error('Bitmap size does not match its height');
  }
  const energy = ENERGY[darkness];
  const out: number[] = [];
  const add = (cmd: number, payload: ArrayLike<number>) => {
    for (const b of command(cmd, payload)) out.push(b);
  };

  add(0xa3, [0x00]); // wake / get state
  add(0xa3, [0x00]); // start printing
  add(0xa4, [0x32]); // quality
  add(0xbd, [0x20]); // speed (higher = slower)
  add(0xaf, [energy & 0xff, energy >> 8]); // heat
  add(0xbe, [0x01]); // apply heat
  add(0xa9, [0x00]); // update settings
  add(0xa6, LATTICE_START);

  for (let y = 0; y < bitmap.height; y++) {
    const row = bitmap.data.subarray(y * ROW_BYTES, (y + 1) * ROW_BYTES);
    add(0xa2, Array.from(row, reverseBits));
  }

  add(0xa6, LATTICE_END);
  add(0xbd, [0x08]);
  // The MX06 mishandles the feed command (A1), so feed by printing blank rows.
  const blank = new Uint8Array(ROW_BYTES);
  for (let i = 0; i < FEED_ROWS; i++) add(0xa2, blank);
  add(0xa3, [0x00]);

  return Uint8Array.from(out);
}

/** Printer says "my buffer is full" / "carry on" on AE02. */
export function parseFlow(data: ArrayLike<number>): 'pause' | 'resume' | null {
  if (data.length < 7 || data[0] !== 0x51 || data[1] !== 0x78 || data[2] !== 0xae) return null;
  return data[6] === 0x10 ? 'pause' : data[6] === 0x00 ? 'resume' : null;
}
