/**
 * "Read" sounds like "reed" in "shall we read?" and like "red" in "you read for 6 minutes today".
 * The voice guesses, and guesses differently each time, so the sound is spelled out for it.
 * When the sentence does not settle it, the word is left alone.
 */
const WHO = "(?:i|you|we|they|he|she|it|me|us|them|him|her|people|everyone|someone|anyone)";
const HOW = '(?:not|just|also|only|even|first|then|now|still|never|always|ever|already|really|usually|often|both|all|together|recently|quickly|slowly|finally|actually)';
const endsWith = (words) => new RegExp(`(?:^|[^a-z'])(?:${words})(?:\\s+${WHO})?(?:\\s+${HOW})*\\s*$`, 'i');

const ASKS = "to|will|shall|can|could|should|would|must|may|might|cannot|do|does|did|let's|let us|let|lets|please|help|helps|make|makes|go|come|gonna|[a-z]+n't|(?:i|you|we|they|he|she|it)'ll";
const BEFORE_VERB = endsWith(ASKS);
const AFTER_HAVE = endsWith("have|has|had|having|haven't|hasn't|hadn't|(?:i|you|we|they)'ve|is|are|was|were|isn't|aren't|wasn't|weren't|been|being|be|get|gets|got");
const WHILE = new RegExp(`\\b(?:as|while|when|whenever|before|after|if|until|once|where|how)\\s+${WHO}(?:\\s+${HOW})*\\s*$`, 'i');
const AND_THEN = /\b(?:will|shall|can|should|let's|let us|please|want to|like to|time to)\b.*\b(?:and|or|then)\s*$/i;
const NOUN = /\b(?:a|an|the|your|my|our|next|good|great|quick|long|short|light|easy|another|best|current|daily|lovely|interesting|fun)\s+$/i;
const STARTS = new RegExp(`(?:^|[,(]\\s*)(?:(?:and|but|so|or|okay|ok|yes|great|now|then|next|instead|${HOW})\\s+)*$`, 'i');
const HE_DID = new RegExp(`\\b(?:he|she)(?:\\s+${HOW})*\\s*$`, 'i');
const HABIT = /\b(?:every|each|daily|usually|always|often)\b/i;
const PAST = /\b(?:yesterday|last (?:time|night|week|month|year|evening)|earlier|ago|so far|this morning)\b/i;
const HOW_MUCH = /^\s*(?:(?:for|about|only|just|nearly|almost|over)\s+)*(?:\d+|a few|some|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:more\s+)?(?:minutes?|mins?|hours?|pages?|chapters?|parts?|books?|days?|times?)\b/i;
const SUBJECT = new RegExp(`\\b${WHO}(?:\\s+${HOW})*\\s*$`, 'i');

function soundOf(before, after) {
  // "Can you read करो": borrowed into another language, it is always the plain verb.
  if (/^\s*(?:[\u0900-\u0D7F]|kar(?:o|na|ne|te|ke|enge|iye)?\b)/i.test(after)) return 'reed';
  if (/^-(?!aloud)/i.test(after)) return null;
  if (/-$/.test(before)) return /(?:well|widely|best|most)-$/i.test(before) ? 'red' : 'reed';
  if (AFTER_HAVE.test(before)) return 'red';
  if (BEFORE_VERB.test(before) || AND_THEN.test(before) || NOUN.test(before)) return 'reed';
  if (/^\s+by\s+[a-z]/i.test(after)) return 'red';
  if (STARTS.test(before)) return 'reed';
  if (PAST.test(before) || PAST.test(after) || HE_DID.test(before)) return 'red';
  if (HABIT.test(before) || HABIT.test(after) || WHILE.test(before)) return 'reed';
  if (/\byou\s+$/i.test(before) && /^,\s*(?:and\s+)?I\b/.test(after)) return 'reed';
  if (SUBJECT.test(before) && HOW_MUCH.test(after)) return 'red';
  return null;
}

export function sayRead(text) {
  return String(text || '').replace(/(?<![\p{L}\p{N}_])read(?![\p{L}\p{N}_])/giu, (word, at, all) => {
    const before = all.slice(0, at).replace(/’/g, "'").split(/[.!?।:;\n"“”‘—–]/).pop();
    const after = all.slice(at + word.length).replace(/’/g, "'").split(/[.!?।:;\n"“”—–]/)[0];
    const sound = soundOf(before, after);
    if (!sound) return word;
    return word[0] === 'R' ? sound[0].toUpperCase() + sound.slice(1) : sound;
  });
}
