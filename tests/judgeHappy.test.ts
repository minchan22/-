import { beforeAll, describe, expect, it } from 'vitest';
import { inRegions, judgeHappy } from '../src/eligibility/judgeHappy';
import { parseLhHappyNotice } from '../src/notice/parseLhHappy';
import type { LhHappyNotice } from '../src/notice/types';
import { DEFAULT_PROFILE, type Profile } from '../src/profile/types';
import { loadFixturePages } from './helpers';

let n: LhHappyNotice;
beforeAll(async () => {
  n = parseLhHappyNotice(await loadFixturePages('lh-happy-2026-gajwa-hwigyeong.pdf'));
});

const me = (over: Partial<Profile> = {}): Profile => ({
  ...DEFAULT_PROFILE,
  studentStatus: '휴학',
  school: { name: '건국대학교 서울캠퍼스', address: '서울 광진구 능동로 120' },
  birthDate: '2005-03-01',
  residence: '경기 수원시',
  householdRole: '세대원',
  incomeSelf: 800_000,
  parentCount: 2,
  incomeParents: 6_000_000,
  assetsSelf: 500,
  carSelf: 0,
  subscriptionCount: 15,
  ...over,
});

describe('행복주택 판정', () => {
  it('지역 비교', () => {
    const regions = n.student.rank1Regions.value!;
    expect(inRegions('서울 광진구 능동로 120', regions)).toBe(true);
    expect(inRegions('인천 연수구', regions)).toBe(true);
    expect(inRegions('경기 수원시', regions)).toBe(false);
    expect(inRegions(null, regions)).toBeNull();
  });

  it('수원에 살아도 학교가 서울이면 대학생 계층 1순위, 청년 계층은 2순위라 불가', () => {
    const j = judgeHappy(me(), n);
    expect(j.tiers[0]).toMatchObject({ tier: '대학생', verdict: 'ok' });
    expect(j.tiers[1]).toMatchObject({ tier: '청년', verdict: 'no' });
    expect(j.headline).toBe('대학생 계층 신청 가능');
    // 주거약자용 14B는 빠지고 대학생 주택 2개만 (월세 낮은 순)
    expect(j.options.map((o) => `${o.unit.complex} ${o.unit.type}`)).toEqual(['서울휘경 행복주택 14A', '서울가좌 행복주택 16']);
  });

  it('서울에 살면 두 계층 모두 가능 + 1건만 신청 안내', () => {
    const j = judgeHappy(me({ residence: '서울 광진구' }), n);
    expect(j.tiers.map((t) => t.verdict)).toEqual(['ok', 'ok']);
    expect(j.options).toHaveLength(3);
    expect(j.tips.join(' ')).toContain('1건만');
    expect(j.tips.join(' ')).toContain('대학생 계층 200명, 청년 계층 30명');
  });

  it('차가 있으면 대학생 계층 불가', () => {
    const j = judgeHappy(me({ carSelf: 800 }), n);
    expect(j.tiers[0].verdict).toBe('no');
  });

  it('본인 자산 1억 800만원 초과면 대학생 계층 불가', () => {
    expect(judgeHappy(me({ assetsSelf: 11_000 }), n).tiers[0].verdict).toBe('no');
  });

  it('부모 소득 합계가 3인 기준 초과면 대학생 계층 불가', () => {
    expect(judgeHappy(me({ incomeParents: 8_000_000 }), n).tiers[0].verdict).toBe('no');
  });

  it('사는 곳을 안 넣으면 청년 계층은 확인 필요', () => {
    const j = judgeHappy(me({ residence: null }), n);
    expect(j.tiers[0].verdict).toBe('ok');
    expect(j.tiers[1].verdict).toBe('unknown');
  });

  it('학교를 안 넣고 수원에 살면 대학생 계층 1순위는 확인 필요', () => {
    const j = judgeHappy(me({ school: { name: '', address: '' } }), n);
    expect(j.tiers[0].verdict).toBe('unknown');
  });

  it('장애인이면 주거약자용도 목록에 나온다', () => {
    const j = judgeHappy(me({ disabledSelf: true }), n);
    expect(j.options.some((o) => o.unit.accessible)).toBe(true);
  });
});
