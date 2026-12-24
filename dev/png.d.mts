/** A PNG with 8 bits per channel. `rgba`: 4 bytes per pixel, row after row. */
export function encodePng(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Buffer;
