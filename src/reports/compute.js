// Pure helpers used by the printable reports (no React here, so they are easy to test).

/** Numeric points; anything non-numeric (e.g. "0", "IM", "up", "ik") counts as 0. */
export const pts = (a) => {
  const n = parseInt(String(a?.points ?? '').trim(), 10);
  return Number.isFinite(n) ? n : 0;
};

export const isMale = (a) => a.sex === '1,0';

/** The judge(s) responsible for an animal, via breed + catalogue range. */
export function judgesFor(animal, assignments, judgeById) {
  return assignments
    .filter((j) => j.breed_id === animal.breed_id && (animal.catalog_no ?? 0) >= (j.from_no ?? 0) && (animal.catalog_no ?? 0) <= (j.to_no ?? 999999))
    .map((j) => judgeById[j.judge_id])
    .filter(Boolean);
}

const keyOf = (a) => `${a.exhibitor_id}|${a.breed_id}|${a.color_id ?? ''}|${a.variant_id ?? ''}`;

function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return m;
}

const byPointsDesc = (a, b) => pts(b) - pts(a) || (a.catalog_no ?? 0) - (b.catalog_no ?? 0);

/**
 * Best pair: per exhibitor + breed + colour + variant, the best male + best female.
 * Returns pairs grouped per breed, highest total first (like the old "BestePar" report).
 */
export function bestPairs(animals) {
  const pairs = [];
  for (const list of groupBy(animals.filter((a) => pts(a) > 0), keyOf).values()) {
    const m = list.filter(isMale).sort(byPointsDesc)[0];
    const f = list.filter((a) => !isMale(a)).sort(byPointsDesc)[0];
    if (m && f) pairs.push({ male: m, female: f, total: pts(m) + pts(f), breed_id: m.breed_id, breed_name: m.breed_name, exhibitor_id: m.exhibitor_id });
  }
  pairs.sort((a, b) => (a.breed_name || '').localeCompare(b.breed_name || '', 'da') || b.total - a.total
    || Math.max(pts(b.male), pts(b.female)) - Math.max(pts(a.male), pts(a.female)));
  return pairs;
}

/**
 * Best collection (trio): per exhibitor + breed + colour + variant, the best 3 animals as
 * (1,2) = 1 male + 2 females or (2,1) = 2 males + 1 female - whichever scores higher.
 */
export function bestCollections(animals) {
  const out = [];
  for (const list of groupBy(animals.filter((a) => pts(a) > 0), keyOf).values()) {
    const m = list.filter(isMale).sort(byPointsDesc);
    const f = list.filter((a) => !isMale(a)).sort(byPointsDesc);
    const options = [];
    if (m.length >= 1 && f.length >= 2) options.push({ type: '(1,2)', animals: [m[0], f[0], f[1]] });
    if (m.length >= 2 && f.length >= 1) options.push({ type: '(2,1)', animals: [m[0], m[1], f[0]] });
    for (const o of options) o.total = o.animals.reduce((s, a) => s + pts(a), 0);
    options.sort((a, b) => b.total - a.total);
    if (options[0]) {
      const best = options[0];
      out.push({ ...best, breed_name: best.animals[0].breed_name, first: best.animals[0] });
    }
  }
  return out.sort((a, b) => b.total - a.total || (a.breed_name || '').localeCompare(b.breed_name || '', 'da'));
}

/** Sort helper used by catalogue-like lists. */
export const byCatalog = (a, b) => (a.catalog_no ?? 1e9) - (b.catalog_no ?? 1e9) || a.id - b.id;

export function groupConsecutive(list, keyFn) {
  const out = [];
  for (const x of list) {
    const k = keyFn(x);
    if (!out.length || out[out.length - 1].key !== k) out.push({ key: k, items: [] });
    out[out.length - 1].items.push(x);
  }
  return out;
}
