/** Numbers of the picked pictures of an item. */
import type { Variant } from '../shared/types.ts';

/**
 * Every picked picture has a number of its own, and no other picture has one. A number that is there twice, e.g. after the
 * picks of two people were joined, stays with the first picture; a picked one without a number gets the lowest that is free.
 */
export function settleSlots(variants: Variant[]): Variant[] {
  const taken = new Map<number, Variant>();
  for (const variant of variants) if (variant.state === 'picked' && variant.slot !== null && !taken.has(variant.slot)) taken.set(variant.slot, variant);
  let free = 1;
  return variants.map((variant) => {
    const picked = variant.state === 'picked';
    if (picked ? variant.slot !== null && taken.get(variant.slot) === variant : variant.slot === null) return variant;
    while (taken.has(free)) free++;
    return { ...variant, slot: picked ? free++ : null };
  });
}
