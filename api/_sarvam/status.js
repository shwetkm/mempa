import { getSarvamConfig, handlePreflight } from '../_lib/sarvamClient.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  const cfg = getSarvamConfig(req);
  return res.status(200).json({
    configured: cfg.hasKey,
    mode: cfg.hasKey ? 'live' : 'preview',
    keySource: cfg.keySource,
    region: process.env.VERCEL_REGION || 'local',
    models: {
      vision: 'sarvam-vision',
      tts: cfg.ttsModel,
      pronunciation: 'bulbul-pronunciation-dictionary',
      stt: 'saaras:v4',
      translateColloquial: 'mayura:v1',
      translateFormal: 'sarvam-translate:v1',
      prism: 'sarvam-prism',
      llm: 'sarvam-105b',
      conversations: 'sarvam-105b-conversations',
    },
  });
}
