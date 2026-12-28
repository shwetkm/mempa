import { withCredits } from '../_lib/creditGuard.js';
import {
  computeWordOverlap,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';

export function buildRecallQuestions() {
  return {
    core_idea_grasped: {
      type: 'noul',
      instructions:
        'Did the reader accurately capture the central thesis of the passage in their own words (English, Hindi, or Hinglish)?',
    },
    mastery_level: {
      type: 'score',
      instructions:
        'Rate the reader’s active recall mastery of this book chapter based on conceptual accuracy, nuance, and ability to explain it.',
      criteria: [
        'forgotten — off-topic or missing the main concept',
        'fragmented — recalls isolated buzzwords without connection',
        'partial — captures the main idea but misses key nuance or mechanism',
        'solid — accurate, clear explanation in own words with concrete nuance',
        'teachable — crisp mastery with mechanism, trade-off, or real-world link',
      ],
    },
    memory_gap: {
      type: 'choice',
      instructions: 'Identify the primary recall gap, if any, so the reading companion can probe just one thing.',
      criteria: {
        none: 'No major gap — the reader nailed both the thesis and its nuance',
        missed_mechanism: 'Understood the outcome but skipped why/how the mechanism works',
        missed_example: 'Abstractly right, but lacked a concrete example or application',
        surface_only: 'Repeated surface terms without explaining the deeper insight',
        factual_slip: 'Inverted or misstated a core distinction from the passage',
      },
    },
  };
}

export function buildMoodPickQuestions(bookKeys) {
  return {
    best_book: {
      type: 'choice',
      instructions:
        'Given the reader’s current time window, mental energy, and each book’s density/progress, pick the single book they are most likely to open and finish a meaningful section of right now.',
      criteria: bookKeys,
    },
    should_use_audio: {
      type: 'noul',
      instructions: 'Would switching to Bulbul audio narration make the reader more likely to read right now given their context?',
    },
    engagement_fit: {
      type: 'score',
      instructions: 'How strong is the fit between the recommended book and the reader’s current mood/time slot?',
      criteria: ['low fit', 'mild fit', 'good fit', 'strong fit', 'ideal match'],
    },
  };
}

export function buildOntologyLinkQuestions() {
  return {
    relation_type: {
      type: 'choice',
      instructions:
        'A reader is synthesizing insights across books, ideas, and personal themes. Pick the BEST conceptual ontology relation connecting Source to Target.',
      criteria: {
        reinforces: 'Echoes / Supports — Source provides evidence or agrees with Target’s core philosophy',
        contradicts: 'Creative Tension — Source challenges, contrasts with, or argues against Target’s approach',
        extends: 'Builds Upon — Source extends Target’s idea into a broader or newer domain',
        applies_to: 'Applies To — Source is a principle or strategy that guides a real-life Theme or decision in Target',
        example_of: 'Real Example — Source is a concrete story, experiment, or case illustrating Target',
      },
    },
    connection_strength: {
      type: 'score',
      instructions: 'Rate how insightful this conceptual synthesis link is for a reader connecting ideas across books.',
      criteria: [
        'no real overlap',
        'subtle thematic echo',
        'useful cross-book link',
        'strong intellectual bridge',
        'foundational synthesis',
      ],
    },
    worth_connecting: {
      type: 'noul',
      instructions: 'Do Source and Target share a meaningful conceptual bridge (support, tension, extension, or application) worth linking in a reader’s knowledge graph?',
    },
  };
}

export function buildSuggestCollectionQuestions(collectionCriteria) {
  return {
    best_collection: {
      type: 'choice',
      instructions:
        'Choose the single existing collection (including nested path) where this saved book, PDF, or web article fits best.',
      criteria: collectionCriteria,
    },
    fit_quality: {
      type: 'score',
      instructions: 'How well does this book or article fit inside the chosen collection?',
      criteria: [
        'no match — unrelated topic',
        'loose match — tenuous connection',
        'reasonable fit — shares broad area',
        'strong fit — clearly belongs here',
        'exact match — ideal collection for this read',
      ],
    },
    needs_new_collection: {
      type: 'noul',
      instructions:
        'Does this item cover a distinct topic that none of the existing collections capture well, meaning the reader should create a new collection for it?',
    },
  };
}

export function buildSuggestTargetQuestions(candidateCriteria) {
  return {
    best_target: {
      type: 'choice',
      instructions:
        'Pick the single existing book, idea, or theme node that forms the most insightful conceptual link with the reader’s newly added node.',
      criteria: candidateCriteria,
    },
    relation_type: {
      type: 'choice',
      instructions: 'Pick the best ontology relation from the new node to the chosen target node.',
      criteria: {
        reinforces: 'Echoes or supports the target',
        contradicts: 'Challenges or creates tension with the target',
        extends: 'Builds upon the target',
        applies_to: 'Applies practically to the target',
        example_of: 'Serves as a concrete example of the target',
      },
    },
    connection_strength: {
      type: 'score',
      instructions: 'How strong is this suggested connection?',
      criteria: ['weak', 'mild', 'solid', 'strong', 'foundational'],
    },
  };
}

export function previewPrismRecall(sourcePassage, userRecall) {
  const { overlapRatio, recallWords } = computeWordOverlap(sourcePassage, userRecall);
  const lengthBonus = Math.min(0.25, recallWords / 60);
  const coreProb = Math.min(0.96, Math.max(0.22, Number((0.42 + overlapRatio * 0.42 + lengthBonus).toFixed(4))));
  const scoreFloat = Math.min(3.85, Math.max(0.8, Number((coreProb * 3.9).toFixed(3))));
  const bucket = Math.min(4, Math.max(0, Math.round(scoreFloat)));
  const probs = { '0': 0.02, '1': 0.06, '2': 0.14, '3': 0.56, '4': 0.22 };
  if (bucket <= 1) {
    probs['0'] = 0.24; probs['1'] = 0.48; probs['2'] = 0.20; probs['3'] = 0.06; probs['4'] = 0.02;
  } else if (bucket === 2) {
    probs['0'] = 0.04; probs['1'] = 0.16; probs['2'] = 0.54; probs['3'] = 0.21; probs['4'] = 0.05;
  } else if (bucket >= 4) {
    probs['0'] = 0.01; probs['1'] = 0.03; probs['2'] = 0.09; probs['3'] = 0.31; probs['4'] = 0.56;
  }

  const gapChoice = scoreFloat >= 3.35 ? 'none' : recallWords < 14 ? 'surface_only' : 'missed_mechanism';
  const gapProbs =
    gapChoice === 'none'
      ? { none: 0.78, missed_mechanism: 0.11, missed_example: 0.07, surface_only: 0.03, factual_slip: 0.01 }
      : gapChoice === 'surface_only'
        ? { none: 0.08, missed_mechanism: 0.22, missed_example: 0.14, surface_only: 0.51, factual_slip: 0.05 }
        : { none: 0.14, missed_mechanism: 0.59, missed_example: 0.17, surface_only: 0.07, factual_slip: 0.03 };

  return {
    core_idea_grasped: { type: 'noul', noul: coreProb },
    mastery_level: {
      type: 'score',
      score: scoreFloat,
      confidence: 0.84,
      probabilities: probs,
    },
    memory_gap: {
      type: 'choice',
      choice: gapChoice,
      confidence: gapProbs[gapChoice],
      probabilities: gapProbs,
    },
  };
}

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const task = String(body.task || 'grade-recall');

  if (task === 'suggest-collection') {
    const { item = {}, collections = [] } = body;
    const collectionCriteria = {};
    for (const c of (Array.isArray(collections) ? collections : []).slice(0, 12)) {
      collectionCriteria[c.id] = String(c.path || c.name || '').slice(0, 120);
    }

    if (Object.keys(collectionCriteria).length === 0) {
      return res.status(200).json({
        mode: cfg.hasKey ? 'live' : 'preview',
        model: 'sarvam-prism',
        endpoint: '/v2/systemone',
        latencyMs: 12,
        outputTokens: 0,
        answers: {
          best_collection: { type: 'choice', choice: '', confidence: 0, probabilities: {} },
          fit_quality: { type: 'score', score: 0.5, confidence: 0.9, probabilities: {} },
          needs_new_collection: { type: 'noul', noul: 0.92 },
        },
      });
    }

    const questions = buildSuggestCollectionQuestions(collectionCriteria);
    const state = {
      new_saved_item: {
        title: String(item.title || '').slice(0, 160),
        author: String(item.author || '').slice(0, 80),
        source_kind: item.sourceKind || 'book',
        category: String(item.category || '').slice(0, 60),
        excerpt: String(item.excerpt || '').slice(0, 420),
      },
      existing_collections: collections.slice(0, 12).map((c) => ({
        id: c.id,
        path: String(c.path || c.name || ''),
      })),
    };

    if (!cfg.hasKey) {
      const blob = `${item.title || ''} ${item.author || ''} ${item.category || ''} ${item.excerpt || ''}`.toLowerCase();
      let bestId = collections[0]?.id || '';
      let bestHits = 0;
      for (const c of collections) {
        const toks = String(c.path || c.name || '')
          .toLowerCase()
          .split(/[^a-z0-9\u0900-\u097F]+/)
          .filter((t) => t.length >= 3);
        let hits = toks.reduce((sum, t) => sum + (blob.includes(t) ? 1 : 0), 0);
        if (item.sourceKind === 'web-article' && /article|essay|web/i.test(c.path || c.name || '')) {
          hits += 1.5;
        }
        if (hits > bestHits) {
          bestHits = hits;
          bestId = c.id;
        }
      }
      const fitScore = bestHits >= 2 ? 3.4 : bestHits >= 1 ? 2.5 : 1.3;
      return res.status(200).json({
        mode: 'preview',
        awaitingKey: true,
        model: 'sarvam-prism',
        endpoint: '/v2/systemone',
        latencyMs: 38,
        outputTokens: 0,
        answers: {
          best_collection: { type: 'choice', choice: bestId, confidence: bestHits >= 1 ? 0.78 : 0.42, probabilities: { [bestId]: 0.78 } },
          fit_quality: { type: 'score', score: fitScore, confidence: 0.76, probabilities: {} },
          needs_new_collection: { type: 'noul', noul: bestHits >= 1 ? 0.22 : 0.74 },
        },
      });
    }

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/systemone`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'sarvam-prism', state, questions }),
      },
      cfg.apiKey,
      12_000,
    );

    if (!resp.ok) {
      return res.status(resp.status || 502).json({
        error: resp.data?.message || resp.data?.detail || 'Collection suggestion failed.',
      });
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-prism',
      endpoint: '/v2/systemone',
      latencyMs: resp.latencyMs,
      outputTokens: resp.data?.usage?.output_tokens ?? 0,
      answers: resp.data?.answers || {},
    });
  }

  if (task === 'classify-link') {
    const { source = {}, target = {} } = body;
    const questions = buildOntologyLinkQuestions();
    const state = {
      source_node: {
        kind: source.kind || 'book',
        label: String(source.label || '').slice(0, 140),
        summary: String(source.summary || '').slice(0, 500),
      },
      target_node: {
        kind: target.kind || 'book',
        label: String(target.label || '').slice(0, 140),
        summary: String(target.summary || '').slice(0, 500),
      },
    };

    if (!cfg.hasKey) {
      const combined = `${source.label} ${source.summary} ${target.label} ${target.summary}`.toLowerCase();
      const rel =
        target.kind === 'theme' || source.kind === 'theme'
          ? 'applies_to'
          : /taleb|antifragile|risk|vs|contrast/.test(combined)
            ? 'contradicts'
            : 'reinforces';
      return res.status(200).json({
        mode: 'preview',
        awaitingKey: true,
        model: 'sarvam-prism',
        endpoint: '/v2/systemone',
        latencyMs: 41,
        outputTokens: 0,
        answers: {
          relation_type: { type: 'choice', choice: rel, confidence: 0.78, probabilities: { [rel]: 0.78 } },
          connection_strength: { type: 'score', score: 3.1, confidence: 0.76, probabilities: { '3': 0.52, '4': 0.24 } },
          worth_connecting: { type: 'noul', noul: 0.84 },
        },
      });
    }

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/systemone`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'sarvam-prism', state, questions }),
      },
      cfg.apiKey,
      12_000,
    );

    if (!resp.ok) {
      return res.status(resp.status || 502).json({
        error: resp.data?.message || resp.data?.detail || 'Ontology classification failed.',
      });
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-prism',
      endpoint: '/v2/systemone',
      latencyMs: resp.latencyMs,
      outputTokens: resp.data?.usage?.output_tokens ?? 0,
      answers: resp.data?.answers || {},
    });
  }

  if (task === 'suggest-target') {
    const { newNode = {}, candidates = [] } = body;
    const candidateCriteria = {};
    for (const c of candidates.slice(0, 10)) {
      candidateCriteria[c.id] = `${c.kind}: ${c.label} — ${String(c.summary || '').slice(0, 140)}`;
    }
    const questions = buildSuggestTargetQuestions(candidateCriteria);
    const state = {
      new_node: {
        kind: newNode.kind || 'idea',
        label: String(newNode.label || '').slice(0, 140),
        summary: String(newNode.summary || '').slice(0, 400),
      },
      existing_graph_nodes: candidates.slice(0, 10).map((c) => ({
        id: c.id,
        kind: c.kind,
        label: c.label,
        summary: String(c.summary || '').slice(0, 160),
      })),
    };

    if (!cfg.hasKey || Object.keys(candidateCriteria).length === 0) {
      const firstId = candidates[0]?.id || '';
      return res.status(200).json({
        mode: 'preview',
        awaitingKey: true,
        model: 'sarvam-prism',
        endpoint: '/v2/systemone',
        latencyMs: 43,
        outputTokens: 0,
        answers: {
          best_target: { type: 'choice', choice: firstId, confidence: 0.72, probabilities: { [firstId]: 0.72 } },
          relation_type: { type: 'choice', choice: newNode.kind === 'theme' ? 'applies_to' : 'reinforces', confidence: 0.76, probabilities: {} },
          connection_strength: { type: 'score', score: 3.0, confidence: 0.74, probabilities: {} },
        },
      });
    }

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/systemone`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'sarvam-prism', state, questions }),
      },
      cfg.apiKey,
      12_000,
    );

    if (!resp.ok) {
      return res.status(resp.status || 502).json({
        error: resp.data?.message || resp.data?.detail || 'Target suggestion failed.',
      });
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-prism',
      endpoint: '/v2/systemone',
      latencyMs: resp.latencyMs,
      outputTokens: resp.data?.usage?.output_tokens ?? 0,
      answers: resp.data?.answers || {},
    });
  }

  if (task === 'pick-read') {
    const { mood = '10 min commute', books = [] } = body;
    const bookCriteria = {};
    for (const b of books.slice(0, 8)) {
      const kindTag = b.sourceKind === 'web-article' ? 'web article' : b.format === 'physical_book' ? 'physical book' : 'book';
      bookCriteria[b.id] = `${b.title} by ${b.author} (${kindTag}, ${b.language}, ~${b.minutesLeft} min left, theme: ${b.category})`;
    }
    const questions = buildMoodPickQuestions(bookCriteria);
    const state = {
      reader_context: mood,
      time_of_day: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      books: books.map((b) => ({
        id: b.id,
        title: b.title,
        sourceKind: b.sourceKind || 'book',
        format: b.format || 'digital_book',
        minutesLeft: b.minutesLeft,
        progressPct: b.progressPct,
        retentionPct: b.retentionPct,
        language: b.language,
      })),
    };

    if (!cfg.hasKey) {
      const lower = String(mood).toLowerCase();
      const isAudioMood = /commute|walk|tired|bedtime|5 min/.test(lower);
      const picked =
        lower.includes('hindi') || lower.includes('bilingual')
          ? books.find((b) => b.language !== 'en-IN') || books[0]
          : lower.includes('deep') || lower.includes('30 min')
            ? books.find((b) => b.id === 'book-kahneman') || books[0]
            : books.find((b) => b.id === 'book-taleb') || books[0];

      const probs = {};
      books.forEach((b) => {
        probs[b.id] = b.id === picked?.id ? 0.74 : Number((0.26 / Math.max(1, books.length - 1)).toFixed(3));
      });
      return res.status(200).json({
        mode: 'preview',
        awaitingKey: true,
        model: 'sarvam-prism',
        endpoint: '/v2/systemone',
        latencyMs: 42,
        outputTokens: 0,
        answers: {
          best_book: { type: 'choice', choice: picked?.id || '', confidence: 0.74, probabilities: probs },
          should_use_audio: { type: 'noul', noul: isAudioMood ? 0.89 : 0.34 },
          engagement_fit: { type: 'score', score: 3.42, confidence: 0.81, probabilities: { '0': 0.01, '1': 0.04, '2': 0.14, '3': 0.45, '4': 0.36 } },
        },
      });
    }

    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/systemone`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'sarvam-prism', state, questions }),
      },
      cfg.apiKey,
      12_000,
    );

    if (!resp.ok) {
      return res.status(resp.status || 502).json({
        error: resp.data?.message || resp.data?.detail || 'Sarvam Prism decision call failed.',
        upstream: resp.data,
      });
    }

    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-prism',
      endpoint: '/v2/systemone',
      latencyMs: resp.latencyMs,
      outputTokens: resp.data?.usage?.output_tokens ?? 0,
      inputTokens: resp.data?.usage?.input_tokens ?? 0,
      answers: resp.data?.answers || {},
    });
  }

  // Default: grade-recall
  const { bookTitle = '', sourcePassage = '', highlights = [], userRecall = '' } = body;
  const questions = body.questions || buildRecallQuestions();
  const state =
    body.state ||
    JSON.stringify({
      book: bookTitle,
      source_passage: String(sourcePassage).slice(0, 2400),
      reader_highlights: Array.isArray(highlights) ? highlights.slice(0, 6) : [],
      reader_spoken_or_typed_recall: String(userRecall).slice(0, 1200),
    });

  if (!cfg.hasKey) {
    return res.status(200).json({
      mode: 'preview',
      awaitingKey: true,
      model: 'sarvam-prism',
      endpoint: '/v2/systemone',
      latencyMs: 44,
      outputTokens: 0,
      answers: previewPrismRecall(sourcePassage, userRecall),
      note: 'Preview Prism calibration shown while SARVAM_API_KEY is unset. Add your Sarvam API key for live 44ms System-1 decisions.',
    });
  }

  const resp = await sarvamFetchJson(
    `${cfg.baseUrl}/v2/systemone`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'sarvam-prism', state, questions }),
    },
    cfg.apiKey,
    12_000,
  );

  if (!resp.ok) {
    return res.status(resp.status || 502).json({
      error: resp.data?.message || resp.data?.detail || 'Sarvam Prism grading failed.',
      upstream: resp.data,
    });
  }

  return res.status(200).json({
    mode: 'live',
    model: 'sarvam-prism',
    endpoint: '/v2/systemone',
    latencyMs: resp.latencyMs,
    outputTokens: resp.data?.usage?.output_tokens ?? 0,
    inputTokens: resp.data?.usage?.input_tokens ?? 0,
    answers: resp.data?.answers || {},
  });
}

export default withCredits(handler);
