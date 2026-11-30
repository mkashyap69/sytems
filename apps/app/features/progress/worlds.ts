/** Real level counts per world from the content index, so "world complete" badges follow the content. */
export function worldSizesOf(levels: Record<string, { world: string }>): Record<string, number> {
  const sizes: Record<string, number> = {};
  for (const l of Object.values(levels)) sizes[l.world] = (sizes[l.world] ?? 0) + 1;
  return sizes;
}
