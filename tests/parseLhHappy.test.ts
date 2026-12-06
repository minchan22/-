import { beforeAll, describe, expect, it } from 'vitest';
import { detectKind } from '../src/notice/parseLhYouth';
import { parseLhHappyNotice, parseUnitLine } from '../src/notice/parseLhHappy';
import type { LhHappyNotice } from '../src/notice/types';
import { loadFixturePages } from './helpers';

describe('LH 행복주택 서울가좌·휘경 (26.11.30 공고)', () => {
  let pages: string[];
  let n: LhHappyNotice;
  beforeAll(async () => {
    pages = await loadFixturePages('lh-happy-2026-gajwa-hwigyeong.pdf');
    n = parseLhHappyNotice(pages);
  });

  it('종류와 기준일', () => {
    expect(detectKind(pages)).toBe('LH_HAPPY');
    expect(n.noticeDate.value).toBe('2026-11-30');
    expect(n.missing).toEqual([]);
  });

  it('단지 위치', () => {
    expect(n.complexes.value).toEqual([
      { name: '서울가좌 행복주택', address: '서울특별시 마포구 성암로 28(성산동)', district: '마포구', units: 362 },
      { name: '서울휘경 행복주택', address: '서울특별시 동대문구 장안벛꽃로 317(휘경동)', district: '동대문구', units: 200 },
    ]);
  });

  it('임대조건 표', () => {
    const rows = n.units.value!.map((u) => [u.complex, u.type, u.target, u.area, u.supply, u.waitlist, u.deposit, u.rent, u.accessible]);
    expect(rows).toEqual([
      ['서울가좌 행복주택', '16', '대학생', 16.19, 221, 100, 37_400_000, 155_830, false],
      ['서울가좌 행복주택', '16', '청년', 16.42, 40, 30, 39_600_000, 165_000, false],
      ['서울가좌 행복주택', '29', '주거급여수급자', 29.66, 36, 20, 59_400_000, 247_500, false],
      ['서울가좌 행복주택', '36', '신혼부부·한부모가족', 36.39, 25, 30, 94_800_000, 395_000, false],
      ['서울휘경 행복주택', '14A', '대학생', 14.97, 184, 100, 36_720_000, 153_000, false],
      ['서울휘경 행복주택', '14B', '대학생', 14.97, 16, 20, 36_040_000, 150_160, true],
    ]);
  });

  it('대학생 계층 기준', () => {
    const s = n.student;
    expect(s.incomeByHousehold.value).toMatchObject({ 1: 4_576_036, 2: 6_452_897, 3: 8_168_429, 4: 8_802_202 });
    expect(s.assetTotal.value).toBe(10_800);
    expect(s.carLimit.value).toBe(0);
    expect(s.rank1Regions.value?.[0]).toBe('서울특별시');
    expect(s.rank1Regions.value).toContain('인천광역시');
    expect(s.rank1Regions.value).toHaveLength(14);
    expect(s.rank1Basis.value).toBe('거주지나 재학 중인 대학 소재지');
    expect(s.onlyRank1).toBe(true);
  });

  it('청년 계층 기준', () => {
    const y = n.youth;
    expect(y.birthFrom.value).toBe('1986-12-01');
    expect(y.birthTo.value).toBe('2007-11-30');
    expect(y.selfIncome.value).toBe(4_576_036);
    expect(y.assetTotal.value).toBe(25_100);
    expect(y.carLimit.value).toBe(4_542);
    expect(y.rank1Basis.value).toBe('거주지나 소득 근거지');
  });

  it('일정과 선정 방법', () => {
    const s = n.schedule;
    expect([s.applyStart.value, s.applyEnd.value, s.applyEndTime.value]).toEqual(['2026-12-14', '2026-12-15', '17:00']);
    expect(s.docTargetAnnounce.value).toBe('2026-12-21');
    expect([s.docSubmitStart.value, s.docSubmitEnd.value]).toEqual(['2026-12-22', '2026-12-24']);
    expect(s.waitlistAnnounce.value).toBe('2027-03-31');
    expect(n.selection.value).toBe('순위 → 추첨');
  });
});

describe('임대조건 한 줄 읽기', () => {
  it('보증금 = 계약금 + 잔금, 계약금 = 5% 인 조합만', () => {
    expect(parseUnitLine('대학생 221 100 37,400 1,870 35,530 155,830')).toMatchObject({ deposit: 37_400_000, rent: 155_830 });
    expect(parseUnitLine('16.19 14.6521 5.4065 10.3983 46.6469 (+)18,000 55,400 65,830')).toBeNull();
  });
});
