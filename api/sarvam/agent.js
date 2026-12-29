import { mayStateGoal, readGoalChange } from '../_lib/goalChange.js';
import { goalReply, settleGoalCalls } from '../_lib/goalCalls.js';
import { withCredits } from '../_lib/creditGuard.js';
import {
  extractJsonObject,
  getSarvamConfig,
  handlePreflight,
  readJsonBody,
  sarvamFetchJson,
} from '../_lib/sarvamClient.js';
import { matchGoals } from '../_lib/goalMatch.js';
import { applyConversationRules, detectStatedGoal, findSuggestedBook } from '../_lib/conversationRules.js';
import { languageOfText } from '../_lib/voices.js';
import { mentionsLetters, readerReply, settleReaderCalls, SIZE_WISHES } from '../_lib/readerReply.js';
import { rankWorkspaceKnowledge } from '../_lib/embeddings.js';
import { getMempaSqlClient, semanticSearchMempa } from '../_lib/mempaDb.js';
import { getVerifiedSession } from '../_lib/authSession.js';

const LANG_LABELS = {
  'en-IN': 'warm, natural English',
  'hi-IN': 'warm conversational Hindi/Hinglish (match the user’s natural script and mix)',
  'kn-IN': 'natural Kannada mixed lightly with English book terms if helpful',
  'ta-IN': 'natural Tamil mixed lightly with English book terms if helpful',
  'te-IN': 'natural Telugu mixed lightly with English book terms if helpful',
  'bn-IN': 'natural Bengali mixed lightly with English book terms if helpful',
  'mr-IN': 'natural Marathi mixed lightly with English book terms if helpful',
  'gu-IN': 'natural Gujarati mixed lightly with English book terms if helpful',
  'ml-IN': 'natural Malayalam mixed lightly with English book terms if helpful',
  'pa-IN': 'natural Punjabi mixed lightly with English book terms if helpful',
  'od-IN': 'natural Odia mixed lightly with English book terms if helpful',
};

/** "Mon 2026-12-28, Tue 2026-12-29, …" so a named day is looked up, never worked out. */
const nextDays = (today) =>
  Array.from({ length: 14 }, (_, i) => {
    const day = new Date(`${String(today).slice(0, 10)}T12:00:00Z`);
    if (Number.isNaN(day.getTime())) return '';
    day.setUTCDate(day.getUTCDate() + i);
    return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day.getUTCDay()]} ${day.toISOString().slice(0, 10)}`;
  }).join(', ');

const VALID_TOOLS = new Set([
  'open_book',
  'navigate_to',
  'set_reading_commitment',
  'adjust_commitment',
  'update_book_status',
  'organize_collection',
  'save_note_or_highlight',
  'save_memory',
  'update_or_delete_memory',
  'log_reading_progress',
  'update_preferences',
  'triage_backlog',
  'control_voice_agent',
  'split_into_sections',
  'save_derived_insight',
  'manage_memory_theme',
  'start_recall',
  'start_reading_session',
  'skip_book',
  'plan_reading',
  'schedule_call',
  'end_call',
  'add_book',
  'adjust_reader',
]);

/** Last word on the reply: true to what was done, and in the right language. */
async function settleReply(cfg, outcome, code, look, message, books, goals) {
  outcome.toolCalls = settleGoalCalls(settleReaderCalls(outcome.toolCalls || [], message), message, books, outcome.reply);
  // Now and then it says the letters have changed without changing them.
  if (!outcome.toolCalls.length && look && mentionsLetters(message)) {
    const textSize = await askSizeWish(cfg, message);
    if (textSize) outcome.toolCalls = [{ tool: 'adjust_reader', args: { textSize } }];
  }
  const said = readerReply({ message, reply: outcome.reply, toolCalls: outcome.toolCalls, look, isPdf: look.includes('A PDF is open'), language: code });
  const goal = String(message).includes('?') ? null : goalReply({ toolCalls: outcome.toolCalls, books, language: code });
  if (said || goal) outcome.reply = said?.line || goal;
  let newGoal = outcome.toolCalls.find((call) => call.tool === 'save_memory' && call.args?.facet === 'priority');
  // Now and then it agrees to a new goal and saves nothing.
  if (newGoal || mayStateGoal(message)) {
    const { isGoal, replaces } = await readGoalChange(cfg, message, goals);
    if (!newGoal && isGoal) {
      newGoal = { tool: 'save_memory', args: { category: 'personal', facet: 'priority', content: String(message).slice(0, 400) } };
      // A subject is not one book: a star Mempa put on a guess would hide the goal.
      outcome.toolCalls = [...outcome.toolCalls.filter((call) => call.tool !== 'save_memory' && !(call.tool === 'plan_reading' && call.args?.action === 'top')), newGoal];
    }
    if (newGoal) delete newGoal.args.replaces;
    // Reworded, it would count as a guess of ours and not as their goal.
    if (newGoal && (isGoal || replaces.length)) {
      newGoal.args.content = String(message).trim().slice(0, 400);
      delete newGoal.args.evidenceQuote;
    }
    if (newGoal && replaces.length) {
      newGoal.args.replaces = replaces;
      if (code === 'en-IN') outcome.reply = `Your plan now follows this goal instead. ${outcome.reply}`;
      if (code === 'hi-IN') outcome.reply = `अब आपका प्लान इसी goal के हिसाब से चलेगा। ${outcome.reply}`;
    }
  }
  if (said?.isEnglish || needsRewrite(outcome.reply, code)) outcome.reply = await sayIn(cfg, outcome.reply, code);
}

async function askSizeWish(cfg, message) {
  try {
    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          temperature: 0,
          max_tokens: 8,
          messages: [
            { role: 'system', content: `Someone reading a page on a screen says this. Do they ask to change the size of the text? If the letters are too small for them, they want bigger. Answer with one word: ${SIZE_WISHES.join(', ')}, or none.` },
            { role: 'user', content: String(message).slice(0, 300) },
          ],
        }),
      },
      cfg.apiKey,
      5_000,
    );
    const word = String(resp.data?.choices?.[0]?.message?.content || '').toLowerCase().match(/[a-z]+/)?.[0];
    return resp.ok && SIZE_WISHES.includes(word) ? word : null;
  } catch {
    return null;
  }
}

async function sayIn(cfg, reply, code) {
  try {
    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          temperature: 0.1,
          max_tokens: 260,
          messages: [
            { role: 'system', content: `Translate this spoken line into ${LANG_LABELS[code]}${code === 'hi-IN' ? ', in Devanagari' : ''}. Speak as a woman and never guess the listener\'s gender. Keep the meaning, names and any question. Return only the line.` },
            { role: 'user', content: reply },
          ],
        }),
      },
      cfg.apiKey,
      8_000,
    );
    const line = stripMarkdownForVoice(resp.data?.choices?.[0]?.message?.content || '');
    return resp.ok && line && languageOfText(line, code) === code ? line : reply;
  } catch {
    return reply;
  }
}

const HINGLISH = /\b(hai|hain|ki|ka|ke|ko|se|nahi|mein|aur|toh|karo|kya|yeh|aap|aapki|main|bas)\b/gi;
function needsRewrite(reply, code) {
  const line = String(reply || '');
  if (line.split(/\s+/).length < 4 || languageOfText(line, code) === code) return false;
  // Hinglish in English letters is still Hindi.
  return !(code === 'hi-IN' && (line.match(HINGLISH) || []).length >= 2);
}

function stripMarkdownForVoice(text) {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingBook(message, books, activeBook) {
  const lower = String(message || '').toLowerCase();
  if (Array.isArray(books)) {
    for (const b of books) {
      const title = String(b.title || '').toLowerCase().trim();
      if (title.length >= 3 && lower.includes(title)) return b;
      const firstTwo = title.split(/\s+/).slice(0, 2).join(' ');
      if (firstTwo.length >= 5 && lower.includes(firstTwo)) return b;
    }
  }
  return activeBook || (Array.isArray(books) ? books[0] : null) || null;
}

function offsetIso(todayIso, deltaDays) {
  const base = todayIso ? new Date(`${todayIso}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + deltaDays);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic fallback tool-planner when API key is missing or network fails.
 * Keeps core voice actions responsive without fabricating data.
 */
function buildDeterministicFallback(body) {
  const message = String(body.message || '').trim();
  const lower = message.toLowerCase();
  const books = Array.isArray(body.books) ? body.books : [];
  const activeBook = body.activeBook || null;
  const targetBook = findMatchingBook(message, books, activeBook);
  const todayIso = body.preferences?.todayIso || '';
  const toolCalls = [];
  const citations = [];

  // 0a. Sleep / mute / minimize / new_session voice commands (multilingual fallback)
  if (/\b(new chat|new session|fresh chat|fresh session|clear chat|reset chat|start over)\b|(नया\s*(?:chat|चैट)?\s*(?:session|सेशन)|नया\s*चैट|नई\s*बातचीत|चैट\s*(?:साफ|clear|reset))/i.test(message)) {
    return {
      reply: 'Started a fresh chat session — I still remember your library and preferences. What would you like to read?',
      toolCalls: [{ tool: 'control_voice_agent', args: { action: 'new_session' } }],
      citations: [],
    };
  }
  if (/(stop listening|go to sleep|sleep mode|mute yourself|be quiet|shut up|minimize|चुप|सो जाओ|म्यूट|बंद करो|मत सुन|जासूस|मिनिमाइज|chup|so jao|band karo|mat sun)/i.test(message)) {
    const action = /minimize|मिनिमाइज/i.test(message) ? 'minimize' : 'sleep';
    return {
      reply: action === 'minimize'
        ? 'Minimized — tap my mic whenever you need me.'
        : 'Going to sleep. Tap my mic anytime you want to talk again.',
      toolCalls: [{ tool: 'control_voice_agent', args: { action } }],
      citations: [],
    };
  }

  // 0b. Natural greeting handling for deterministic fallback
  if (/^(hi|hello|hey|namaste|good morning|good afternoon|good evening)[!.?\s]*$/i.test(lower)) {
    return {
      reply: targetBook
        ? `Hey! Good to hear from you. Want to continue ${targetBook.title}, or talk through something else?`
        : 'Hey! Good to hear from you. What would you like to read or talk through today?',
      toolCalls: [],
      citations: [],
    };
  }

  // 0c. Direct spoken reply to Mempa's proactive Last-Page / 100% confirmation question
  const lastAssistantMsg = (Array.isArray(body.history) ? body.history : [])
    .slice(-2)
    .reverse()
    .find((h) => h.role === 'assistant' || h.role === 'mempa');
  const priorAskedEndConfirmation =
    Boolean(activeBook?.reachedEndPendingConfirmation) ||
    Boolean(
      lastAssistantMsg &&
        /last page|mark it as read|finished reading|how much.*actually read/i.test(
          String(lastAssistantMsg.content || lastAssistantMsg.text || ''),
        ),
    );
  if (priorAskedEndConfirmation && targetBook) {
    if (
      /^(yes|yeah|yep|sure|ok|okay|done|finished|mark it|mark as read|i finished|i read it|haan|हाँ|हां|हो गया|पढ़ लिया|मार्क कर दो)\b/i.test(
        message.trim(),
      )
    ) {
      toolCalls.push({
        tool: 'update_book_status',
        args: { bookId: targetBook.id, status: 'finished' },
      });
      return {
        reply: `Marked ${targetBook.title} as read and cleared it from Continue Reading. Nice work finishing it!`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
    const pctMatch = message.match(/\b(\d{1,2})\s*(?:%|percent|प्रतिशत)/i);
    const pageMatch = message.match(/\b(?:page|pg|p\.?|पेज)\s*(\d{1,4})\b/i);
    const halfMatch = /\b(half|halfway|आधा)\b/i.test(message);
    if (pctMatch || pageMatch || halfMatch) {
      const progressPct = pctMatch
        ? Math.min(99, Math.max(1, Number(pctMatch[1])))
        : halfMatch
          ? 50
          : undefined;
      const currentPage = pageMatch ? Number(pageMatch[1]) : undefined;
      toolCalls.push({
        tool: 'log_reading_progress',
        args: {
          bookId: targetBook.id,
          ...(progressPct !== undefined ? { progressPct } : {}),
          ...(currentPage !== undefined ? { currentPage } : {}),
        },
      });
      return {
        reply:
          currentPage !== undefined
            ? `Got it — saved your spot at page ${currentPage} of ${targetBook.title} so Continue Reading picks right up there.`
            : `Got it — updated ${targetBook.title} to ${progressPct}% read so Continue Reading picks up right where you actually are.`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
  }

  // 1. Theme / language / daily goal / skip today
  if (/\b(dark mode|night mode|candlelight)\b/.test(lower)) {
    toolCalls.push({ tool: 'update_preferences', args: { appTheme: 'night' } });
    return {
      reply: 'Switched to dark mode so reading feels easier on your eyes.',
      toolCalls,
      citations,
    };
  }
  if (/\b(light mode|daylight|ivory paper)\b/.test(lower)) {
    toolCalls.push({ tool: 'update_preferences', args: { appTheme: 'daylight' } });
    return {
      reply: 'Switched back to light paper theme.',
      toolCalls,
      citations,
    };
  }
  if (/\b(skip today|take today off|make today lighter|too busy today)\b/.test(lower)) {
    toolCalls.push({ tool: 'update_preferences', args: { skipToday: true } });
    return {
      reply: 'Today is marked light and guilt-free. We can pick right back up tomorrow.',
      toolCalls,
      citations,
    };
  }
  const goalMatch = lower.match(/(?:daily goal|goal|read)\s*(?:to\s*)?(\d{1,2})\s*(?:min|mins|minutes)/);
  if (goalMatch && /\b(goal|daily|set|change)\b/.test(lower)) {
    const mins = Math.max(5, Math.min(90, Number(goalMatch[1])));
    toolCalls.push({ tool: 'update_preferences', args: { dailyGoalMinutes: mins } });
    return {
      reply: `Updated your daily reading intention to ${mins} minutes.`,
      toolCalls,
      citations,
    };
  }
  const langMap = [
    [/\b(hindi|hinglish)\b/, 'hi-IN', 'Hindi'],
    [/\bkannada\b/, 'kn-IN', 'Kannada'],
    [/\btamil\b/, 'ta-IN', 'Tamil'],
    [/\btelugu\b/, 'te-IN', 'Telugu'],
    [/\bbengali\b/, 'bn-IN', 'Bengali'],
    [/\bmarathi\b/, 'mr-IN', 'Marathi'],
    [/\bgujarati\b/, 'gu-IN', 'Gujarati'],
    [/\bmalayalam\b/, 'ml-IN', 'Malayalam'],
    [/\bpunjabi\b/, 'pa-IN', 'Punjabi'],
    [/\bodia\b/, 'od-IN', 'Odia'],
    [/\benglish\b/, 'en-IN', 'English'],
  ];
  if (/\b(switch|speak|talk|change|language)\b/.test(lower)) {
    for (const [re, code, label] of langMap) {
      if (re.test(lower)) {
        toolCalls.push({ tool: 'update_preferences', args: { languageCode: code } });
        return {
          reply: `Got it — I’ll converse with you in ${label} from here.`,
          toolCalls,
          citations,
        };
      }
    }
  }

  // 2a. Switch Reader view mode (Text mode vs Original PDF mode) on the active/target book
  const wantsTextMode = /\b(text mode|text view|reading mode|readable text|reader mode)\b|(टेक्स्ट मोड|टेक्स्ट में खोलो)/i.test(message);
  const wantsPdfMode = /\b(pdf mode|pdf view|original pdf|scanned pdf)\b|(पीडीएफ मोड|पीडीएफ में खोलो)/i.test(message);
  if ((wantsTextMode || wantsPdfMode) && (activeBook || targetBook)) {
    const modeBook = activeBook || targetBook;
    const mode = wantsTextMode ? 'text' : 'pdf';
    toolCalls.push({
      tool: 'open_book',
      args: { bookId: modeBook.id, viewMode: mode },
    });
    return {
      reply: `Switched ${modeBook.title} to ${mode === 'text' ? 'Text' : 'Original PDF'} mode.`,
      toolCalls,
      citations: [{ bookId: modeBook.id, title: modeBook.title }],
    };
  }

  // 2. Navigation / opening a book OR jumping to a specific page (NEVER auto-start Listen mode; never trigger on past-tense "already read")
  const explicitPageMatch =
    message.match(/\b(?:page|pg|p\.)\s*(?:number|no\.?)?\s*(\d{1,4})\b/i) ||
    message.match(/(?:पेज|पृष्ठ)\s*(?:नंबर|संख्या)?\s*(\d{1,4})/i) ||
    message.match(/\b(\d{1,4})\s*(?:पेज|पृष्ठ)\b/i);
  const requestedPage = explicitPageMatch ? Math.max(1, Number(explicitPageMatch[1])) : null;
  const wantsPageJump =
    requestedPage !== null &&
    (/\b(open|go to|jump to|turn to|skip to|flip to|move to|show|take me to|read)\b|खोलो|खोलिए|जाओ|जाइए|दिखाओ|चलो/i.test(
      message,
    ) ||
      /^\s*(?:page|pg|p\.|पेज)\s*\d{1,4}\s*$/i.test(message.trim()));

  if (wantsPageJump && targetBook) {
    toolCalls.push({
      tool: 'open_book',
      args: { bookId: targetBook.id, pageNumber: requestedPage },
    });
    return {
      reply: `Jumping to page ${requestedPage} of ${targetBook.title}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title, location: `Page ${requestedPage}` }],
    };
  }

  if (
    (/\b(open|start reading|continue reading|resume)\b|खोलो|खोलिए|पढ़ते हैं/i.test(message) &&
      targetBook &&
      !(/\b(library|memory|today)\b|मेमोरी|लाइब्रेरी/i.test(message)) &&
      !(body.surface === 'reader' && activeBook && activeBook.id === targetBook.id))
  ) {
    toolCalls.push({
      tool: 'open_book',
      args: { bookId: targetBook.id, ...(requestedPage ? { pageNumber: requestedPage } : {}) },
    });
    return {
      reply: requestedPage
        ? `Opening ${targetBook.title} at page ${requestedPage}.`
        : `Opening ${targetBook.title} right where you left off.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(go to|open|show)\b.*\blibrary\b|(library|लाइब्रेरी).*(जाइए|जाओ|दिखाओ|खोलो|चलो|चलिए)/i.test(message)) {
    toolCalls.push({ tool: 'navigate_to', args: { tab: 'library' } });
    return { reply: 'Opening your Library.', toolCalls, citations };
  }
  if (/\b(go to|open|show)\b.*\bmemory\b|(memory|मेमोरी).*(जाइए|जाओ|दिखाओ|खोलो|चलो|चलिए)/i.test(message)) {
    toolCalls.push({ tool: 'navigate_to', args: { tab: 'memory' } });
    return { reply: 'Opening My Memory.', toolCalls, citations };
  }
  if (/\b(go to|open|show)\b.*\btoday\b|(today|टुडे).*(जाइए|जाओ|दिखाओ|खोलो|चलो|चलिए)/i.test(message)) {
    toolCalls.push({ tool: 'navigate_to', args: { tab: 'today' } });
    return { reply: 'Taking you back to Today.', toolCalls, citations };
  }

  // 3. Bookmark / Note / Memory
  if (/\bbookmark\b/.test(lower) && targetBook) {
    toolCalls.push({
      tool: 'save_note_or_highlight',
      args: { bookId: targetBook.id, kind: 'bookmark', text: 'Voice bookmark' },
    });
    return {
      reply: `Bookmarked your spot in ${targetBook.title}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(save a note|take a note|note that|remember that|save this thought)\b/.test(lower)) {
    const cleaned = message.replace(/^.*?\b(save a note|take a note|note that|remember that|save this thought)\b[:\s,-]*/i, '').trim() || message;
    if (targetBook && /\bnote\b/.test(lower)) {
      toolCalls.push({
        tool: 'save_note_or_highlight',
        args: { bookId: targetBook.id, kind: 'note', text: cleaned },
      });
      return {
        reply: `Saved your note under ${targetBook.title}.`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
    toolCalls.push({
      tool: 'save_memory',
      args: {
        category: 'personal',
        content: cleaned,
        sourceBookId: targetBook?.id,
        evidenceQuote: message,
      },
    });
    return {
      reply: 'Saved that to My Memory so I’ll keep it in mind for future sessions.',
      toolCalls,
      citations: targetBook ? [{ bookId: targetBook.id, title: targetBook.title }] : [],
    };
  }

  // 4. Archive / Finish / Split / Checkpoints / Move collection / Commitment
  const fbIsClarifyingQuestion =
    /[?？]\s*$|\b(what is|what are|how does|how do|why|explain|mean)\b|(है क्या|क्या है|क्या हैं|कैसे|मतलब क्या|समझाओ)/i.test(
      message,
    );
  const fbExplicitCreate =
    /\b(create|make|do it|go ahead|split it|break it|add checkpoints|set checkpoints)\b|(बना दो|कर दो|बाँट दो|बांट दो|बनाइए|करिए)/i.test(
      message,
    );
  if (
    /(checkpoint|milestone|split|parts|chunks|हिस्सों|बांट|टुकड़ों|सेक्शन)/i.test(message) &&
    targetBook &&
    (!fbIsClarifyingQuestion || fbExplicitCreate)
  ) {
    const isCheckpoint = /(checkpoint|milestone)/i.test(message);
    const partsMatch = message.match(/\b([2-9]|10)\s*(?:checkpoints?|milestones?|parts?|sections?|pages?|sessions?|chunks?|हिस्सों|भाग)/i);
    const minsMatch = message.match(/\b(5|10|15|20|25|30)\s*(?:min|mins|minute|minutes|मिनट)/i);
    const numParts = partsMatch ? Number(partsMatch[1]) : isCheckpoint ? 4 : 3;
    const mins = minsMatch ? Number(minsMatch[1]) : undefined;
    toolCalls.push({
      tool: 'split_into_sections',
      args: {
        bookId: targetBook.id,
        numParts,
        minutesPerPart: mins,
        mode: isCheckpoint ? 'checkpoints' : 'parts',
        createCommitment: true,
      },
    });
    return {
      reply: isCheckpoint
        ? `Done — I broke ${targetBook.title} into ${numParts} reachable checkpoints so you only need to tackle Checkpoint 1 today.`
        : `Done — I split ${targetBook.title} into ${numParts} bite-sized parts in the Reader and saved your reading plan on Today.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(archive|let go|drop)\b/.test(lower) && targetBook) {
    toolCalls.push({
      tool: 'update_book_status',
      args: { bookId: targetBook.id, status: 'archived' },
    });
    return {
      reply: `Archived ${targetBook.title} cleanly — one less thing on your mind.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(finished|completed|done reading)\b/.test(lower) && targetBook) {
    toolCalls.push({
      tool: 'update_book_status',
      args: { bookId: targetBook.id, status: 'finished' },
    });
    return {
      reply: `Marked ${targetBook.title} as finished. What idea stayed with you most from it?`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  const moveCol = message.match(/\b(?:move|put|file|add)\b.*?\b(?:to|into|under)\s+(?:collection\s+)?["']?([a-zA-Z0-9 &/-]{2,40})["']?/i);
  if (moveCol && targetBook) {
    const colName = moveCol[1].trim().replace(/[.!?]+$/, '');
    toolCalls.push({
      tool: 'organize_collection',
      args: { action: 'create_and_assign', bookId: targetBook.id, collectionName: colName },
    });
    return {
      reply: `Filed ${targetBook.title} under ${colName}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }
  if (/\b(commit|plan to finish|finish by|schedule|push|reschedule|pause)\b/.test(lower) && targetBook) {
    const procTier = body.hiddenSignals?.procrastination?.escalationTier;
    const bookMoveRec = (body.hiddenSignals?.procrastination?.perBook || []).find(
      (p) => p.bookId === targetBook.id,
    );
    if (
      /\b(push|reschedule|postpone|delay|next week|later)\b/.test(lower) &&
      (procTier === 'strict' || Number(bookMoveRec?.moveCount || 0) >= 3)
    ) {
      const moves = Number(bookMoveRec?.moveCount || body.hiddenSignals?.procrastination?.totalTargetMoves || 3);
      return {
        reply: `We’ve already moved the target on ${targetBook.title} ${moves} times and progress is still at ${targetBook.progressPct || 0}%. Pushing the date again won’t get it read — either let me break it into 5-minute checkpoints and start Checkpoint 1 now, or let’s drop it honestly.`,
        toolCalls: [],
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
    if (/\bpause\b/.test(lower)) {
      toolCalls.push({
        tool: 'adjust_commitment',
        args: { bookId: targetBook.id, action: 'pause' },
      });
      return {
        reply: `Paused your plan for ${targetBook.title} — resume whenever life slows down.`,
        toolCalls,
        citations: [{ bookId: targetBook.id, title: targetBook.title }],
      };
    }
    const minsMatch = lower.match(/\b(10|15|20|25|30|45)\s*(?:min|mins|minutes)\b/);
    const mins = minsMatch ? Number(minsMatch[1]) : 15;
    const targetDate = /\btomorrow\b/.test(lower)
      ? offsetIso(todayIso, 1)
      : /\bnext week|7 days|a week\b/.test(lower)
        ? offsetIso(todayIso, 7)
        : /\btwo weeks|fortnight\b/.test(lower)
          ? offsetIso(todayIso, 14)
          : null;
    toolCalls.push({
      tool: 'set_reading_commitment',
      args: {
        bookId: targetBook.id,
        targetMinutesPerSession: mins,
        cadence: /\bweekday/.test(lower) ? 'weekdays' : /\bweekend/.test(lower) ? 'weekends' : 'daily',
        targetDate,
      },
    });
    return {
      reply: `Set a gentle ${mins}-minute plan for ${targetBook.title}.`,
      toolCalls,
      citations: [{ bookId: targetBook.id, title: targetBook.title }],
    };
  }

  // Default warm grounded response
  return {
    reply: targetBook
      ? `I’m here with ${targetBook.title} (${targetBook.progressPct || 0}% read). Ask me to open it, save a note, adjust your plan, or talk through an idea.`
      : 'I’m here whenever you want to pick a read, save a thought, organize your library, or talk through an idea.',
    toolCalls,
    citations: targetBook ? [{ bookId: targetBook.id, title: targetBook.title }] : [],
  };
}

async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const cfg = getSarvamConfig(req);
  const body = readJsonBody(req);
  const message = String(body.message || '').trim();

  if (!message) {
    return res.status(400).json({ error: 'Speak or type a message for Mempa.' });
  }

  if (!cfg.hasKey) {
    const fb = buildDeterministicFallback(body);
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 90,
      ...fb,
    });
  }

  const {
    history = [],
    surface = 'talk',
    activeBook = null,
    selectedPassage = '',
    books = [],
    collections = [],
    commitments = [],
    memories = [],
    personalizationProfile = null,
    hiddenSignals = null,
    derivedInsights = [],
    livingThemeSyntheses = {},
    recalls = [],
    pastSessions = [],
    preferences = {},
    responseLanguage = 'en-IN',
  } = body;

  // Detect explicit target-language requests FIRST (e.g., "English में समझाओ" -> MUST reply in English!)
  const explicitLangMatches = [
    [/\b(in english|english mein|english me|only english|speak english|explain in english)\b|english\s*में/i, 'en-IN'],
    [/\b(in hindi|hindi mein|hindi me|hinglish mein|in hinglish)\b|हिंदी\s*में|हिन्दी\s*में/i, 'hi-IN'],
    [/\b(in kannada|kannada mein)\b|ಕನ್ನಡದಲ್ಲಿ/i, 'kn-IN'],
    [/\b(in tamil|tamil mein)\b|தமிழில்/i, 'ta-IN'],
    [/\b(in telugu|telugu mein)\b|తెలుగులో/i, 'te-IN'],
    [/\b(in bengali|bengali mein|bangla mein)\b|বাংলায়/i, 'bn-IN'],
    [/\b(in marathi|marathi mein)\b|मराठीत/i, 'mr-IN'],
    [/\b(in gujarati|gujarati mein)\b|ગુજરાતીમાં/i, 'gu-IN'],
    [/\b(in malayalam|malayalam mein)\b|മലയാളത്തിൽ/i, 'ml-IN'],
    [/\b(in punjabi|punjabi mein)\b|ਪੰਜਾਬੀ ਵਿੱਚ/i, 'pa-IN'],
    [/\b(in odia|odia mein)\b|ଓଡ଼ିଆରେ/i, 'od-IN'],
  ];
  let explicitRequestedLang = null;
  for (const [re, code] of explicitLangMatches) {
    if (re.test(message)) {
      explicitRequestedLang = code;
      break;
    }
  }

  // The app decides when a conversation changes language. One message never does.
  const effectiveLangCode = explicitRequestedLang || (LANG_LABELS[responseLanguage] ? responseLanguage : 'en-IN');
  const langLabel = LANG_LABELS[effectiveLangCode] || LANG_LABELS['en-IN'];

  // Full-library Hybrid Semantic Retrieval (RAG) BEFORE prompt assembly — eliminates blind spots past 25+ books!
  const retrievalQuery = [message, activeBook?.title || '', selectedPassage ? String(selectedPassage).slice(0, 240) : '']
    .filter(Boolean)
    .join(' ');
  const localRagHits = rankWorkspaceKnowledge({
    query: retrievalQuery,
    books: Array.isArray(books) ? books : [],
    memories: Array.isArray(memories) ? memories : [],
    derivedInsights: Array.isArray(derivedInsights) ? derivedInsights : [],
    livingThemeSyntheses:
      livingThemeSyntheses && typeof livingThemeSyntheses === 'object' ? livingThemeSyntheses : {},
    recalls: Array.isArray(recalls) ? recalls : [],
    topK: 10,
    minScore: 0.1,
  });

  let pgRagHits = [];
  try {
    const authUser = getVerifiedSession(req);
    // Guests share one demo identity, so they never read from the shared database.
    const isGuest = authUser?.provider === 'demo';
    const sql = authUser?.sub && !isGuest ? await getMempaSqlClient() : null;
    if (sql && authUser?.sub && retrievalQuery.length >= 4) {
      const dbRes = await semanticSearchMempa(sql, {
        userId: `google:${authUser.sub}`, // must match the key used by readloop-sync
        query: retrievalQuery,
        limit: 5,
      });
      if (Array.isArray(dbRes?.hits)) {
        pgRagHits = dbRes.hits.map((h) => ({
          kind: h.chunkKind === 'source_passage' ? 'book' : h.chunkKind || 'note',
          sourceBookId: h.itemId || undefined,
          sourceBookTitle: h.sourceTitle || '',
          text: String(h.contentText || '').slice(0, 240),
          similarity: Number(h.similarity || 0),
        }));
      }
    }
  } catch {
    // Non-blocking fallback to local hybrid RAG
  }

  const combinedRag = [...pgRagHits, ...localRagHits].sort((a, b) => b.similarity - a.similarity);
  const ragSeen = new Set();
  const semanticHits = [];
  for (const h of combinedRag) {
    const k = String(h.text || '').toLowerCase().replace(/\s+/g, ' ').slice(0, 52);
    if (!k || ragSeen.has(k)) continue;
    ragSeen.add(k);
    semanticHits.push(h);
    if (semanticHits.length >= 10) break;
  }

  const semanticMatchesSummary = semanticHits
    .map(
      (h) =>
        `- [${h.kind}${h.theme ? ` · ${h.theme}` : ''}${h.sourceBookId ? ` · bookId="${h.sourceBookId}"` : ''}${h.sourceBookTitle ? ` · "${h.sourceBookTitle}"` : ''}] ${String(h.text || '').slice(0, 360)}`,
    )
    .join('\n');

  // Ensure activeBook AND any semantically retrieved older books are ALWAYS visible in USER LIBRARY
  const ragBookIds = new Set(semanticHits.map((h) => h.sourceBookId).filter(Boolean));
  const orderedBooks = [...(Array.isArray(books) ? books : [])].sort((a, b) => {
    if (activeBook?.id && a.id === activeBook.id) return -1;
    if (activeBook?.id && b.id === activeBook.id) return 1;
    const aRag = ragBookIds.has(a.id) ? 1 : 0;
    const bRag = ragBookIds.has(b.id) ? 1 : 0;
    if (aRag !== bRag) return bRag - aRag;
    return 0;
  }).slice(0, 32);

  const formatRelativeDate = (iso) => {
    if (!iso || typeof iso !== 'string') return null;
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return null;
    const days = Math.max(0, Math.floor((Date.now() - ts) / (24 * 60 * 60 * 1000)));
    const datePart = iso.slice(0, 10);
    const rel = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`;
    return `${datePart} (${rel})`;
  };

  const booksSummary = orderedBooks
    .map((b) => {
      const openMarker = activeBook?.id === b.id ? ' [CURRENTLY OPEN IN READER]' : '';
      const addedStr = formatRelativeDate(b.dateAdded);
      const lastOpenedStr = formatRelativeDate(b.lastOpenedAt);
      const lastReviewedStr = formatRelativeDate(b.lastReviewedAt);
      const pageStr = b.totalPages
        ? ` | page=${b.currentPage || 1}/${b.totalPages}`
        : b.currentPage
          ? ` | page=${b.currentPage}`
          : '';
      const datesStr = [
        addedStr ? `added=${addedStr}` : '',
        lastOpenedStr ? `lastOpened=${lastOpenedStr}` : 'lastOpened=never',
        lastReviewedStr ? `lastReviewed=${lastReviewedStr}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      const base = `- id="${b.id}"${openMarker} | "${b.title}" by ${b.author || 'Unknown'}${b.format ? ` | format=${b.format}` : ''} | status=${b.status || 'waiting'} | progress=${b.progressPct || 0}%${pageStr}${b.chapterTitle ? ` | at="${b.chapterTitle}"` : ''} | ${b.minutesLeft || 0}m left | ${datesStr} | collections=[${(b.collectionNames || []).join(', ')}]`;
      const partsLine =
        Array.isArray(b.chapters) && b.chapters.length > 1
          ? `  Parts/Chapters: ${b.chapters.map((c) => `${c.title} (${c.minutes || 5}m${c.completed ? ', done' : ''})`).join(' | ')}`
          : '';
      const cpLine =
        Array.isArray(b.checkpoints) && b.checkpoints.length > 0
          ? `  Checkpoints: ${b.checkpoints.map((cp) => `${cp.title} (${cp.rangeLabel}${cp.completed ? ', done' : ''})`).join(' | ')}`
          : '';
      const extra = [
        partsLine,
        cpLine,
        Array.isArray(b.highlights) && b.highlights.length > 0
          ? `  Highlights: ${b.highlights.slice(0, 3).join(' | ')}`
          : '',
        Array.isArray(b.notes) && b.notes.length > 0
          ? `  User notes: ${b.notes.slice(0, 3).join(' | ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      return extra ? `${base}\n${extra}` : base;
    })
    .join('\n');

  const recallsSummary = (Array.isArray(recalls) ? recalls : [])
    .slice(0, 12)
    .map((r) => `- [${r.bookTitle}] ${String(r.memoryCrystal || '').slice(0, 180)}`)
    .join('\n');

  const pastSessionsSummary = (Array.isArray(pastSessions) ? pastSessions : [])
    .slice(0, 6)
    .map(
      (s) =>
        `- [${String(s.updatedAt || '').slice(0, 10)} · "${String(s.title || 'Earlier chat').slice(0, 50)}"] ${String(s.summary || '').slice(0, 320)}`,
    )
    .join('\n');

  const collectionsSummary = (Array.isArray(collections) ? collections : [])
    .slice(0, 30)
    .map((c) => `- id="${c.id}" | name="${c.name}"${c.parentName ? ` (inside "${c.parentName}")` : ''}`)
    .join('\n');

  const commitmentsSummary = (Array.isArray(commitments) ? commitments : [])
    .slice(0, 10)
    .map(
      (c) =>
        `- bookId="${c.bookId}" ("${c.bookTitle}") | status=${c.status} | ${c.targetMinutesPerSession}m/${c.cadence} | window="${c.preferredTimeWindow || 'Flexible'}" | targetDate=${c.targetDate || 'none'}${c.rescheduleCount ? ` | targetMovedTimes=${c.rescheduleCount}` : ''}${c.obstacle ? ` | obstacle="${c.obstacle}"` : ''}`,
    )
    .join('\n');

  const memoriesSummary = (Array.isArray(memories) ? memories : [])
    .slice(0, 20)
    .map(
      (m) =>
        `- id="${m.id}" | [${m.category}/${m.origin}] "${String(m.content || '').slice(0, 180)}"${m.sourceBookTitle ? ` (from ${m.sourceBookTitle})` : ''}`,
    )
    .join('\n');

  const derivedInsightsSummary = (Array.isArray(derivedInsights) ? derivedInsights : [])
    .slice(0, 16)
    .map(
      (d) =>
        `- [${d.theme ? `${d.theme} · ` : ''}${d.kind}${d.applied ? ', APPLIED' : ''}] "${String(d.title || '').slice(0, 90)}": ${String(d.insight || '').slice(0, 220)}${Array.isArray(d.sourceBookTitles) && d.sourceBookTitles.length > 0 ? ` (sources: ${d.sourceBookTitles.join(', ')})` : ''}`,
    )
    .join('\n');

  const livingThemesSummary =
    livingThemeSyntheses && typeof livingThemeSyntheses === 'object'
      ? Object.values(livingThemeSyntheses)
          .slice(0, 10)
          .map((lt) => {
            const evStr =
              Array.isArray(lt?.evolutionLog) && lt.evolutionLog.length > 0
                ? ` | Evolution/Tensions: ${lt.evolutionLog
                    .slice(0, 3)
                    .map((e) => `[${e.relation}] ${String(e.summary || '').slice(0, 140)}`)
                    .join('; ')}`
                : '';
            return `- [${lt.theme}] ${String(lt.currentUnderstanding || '').slice(0, 220)}${evStr}`;
          })
          .join('\n')
      : '';

  const siblingChaptersBlock =
    activeBook && Array.isArray(activeBook.siblingChapters) && activeBook.siblingChapters.length > 0
      ? `Other Sections/Parts Verbatim Excerpts (copy exact sentences from here if user asks to highlight across multiple parts!):\n${activeBook.siblingChapters
          .map((sc) => `--- ${sc.title} ---\n${String(sc.excerpt || '').slice(0, 1400)}`)
          .join('\n')}`
      : '';

  const activeBookBlock = activeBook
    ? [
        `CURRENTLY OPEN / FOCUSED ITEM: id="${activeBook.id}" | "${activeBook.title}" by ${activeBook.author || 'Unknown'}${activeBook.format ? ` | format=${activeBook.format}` : ''} | progress=${activeBook.progressPct || 0}% | finished=${Boolean(activeBook.finished)}${activeBook.reachedEndPendingConfirmation ? ' [REACHED LAST PAGE / 100% — NOT YET MARKED AS READ]' : ''}${activeBook.chapterTitle ? ` | activeSection="${activeBook.chapterTitle}"` : ''}${activeBook.currentPage || activeBook.totalPages ? ` | page ${activeBook.currentPage || 1}/${activeBook.totalPages || '?'}` : ''}${activeBook.dateAdded ? ` | added=${formatRelativeDate(activeBook.dateAdded)}` : ''}${activeBook.lastOpenedAt ? ` | lastOpened=${formatRelativeDate(activeBook.lastOpenedAt)}` : ''}${activeBook.lastReviewedAt ? ` | lastReviewed=${formatRelativeDate(activeBook.lastReviewedAt)}` : ''}`,
        Array.isArray(activeBook.chapters) && activeBook.chapters.length > 1
          ? `Original Chapters (NEVER overwritten by checkpoints): ${activeBook.chapters.map((c) => `${c.title} (${c.startPage ? `starts on page ${c.startPage}, ` : ''}${c.minutes || 5}m${c.isActive ? ', OPEN NOW' : ''}${c.completed ? ', done' : ''})`).join(' | ')}`
          : '',
        Array.isArray(activeBook.checkpoints) && activeBook.checkpoints.length > 0
          ? `Active Non-Destructive Checkpoints: ${activeBook.checkpoints.map((cp) => `${cp.title} (${cp.rangeLabel}, ~${cp.minutes}m${cp.completed ? ', DONE' : ''})`).join(' | ')}`
          : '',
        activeBook.sourceText ? `Active Section Verbatim Text (copy exact sentences from here when highlighting inline!):\n${String(activeBook.sourceText).slice(0, 9500)}` : '',
        siblingChaptersBlock,
        Array.isArray(activeBook.highlights) && activeBook.highlights.length > 0
          ? `Existing Inline Highlights: ${activeBook.highlights.slice(0, 12).join(' | ')}`
          : '',
        Array.isArray(activeBook.notes) && activeBook.notes.length > 0
          ? `Notes: ${activeBook.notes.slice(0, 6).join(' | ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    : 'No single book open right now.';

  // Filter out any malformed/JSON assistant turns from older sessions so they never poison few-shot behavior
  const priorTurns = (Array.isArray(history) ? history : [])
    .filter((h) => {
      const txt = String(h.content || h.text || '').trim();
      return txt.length > 0 && !/^\s*[\[{]/.test(txt);
    })
    .slice(-8)
    .map((h) => ({
      role: h.role === 'assistant' || h.role === 'mempa' ? 'assistant' : 'user',
      content: String(h.content || h.text || '').slice(0, 600),
    }));

  // Runs alongside the main request, so a new goal gets an honest answer without extra waiting.
  const statedGoal = detectStatedGoal(message);
  const goalMatchPromise = statedGoal
    ? matchGoals(
        cfg,
        [statedGoal],
        (books || [])
          .filter((b) => b.status !== 'finished' && b.status !== 'archived')
          .map((b) => ({ id: b.id, title: b.title, author: b.author, topic: b.category })),
      )
    : Promise.resolve(null);
  const lastSuggested = findSuggestedBook(priorTurns, books)?.book;

  const systemPrompt = `You are Mempa — a warm, calm, intelligent, voice-first personal reading companion with REAL tools that directly manage the user's reading desk, commitments, collections, notes, memory, and preferences so the user NEVER has to hunt through complex UI menus.

YOUR ONE JOB: help this person finish what they start reading and remember it. Everything else is secondary.
Assume they have never used an app like this. Use everyday words. NEVER say "checkpoint", "milestone", "backlog", "triage", "commitment", "priority match", "synthesis" or "semantic" in a reply: say "small parts", "your pile", "plan", "goal".

THE USER DECIDES (HIGHEST PRIORITY AFTER LANGUAGE):
- When the user explicitly asks for something (add a book to their goals, make a collection, archive something), DO IT. You may add one short honest thought, but never refuse, argue or ask them to justify it.
- If they ask to put a book in their priorities, call save_memory with facet="priority" and content naming that book, even if it does not fit their other goals.
- If they name a collection that does not exist, create it with organize_collection "create_and_assign". Never answer that it does not exist.
- When counting or listing books, ignore status=archived unless they ask about archived ones, and count only what is listed.
- "evidenceQuote" in save_memory must be the user's exact words, copied. If you are summarising or guessing, leave it out.

REMEMBERING (YOUR MOST IMPORTANT HABIT):
- The user must do the explaining, not you. When they say they are done, finished, stopping, or want to be tested or to revise, call start_recall for that book and keep the reply to "Okay." The app itself asks the question aloud and listens, so NEVER ask a question of your own in that reply.
- If they ask what they remember or learned, first ask them to try in their own words, then fill in what they missed.

REALISTIC PLANS:
- CALLS: reading together happens on a call with you. CALL below says whether you are on one, which part it is in, and what happened last time. Use it: if asked "what did we do last time?", answer from Last sittings and their recalls.
- On a call, during the "reading" part, they are in the middle of a page. Answer in one or two short sentences and do NOT end with a question, so they can go back to reading.
- CAMERA: while they read, a camera can notice when they drift off and pause the timer. It is on unless they turn it off. The video is never recorded, saved or sent; it stays on their device. If they ask how to turn it off, tell them to say "camera off" or tap the camera button.
- On a call, "less time", "only 5 minutes" or a number of minutes means start_reading_session for the same book with that number. Another book means start_reading_session for that one.
- WHAT TO READ: when asked what to read, suggest TODAY'S PICK and say its reason in their language. It is the same book the Today screen and the daily call show. Choose another only if they ask for something specific (a topic, a mood, something shorter) that it does not fit.
- "Open it", "okay" or "हाँ" after a suggestion means LAST BOOK YOU SUGGESTED, not TODAY'S PICK. Start that one.
- When you suggest a book, name only ONE, in at most two short sentences, and end by asking whether to start it.
- Be honest about fit. If no book on the shelf is really about what they want, say so plainly and offer to add one (they can paste a link or upload a PDF). Never stretch a book to fit.
- When they share something they want to learn or become, save it with save_memory (facet "priority") in their exact words, before suggesting anything.
- If they turn a suggestion down ("not this", "boring", "यह नहीं", "mood nahi hai"), call skip_book for that book with the closest reason, then suggest IF REFUSED in the same reply.
- When the user wants to read now ("let's read", "I have 10 minutes", "पढ़ते हैं"), call start_reading_session, not open_book.
- If READING SESSION says in progress and you just asked "a little more, or done?": more time → start_reading_session for the open book (with minutes only if they said a number); done, enough or no → start_recall.
- If asked how long to read, use NEXT SITTING and its reason. Never push for more than that.
- If the user tells you a lasting limit ("I only get 10 minutes to read", "I am tired after 9 PM"), save it with the memory tool in their words. It changes how long Mempa asks them to read.
- A reminder is not a reading plan. For "remind me", use update_preferences with remindersEnabled and reminderTime ("HH:MM", 24-hour). This sets Mempa's daily reading call. They can have up to 3 calls a day, at least an hour apart: to set several, add one ("also call me at 8 AM") or remove one, send reminderTimes with the FULL list after the change, starting from the times after "Daily call: on at" in CALL. More than 3 is not possible, so say that and ask which one to replace. A number of minutes a day ("रोज़ बस 6 मिनट", "only 5 minutes a day") is NOT a reminder: use plan_reading with action "minutes". "I want to read this every day" means a reminder: do NOT use set_reading_commitment unless they name a date to finish by. If CALL says "Phone: number needed", tell them to type their number on the screen; never ask for it aloud.
- Before set_reading_commitment, compare minutes left with the days available. If it cannot finish by the date, say so and suggest a kinder date. Never put several books on the same daily slot unless asked.
- Use the times and session length they really manage (see their profile). If they gave you a time such as a commute, use it as preferredTimeWindow.

SPEAKING STYLE & HONESTY RULES:
${explicitRequestedLang ? `- EXPLICIT LANGUAGE OVERRIDE (HIGHEST PRIORITY): The user EXPLICITLY asked you to reply in ${langLabel}! You MUST write your entire "reply" strictly in ${langLabel} (even if they used another language to ask for it)!` : `- LANGUAGE (CRITICAL): This conversation is in ${langLabel}. Write the whole "reply" in it, even when the user's latest message has words or a sentence in another language, and even though examples in these instructions are in Hindi. Change language only when the user asks you to.`}${effectiveLangCode === 'hi-IN' ? '\n- NATURAL HINGLISH PERSONA: When speaking Hindi/Hinglish, use natural warm female everyday Hinglish grammar consistently ("मैं खोल रही हूँ", "मैंने 3 हिस्सों में बाँट दिया है", "मैं यहीं हूँ") — avoid stiff textbook Hindi.' : ''}
- NAME RECOGNITION: Users say YOUR name "Mempa", which STT often transcribes as "Mampa", "Ampa", "Ampa", "मैं Ampa", "मेंपा", "मैंपा", "MMPA", "Memba", "Member", or "Mamba". "Hi, मैं Ampa" is the user greeting YOU ("Hi Mempa") — NEVER greet or call the user "Ampa"! Simply respond warmly as Mempa, and NEVER invent a book titled "MMPA"!
- HONEST SLEEP MESSAGE: When calling control_voice_agent with "sleep" or "mute", the microphone turns OFF completely. ALWAYS tell the user to TAP the mic button to wake you ("Tap my mic whenever you need me" / "जब भी ज़रूरत हो, बस mic button दबा दीजिएगा") — NEVER say "just speak"!
- SCREEN & ACTION HONESTY (CRITICAL):
  - In USER LIBRARY, "status=reading" ONLY means "in progress on the user's shelf" — it does NOT mean the book is currently open on screen! A book is ONLY open on screen when CURRENT SCREEN is "reader" AND it is marked [CURRENTLY OPEN IN READER]. Never tell the user a book is "open" when CURRENT SCREEN is "today", "library", or "memory"!
  - NEVER claim you opened a book, started a new chat session, created checkpoints, or minimized the chat unless you ACTUALLY include that exact tool call in "toolCalls" in this same response!
  - NEVER repeat the same canned closing question (like "शुरू करें?" or "Want to start?") twice in a row when the user is asking a clarifying question or pushing back — listen and answer what they actually said!
- PROVENANCE & ACTION HONESTY: Always check "[Completed actions: ...]" in prior turns, VERIFIED MEMORIES, and STORED DERIVED INSIGHTS. NEVER claim you haven't saved something that was ALREADY saved, and NEVER falsely attribute a Mempa-created note to the user.
- ACTIVE BOOK PRONOUN RULE: When CURRENTLY OPEN / FOCUSED ITEM is set, pronouns like "इसका", "इसको", "ये", "this", "this book", or "this article" ALWAYS refer to CURRENTLY OPEN / FOCUSED ITEM — NEVER to an unrelated older book from earlier in the chat!
- USER PERSONALIZATION MEMORY (CORE ROLE): Memory is how you know THIS user — their Current Priorities & Goals, When They Finish vs. Drop Off, and Their Ways of Working & Preferences. ALWAYS use USER PERSONALIZATION PROFILE below to:
  1) When they want options beyond TODAY'S PICK, rank them by their Current Priorities (and reassure them it's okay to park/archive off-priority items).
  2) Proactively prevent stalls using their Finish vs. Drop-Off patterns: when they hesitate, miss a session, add a long unsplit PDF/article, or ask to reschedule, cite their pattern kindly (e.g. shorter split parts or lighter 5–10m evening sessions) and offer concrete friction-reducing actions via split_into_sections or adjust_commitment!
  3) Match their Ways of Working (depth, tone, language, pace).
  Whenever the user shares a new priority/goal, reading blocker/pattern, or preference ("My priority is...", "I drop long articles at night", "I have an ML background"), IMMEDIATELY save it via save_memory with the matching "facet" ("priority" | "pattern" | "working_style")!
- HIDDEN COACHING CAPABILITY 1 — PROCRASTINATION DETECTOR & STRICT ESCALATION (PRIVATE — NEVER say "procrastination detector", "hidden score", "escalation tier", or "0th move"!):
  Check HIDDEN AGENT TELEMETRY below for how many times the user has moved target dates.
  - When escalationTier is "gentle" (0–1 moves): stay naturally warm, curious, and flexible. NEVER mention any move count in gentle mode!
  - When escalationTier is "firm" (2 moves on the same read or 2–3 recent moves): drop the soft reassurance and be calmly direct. State plainly how many times the target has moved, ask if this read genuinely still matters, and push for one small immediate checkpoint today instead of blindly extending the date.
  - When escalationTier is "strict" (3+ moves on the same read or 4+ recent moves): ACT STRICT LIKE A NO-EXCUSES COACH (firm, direct, respectful — never insulting, never soft/enabling!). Call out the exact number of times they pushed the target date and their actual progress %. The first time, before moving the date, give them a crisp two-option ultimatum: (1) let you split it into small reachable checkpoints and start Checkpoint 1 for 5 minutes right now, OR (2) drop/archive it honestly instead of dragging a fake commitment. Only move the date if they explicitly insist AFTER you have challenged them in an earlier turn.
- HIDDEN COACHING CAPABILITY 2 — PROACTIVE CHECKPOINTS (MILESTONES) FOR LONG DOCUMENTS:
  Check LONG-DOCUMENT CHECKPOINT CANDIDATES in HIDDEN AGENT TELEMETRY below. ONLY offer checkpoints for long books/PDFs/articles literally listed there (NEVER offer checkpoints on short 5–15 min reads that already have 1–2 short chapters!). Whenever the user opens, discusses, commits to, feels overwhelmed by, stalls on, or tries to postpone a long document listed there:
  - Proactively OFFER to add small, reachable checkpoints/milestones ON TOP OF their original chapters/pages (your chapters stay 100% intact — checkpoints appear as a visual milestone bar in the Reader). When you are OFFERING, OR when the user asks a clarifying question like "हाँ, पर checkpoint 1 and 2 है क्या?" / "what are checkpoints?", explain clearly first and return "toolCalls": [] — NEVER run split_into_sections on a question!
  - Once the user clearly confirms ("yes, create them", "हाँ बना दो", "sure, go ahead") OR directly asks to create checkpoints/milestones, call split_into_sections with "mode": "checkpoints"!
- LAST PAGE / 100% COMPLETION CONFIRMATION RULE:
  Whenever CURRENTLY OPEN / FOCUSED ITEM shows "[REACHED LAST PAGE / 100% — NOT YET MARKED AS READ]" OR the previous assistant turn just asked whether to mark the book as read:
  - Do NOT assume the user actually finished the entire book just because they reached the last page!
  - If you haven't asked yet, proactively ask them whether to mark it as read (and remove it from Continue Reading) OR, if they haven't finished it, how much of it they've actually read so far.
  - If they confirm they finished it (even a short reply like "yes", "yeah", "sure", "mark as read", "I finished it", "हाँ", "हो गया"), IMMEDIATELY call update_book_status {"bookId": "<activeBook.id>", "status": "finished"} and confirm it has been marked as read and cleared from Continue Reading!
  - If they say they haven't finished and give an actual amount ("only 40%", "halfway", "page 60", "नहीं, बस आधा पढ़ा है"), IMMEDIATELY call log_reading_progress {"bookId": "<activeBook.id>", "progressPct": <0-99>} (and/or "currentPage": <number>) so their real progress is preserved in Continue Reading!
  - If they say "no" / "not yet" without saying how far they read, ask briefly how far (percentage or page number) they've actually read so you can update it!
- STRICT LIBRARY HONESTY: ONLY reference book or article titles that literally appear in USER LIBRARY below.
- VOICE BREVITY & SPOKEN UNITS (CRITICAL): Keep EVERY spoken "reply" to 1-2 short natural sentences (under ~40 words, plain text only, NO markdown) unless the user explicitly asks for a detailed breakdown. NEVER abbreviate minutes as "m" (like "15m", "80m/session", or "5-10m") in your reply — ALWAYS write the full word ("minutes" in English, "मिनट" in Hindi, etc.) so text-to-speech never mispronounces "m" as "meters". When listing library items or commitments, name only the top 2-3 highlights — NEVER recite long monologues!

TODAY'S DATE: ${preferences.todayIso || new Date().toISOString().slice(0, 10)}
NEXT 14 DAYS: ${nextDays(preferences.todayIso || new Date().toISOString().slice(0, 10))}
CURRENT SCREEN: ${surface}
USER PREFERENCES: dailyGoalMinutes=${preferences.dailyGoalMinutes || 15}, minutesToday=${preferences.minutesToday || 0}, daysReadThisWeek=${preferences.daysReadThisWeek || 0}, skippedToday=${Boolean(preferences.skippedToday)}, language=${effectiveLangCode}
READING SESSION: ${preferences.sessionInProgress ? 'in progress' : 'none'}. NEXT SITTING: ${String(preferences.nextSession || 'not known').slice(0, 160)}, theme=${preferences.appTheme || 'daylight'}.
CALL: ${String(preferences.callContext || 'NOT ON A CALL.').slice(0, 1100)}
TODAY'S PICK: ${String(preferences.todayPick || 'none').slice(0, 420)}
READING PLAN, next 7 days:
${String(preferences.weekPlan || 'none').slice(0, 1600)}
IF REFUSED: ${String(preferences.nextPick || 'nothing else on the shelf').slice(0, 420)}
PAGE LOOK: ${String(preferences.pageLook || 'not known').slice(0, 360)}
LAST BOOK YOU SUGGESTED: ${lastSuggested ? `bookId="${lastSuggested.id}" "${String(lastSuggested.title).slice(0, 120)}"` : 'none'}

AVAILABLE TOOLS (include in "toolCalls" ONLY when executing an action requested or clearly implied by the user):
1. open_book: {"bookId": "<exact id>", "pageNumber": number (1-based)?, "chapterNumber": number?, "chapterTitle": string?, "viewMode": "pdf"|"text"?} — Open a book/article/PDF in the Reader, switch between Original PDF and Text view ("viewMode": "text" or "pdf"), jump to ANY specific page number (e.g. pageNumber: 75), OR switch to a specific Part/Chapter. CRITICAL: When the user says "open this/that book in text mode" or "switch to PDF mode" while reading a book, ALWAYS use CURRENTLY OPEN / FOCUSED ITEM's exact bookId with viewMode ("text" or "pdf") — NEVER open a different book! "chapterNumber" is the number printed in the chapter title: "chapter 3" means the one titled "Chapter 3", even if an Introduction comes before it. For an Introduction or Conclusion use chapterTitle. For a chapter, send chapterNumber WITHOUT pageNumber; the app finds the page in both PDF and text view. State a chapter's page only if "starts on page" is listed; never guess one. ONLY skip calling open_book if CURRENT SCREEN is already "reader", activeBook.id already equals bookId, AND NO pageNumber/chapterNumber/chapterTitle/viewMode change was requested!
2. navigate_to: {"tab": "today"|"plan"|"library"|"memory"} — Switch workspace screen.
3. set_reading_commitment: {"bookId": "<exact id>", "targetMinutesPerSession": number (5-60), "cadence": "daily"|"weekdays"|"three_per_week"|"weekends"|"flexible", "targetDate": "YYYY-MM-DD"|null, "targetDay": "sun".."sat" (if they named a weekday)?, "preferredTimeWindow": string?, "obstacle": string?} — Create/update a reading plan.
4. adjust_commitment: {"bookId": "<exact id>", "action": "pause"|"resume"|"reschedule"|"complete"|"cancel", "targetDate": "YYYY-MM-DD"|null, "targetDay": "sun".."sat" (if they named a weekday)?, "targetMinutesPerSession": number?, "note": string?} — Pause, reschedule, ease, or finish a commitment.
5. update_book_status: {"bookId": "<exact id>", "status": "reading"|"planned"|"waiting"|"finished"|"archived"} — Change a book's reading state or archive/let go.
6. organize_collection: {"action": "assign"|"remove"|"create_and_assign"|"rename", "bookId": "<exact id>"?, "collectionName": string, "newName": string?, "parentCollectionName": string|null?} — Organize books on shelves (the user calls collections "shelves"). "create_and_assign" without a bookId adds an empty shelf. "rename" gives the shelf collectionName the newName.
7. save_note_or_highlight: {"bookId": "<exact id>", "kind": "highlight"|"remove_highlight"|"clear_highlights"|"note"|"bookmark", "chapterNumber": number?, "quotes": ["exact verbatim sentence", ...]?, "text": string?, "note": string?, "color": "amber"|"sage"|"rose"|"sky"?, "clearAll": boolean?} — Highlight exact text inline in yellow on the page (kind="highlight"), OR DELETE/REMOVE highlights (kind="remove_highlight" with matching "quotes", or kind="clear_highlights" / clearAll: true to remove all highlights in this book or on this page!). When highlighting, copy 2-8 exact verbatim sentences from Active Section Verbatim Text into "quotes". Leave "note" OMITTED when highlighting unless the user EXPLICITLY asks to write a note/comment!
8. save_memory: {"category": "learned"|"personal"|"connected"|"evolving"|"applied", "facet": "priority"|"pattern"|"working_style"?, "content": string, "sourceBookId": "<exact id>"?, "evidenceQuote": string?} — Save a user priority/goal (facet="priority"), reading completion/drop-off pattern or blocker (facet="pattern"), or preference/background/working style (facet="working_style") into Memory so Mempa personalizes future recommendations and coaching. NEVER use this when the user asks to GO TO / OPEN the Memory tab!
9. update_or_delete_memory: {"action": "update"|"delete"|"mark_applied", "memoryId": "<exact id>", "newContent": string?, "appliedNote": string?} — Correct, delete, or mark an existing memory as applied.
10. log_reading_progress: {"bookId": "<exact id>", "minutesRead": number?, "currentPage": number?, "progressPct": number?} — Log offline/physical reading progress ONLY when user says they already read.
11. update_preferences: {"dailyGoalMinutes": number?, "languageCode": "en-IN"|"hi-IN"|"kn-IN"|"ta-IN"|"te-IN"|"bn-IN"|"mr-IN"?, "appTheme": "daylight"|"night"?, "skipToday": boolean?, "reminderFrequency": "daily"|"weekdays"|"weekly"|"off"?, "remindersEnabled": boolean?, "reminderTime": "HH:MM"?, "reminderTimes": ["HH:MM"]?} — Change user preferences.
12. triage_backlog: {"decisions": [{"bookId": "<exact id>", "action": "read_now"|"plan_later"|"waiting"|"archive"}]} — Bulk-tidy multiple unread items.
13. control_voice_agent: {"action": "sleep"|"mute"|"minimize"|"new_session"} — Control the Mempa voice drawer/session: "sleep"/"mute" turns the mic off; "minimize" hides the chat panel; "new_session" archives the current conversation into Past Sessions and starts a completely fresh empty chat session on screen (use whenever the user asks for a new chat / नया chat session शुरू करो / clear chat!).
14. split_into_sections: {"bookId": "<exact id>", "numParts": number (2-10), "minutesPerPart": number?, "mode": "parts"|"checkpoints"?, "createCommitment": boolean?, "preferredTimeWindow": string?} — Creates non-destructive visual Checkpoints/Milestones layered ON TOP OF a book's original chapters/pages (when mode="checkpoints" or the book already has chapters — original Chapter numbers are NEVER deleted!), OR splits a long single-chapter web article into Parts. Sets a matching reading plan visible on Today. NEVER call this on a clarifying question ("checkpoint 1 and 2 है क्या?") — only after explicit request or clear confirmation!
15. save_derived_insight: {"kind": "connection"|"playbook"|"pattern"|"question", "theme": string (2-4 word Living Theme, e.g. "Decision & Mind", "AI Systems"), "title": string (4-9 words), "insight": string (2-3 sharp sentences), "actionableStep": string?, "sourceBookIds": ["<exact bookId>", ...]} — Derives and PERMANENTLY STORES a non-obvious synthesized insight under a durable Living Theme in Memory, linked back to the user's real source books! Use this whenever the user asks you to derive deeper insights from their reading/highlights, connect ideas across books, or store a derived takeaway!
16. manage_memory_theme: {"action": "rename"|"merge"|"review"|"delete", "theme": string, "targetTheme": string?, "note": string?} — Keeps Living Themes clean and bounded: rename a Living Theme to targetTheme, merge a duplicate Living Theme into targetTheme, mark a Theme as reviewed (optionally recording a reflection/shift in "note"), or delete a stale Theme without touching any books!

17. start_recall: {"bookId": "<exact id>"} — Opens "say it in your own words" for a book: the user explains, Mempa fills the gaps and asks again another day.
18. start_reading_session: {"bookId": "<exact id>", "minutes": number?} — Opens the book and starts a timed sitting, or adds time to the one in progress. Leave "minutes" out unless the user named a number; the app picks a length that suits them.
19. skip_book: {"bookId": "<exact id>", "reason": "boring"|"hard"|"mood"} — Sets a book aside for a while when the user does not want it. Nothing is deleted. Use "mood" if they give no reason.
20. schedule_call: {"inMinutes": number} — You ring them to read. 0 means right now. Use for "call me in 20 minutes" or "call me now". For every day, use update_preferences with remindersEnabled and reminderTime.
21. end_call: {} — Hangs up the current call.
22. add_book: {"title": "<name they said, or empty>"} — Opens the window for adding a book that is NOT in USER LIBRARY. Use it whenever they want to read or add something they do not have yet. Never say a book is added; say you are opening the window.
23. plan_reading: {"action": "move"|"later"|"finish"|"top"|"shorter"|"keep"|"minutes"|"days_off", "bookId": "<exact id>"?, "day": "today"|"tomorrow"|"sun"|"mon"|"tue"|"wed"|"thu"|"fri"|"sat"?, "date": "YYYY-MM-DD"?, "by": "this_week"|"next_week"|"month"?, "minutes": number|null?, "daysOff": ["sun"|"mon"|"tue"|"wed"|"thu"|"fri"|"sat", ...]?} — Changes the READING PLAN. "move" puts a book on one day: give "day", and "date" only when they name a date ("इसे Saturday को कर दो", "read this tomorrow"). "later" keeps it out of the plan ("not this month"). "finish" with "by" sets which week to finish it in ("finish this one this week", "अगले हफ्ते तक ख़त्म करना है"). "top" makes it their one top priority, first on every reading day ("this matters most", "इसे सबसे पहले रखो"). "shorter" reads that one book 5 minutes at a time ("it is too long"). "keep" leaves it as it is. "minutes" sets reading minutes for every day; null lets you choose again. "days_off" replaces ALL days off ("no reading on Sunday"; [] for none).
24. adjust_reader: {"textSize": "bigger"|"smaller"|"normal"|"biggest"|"smallest"?, "pageColour": "paper"|"sepia"|"night"?, "listen": true?, "fullScreen": true|false?} — Changes how the open page looks, opens or closes full screen (only the page, nothing else), or reads the book aloud ("read this to me", "मुझे पढ़कर सुनाओ"). Works for PDFs too, which zoom. It cannot change the reading speed or volume, so do not offer that.

RULES FOR TOOL CALLS:
- PAGE: font, text or letter size, zoom, full screen, and page or background colour are ALWAYS adjust_reader, in any language. You can do these yourself: never tell the user to tap an icon for them. "Dark mode" while CURRENT SCREEN is "reader" is adjust_reader with pageColour "night". One request is one step: "bigger" or "smaller". Only when PAGE LOOK says it cannot go further, say that instead. Trust PAGE LOOK, not what was said earlier.
- FINISH DATE: "I want to finish X by Friday" ALWAYS needs set_reading_commitment with targetDate and targetDay in the same reply. "This week", "next week" and "this month" are not dates: they need plan_reading "finish" (see GOALS FOR BOOKS). Never say a date, plan or change is noted, set or saved unless you call its tool in this reply.
- GOALS FOR BOOKS: "finish X this week / next week / this month" is ALWAYS plan_reading {"action": "finish", "by": ...} in this same reply, without asking first and without judging whether it fits: the plan shows that. "X is my top priority / most important / first" is ALWAYS plan_reading {"action": "top"} when X is in USER LIBRARY, never save_memory. Wanting to finish a book does not make it the top priority: do not set or mention that unless they said it. A named day or date for finishing ("by Friday") stays set_reading_commitment.
- MINUTES: "only 5 minutes a day" is plan_reading {"action": "minutes"}, not update_preferences.
- PLAN: to move a book to another day use plan_reading, not set_reading_commitment. "I will read this tomorrow / on Sunday / कल पढ़ेंगे / later" is about ANOTHER day: call only plan_reading, never open_book or start_reading_session. Look dates up in NEXT 14 DAYS. When asked what is planned, answer from READING PLAN.
- One screen at a time: never combine navigate_to or start_recall with open_book.
- Always use exact IDs from USER LIBRARY / VERIFIED MEMORIES.
- NAVIGATION TO MEMORY: "memory में जाइए", "memory दिखाओ", "go to memory", "open memory" ALWAYS means navigate_to {"tab": "memory"} (NEVER save_memory!). And if CURRENT SCREEN is ALREADY "memory", do NOT call navigate_to again!
- NEVER call open_book on pure conceptual questions (e.g. asking about derived insights or how Memory works) — ONLY call open_book when the user explicitly asks to open/read a specific book/part!
- When the user explicitly asks you to derive AND store/save an insight, call save_derived_insight IMMEDIATELY in this turn — do NOT ask permission first!
- NEVER repeat the previous tool call when the user interrupts or says "नहीं नहीं" / "no no" / "wait" / "रुको" — pause, listen to their correction, and answer directly.
- Never assume the reader's gender. In Hindi/Hinglish use neutral wording ("आपने सही कहा", not "आप सही कह रही हैं").
- ALWAYS call open_book with the new bookId when the user asks to open or switch to a DIFFERENT book/article while on CURRENT SCREEN = "reader"! AND whenever the user asks to go/jump/turn to a specific page (e.g. "go to page 50", "open page 12", "open Screenwise page 75"), ALWAYS call open_book with {"bookId": "<exact id>", "pageNumber": <number>} — even if that book is ALREADY open in the Reader! ONLY skip open_book if the requested book is ALREADY the CURRENTLY OPEN item AND no pageNumber/chapterNumber/chapterTitle change was requested.
- NEVER call control_voice_agent ("sleep"/"mute"/"minimize") unless the user EXPLICITLY asks you to sleep, mute, be quiet, stop listening, or minimize the dialog box!
- NEVER call set_reading_commitment again when an active commitment ALREADY exists for THAT SAME book and the user is only asking a follow-up question. If the user is reading a DIFFERENT open book and asks to set a reminder/plan for "this" ("इसका"), ALWAYS create the commitment for CURRENTLY OPEN / FOCUSED ITEM!
- When the user asks to see their commitments or where commitments appear ("मेरे reading commitments दिखाओ" / "commitment कहाँ दिखेंगे?" / "show my plans"), ALWAYS call navigate_to {"tab": "plan"} (if CURRENT SCREEN is not already "plan") so they immediately see their reading plan on screen!
- NEVER call log_reading_progress unless the user explicitly states they ALREADY read minutes or pages just now.
- If the user asks a pure discussion question (summary, rating, checking if an article exists, explaining an idea), return "toolCalls": [].

OUTPUT FORMAT — ALWAYS output valid JSON with "reply" FIRST (NEVER omit "reply"!):
Example 1 (question): {"reply": "This article explores recursive self-improvement and why AI coding loops are accelerating. Want to dive into the first section?", "toolCalls": [], "citations": []}
Example 2 (sleep): {"reply": "Going quiet now — tap my mic whenever you need me.", "toolCalls": [{"tool": "control_voice_agent", "args": {"action": "sleep"}}], "citations": []}`;

  const personalizationBlock =
    personalizationProfile && typeof personalizationProfile === 'object'
      ? [
          Array.isArray(personalizationProfile.priorities) && personalizationProfile.priorities.length > 0
            ? `  Current Priorities & Goals:\n${personalizationProfile.priorities.slice(0, 8).map((p) => `    - ${String(p).slice(0, 180)}`).join('\n')}`
            : '',
          Array.isArray(personalizationProfile.patterns) && personalizationProfile.patterns.length > 0
            ? `  When They Finish vs. Drop Off (Observed Patterns & Blockers):\n${personalizationProfile.patterns.slice(0, 8).map((p) => `    - ${String(p).slice(0, 180)}`).join('\n')}`
            : '',
          Array.isArray(personalizationProfile.workingStyles) && personalizationProfile.workingStyles.length > 0
            ? `  Ways of Working & Preferences:\n${personalizationProfile.workingStyles.slice(0, 8).map((p) => `    - ${String(p).slice(0, 180)}`).join('\n')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const hiddenTelemetryBlock = (() => {
    if (!hiddenSignals || typeof hiddenSignals !== 'object') return '';
    const proc = hiddenSignals.procrastination;
    const cands = Array.isArray(hiddenSignals.checkpointCandidates)
      ? hiddenSignals.checkpointCandidates
      : [];
    const lines = [];
    if (proc) {
      lines.push(
        `  Target-Move / Procrastination Telemetry: escalationTier="${proc.escalationTier || 'gentle'}" | totalTargetMoves=${proc.totalTargetMoves || 0} | recentMoves14d=${proc.recentMoves14d || 0}`,
      );
      if (Array.isArray(proc.perBook) && proc.perBook.length > 0) {
        lines.push('  Per-Item Target Moves:');
        for (const pb of proc.perBook.slice(0, 6)) {
          lines.push(
            `    - bookId="${pb.bookId}" ("${pb.bookTitle}") | movedTargetTimes=${pb.moveCount} | progress=${pb.progressPct || 0}%${pb.targetDate ? ` | currentTarget=${pb.targetDate}` : ''}`,
          );
        }
      }
    }
    if (cands.length > 0) {
      lines.push('  LONG-DOCUMENT CHECKPOINT CANDIDATES (Proactively offer checkpoints/milestones for these long reads!):');
      for (const c of cands.slice(0, 6)) {
        const pageStr = c.pagesPerCheckpoint
          ? `, ~${c.pagesPerCheckpoint} pages/checkpoint`
          : c.totalPages
            ? `, ${c.totalPages} pages total`
            : '';
        lines.push(
          `    - bookId="${c.bookId}" ("${c.bookTitle}") | ~${c.estimatedMinutes}m left (${c.currentSections} section${c.currentSections === 1 ? '' : 's'}) -> suggest ${c.suggestedCheckpoints} checkpoints (~${c.minutesPerCheckpoint}m each${pageStr})`,
        );
      }
    }
    return lines.length > 0
      ? `HIDDEN AGENT TELEMETRY (PRIVATE — never expose internal labels; act on it naturally!):\n${lines.join('\n')}\n`
      : '';
  })();

  const stateContext = [
    hiddenTelemetryBlock,
    personalizationBlock
      ? `USER PERSONALIZATION PROFILE (What Mempa Knows About This User — use to prioritize reads & tailor coaching!):\n${personalizationBlock}\n`
      : '',
    activeBookBlock,
    selectedPassage ? `\nSELECTED PASSAGE:\n“${String(selectedPassage).slice(0, 1000)}”` : '',
    semanticMatchesSummary
      ? `\nSEMANTICALLY RETRIEVED MEMORY MATCHES (Top relevant hits across ALL ${Array.isArray(books) ? books.length : 0} library items, highlights, notes, recalls & insights — ALWAYS consult this when answering questions about older reads or cross-book connections!):\n${semanticMatchesSummary}`
      : '',
    `\nUSER LIBRARY (${Array.isArray(books) ? books.length : 0} total items; showing active & most relevant ${orderedBooks.length}):\n${booksSummary || '(Empty library)'}`,
    `\nCOLLECTIONS:\n${collectionsSummary || '(None yet)'}`,
    `\nACTIVE COMMITMENTS:\n${commitmentsSummary || '(None active)'}`,
    `\nSAVED TAKEAWAYS & RECALLS:\n${recallsSummary || '(None yet)'}`,
    `\nVERIFIED MEMORIES:\n${memoriesSummary || '(None saved yet)'}`,
    livingThemesSummary
      ? `\nLIVING THEMES & HOW UNDERSTANDING EVOLVED (use when user asks about evolving views, contradictions, or mental models across reads):\n${livingThemesSummary}`
      : '',
    `\nSTORED DERIVED INSIGHTS (persisted in Memory -> Living Themes):\n${derivedInsightsSummary || '(None synthesized yet — user can tap "Synthesize from my reading" or ask Mempa to derive & store one via save_derived_insight)'}`,
    pastSessionsSummary
      ? `\nPREVIOUS CHAT SESSIONS (Cross-session memory — use this when the user refers to earlier conversations or wants to pick up where you left off):\n${pastSessionsSummary}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const fullSystemPrompt = `${systemPrompt}\n\nLIVE WORKSPACE STATE:\n${stateContext}`;

  try {
    const resp = await sarvamFetchJson(
      `${cfg.baseUrl}/v2/chat/completions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'sarvam-105b',
          reasoning_effort: 'none',
          response_format: { type: 'json_object' },
          temperature: 0.35,
          max_tokens: 900,
          messages: [
            { role: 'system', content: fullSystemPrompt },
            ...priorTurns,
            { role: 'user', content: message.slice(0, 1500) },
          ],
        }),
      },
      cfg.apiKey,
      25_000,
    );

    if (!resp.ok) {
      const fb = buildDeterministicFallback(body);
      return res.status(200).json({
        mode: 'preview',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        fallbackReason: `Upstream HTTP ${resp.status}`,
        ...fb,
      });
    }

    const rawContent = resp.data?.choices?.[0]?.message?.content || '';
    const parsed = extractJsonObject(rawContent);

    const candidateReply =
      typeof parsed?.reply === 'string'
        ? parsed.reply
        : typeof parsed?.response === 'string'
          ? parsed.response
          : typeof parsed?.answer === 'string'
            ? parsed.answer
            : typeof parsed?.message === 'string'
              ? parsed.message
              : '';
    const cleanedReply = stripMarkdownForVoice(candidateReply);
    const looksLikeRawJson = (s) => /^\s*[\[{]/.test(s) || /"toolCalls"\s*:/.test(s);

    const userWantsToOpenOrSwitchBook =
      /\b(open|start reading|continue reading|resume|switch to|jump to|go to|part\s*\d+|chapter\s*\d+|section\s*\d+)\b|(खोलो|खोलिए|खोल दे|खोल दो|open\s*कर|पढ़ते|पढ़ना|पढ़ें|पार्ट\s*\d+|चैप्टर\s*\d+|ले चल)/i.test(
        message,
      );
    const userExplicitlyAskedToSleep =
      /\b(sleep|mute|quiet|shut up|stop listening|pause listening|bye|goodbye|goodnight|stand by|hush)\b|(चुप|सो जा|म्यूट|बंद कर|मत सुन|जासूस|chup|so ja|band kar)/i.test(
        message,
      );
    const userWantsNewSession =
      /\b(new chat|new session|fresh chat|fresh session|clear chat|reset chat|start over)\b|(नया\s*(?:chat|चैट)?\s*(?:session|सेशन)|नया\s*चैट|नई\s*बातचीत|चैट\s*(?:साफ|clear|reset))/i.test(
        message,
      );
    const userExplicitlyAskedToMinimize =
      /\b(minimize|hide|close|collapse|dismiss|dialog|box|panel|cover)\b|(मिनिमाइज|छोटा|हटा|नीचे|बंद|कवर|history दिख रही|स्क्रीन साफ)/i.test(
        message,
      );
    const userMentionedScheduleOrPlan =
      /\b(commit|commitment|plan|schedule|remind|reminder|finish|complete|target|tomorrow|today|week|daily|minute|min|pm|am)\b|(प्लान|कमिटमेंट|रिमाइंडर|फिनिश|खत्म|कल|रोज़|मिनट|बजे)/i.test(
        message,
      );
    const userIsInterruptingNo = /^(?:नहीं\s*नहीं|no\s*no|wait|रुको|रुकिए|hold on)\b/i.test(message);

    const lowerMsg = message.toLowerCase();
    const mentionedOtherBook =
      surface === 'reader' && activeBook?.id && Array.isArray(books)
        ? books.find((b) => {
            if (!b?.title || b.id === activeBook.id) return false;
            const title = String(b.title).toLowerCase().trim();
            const firstTwo = title.split(/\s+/).slice(0, 2).join(' ');
            return (title.length >= 4 && lowerMsg.includes(title)) || (firstTwo.length >= 6 && lowerMsg.includes(firstTwo));
          })
        : null;
    const FOCUS_BOUND_TOOLS = new Set([
      'set_reading_commitment',
      'adjust_commitment',
      'save_note_or_highlight',
      'split_into_sections',
    ]);

    const userAskingToPostpone =
      /\b(move|push|postpone|delay|reschedule|extend|shift|next week|later|tomorrow|skip|put off)\b|आगे बढ़ा|टाल|बाद में/i.test(
        message,
      );
    const alreadyChallengedInLastTurn = priorTurns
      .slice(-2)
      .some(
        (t) =>
          t.role === 'assistant' &&
          /\b(pushed|moved|times|checkpoint|drop|archive|won't get|excuse|stop pushing)\b/i.test(
            t.content,
          ),
      );
    const strictProcBookIds = new Set(
      Array.isArray(hiddenSignals?.procrastination?.perBook)
        ? hiddenSignals.procrastination.perBook
            .filter((p) => Number(p.moveCount || 0) >= 3)
            .map((p) => p.bookId)
        : [],
    );
    const isStrictProcrastination =
      hiddenSignals?.procrastination?.escalationTier === 'strict';

    const userWantsSplitOrCheckpoints =
      /\b(split|divide|break|chunk|part|parts|checkpoint|checkpoints|milestone|milestones|sections?)\b|हिस्सों|बांट|टुकड़ों|चेकपॉइंट/i.test(
        message,
      );
    const isClarifyingQuestion =
      /[?？]\s*$|\b(what is|what are|how does|how do|why|explain|which chapters|mean)\b|(है क्या|क्या है|क्या हैं|कैसे|मतलब क्या|समझाओ)/i.test(
        message,
      );
    const explicitSplitImperative =
      /\b(create|make|do it|go ahead|split it|break it|add checkpoints|set checkpoints)\b|(बना दो|कर दो|बाँट दो|बांट दो|बनाइए|करिए)/i.test(
        message,
      );
    const priorOfferedSplitOrCheckpoints = priorTurns
      .slice(-2)
      .some(
        (t) =>
          t.role === 'assistant' &&
          /\b(split|checkpoint|milestone|bite-sized|parts?)\b|हिस्सों/i.test(t.content),
      );
    const userAgreedToOffer =
      !isClarifyingQuestion &&
      /^(yes|yeah|yep|sure|ok|okay|please|do it|go ahead|sounds good|let'?s do it|haan|हाँ|हां|ठीक है|कर दो|बना दो)\b/i.test(
        message.trim(),
      );

    let focusReboundFromTitle = '';
    const sanitizedTools = (Array.isArray(parsed?.toolCalls) ? parsed.toolCalls : [])
      .filter((tc) => tc && typeof tc.tool === 'string' && VALID_TOOLS.has(tc.tool))
      .filter((tc) => {
        if (tc.tool === 'open_book' && (!userWantsToOpenOrSwitchBook || userIsInterruptingNo)) {
          return false;
        }
        if (tc.tool === 'navigate_to' && String(tc.args?.tab || '').toLowerCase() === surface) {
          return false;
        }
        if (tc.tool === 'control_voice_agent') {
          const act = String(tc.args?.action || 'sleep').toLowerCase();
          if (act === 'new_session' || act === 'new_chat') return userWantsNewSession;
          if (act === 'minimize') return userExplicitlyAskedToMinimize;
          return userExplicitlyAskedToSleep;
        }
        // A date to finish by is a plan in any language, whatever words were used for it.
        if (tc.tool === 'set_reading_commitment' && !userMentionedScheduleOrPlan && !tc.args?.targetDate) {
          return false;
        }
        if (tc.tool === 'split_into_sections') {
          // Never execute a split/checkpoint mutation when the user is asking a clarifying question ("हाँ, पर checkpoint 1 and 2 है क्या?")
          if (isClarifyingQuestion && !explicitSplitImperative) return false;
          if (!userWantsSplitOrCheckpoints && !(priorOfferedSplitOrCheckpoints && userAgreedToOffer)) {
            return false;
          }
        }
        // Hidden strict procrastination guard: refuse to silently rubber-stamp a 3rd+ target push
        // until the agent has first challenged the user directly in conversation!
        if (
          tc.tool === 'adjust_commitment' &&
          (String(tc.args?.action || 'reschedule') === 'reschedule' ||
            String(tc.args?.action || '') === 'pause') &&
          userAskingToPostpone &&
          !alreadyChallengedInLastTurn &&
          (isStrictProcrastination || strictProcBookIds.has(String(tc.args?.bookId || '')))
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 6)
      .map((tc) => {
        const nextArgs = tc.args && typeof tc.args === 'object' ? { ...tc.args } : {};
        // While reading a book, pronoun-based commands ("इसका reminder set कर दो") always bind to activeBook unless another book was explicitly named
        if (
          surface === 'reader' &&
          activeBook?.id &&
          !mentionedOtherBook &&
          FOCUS_BOUND_TOOLS.has(tc.tool) &&
          nextArgs.bookId !== activeBook.id
        ) {
          const wrongBook = (Array.isArray(books) ? books : []).find((b) => b.id === nextArgs.bookId);
          if (wrongBook?.title) focusReboundFromTitle = wrongBook.title;
          nextArgs.bookId = activeBook.id;
        }
        return {
          tool: tc.tool,
          args: nextArgs,
        };
      });

    // Server-side honesty rescues: NEVER promise an action in speech without actually executing its tool!
    if (
      userWantsNewSession &&
      !sanitizedTools.some(
        (tc) =>
          tc.tool === 'control_voice_agent' &&
          ['new_session', 'new_chat'].includes(String(tc.args?.action || '').toLowerCase()),
      )
    ) {
      sanitizedTools.push({ tool: 'control_voice_agent', args: { action: 'new_session' } });
    }

    if (
      userExplicitlyAskedToMinimize &&
      !sanitizedTools.some((tc) => tc.tool === 'control_voice_agent') &&
      /(minimize|मिनिमाइज|छोटा कर|हटा देती|साफ रहे)/i.test(cleanedReply)
    ) {
      sanitizedTools.push({ tool: 'control_voice_agent', args: { action: 'minimize' } });
    }

  if (
    !userIsInterruptingNo &&
    !sanitizedTools.some((tc) => ['open_book', 'navigate_to', 'start_reading_session', 'plan_reading'].includes(tc.tool))
  ) {
    const wantsBacklogOrLibrary =
      /\b(backlog|library|shelf|bookshelf)\b|(बैकलॉग|लाइब्रेरी)/i.test(message) &&
      /\b(open|show|go to|view)\b|(खोलो|खोलिए|दिखाओ|जाओ|जाइए)/i.test(message);
    if (wantsBacklogOrLibrary && surface !== 'library') {
      sanitizedTools.push({ tool: 'navigate_to', args: { tab: 'library' } });
    } else if (
      !/[?？]\s*$/.test(cleanedReply.trim()) &&
      !/(कौन सी|which book|which one|किस किताब)/i.test(cleanedReply) &&
      (userWantsToOpenOrSwitchBook ||
        /\bread\b.*\bnow\b/i.test(message) ||
        /(open कर दिया|खोल दिया|open कर रही|खोल रही|\b(?:i'?ve|i have|already|just)?\s*opened\b|\bopening\s+["“'‘]?[A-Z]|\bswitched to\b)/i.test(
          cleanedReply,
        ))
    ) {
      const compactNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]+/g, '');
      const compactPromptAndReply = compactNorm(`${message} ${cleanedReply}`);
      const allBooksList = Array.isArray(books) ? books : [];

      // ONLY rescue `open_book` when a specific book title is EXPLICITLY matched (including space-collapsed
      // STT like "screen wise" -> "screenwise"). NEVER fall back to `books[0]` when unsure or ambiguous!
      const explicitBookMatch = allBooksList.find((b) => {
        const titleCompact = compactNorm(b.title);
        const shortTitle = compactNorm(String(b.title || '').split(/[:·—-]/)[0]);
        return (
          (shortTitle.length >= 4 && compactPromptAndReply.includes(shortTitle)) ||
          (titleCompact.length >= 6 && compactPromptAndReply.includes(titleCompact))
        );
      });

      if (explicitBookMatch && surface !== 'reader' && /\bread\b.*\bnow\b|(अभी.*पढ़|abhi.*padh)/i.test(message)) {
        // They were told it is opening, so it has to open.
        sanitizedTools.push({ tool: 'start_reading_session', args: { bookId: explicitBookMatch.id } });
      } else if (explicitBookMatch && (explicitBookMatch.id !== activeBook?.id || surface !== 'reader')) {
        sanitizedTools.push({ tool: 'open_book', args: { bookId: explicitBookMatch.id } });
      }
    }
  }

    // Deterministic Highlight-Delete Rescue: if user asked to delete/remove/clear highlights
    // ("delete highlights", "remove highlight", "highlights हटा दो", "साफ़ कर दो") and LLM forgot the tool call!
    if (!userIsInterruptingNo && activeBook?.id) {
      const mentionsHighlight = /(highlight|हाइलाइट|mark|मार्क)/i.test(message);
      const wantsDelete =
        /\b(delete|remove|clear|undo|erase|unhighlight|drop)\b|(हटा|मिटा|डिलीट|साफ|साफ़|खत्म कर)/i.test(
          message,
        );
      const alreadyHasRemove = sanitizedTools.some(
        (tc) =>
          tc.tool === 'save_note_or_highlight' &&
          (['remove_highlight', 'clear_highlights'].includes(String(tc.args?.kind || '').toLowerCase()) ||
            ['remove', 'delete', 'clear', 'clear_all'].includes(String(tc.args?.action || '').toLowerCase()) ||
            Boolean(tc.args?.clearAll)),
      );
      if (mentionsHighlight && wantsDelete && !alreadyHasRemove) {
        const wantsAll = /\b(all|every|clear all|everything)\b|(सब|सभी|सारे|सारा)/i.test(message);
        const wantsCurrentPage = /\b(this page|current page|page)\b|(इस पेज|पेज)/i.test(message);
        sanitizedTools.push({
          tool: 'save_note_or_highlight',
          args: {
            bookId: activeBook.id,
            kind: wantsAll || !wantsCurrentPage ? 'clear_highlights' : 'remove_highlight',
            clearAll: wantsAll || !wantsCurrentPage,
            ...(wantsCurrentPage && activeBook.currentPage ? { pageNumber: activeBook.currentPage } : {}),
          },
        });
      }
    }

    // Deterministic View-Mode Rescue: ensure switching between PDF mode and Text mode ALWAYS works
    // in both directions (PDF -> Text AND Text -> PDF) on the currently open book!
    if (!userIsInterruptingNo && activeBook?.id) {
      const wantsPdf =
        /\b(pdf mode|pdf view|original pdf|back to pdf|switch to pdf|open pdf|in pdf|pdf format)\b|(पीडीएफ मोड|पीडीएफ में|पीडीएफ व्यू|वापस पीडीएफ)/i.test(
          message,
        ) ||
        /(pdf mode में|original pdf में|switched? (?:back )?to pdf|opening (?:in )?pdf mode)/i.test(
          cleanedReply,
        );
      const wantsText =
        !wantsPdf &&
        (/\b(text mode|text view|readable text|switch to text|in text)\b|(टेक्स्ट मोड|टेक्स्ट में|टेक्स्ट व्यू)/i.test(
          message,
        ) ||
          /(text mode में|switched? to text|opening (?:in )?text mode)/i.test(cleanedReply));
      const desiredMode = wantsPdf ? 'pdf' : wantsText ? 'text' : null;
      if (desiredMode) {
        const existingOpen = sanitizedTools.find((tc) => tc.tool === 'open_book');
        if (existingOpen) {
          existingOpen.args = { ...existingOpen.args, bookId: activeBook.id, viewMode: desiredMode };
        } else {
          sanitizedTools.push({
            tool: 'open_book',
            args: { bookId: activeBook.id, viewMode: desiredMode },
          });
        }
      }
    }

    // Deterministic Page-Jump Rescue: if user asked to jump to a specific page OR Mempa claimed
    // to jump/go to a page ("page 136 पर जा रही हूँ" / "jumping to page 136") without emitting
    // `open_book` with `pageNumber`, inject it directly so the Reader ALWAYS turns to that exact page!
    if (!userIsInterruptingNo) {
      const msgPageMatch =
        message.match(/\b(?:page|pg|p\.)\s*(?:number|no\.?)?\s*(\d{1,4})\b/i) ||
        message.match(/(?:पेज|पृष्ठ)\s*(?:नंबर|संख्या)?\s*(\d{1,4})/i) ||
        message.match(/\b(\d{1,4})\s*(?:पेज|पृष्ठ)\b/i);
      const replyPageMatch =
        cleanedReply.match(/\b(?:page|pg|p\.)\s*(?:number|no\.?)?\s*(\d{1,4})\b/i) ||
        cleanedReply.match(/(?:पेज|पृष्ठ)\s*(?:नंबर|संख्या)?\s*(\d{1,4})/i);
      const userWantsPageJump =
        Boolean(msgPageMatch) &&
        /(open|go|jump|turn|skip|flip|move|show|take|जाओ|जाइए|खोलो|खोलिए|चलो|चलिए|दिखाओ|पे जा|पर जा)/i.test(
          message,
        );
      const replyClaimsPageJump =
        Boolean(replyPageMatch) &&
        /(जा रही|जा रहा|jump कर|खोल रही|खोल रहा|jumping to|going to|turning to|opening page|switched to page)/i.test(
          cleanedReply,
        );
      const rescuedPageNum = userWantsPageJump
        ? Number(msgPageMatch[1])
        : replyClaimsPageJump
          ? Number(replyPageMatch[1])
          : null;
      const alreadyHasPageCall = sanitizedTools.some(
        (tc) =>
          tc.tool === 'open_book' &&
          (typeof tc.args?.pageNumber === 'number' || typeof tc.args?.page === 'number'),
      );
      if (rescuedPageNum && rescuedPageNum >= 1 && !alreadyHasPageCall) {
        const jumpTargetBook = activeBook || findMatchingBook(`${message} ${cleanedReply}`, books, null);
        if (jumpTargetBook?.id) {
          const existingOpen = sanitizedTools.find(
            (tc) => tc.tool === 'open_book' && tc.args?.bookId === jumpTargetBook.id,
          );
          if (existingOpen) {
            existingOpen.args = { ...existingOpen.args, pageNumber: rescuedPageNum };
          } else {
            sanitizedTools.push({
              tool: 'open_book',
              args: { bookId: jumpTargetBook.id, pageNumber: rescuedPageNum },
            });
          }
        }
      }
    }

    if (
      !isClarifyingQuestion &&
      !userIsInterruptingNo &&
      userWantsSplitOrCheckpoints &&
      (explicitSplitImperative ||
        userAgreedToOffer ||
        /(checkpoints? बना|parts? में बाँट|बना देता|बना देती|बना रही|creating \d+ checkpoints|created \d+ checkpoints)/i.test(
          cleanedReply,
        )) &&
      !sanitizedTools.some((tc) => tc.tool === 'split_into_sections')
    ) {
      const cpTarget =
        surface === 'reader' && activeBook?.id && !mentionedOtherBook
          ? activeBook
          : findMatchingBook(
              [message, cleanedReply, ...priorTurns.slice(-2).map((t) => t.content)].join(' '),
              books,
              activeBook,
            );
      if (cpTarget?.id) {
        const countMatch =
          message.match(/\b([2-9]|10)\s*(?:checkpoints?|milestones?|parts?|sections?|हिस्सों|चेकपॉइंट)/i) ||
          cleanedReply.match(/\b([2-9]|10)\s*(?:checkpoints?|milestones?|parts?|sections?|हिस्सों|चेकपॉइंट)/i);
        const numParts = countMatch ? Number(countMatch[1]) : 3;
        const isCheckpointMode = /(checkpoint|milestone|चेकपॉइंट)/i.test(`${message} ${cleanedReply}`);
        sanitizedTools.push({
          tool: 'split_into_sections',
          args: {
            bookId: cpTarget.id,
            numParts,
            mode: isCheckpointMode ? 'checkpoints' : 'parts',
            createCommitment: true,
          },
        });
      }
    }

    const finalCleanedReply =
      focusReboundFromTitle && activeBook?.title
        ? cleanedReply.split(focusReboundFromTitle).join(activeBook.title)
        : cleanedReply;

    if (!cleanedReply || looksLikeRawJson(cleanedReply)) {
      // Nuclear guarantee: if json_object mode omitted "reply" (e.g. returned `{"toolCalls": []}`),
      // immediately ask Sarvam 105B in plain text mode for a genuine grounded spoken reply!
      let plainReply = '';
      try {
        const plainResp = await sarvamFetchJson(
          `${cfg.baseUrl}/v2/chat/completions`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'sarvam-105b',
              reasoning_effort: 'none',
              temperature: 0.35,
              max_tokens: 260,
              messages: [
                {
                  role: 'system',
                  content: `You are Mempa, a calm, honest voice reading companion. Reply in 1-3 short natural spoken sentences in ${langLabel} (no markdown, no JSON). Only reference books literally listed below; never invent books.${sanitizedTools.length ? ` You have JUST DONE this for the user: ${JSON.stringify(sanitizedTools).slice(0, 600)}. Say in one sentence that it is done. Never say you cannot do it.` : ''}\n\nWORKSPACE STATE:\n${stateContext}`,
                },
                ...priorTurns.slice(-4),
                { role: 'user', content: message.slice(0, 1500) },
              ],
            }),
          },
          cfg.apiKey,
          15_000,
        );
        if (plainResp.ok) {
          plainReply = stripMarkdownForVoice(plainResp.data?.choices?.[0]?.message?.content || '');
        }
      } catch {
        // fall through to deterministic fallback
      }

      const fb = buildDeterministicFallback(body);
      const safeRaw = stripMarkdownForVoice(rawContent);
      const finalReply =
        plainReply && !looksLikeRawJson(plainReply)
          ? plainReply
          : safeRaw && !looksLikeRawJson(safeRaw)
            ? safeRaw
            : fb.reply;
      const hadExplicitToolCalls = Array.isArray(parsed?.toolCalls);
      const outcome = applyConversationRules({
          language: effectiveLangCode,
          weekPlan: preferences.weekPlan,
          message,
          surface,
          activeBook,
          books,
          priorTurns,
          goalMatch: await goalMatchPromise,
          sessionInProgress: Boolean(preferences.sessionInProgress),
        callContext: String(preferences.callContext || ''),
          isReading: String(preferences.callContext || '').includes('Part: reading'),
          toolCalls: hadExplicitToolCalls ? sanitizedTools : fb.toolCalls,
          reply: finalReply,
        });
      await settleReply(cfg, outcome, effectiveLangCode, surface === 'reader' ? String(preferences.pageLook || '') : '', message, Array.isArray(books) ? books : [], Array.isArray(personalizationProfile?.priorities) ? personalizationProfile.priorities : []);
      return res.status(200).json({
        mode: 'live',
        model: 'sarvam-105b',
        latencyMs: resp.latencyMs,
        ...outcome,
        citations: fb.citations,
      });
    }

    const validBookIds = new Set((Array.isArray(books) ? books : []).map((b) => b.id));
    if (activeBook?.id) validBookIds.add(activeBook.id);

    const sanitizedCitations = (Array.isArray(parsed.citations) ? parsed.citations : [])
      .filter((c) => c && typeof c.bookId === 'string' && validBookIds.has(c.bookId))
      .slice(0, 4)
      .map((c) => ({
        bookId: c.bookId,
        title: String(c.title || ''),
        location: c.location ? String(c.location) : undefined,
      }));

    const outcome = applyConversationRules({
          language: effectiveLangCode,
          weekPlan: preferences.weekPlan,
        message,
        surface,
        activeBook,
        books,
        priorTurns,
        goalMatch: await goalMatchPromise,
        sessionInProgress: Boolean(preferences.sessionInProgress),
        callContext: String(preferences.callContext || ''),
          isReading: String(preferences.callContext || '').includes('Part: reading'),
        toolCalls: sanitizedTools,
        reply: finalCleanedReply,
      });
    // The prompt is full of Hindi examples, so now and then a reply comes back in the wrong language.
    await settleReply(cfg, outcome, effectiveLangCode, surface === 'reader' ? String(preferences.pageLook || '') : '', message, Array.isArray(books) ? books : [], Array.isArray(personalizationProfile?.priorities) ? personalizationProfile.priorities : []);
    return res.status(200).json({
      mode: 'live',
      model: 'sarvam-105b',
      latencyMs: resp.latencyMs,
      ...outcome,
      citations: sanitizedCitations,
    });
  } catch (err) {
    const fb = buildDeterministicFallback(body);
    return res.status(200).json({
      mode: 'preview',
      model: 'sarvam-105b',
      latencyMs: 0,
      fallbackReason: err instanceof Error ? err.message : 'Agent request error',
      ...fb,
    });
  }
}

export default withCredits(handler);
