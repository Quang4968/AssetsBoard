/** What only Electron can do so that Claude on this machine writes, see WritersOptions in src/server/writers.ts. */
import { nativeImage, powerMonitor } from 'electron';

/** A JPEG lets nothing through: what a picture leaves open would turn black, and a dark thing on it could not be seen. */
const GROUND = 232;
/** Of a hundred. */
const QUALITY = 78;

export function shrink(png, side) {
  const whole = nativeImage.createFromBuffer(png);
  if (whole.isEmpty()) throw new Error('This is no picture.');
  const { width, height } = whole.getSize();
  const scale = Math.min(1, side / Math.max(width, height));
  const small = whole.resize({ width: Math.ceil(width * scale), height: Math.ceil(height * scale), quality: 'best' });
  const pixels = small.toBitmap();
  // The fourth byte says how much each covers, and the three of its colour are dimmed by that already.
  for (let i = 0; i < pixels.length; i += 4) {
    const ground = GROUND * (1 - pixels[i + 3] / 255);
    for (const k of [0, 1, 2]) pixels[i + k] = Math.min(255, pixels[i + k] + ground);
    pixels[i + 3] = 255;
  }
  return nativeImage.createFromBitmap(pixels, small.getSize()).toJPEG(QUALITY);
}

export const idle = () => powerMonitor.getSystemIdleTime();

const never = async () => { throw new Error('No app is started here.'); };
/** For a test: whatever app the machine has, it is left alone. */
export const nobody = { isThere: async () => false, isInFront: async () => false, show: never, install: never };
