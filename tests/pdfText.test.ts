import { describe, expect, it } from 'vitest';
import { blocksOf, kindOfText, linesOf, type PdfRun } from '../src/lib/pdfText';
import { chaptersByPages, pageOfBlock } from '../src/lib/pageParts';

const run = (str: string, x: number, y: number, size = 10, width = str.length * size * 0.5): PdfRun => ({ str, width, transform: [size, 0, 0, size, x, y] });
const page = (n: number, runs: PdfRun[]) => linesOf({ page: n, width: 600, height: 800, runs });
const texts = (...pages: ReturnType<typeof page>[]) => blocksOf(pages).map((b) => b.text);

describe('reading a PDF page', () => {
  it('does not split a word that is stored in pieces, and keeps real spaces', () => {
    expect(texts(page(1, [run('e', 50, 600), run('ﬃ', 55, 600, 10, 8), run('cient', 63, 600), run('cells', 92, 600)]))).toEqual(['efficient cells']);
  });
  it('reads the left column before the right one', () => {
    const long = (w: string, i: number) => `${w} column line number ${i} goes on`;
    const runs = Array.from({ length: 8 }, (_, i) => [run(long('left', i), 50, 650 - i * 13), run(long('right', i), 320, 650 - i * 13)]).flat();
    const all = texts(page(1, [run('A title that crosses the whole of this page and both of its columns', 50, 690, 10, 500), ...runs])).join(' ');
    expect(all.indexOf('A title')).toBe(0);
    expect(all.indexOf('left column line number 7')).toBeLessThan(all.indexOf('right column line number 0'));
  });
  it('keeps the cells of a table in rows', () => {
    const runs = Array.from({ length: 8 }, (_, i) => [run(`Item ${i}`, 50, 600 - i * 13), run(`${i} kg`, 400, 600 - i * 13)]).flat();
    expect(texts(page(1, runs)).join(' ')).toContain('Item 3 3 kg Item 4');
  });
  it('joins a word broken at the end of a line, and starts a paragraph after a gap', () => {
    expect(texts(page(1, [run('The photo-', 50, 600), run('synthesis of plants', 50, 587), run('needs light', 50, 574), run('A new thought', 50, 540)]))).toEqual(['The photosynthesis of plants needs light', 'A new thought']);
  });
  it('finds headings and keeps each option of a question apart', () => {
    const blocks = blocksOf([page(1, [run('Cell division', 50, 640, 18), run('Cells divide in two ways, and both matter here.', 50, 600), run('(a) Mitosis', 50, 587), run('(b) Meiosis', 50, 574)])]);
    expect(blocks.map((b) => [b.type, b.text])).toEqual([['heading', 'Cell division'], ['paragraph', 'Cells divide in two ways, and both matter here.'], ['list-item', '(a) Mitosis'], ['list-item', '(b) Meiosis']]);
  });
  it('leaves out page numbers, repeated headers and slanted watermarks, but not a line that appears once', () => {
    const pages = [1, 2, 3, 4].map((n) => page(n, [run(`Biology Class 12 ${n}`, 50, 780), run(`Body of page ${'abcd'[n - 1]}`, 50, 400), run(String(n), 300, 20), { str: 'COACHING', width: 200, transform: [30, 30, -30, 30, 100, 300] }]));
    pages[0].lines.unshift({ ...pages[0].lines[0], text: 'Only on this page' });
    expect(texts(...pages)).toEqual(['Only on this page', 'Body of page a', 'Body of page b', 'Body of page c', 'Body of page d']);
  });
  it('keeps the page in every block name, so parts of 20 pages still work', () => {
    const blocks = blocksOf(Array.from({ length: 45 }, (_, i) => page(i + 1, [run('First thought here.', 50, 600), run('Second thought here.', 50, 500)])));
    expect(pageOfBlock(blocks[1])).toBe(1);
    expect(new Set(blocks.map((b) => b.id)).size).toBe(90);
    expect(chaptersByPages(blocks)!.map((c) => [c.title, c.blocks.length])).toEqual([['Pages 1–20', 40], ['Pages 21–45', 50]]);
  });
});

describe('telling unreadable PDFs apart', () => {
  const kind = (text: string) => kindOfText([page(1, [run(text, 20, 400)])]);
  it('knows a scan, an old Hindi font, and real text', () => {
    expect(kindOfText([page(1, []), page(2, [run('2', 300, 20)])])).toBe('scan');
    expect(kind('Hkkjr dk lafo/kku fo\'o dk lcls cM+k fyf[kr lafo/kku gSA bls lafo/kku lHkk us cuk;k FkkA blesa ukxfjdksa ds ewy vf/kdkj vkSj dRrZO; fn;s x;s gSaA '.repeat(3))).toBe('garbled');
    expect(kind('भारत का सं\u0000व\u0000धान \u0000व\u0000श्व का सबसे बड़ा ह\u0000 । '.repeat(4))).toBe('garbled');
    expect(kind('The Constitution of India is the longest written constitution of any country. '.repeat(4))).toBe('text');
    expect(kind('NaCl, H2SO4 and KMnO4 react with HCl in the lab. The DNA and RNA of a cell carry its code, and mRNA leaves the nucleus. '.repeat(4))).toBe('text');
    expect(kind('भारत का संविधान विश्व का सबसे बड़ा लिखित संविधान है। '.repeat(4))).toBe('text');
  });
});
