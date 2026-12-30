import { getSarvamConfig, handlePreflight } from '../_lib/sarvamClient.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const cfg = getSarvamConfig(req);
  return res.status(200).json({
    configured: cfg.hasKey,
    mode: cfg.hasKey ? 'live' : 'preview',
    keySource: cfg.keySource,
    region: process.env.VERCEL_REGION || 'local',
  });
}
