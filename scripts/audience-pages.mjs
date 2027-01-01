/** Gives /schools and /pro their own title and description, so a shared link says who the page is for. Runs after the build. */
import fs from 'node:fs';

const html = fs.readFileSync('dist/index.html', 'utf8');
const pages = {
  schools: ['Mempa for schools', 'Students who read the chapter, and can explain it', 'Mempa helps students in classes 9 to 12 read the textbook in short sessions, then asks them to explain it in their own words and checks that against the book.'],
  pro: ['Mempa for professional edtech', 'Help learners finish the course they started', 'For companies that teach working people. Mempa plans short reading sessions, notices when learners get distracted, and checks what they remember.'],
};
for (const [name, [title, headline, description]] of Object.entries(pages)) {
  const swap = (text, find, put) => {
    if (!find.test(text)) throw new Error(`index.html no longer has ${find}`);
    return text.replace(find, put);
  };
  let page = swap(html, /<title>[^<]*/, `<title>${title}`);
  page = swap(page, /(<meta name="description" content=")[^"]*/, `$1${description}`);
  page = swap(page, /(<meta property="og:title" content=")[^"]*/, `$1${headline}`);
  page = swap(page, /(<meta property="og:description" content=")[^"]*/, `$1${description}`);
  page = swap(page, /(<meta property="og:url" content="[^"]*)/, `$1${name}`);
  page = swap(page, /(<link rel="canonical" href="[^"]*)/, `$1${name}`);
  fs.writeFileSync(`dist/${name}.html`, page);
}
