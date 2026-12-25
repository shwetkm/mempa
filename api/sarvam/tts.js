import { getSarvamConfig, handlePreflight, readJsonBody, sarvamFetchJson } from '../_lib/sarvamClient.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const text = String(body.text || '').trim().slice(0, 2400);
  const languageCode = String(body.languageCode || 'en-IN');
  const speaker = String(body.speaker || (languageCode === 'hi-IN' ? 'kavya_hi_conversational' : 'simran_en_customer'));
  const pace = Math.min(2.0, Math.max(0.5, Number(body.pace || 1.0)));
  const model = String(body.model || cfg.ttsModel || 'bulbul:v4-flash');
  const dictId = body.dictId ? String(body.dictId) : undefined;

  if (!text) {
    return res.status(400).json({ error: 'Missing text to synthesize.' });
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
      note: 'Preview mode uses local browser speech so you can test synchronized reading. Add SARVAM_API_KEY to stream Bulbul v4 Flash neural voices.',
    });
  }

  const primaryPayload = {
    text,
    language_code: languageCode,
    model,
    speaker,
    pace,
    speech_sample_rate: 22050,
    enable_preprocessing: true,
    ...(dictId ? { dict_id: dictId } : {}),
  };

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
      speaker: model === 'bulbul:v3' ? 'shubh' : speaker,
      pace,
      speech_sample_rate: 22050,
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
    mimeType: 'audio/wav',
  });
}
