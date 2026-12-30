import { withCredits } from '../_lib/creditGuard.js';
import { getSarvamConfig, handlePreflight, readJsonBody, sarvamFetchJson } from '../_lib/sarvamClient.js';

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const {
    audioBase64 = '',
    mimeType = 'audio/wav',
    filename = 'recall.wav',
    languageCode = 'auto',
    mode = 'codemix',
    keyterms = [],
    bookTitle = '',
  } = body;

  const cleanKeyterms = Array.isArray(keyterms)
    ? keyterms
        .map((t) => String(t || '').trim().slice(0, 64))
        .filter(Boolean)
        .slice(0, 50)
    : [];

  if (!cfg.hasKey) {
    const previewTranscript = bookTitle.toLowerCase().includes('chanakya')
      ? 'Basically Chanakya bolte hain ki knowledge hi true wealth hai — jab hum unfamiliar jagah jaate hain tab bhi viveka aur discipline saath rehta hai, aur roz thoda seekhna long-term mein compound hota hai.'
      : bookTitle.toLowerCase().includes('antifragile')
        ? 'Taleb ka main idea hai ki fragile cheezein shocks se toot jaati hain, par antifragile systems volatility se aur strong bante hain — isliye barbell strategy mein safe base aur small high-upside bets rakhte hain.'
        : 'Kahneman explains ki hamara brain do systems mein kaam karta hai — System 1 fast, intuitive aur automatic hai, aur System 2 slow aur deliberate hai. Mostly hum System 1 pe rely kar lete hain jisse cognitive biases aate hain.';

    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model: 'saaras:v4',
      endpoint: '/speech-to-text',
      latencyMs: 210,
      transcript: previewTranscript,
      detectedLanguage: 'hi-IN',
      sttMode: mode,
      keytermsCount: cleanKeyterms.length,
      note: 'Preview Hinglish transcript shown while SARVAM_API_KEY is unset. Add your Sarvam API key for live Saaras v4 transcription across 22 Indian languages + English.',
    });
  }

  if (!audioBase64) {
    return res.status(400).json({ error: 'Missing audioBase64 payload.' });
  }

  try {
    const cleanB64 = String(audioBase64).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), filename);
    form.append('model', 'saaras:v4');
    form.append('mode', mode);
    if (languageCode && languageCode !== 'auto') {
      form.append('language_code', languageCode);
    }
    if (cleanKeyterms.length > 0) {
      form.append('keyterms', JSON.stringify(cleanKeyterms));
    }

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/speech-to-text`,
      { method: 'POST', body: form },
      cfg.apiKey,
      25_000,
    );

    if (!resp.ok) {
      return res.status(resp.status || 502).json({
        error: resp.data?.message || resp.data?.detail || 'Saaras v4 transcription failed.',
        upstream: resp.data,
      });
    }

    return res.status(200).json({
      mode: 'live',
      model: 'saaras:v4',
      endpoint: '/speech-to-text',
      latencyMs: resp.latencyMs,
      transcript: resp.data?.transcript || '',
      detectedLanguage: resp.data?.language_code || languageCode,
      sttMode: mode,
      keytermsCount: cleanKeyterms.length,
      requestId: resp.data?.request_id || null,
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Saaras v4 error',
    });
  }
}

export default withCredits(handler);
