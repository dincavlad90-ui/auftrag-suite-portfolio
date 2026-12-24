/*
 * Înlocuitor pentru `difflib.get_close_matches` din Python (algoritmul
 * Ratcliff/Obershelp, ca SequenceMatcher.ratio()), ca potrivirea produselor
 * să se comporte la fel ca în proiectul Python.
 */

/** Cel mai lung bloc comun din a[alo:ahi] și b[blo:bhi] (cel mai devreme, ca în difflib). */
function longestMatch(a: string, b: string, alo: number, ahi: number, blo: number, bhi: number) {
  let bestI = alo;
  let bestJ = blo;
  let bestSize = 0;
  let prev = new Map<number, number>();
  for (let i = alo; i < ahi; i++) {
    const next = new Map<number, number>();
    for (let j = blo; j < bhi; j++) {
      if (a[i] !== b[j]) continue;
      const k = (prev.get(j - 1) ?? 0) + 1;
      next.set(j, k);
      if (k > bestSize) {
        bestI = i - k + 1;
        bestJ = j - k + 1;
        bestSize = k;
      }
    }
    prev = next;
  }
  return { i: bestI, j: bestJ, size: bestSize };
}

function matchingChars(a: string, b: string): number {
  let total = 0;
  const queue: [number, number, number, number][] = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const m = longestMatch(a, b, alo, ahi, blo, bhi);
    if (!m.size) continue;
    total += m.size;
    if (alo < m.i && blo < m.j) queue.push([alo, m.i, blo, m.j]);
    if (m.i + m.size < ahi && m.j + m.size < bhi)
      queue.push([m.i + m.size, ahi, m.j + m.size, bhi]);
  }
  return total;
}

/** Ca SequenceMatcher(None, a, b).ratio(). */
export function similarity(a: string, b: string): number {
  const len = a.length + b.length;
  return len ? (2 * matchingChars(a, b)) / len : 1;
}

/** Ca difflib.get_close_matches(word, options, n, cutoff). */
export function closeMatches(word: string, options: string[], n = 1, cutoff = 0.75): string[] {
  return options
    .map((x) => ({ x, score: similarity(x, word) }))
    .filter((r) => r.score >= cutoff)
    .sort((p, q) => q.score - p.score || (p.x < q.x ? 1 : p.x > q.x ? -1 : 0))
    .slice(0, n)
    .map((r) => r.x);
}
