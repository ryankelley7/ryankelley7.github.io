interface Pixel {
  x: number;
  y: number;
}

export interface MarkerGroup<T> extends Pixel {
  items: T[];
}

/** Leave room for NYC's 18px dot beside a 44px button, even at the widest view. */
function centre<T extends Pixel>(items: T[], nyc: Pixel): MarkerGroup<T> {
  let x = items.reduce((sum, place) => sum + place.x, 0) / items.length;
  let y = items.reduce((sum, place) => sum + place.y, 0) / items.length;
  const dx = x - nyc.x;
  const dy = y - nyc.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 33) {
    if (Math.abs(dx) > Math.abs(dy)) x = nyc.x + (dx < 0 ? -33 : 33);
    else y = nyc.y + (dy < 0 ? -33 : 33);
  }
  return { x, y, items };
}

/** Group sites in projected pixels, so zoom can separate courses but panning cannot.
 * With 50 courses we can check all pairs and merge the closest collision each time.
 * Recheck the new centre too. A single pass could leave one button covering another. */
export function markerGroups<T extends Pixel & { site: string }>(items: T[], nyc: Pixel): MarkerGroup<T>[] {
  const sites = new Map<string, T[]>();
  for (const item of items) {
    const layouts = sites.get(item.site) ?? [];
    layouts.push(item);
    sites.set(item.site, layouts);
  }
  const groups = Array.from(sites.values(), (layouts) => centre(layouts, nyc));
  for (;;) {
    let closest = Infinity;
    let pair: [number, number] | undefined;
    for (const [i, a] of groups.entries()) {
      for (let j = i + 1; j < groups.length; j++) {
        const b = groups[j]!;
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        const distance = dx * dx + dy * dy;
        if (dx < 46 && dy < 46 && distance < closest) {
          closest = distance;
          pair = [i, j];
        }
      }
    }
    if (!pair) return groups;
    const [i, j] = pair;
    const merged = [...groups[i]!.items, ...groups[j]!.items];
    merged.sort((a, b) => items.indexOf(a) - items.indexOf(b));
    groups[i] = centre(merged, nyc);
    groups.splice(j, 1);
  }
}
