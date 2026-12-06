import { beforeAll, describe, expect, it } from 'vitest';
import { judge } from '../src/eligibility/judge';
import { parseLhYouthNotice } from '../src/notice/parseLhYouth';
import type { LhYouthNotice } from '../src/notice/types';
import { DEFAULT_PROFILE, type Profile } from '../src/profile/types';
import { loadFixturePages } from './helpers';

let n: LhYouthNotice;
beforeAll(async () => {
  n = parseLhYouthNotice(await loadFixturePages('lh-youth-2026-4-seoul.pdf'));
});

const student = (over: Partial<Profile> = {}): Profile => ({
  ...DEFAULT_PROFILE,
  studentStatus: '휴학',
  birthDate: '2005-03-01',
  gender: '남',
  incomeSelf: 800_000,
  assetsSelf: 500,
  carSelf: 0,
  parentCount: 2,
  incomeParents: 6_000_000,
  assetsParents: 30_000,
  carParents: 3_000,
  parentsNoHome: false,
  subscriptionCount: 15,
  ...over,
});

describe('자격 판정', () => {
  it('휴학생이지만 19~39세면 청년으로 신청', () => {
    const j = judge(student(), n);
    expect(j.route).toBe('청년');
    expect(j.basic[0].detail).toContain('휴학 여부는 상관없');
  });

  it('부모 포함 소득이 기준 이하면 2순위', () => {
    const j = judge(student(), n);
    expect(j.bestRank).toBe(2);
    expect(j.overall).toBe('ok');
  });

  it('부모 소득이 높으면 3순위', () => {
    const j = judge(student({ incomeParents: 9_000_000 }), n);
    expect(j.ranks[1].verdict).toBe('no');
    expect(j.bestRank).toBe(3);
  });

  it('본인 자산이 2억 5,100만원 넘고 부모 자산도 많으면 불가', () => {
    const j = judge(student({ assetsSelf: 26_000, assetsParents: 40_000 }), n);
    expect(j.overall).toBe('no');
  });

  it('부모 정보가 없으면 2순위는 확인 필요, 3순위는 가능', () => {
    const j = judge(student({ parentCount: null, incomeParents: null, assetsParents: null, carParents: null }), n);
    expect(j.ranks[1].verdict).toBe('unknown');
    expect(j.bestRank).toBe(3);
    expect(j.tips.join(' ')).toContain('2순위 가능성');
  });

  it('생년월일이 없으면 확인 필요', () => {
    const j = judge(student({ birthDate: null }), n);
    expect(j.overall).toBe('unknown');
  });

  it('기혼이면 불가', () => {
    expect(judge(student({ married: true }), n).overall).toBe('no');
  });

  it('40세 휴학생은 복학예정 대학생으로 신청', () => {
    const j = judge(student({ birthDate: '1985-01-01' }), n);
    expect(j.route).toBe('대학생');
    expect(j.basic[0].detail).toContain('휴학증명서');
  });

  it('30세 미만이면 수급자 부모와 따로 살아도 1순위', () => {
    const j = judge(student({ welfare: '수급자-부모', sameRegistryWithParent: false }), n);
    expect(j.bestRank).toBe(1);
  });

  it('가점: 청약 15회 2점 + 부모 무주택 2점 + 소득 50% 이하 3점', () => {
    const j = judge(student({ parentsNoHome: true, incomeParents: 3_000_000 }), n);
    expect(j.bestRank).toBe(2);
    // 3인 가구 50% 기준 4,084,215원 ≥ 3,800,000원
    expect(j.score?.total).toBe(2 + 2 + 3);
    expect(j.score?.max).toBe(2 + 2 + 3 + 3);
  });
});
