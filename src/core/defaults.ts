/** Starting values and limits that reading a file, editing and pasting a table share. */
import type { ExportPreset } from '../shared/types.ts';

export const DEFAULT_VARIANTS = 2;
export const DEFAULT_TEMPLATE = '<tên>, <mô tả>';
export const DEFAULT_EXPORT: ExportPreset = { pattern: '{ma}-{so}', useSize: true, square: false, margin: 4, overview: true };

/** Smallest and largest value of the numbers a person can set. */
export const LIMITS = { variants: [1, 8], margin: [0, 40], wanted: [1, 20], size: [8, 4096], start: [1, 9999] } as const;
/** Letters that a library keeps of one picture. */
export const LETTERS = { name: 120, words: 200 } as const;

/** The nearest whole number inside the limits. */
export const within = (value: number, [least, most]: readonly [number, number]): number => Math.min(most, Math.max(least, Math.round(value)));
