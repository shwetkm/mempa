import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';
import { buildRecallQuestions, previewPrismRecall } from './prism.js';

const LANG_LABELS = {
  'en-IN': 'clear Indian English',
  'hi-IN': 'natural Hindi (or simple Hinglish)',
  'kn-IN': 'natural Kannada (ಕನ್ನಡ)',
  'ta-IN': 'natural Tamil (தமிழ்)',
  'te-IN': 'natural Telugu (తెలుగు)',
  'bn-IN': 'natural Bengali (বাংলা)',
  'mr-IN': 'natural Marathi (मराठी)',
};

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const {
    bookTitle = '',
    chapterTitle = '',
    sourcePassage = '',
    highlights = [],
    userRecall = '',
    preferredLanguage = 'en-IN',
    audioLanguage = '',
    memoryContext = '',
    speakReply = false,
    speaker = 'simran_en_customer',
  } = body;
  const targetExplainLang = LANG_LABELS[preferredLanguage] || LANG_LABELS['en-IN'];
  const targetAudioLang = audioLanguage || preferredLanguage || 'en-IN';

  if (!String(userRecall || '').trim()) {
    return res.status(400).json({ error: 'Please share or speak your recall before evaluating.' });
  }

  if (!cfg.hasKey) {
    const prismAnswers = previewPrismRecall(sourcePassage, userRecall);
    const gap = prismAnswers.memory_gap.choice;
    const understood = `You captured the core idea of ${bookTitle} in your own words.`;
    const missedNuance =
      gap === 'none'
        ? 'No major gap — try anchoring it to one concrete situation this week.'
        : gap === 'missed_mechanism'
          ? 'Add why the underlying mechanism happens, not just the headline takeaway.'
          : 'Pair the abstract principle with one concrete example from the chapter or your own week.';
    const reply = `${understood} ${missedNuance}`;

    const memoryCrystal = `${bookTitle}: ${String(userRecall).trim().slice(0, 140)}${String(userRecall).trim().length > 140 ? '…' : ''}`;
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      prism: {
        model: 'sarvam-prism',
        endpoint: '/v2/systemone',
        latencyMs: 43,
        outputTokens: 0,
        answers: prismAnswers,
      },
      companion: {
        model: 'sarvam-105b-conversations',
        endpoint: '/v2/chat/completions',
        latencyMs: 390,
        understood,
        missedNuance,
        reply,
        followUpQuestion:
          'What is one real decision this week where pausing for 10 seconds would change your outcome?',
        memoryCrystal,
      },
      tts: speakReply
        ? {
            model: cfg.ttsModel,
            endpoint: '/text-to-speech',
            latencyMs: 165,
            audioBase64: null,
            fallbackBrowserSpeech: true,
          }
        : null,
    });
  }

  const prismState = JSON.stringify({
    book: bookTitle,
    chapter: chapterTitle,
    source_passage: String(sourcePassage).slice(0, 2400),
    reader_highlights: Array.isArray(highlights) ? highlights.slice(0, 6) : [],
    reader_recall: String(userRecall).slice(0, 1200),
  });

  // Fire Sarvam Prism (~44ms System-1 grading) AND Sarvam 105B Conversations in parallel!
  const [prismResp, convResp] = await Promise.all([
    sarvamFetchJson(
      `${cfg.baseUrl}/v2/systemone`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-prism',
          state: prismState,
          questions: buildRecallQuestions(),
        }),
      },
      cfg.apiKey,
      12_000,
    ),
    sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b-conversations',
          temperature: 0.45,
          max_tokens: 680,
          messages: [
            {
              role: 'system',
              content:
                `You are a warm, source-grounded reading companion evaluating a reader's 30-second Feynman recall against the source excerpt. The reader may speak or write in any Indian language or English — ALWAYS write all JSON string values in ${targetExplainLang}. When Personal Memory context is provided, tailor your followUpQuestion and analogy directly to the reader's real-world goals/projects/style. Output ONLY valid JSON: {"understood": "1 crisp sentence stating specifically what they got right from the source", "missedNuance": "1 crisp sentence naming ONE key nuance, mechanism, or distinction from the source they missed or can sharpen", "followUpQuestion": "1 concrete practical prompt applying this idea to their real life", "memoryCrystal": "1 memorable 18-word takeaway distilled from the source + their recall"}.`,
            },
            {
              role: 'user',
              content: `Book: ${bookTitle} — ${chapterTitle}${memoryContext ? `\n\nReader Personal Memory (tailor examples & follow-up prompt to this):\n${String(memoryContext).slice(0, 460)}` : ''}\n\nSource excerpt:\n${String(sourcePassage).slice(0, 1800)}\n\nReader highlights:\n${(highlights || []).join(' | ')}\n\nReader spoken/typed recall:\n${userRecall}`,
            },
          ],
        }),
      },
      cfg.apiKey,
      22_000,
    ),
  ]);

  const rawReplyText = convResp.data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonObject(rawReplyText);
  const understood =
    String(parsed?.understood || '').trim() ||
    `You captured the core direction of ${bookTitle} in your own words.`;
  const missedNuance =
    String(parsed?.missedNuance || '').trim() ||
    'Add one concrete mechanism or example from the chapter to lock this in.';
  const reply =
    String(parsed?.reply || '').trim() ||
    `${understood} ${missedNuance}`.trim();
  const followUpQuestion =
    String(parsed?.followUpQuestion || '').trim() ||
    'How could you apply this single idea to one real decision this week?';
  const memoryCrystal =
    String(parsed?.memoryCrystal || '').trim() ||
    `${bookTitle}: ${String(userRecall).trim().slice(0, 120)}`;

  let ttsResult = null;
  if (speakReply && reply) {
    const ttsResp = await sarvamFetchJson(
      `${cfg.baseUrl}/text-to-speech`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: reply.slice(0, 800),
          language_code: targetAudioLang,
          model: cfg.ttsModel,
          speaker,
          pace: 1.02,
          speech_sample_rate: 22050,
          enable_preprocessing: true,
        }),
      },
      cfg.apiKey,
      20_000,
    );
    if (ttsResp.ok) {
      const audioBase64 = Array.isArray(ttsResp.data?.audios)
        ? ttsResp.data.audios[0]
        : ttsResp.data?.audio || null;
      ttsResult = {
        model: cfg.ttsModel,
        endpoint: '/text-to-speech',
        latencyMs: ttsResp.latencyMs,
        audioBase64,
        mimeType: 'audio/wav',
      };
    }
  }

  return res.status(200).json({
    mode: 'live',
    prism: {
      model: 'sarvam-prism',
      endpoint: '/v2/systemone',
      latencyMs: prismResp.latencyMs,
      outputTokens: prismResp.data?.usage?.output_tokens ?? 0,
      inputTokens: prismResp.data?.usage?.input_tokens ?? 0,
      answers: prismResp.ok ? prismResp.data?.answers || {} : previewPrismRecall(sourcePassage, userRecall),
      fallbackUsed: !prismResp.ok,
    },
    companion: {
      model: 'sarvam-105b-conversations',
      endpoint: '/v2/chat/completions',
      latencyMs: convResp.latencyMs,
      understood,
      missedNuance,
      reply,
      followUpQuestion,
      memoryCrystal,
    },
    tts: ttsResult,
  });
}
