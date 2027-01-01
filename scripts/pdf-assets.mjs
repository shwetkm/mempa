/** pdf.js loads these at run time: decoders for scanned pages, character maps and standard fonts. Without them some pages come out blank. */
import fs from 'node:fs';

for (const part of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) fs.cpSync(`node_modules/pdfjs-dist/${part}`, `public/pdfjs/${part}`, { recursive: true });
