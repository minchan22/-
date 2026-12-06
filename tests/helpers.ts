import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfText } from '../src/pdf/extract';

export async function loadFixturePages(name: string): Promise<string[]> {
  const data = new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
  const { pages } = await extractPdfText(pdfjs as never, data);
  return pages;
}
