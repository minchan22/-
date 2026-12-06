// 공고 파서들이 같이 쓰는 도구
import type { Found } from './types';

export const WEEKDAY = '[월화수목금토일]';

/** 쪽마다 줄바꿈을 공백으로 합친 텍스트 (표 셀이 여러 줄로 쪼개져도 정규식이 걸리도록) */
export function flatten(page: string): string {
  return page.replace(/\s+/g, ' ');
}

export function toNum(s: string): number {
  return Number(s.replace(/,/g, ''));
}

export function ymd(y: string | number, m: string | number, d: string | number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 모든 쪽에서 처음 맞는 곳을 찾아 변환 */
export function findFirst<T>(
  flat: string[],
  re: RegExp,
  map: (m: RegExpMatchArray) => T | null,
): Found<T> {
  for (let i = 0; i < flat.length; i++) {
    const m = flat[i].match(re);
    if (m) {
      const v = map(m);
      if (v !== null) return { value: v, page: i + 1 };
    }
  }
  return { value: null, page: null };
}

