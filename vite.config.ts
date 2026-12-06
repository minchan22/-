import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 상대 경로로 빌드해 GitHub Pages(/-/)나 다른 정적 호스팅 어디에 올려도 동작하게 한다
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    target: 'es2020',
    // pdf.js 워커는 원래 1MB가 넘는다 (PDF를 고를 때만 불러옴)
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      output: {
        // .mjs는 일부 호스팅에서 자바스크립트로 인식되지 않아 .js로 내보낸다
        assetFileNames: (info) =>
          info.names?.[0]?.endsWith('.mjs') ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
