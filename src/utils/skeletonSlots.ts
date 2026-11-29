/** Placeholder identities describe fixed layout slots, independently of loaded records. */
export function skeletonSlots(count: number): string[] {
  return Array.from({ length: count }, (_, position) => `skeleton-slot-${position + 1}`);
}
