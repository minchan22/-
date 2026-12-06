import { beforeAll, describe, expect, it } from 'vitest';
import { detectKind, parseLhYouthNotice, resolveMonthDay } from '../src/notice/parseLhYouth';
import type { LhYouthNotice } from '../src/notice/types';
import { loadFixturePages } from './helpers';

describe('LH 청년매입임대 26년 4차 (서울)', () => {
  let n: LhYouthNotice;
  beforeAll(async () => {
    n = parseLhYouthNotice(await loadFixturePages('lh-youth-2026-4-seoul.pdf'));
  });

  it('공고 종류와 기본 정보', () => {
    expect(n.kind).toBe('LH_YOUTH_PURCHASE');
    expect(n.title.value).toBe('서울지역본부 청년매입임대주택 예비입주자 모집공고');
    expect(n.region.value).toBe('서울지역본부');
    expect(n.managementNo.value).toBe('2026-980226');
    expect(n.totalUnits.value).toBe(193);
    expect(n.missing).toEqual([]);
  });

  it('기준일과 출생일 범위 (3쪽)', () => {
    expect(n.noticeDate.value).toBe('2026-12-03');
    expect(n.youthBirthFrom).toEqual({ value: '1986-12-04', page: 3 });
    expect(n.youthBirthTo.value).toBe('2007-12-03');
    expect(n.under30BirthFrom.value).toBe('1996-12-04');
  });

  it('소득 기준', () => {
    expect(n.rank2Income).toEqual({ value: { 1: 4576036, 2: 6452897, 3: 8168429 }, page: 3 });
    expect(n.rank3Income.value).toEqual({ 1: 4576036 });
    expect(n.halfIncome).toEqual({ value: { 1: 2669354, 2: 3519762, 3: 4084215 }, page: 4 });
  });

  it('자산 기준 (만원)', () => {
    expect(n.rank2Assets.value).toEqual({ total: 34500, car: 4542 });
    expect(n.rank3Assets.value).toEqual({ total: 25100, car: 4542 });
  });

  it('일정', () => {
    const s = n.schedule;
    expect(s.applyStart.value).toBe('2026-12-14');
    expect(s.applyEnd.value).toBe('2026-12-16');
    expect(s.docTargetAnnounce.value).toBe('2026-12-18');
    expect(s.docSubmitStart.value).toBe('2026-12-21');
    expect(s.docSubmitEnd.value).toBe('2026-12-23');
    expect(s.waitlistAnnounce.value).toBe('2027-04-14');
  });

  it('가점 기준', () => {
    const p = n.points;
    expect(p.welfare.value).toBe(3);
    expect(p.parentNoHome.value).toBe(2);
    expect(p.disabledSelf.value).toBe(2);
    expect(p.disabledParent.value).toBe(1);
    expect(p.lowIncome.value).toBe(3);
    expect(p.subscription.value).toEqual([
      { minCount: 24, points: 3 },
      { minCount: 12, points: 2 },
      { minCount: 6, points: 1 },
    ]);
  });
});

describe('보조 함수', () => {
  it('월.일 연도 보정', () => {
    expect(resolveMonthDay('12.18', '2026-12-03')).toBe('2026-12-18');
    expect(resolveMonthDay('4.14', '2026-12-03')).toBe('2027-04-14');
    expect(resolveMonthDay('3.2', '2026-03-10')).toBe('2026-03-02');
  });

  it('공고가 아닌 파일 구분', () => {
    expect(detectKind(['아무 내용 없는 문서'])).toBe('UNKNOWN');
    expect(detectKind(['행복주택 입주자 모집공고'])).toBe('LH_HAPPY');
  });

  it('형식이 다른 문서는 missing에 남긴다', () => {
    const n = parseLhYouthNotice(['청년매입임대 모집공고\n내용 없음']);
    expect(n.missing).toContain('2순위 소득기준');
    expect(n.noticeDate.value).toBeNull();
  });
});
