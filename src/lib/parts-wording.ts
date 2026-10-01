// Shared wording for parts in customer and owner messages.
// "a drain pump", "a drain pump and a door seal", "a, b and c".

function withArticle(name: string) {
  const n = name.trim().toLowerCase();
  if (/^(a|an|the|some)\s/.test(n)) return n;
  return /^[aeiou]/.test(n) ? `an ${n}` : `a ${n}`;
}

export function partsPhrase(names: string[], fallback = "my diagnostic kit") {
  const list = names.map((n) => n?.trim()).filter((n): n is string => !!n).map(withArticle);
  if (list.length === 0) return fallback;
  if (list.length === 1) return list[0]!;
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** "15:00" -> "3pm", "15:30" -> "3:30pm" */
export function cutoffLabel(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}${suffix}` : `${h12}${suffix}`;
}

export function northLine(cutoff: string, finish: string) {
  return `North of the M60 after ${cutoffLabel(cutoff)}, so this job finishes by ${finish}`;
}
