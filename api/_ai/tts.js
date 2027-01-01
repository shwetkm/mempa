import { currentPlan, withCredits } from '../_lib/creditGuard.js';
import { SOUND, SOUND_TYPE, speechPayload } from '../_lib/speech.js';
import { getSarvamConfig, handlePreflight, readJsonBody, sarvamFetchJson } from '../_lib/sarvamClient.js';

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const rawText = String(body.text || '').trim().slice(0, 2400);
  const languageCode = String(body.languageCode || 'en-IN');
  const pace = Math.min(2.0, Math.max(0.5, Number(body.pace || 1.0)));
  const model = String(body.model || cfg.ttsModel || 'bulbul:v4-flash');
  const dictId = body.dictId ? String(body.dictId) : undefined;

  const primaryPayload = speechPayload({ text: rawText, languageCode, voiceLanguage: body.voiceLanguage, speaker: body.speaker, model, pace, dictId, talk: body.talk === true });
  const { text, speaker } = primaryPayload;

  if (!text) {
    return res.status(400).json({ error: 'Missing text to synthesize.' });
  }

  // Reading whole pages aloud is by far the most expensive thing here, so only Pro gets the natural voice for it.
  const plan = currentPlan();
  if (plan && plan !== 'pro' && body.talk !== true) {
    return res.status(200).json({ mode: 'preview', model: 'device', endpoint: '/text-to-speech', latencyMs: 0, speaker: 'device', languageCode, audioBase64: null, fallbackBrowserSpeech: true });
  }

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model,
      endpoint: '/text-to-speech',
      latencyMs: 145,
      speaker,
      languageCode,
      dictId: dictId || null,
      audioBase64: null,
      fallbackBrowserSpeech: true,
      note: 'AI is not set up on this server, so this is a sample.',
    });
  }

  let resp = await sarvamFetchJson(
    `${cfg.baseUrl}/text-to-speech`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(primaryPayload),
    },
    cfg.apiKey,
    25_000,
  );

  // Resilient fallback if REST endpoint expects legacy `inputs` + `target_language_code`
  if (!resp.ok && (resp.status === 400 || resp.status === 422)) {
    const compatPayload = {
      inputs: [text],
      target_language_code: languageCode,
      model,
      speaker,
      pace,
      ...SOUND,
      enable_preprocessing: true,
      ...(dictId ? { dict_id: dictId } : {}),
    };
    resp = await sarvamFetchJson(
      `${cfg.baseUrl}/text-to-speech`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(compatPayload),
      },
      cfg.apiKey,
      25_000,
    );
  }

  if (!resp.ok) {
    return res.status(resp.status || 502).json({
      error: resp.data?.message || resp.data?.detail || 'Bulbul TTS request failed.',
      upstream: resp.data,
    });
  }

  const audioBase64 = Array.isArray(resp.data?.audios)
    ? resp.data.audios[0]
    : resp.data?.audio || null;

  return res.status(200).json({
    mode: 'live',
    model,
    endpoint: '/text-to-speech',
    latencyMs: resp.latencyMs,
    speaker,
    languageCode,
    dictId: dictId || null,
    audioBase64,
    mimeType: SOUND_TYPE,
  });
}

export default withCredits(handler, { worksWithoutAi: true });
