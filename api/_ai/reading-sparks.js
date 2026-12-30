import { withCredits } from '../_lib/creditGuard.js';
import { findPastLink } from '../_lib/pastLink.js';
import { getSarvamConfig, handlePreflight, readJsonBody } from '../_lib/sarvamClient.js';

/** "You read something similar": at most one link from this page to something the reader has read, quoting their own words. */
async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = readJsonBody(req);
  const link = await findPastLink(getSarvamConfig(req), body.page || {}, body.past);
  return res.status(200).json({
    sparks: link
      ? [{ id: `spark-${link.bookId}`, relation: link.disagrees ? 'contradicts' : 'memory', sourceBookId: String(link.bookId), sourceBookTitle: String(link.title), snippet: String(link.text).slice(0, 220) }]
      : [],
  });
}

export default withCredits(handler, { needs: 'plus', otherwise: { sparks: [] } });
