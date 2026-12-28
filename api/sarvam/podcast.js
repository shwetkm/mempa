import { withCredits } from '../_lib/creditGuard.js';
import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

const HOST_SPEAKERS = {
  'en-IN': {
    Aanya: 'simran_en_customer',
    Kabir: 'shubh_enhi_ads',
  },
  'hi-IN': {
    Aanya: 'kavya_hi_conversational',
    Kabir: 'shubh_enhi_ads',
  },
};

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const {
    bookTitle = 'Your Book',
    chapterTitle = '',
    excerpt = '',
    highlights = [],
    languageCode = 'en-IN',
    dictId = null,
  } = body;

  const started = Date.now();
  const speakerMap = HOST_SPEAKERS[languageCode] || HOST_SPEAKERS['en-IN'];

  const fallbackTurns =
    languageCode === 'hi-IN'
      ? [
          {
            host: 'Aanya',
            speaker: speakerMap.Aanya,
            text: `Welcome back! Aaj hum recap kar rahe hain ${bookTitle} ka sabse sharp idea, aapke khud ke highlights ke saath.`,
          },
          {
            host: 'Kabir',
            speaker: speakerMap.Kabir,
            text: `Sabse interesting baat yeh hai ki reader ne exact tension pakda — fast intuition helpful hai, par high-stakes moments mein slow check-in zaroori hai.`,
          },
          {
            host: 'Aanya',
            speaker: speakerMap.Aanya,
            text: `Bilkul! Aur yaad rakhne ka best tarika hai ki aaj sham kisi ek real decision par is mental model ko apply karke dekho.`,
          },
        ]
      : [
          {
            host: 'Aanya',
            speaker: speakerMap.Aanya,
            text: `Welcome to your 60-second Mempa Book Club recap of ${bookTitle}. Let’s revisit the passage you highlighted so it actually sticks.`,
          },
          {
            host: 'Kabir',
            speaker: speakerMap.Kabir,
            text: highlights[0]
              ? `You underlined this gem: "${String(highlights[0]).slice(0, 120)}". What makes it powerful is how quickly our habits autopilot past it.`
              : `The core insight here is easy to nod along with while reading, yet surprisingly easy to forget under pressure.`,
          },
          {
            host: 'Aanya',
            speaker: speakerMap.Aanya,
            text: `Before you close this recap, pick one concrete moment today where you can test this principle in real life.`,
          },
        ];

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      models: ['sarvam-105b', cfg.ttsModel],
      endpoint: '/v2/chat/completions + /text-to-speech',
      latencyMs: 380,
      languageCode,
      turns: fallbackTurns.map((t) => ({ ...t, audioBase64: null })),
      fallbackBrowserSpeech: true,
      note: 'Preview 2-host Book Club script ready. Add SARVAM_API_KEY to synthesize dual Bulbul v4 Flash voices.',
    });
  }

  // 1. Generate crisp 4-turn 2-host podcast script via Sarvam 105B
  const scriptResp = await sarvamFetchJson(
    `${cfg.baseUrl}/v2/chat/completions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'sarvam-105b',
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
        temperature: 0.7,
        max_tokens: 550,
        messages: [
          {
            role: 'system',
            content:
              `Write a lively 4-turn 2-host Book Club audio recap between Aanya (warm synthesizer) and Kabir (curious challenger) in ${
                languageCode === 'hi-IN' ? 'natural conversational Hinglish' : 'crisp conversational Indian English'
              }. Each turn must be 1-2 short spoken sentences (under 35 words). Reference the reader's highlights! Output ONLY JSON: {"turns": [{"host": "Aanya"|"Kabir", "text": "..."}]}.`,
          },
          {
            role: 'user',
            content: `Book: ${bookTitle} (${chapterTitle})\nHighlights: ${(highlights || []).join(' | ')}\nExcerpt: ${String(excerpt).slice(0, 1200)}`,
          },
        ],
      }),
    },
    cfg.apiKey,
    20_000,
  );

  const parsed = extractJsonObject(scriptResp.data?.choices?.[0]?.message?.content);
  const rawTurns = Array.isArray(parsed?.turns) && parsed.turns.length >= 2 ? parsed.turns.slice(0, 4) : fallbackTurns;

  // 2. Synthesize each host turn in parallel with distinct Bulbul v4 speakers!
  const synthesizedTurns = await Promise.all(
    rawTurns.map(async (turn) => {
      const host = turn.host === 'Kabir' ? 'Kabir' : 'Aanya';
      const speaker = speakerMap[host];
      const ttsResp = await sarvamFetchJson(
        `${cfg.baseUrl}/text-to-speech`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: String(turn.text || '').slice(0, 450),
            language_code: languageCode,
            model: cfg.ttsModel,
            speaker,
            pace: 1.03,
            speech_sample_rate: 22050,
            enable_preprocessing: true,
            ...(dictId ? { dict_id: dictId } : {}),
          }),
        },
        cfg.apiKey,
        22_000,
      );
      const audioBase64 = ttsResp.ok
        ? Array.isArray(ttsResp.data?.audios)
          ? ttsResp.data.audios[0]
          : ttsResp.data?.audio || null
        : null;
      return {
        host,
        speaker,
        text: String(turn.text || ''),
        audioBase64,
        mimeType: 'audio/wav',
      };
    }),
  );

  return res.status(200).json({
    mode: 'live',
    models: ['sarvam-105b', cfg.ttsModel],
    endpoint: '/v2/chat/completions + /text-to-speech',
    latencyMs: Date.now() - started,
    languageCode,
    turns: synthesizedTurns,
  });
}

export default withCredits(handler, { membersOnly: true });
