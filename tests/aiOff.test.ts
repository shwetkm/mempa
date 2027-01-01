import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JavaScript, as Vercel runs it
import route from '../api/ai/[route].js';
// @ts-expect-error plain JavaScript, as Vercel runs it
import { createSessionToken } from '../api/_lib/authSession.js';

const KEYS = ['SARVAM_API_KEY', 'MEMPA_GUEST_DEMO', 'DATABASE_URL', 'NEON_DATABASE_URL'];
const before = KEYS.map((k) => process.env[k]);
beforeEach(() => {
  KEYS.forEach((k) => delete process.env[k]);
  process.env.MEMPA_GUEST_DEMO = 'on';
});
afterEach(() => KEYS.forEach((k, i) => (before[i] === undefined ? delete process.env[k] : (process.env[k] = before[i]))));

async function ask(name: string, body: object) {
  const token = createSessionToken({ id: 'demo-reader', provider: 'demo', guest: 'g' });
  const out = { status: 200, data: null as Record<string, unknown> | null };
  const res = { setHeader() {}, end() {}, status(s: number) { out.status = s; return res; }, json(d: Record<string, unknown>) { out.data = d; return res; } };
  await route({ method: 'POST', headers: { cookie: `mempa_session=${encodeURIComponent(token)}` }, query: { route: name }, body }, res);
  return out;
}

describe('without an AI key', () => {
  it.each([['stt', { audioBase64: 'AAAA' }], ['agent', { message: 'What is this chapter about?' }], ['translate', { input: 'Hello' }], ['synthesize', { action: 'curiosity-hook' }]])('%s says so instead of making something up', async (name, body) => {
    expect(await ask(name, body)).toMatchObject({ status: 503, data: { code: 'off' } });
  });
  it('an answer is left unchecked, not marked', async () => {
    expect((await ask('recall', { userRecall: 'Plants make food', sourcePassage: 'Plants make food from light.' })).data).toMatchObject({ awaitingKey: true, verdict: 'unsure' });
  });
});

describe('when the AI service fails', () => {
  const answerWith = (reply: () => Response) => {
    process.env.SARVAM_API_KEY = 'test';
    vi.stubGlobal('fetch', vi.fn(async () => reply()));
  };
  const says = (content: string) => () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const activeBook = { id: 'b1', title: 'Screenwise', progressPct: 2 };
  afterEach(() => vi.unstubAllGlobals());

  it('says it could not answer, instead of a stock line', async () => {
    answerWith(() => new Response('{}', { status: 500 }));
    const { status, data } = await ask('agent', { message: 'What is this chapter about?', activeBook });
    expect(status).toBe(502);
    expect(data).not.toHaveProperty('reply');
  });
  it('still opens a book', async () => {
    answerWith(() => new Response('{}', { status: 500 }));
    expect((await ask('agent', { message: 'bookmark this', activeBook, books: [activeBook] })).data?.reply).toContain('Bookmarked');
  });
  it('passes on a plain answer that is not in the expected form', async () => {
    answerWith(says('Plants make food from light.'));
    const { status, data } = await ask('agent', { message: 'What is this chapter about?', activeBook });
    expect(status).toBe(200);
    expect(data?.reply).toContain('Plants make food');
  });
});
