/**
 * "That is 7 minutes" sounds like an announcement. "That's 7 minutes" sounds like a friend.
 * Used only for what Mempa says itself. Books are read word for word, and so is anything in quotes.
 */
const NEXT = "(?=\\s+[a-z0-9])";
const ASKED = /\b(?:what|where|when|how|who|which|why|whatever|wherever|whoever|than|as)\b[^,.!?;:]*$/i;

/** Not after "where", "how" or "than": nobody says "where you're" and stops there, and "how good it's" is wrong. */
const PAIRS = [
  [new RegExp(`\\b(I) am${NEXT}`, 'g'), "$1'm"],
  [new RegExp(`\\b([Yy]ou|[Ww]e|[Tt]hey) are${NEXT}`, 'g'), "$1're"],
  [new RegExp(`\\b([Ii]t|[Tt]hat|[Tt]here|[Hh]e|[Ss]he) is${NEXT}`, 'g'), "$1's"],
  [new RegExp(`\\b(I|[Yy]ou|[Ww]e|[Tt]hey|[Ii]t) will${NEXT}`, 'g'), "$1'll"],
  [/\b(I|[Yy]ou|[Ww]e|[Tt]hey) have(?=\s+(?:just |already |now |not )?(?:[a-z]+ed|kept|read|got|made|put|found|done|been|begun)\b)/g, "$1've"],
];
const ALWAYS = [
  [/\b([Ww]hat) is(?=\s+(?:one|the|your|a|an|on|in|next)\b)/g, "$1's"],
  [/\b([Ll])et us\b/g, "$1et's"],
  [/\b([Cc])an(?:not| not)\b/g, "$1an't"],
  [/\b([Dd]o|[Dd]oes|[Dd]id|[Ii]s|[Aa]re|[Ww]as|[Ww]ere|[Cc]ould|[Ww]ould|[Ss]hould|[Hh]as|[Hh]ave|[Hh]ad) not\b/g, "$1n't"],
];

const relaxPart = (part) => {
  let out = part;
  for (const [re, to] of PAIRS) {
    out = out.replace(re, (all, who, at, whole) => (ASKED.test(whole.slice(0, at)) ? all : to.replace('$1', who)));
  }
  for (const [re, to] of ALWAYS) out = out.replace(re, to);
  return out;
};

export const relaxed = (text) =>
  String(text || '')
    .split(/("[^"]*"|“[^”]*”)/)
    .map((part, i) => (i % 2 ? part : relaxPart(part)))
    .join('');
