// pdf.js는 용량이 커서 PDF를 처음 고를 때만 불러온다.
// 구형 휴대폰 브라우저까지 고려해 legacy 빌드를 쓴다.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs as unknown as Parameters<typeof import('./extract').extractPdfText>[0];
}
