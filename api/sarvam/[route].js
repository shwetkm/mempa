import agent from '../_sarvam/agent.js';
import callIntent from '../_sarvam/call-intent.js';
import distillTheme from '../_sarvam/distill-theme.js';
import insights from '../_sarvam/insights.js';
import matchGoals from '../_sarvam/match-goals.js';
import memoryFeed from '../_sarvam/memory-feed.js';
import memorySearch from '../_sarvam/memory-search.js';
import personalizeMemory from '../_sarvam/personalize-memory.js';
import podcast from '../_sarvam/podcast.js';
import prism from '../_sarvam/prism.js';
import pronunciation from '../_sarvam/pronunciation.js';
import readingSparks from '../_sarvam/reading-sparks.js';
import recall from '../_sarvam/recall.js';
import status from '../_sarvam/status.js';
import stt from '../_sarvam/stt.js';
import synthesize from '../_sarvam/synthesize.js';
import translate from '../_sarvam/translate.js';
import tts from '../_sarvam/tts.js';
import vision from '../_sarvam/vision.js';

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
