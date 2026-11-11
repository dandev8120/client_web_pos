/** Shared emphasis for the moving signal and completed workflow connections. */
export function workflowStrokeWidth(traveling: boolean, lit: boolean): number {
  if (traveling) return 4;
  return lit ? 2.5 : 2;
}
