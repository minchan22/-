// PDF → 쪽별 텍스트. 브라우저와 Node(테스트) 양쪽에서 같은 코드로 동작하도록
// pdf.js 모듈을 인자로 받는다.

interface TextItemLike {
  str: string;
  transform: number[];
  width: number;
  hasEOL?: boolean;
}

interface PdfJsLike {
  getDocument(src: { data: Uint8Array; [k: string]: unknown }): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{
        getTextContent(): Promise<{ items: unknown[] }>;
      }>;
    }>;
    destroy(): Promise<void>;
  };
}

export interface ExtractedPdf {
  /** pages[i] = (i+1)쪽 텍스트. 줄 단위로 정렬됨 */
  pages: string[];
}

/** 같은 줄로 볼 y좌표 허용 오차 (pt) */
const LINE_TOLERANCE = 3;

export function itemsToLines(rawItems: unknown[]): string[] {
  const items = rawItems.filter(
    (it): it is TextItemLike =>
      typeof (it as TextItemLike).str === 'string' && Array.isArray((it as TextItemLike).transform),
  );

  type Line = { y: number; parts: { x: number; end: number; str: string }[] };
  const lines: Line[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    let line = lines.find((l) => Math.abs(l.y - y) <= LINE_TOLERANCE);
    if (!line) {
      line = { y, parts: [] };
      lines.push(line);
    }
    line.parts.push({ x, end: x + it.width, str: it.str });
  }

  // PDF 좌표는 아래에서 위로 증가 → y 내림차순이 위에서 아래 순서
  lines.sort((a, b) => b.y - a.y);
  return lines.map((l) => {
    l.parts.sort((a, b) => a.x - b.x);
    let out = '';
    let prevEnd: number | null = null;
    for (const p of l.parts) {
      if (prevEnd !== null && p.x - prevEnd > 1.5) out += ' ';
      out += p.str;
      prevEnd = p.end;
    }
    return out.replace(/\s+/g, ' ').trim();
  });
}

export async function extractPdfText(pdfjs: PdfJsLike, data: Uint8Array): Promise<ExtractedPdf> {
  const task = pdfjs.getDocument({ data, isEvalSupported: false });
  const doc = await task.promise;
  const pages: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push(itemsToLines(content.items).join('\n'));
    }
  } finally {
    await task.destroy();
  }
  return { pages };
}
