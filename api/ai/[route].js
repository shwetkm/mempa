import agent from '../_ai/agent.js';
import callIntent from '../_ai/call-intent.js';
import distillTheme from '../_ai/distill-theme.js';
import insights from '../_ai/insights.js';
import matchGoals from '../_ai/match-goals.js';
import memoryFeed from '../_ai/memory-feed.js';
import memorySearch from '../_ai/memory-search.js';
import personalizeMemory from '../_ai/personalize-memory.js';
import phonemes from '../_ai/phonemes.js';
import podcast from '../_ai/podcast.js';
import prism from '../_ai/prism.js';
import pronunciation from '../_ai/pronunciation.js';
import readingSparks from '../_ai/reading-sparks.js';
import recall from '../_ai/recall.js';
import status from '../_ai/status.js';
import stt from '../_ai/stt.js';
import synthesize from '../_ai/synthesize.js';
import translate from '../_ai/translate.js';
import tts from '../_ai/tts.js';
import vision from '../_ai/vision.js';

/** One function for the whole group: Vercel's Hobby plan allows 12 per deployment. */
const ROUTES = new Map([
  ['agent', agent],
  ['call-intent', callIntent],
  ['distill-theme', distillTheme],
  ['insights', insights],
  ['match-goals', matchGoals],
  ['memory-feed', memoryFeed],
  ['memory-search', memorySearch],
  ['personalize-memory', personalizeMemory],
  ['phonemes', phonemes],
  ['podcast', podcast],
  ['prism', prism],
  ['pronunciation', pronunciation],
  ['reading-sparks', readingSparks],
  ['recall', recall],
  ['status', status],
  ['stt', stt],
  ['synthesize', synthesize],
  ['translate', translate],
  ['tts', tts],
  ['vision', vision],
]);

export default async function handler(req, res) {
  const raw = Array.isArray(req.query?.route) ? req.query.route[0] : req.query?.route;
  const run = ROUTES.get(String(raw || '').trim().toLowerCase());
  if (!run) return res.status(404).json({ error: 'Unknown API route.' });
  return run(req, res);
}
