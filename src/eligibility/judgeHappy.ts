// 행복주택: 프로필 × 공고 → 계층(대학생·청년)별 판정 + 신청할 수 있는 주택 목록.
// 행복주택은 1순위 안에서 추첨이라 가점이 없다.

import type { HappyComplex, HappyTierRule, HappyUnit, LhHappyNotice } from '../notice/types';
import type { Profile } from '../profile/types';
import type { Check, Verdict } from './judge';

export type HappyTier = '대학생' | '청년';

export interface TierJudgment {
  tier: HappyTier;
  verdict: Verdict;
  checks: Check[];
}

export interface HappyOption {
  unit: HappyUnit;
  complex: HappyComplex | null;
  tier: HappyTier;
  verdict: Verdict;
  note: string | null;
}

export interface HappyJudgment {
  tiers: TierJudgment[];
  overall: Verdict;
  headline: string;
  summary: string;
  options: HappyOption[];
  tips: string[];
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const manwon = (n: number) => `${n.toLocaleString('ko-KR')}만원`;

function combine(checks: Check[]): Verdict {
  if (checks.some((c) => c.verdict === 'no')) return 'no';
  if (checks.some((c) => c.verdict === 'unknown')) return 'unknown';
  return 'ok';
}

const ask = (label: string, what: string, page: number | null = null): Check => ({
  label,
  verdict: 'unknown',
  detail: `내 정보에 ${what}을(를) 입력하면 판정할 수 있어요.`,
  page,
});

const notFound = (label: string): Check => ({
  label,
  verdict: 'unknown',
  detail: '공고에서 기준을 찾지 못했어요. 원문을 확인하세요.',
  page: null,
});

function limit(label: string, value: number | null, max: number | null, page: number | null, fmt: (n: number) => string, what: string): Check {
  if (max === null) return notFound(label);
  if (value === null) return ask(label, what, page);
  const ok = value <= max;
  return { label, verdict: ok ? 'ok' : 'no', detail: `${fmt(value)} ${ok ? '≤' : '>'} 기준 ${fmt(max)}`, page };
}

/** "서울특별시" → "서울", "의정부시" → "의정부", "인천광역시" → "인천" */
function regionKey(name: string): string {
  return name
    .replace(/\s+/g, '')
    .replace(/(특별자치시|특별자치도|특별시|광역시)$/, '')
    .replace(/(시|군|도)$/, '');
}

export function inRegions(address: string | null, regions: string[]): boolean | null {
  if (!address || !address.trim()) return null;
  const a = address.replace(/\s+/g, '');
  return regions.some((r) => {
    const k = regionKey(r);
    return k.length >= 2 && a.includes(k);
  });
}

function common(p: Profile, rule: HappyTierRule, noticeDate: string | null): Check[] {
  const page = rule.assetTotal.page;
  return [
    p.married === null
      ? ask('미혼', '혼인 여부')
      : { label: '미혼', verdict: p.married ? 'no' : 'ok', detail: p.married ? '혼인 중이면 신청할 수 없어요.' : '미혼', page },
    p.ownsHouse === null
      ? ask('무주택 (본인)', '주택 소유 여부')
      : {
          label: '무주택 (본인)',
          verdict: p.ownsHouse ? 'no' : 'ok',
          detail: p.ownsHouse
            ? '본인이 주택이나 분양권을 가지고 있으면 신청할 수 없어요.'
            : `공고일(${noticeDate ?? '?'}) 기준 본인 무주택. 가족이 집이 있어도 괜찮아요.`,
          page,
        },
  ];
}

function rank1Check(rule: HappyTierRule, addresses: { label: string; value: string | null }[]): Check {
  const label = '1순위 지역';
  const regions = rule.rank1Regions.value;
  if (!regions) return notFound(label);
  const page = rule.rank1Regions.page;
  const basis = rule.rank1Basis.value ?? '거주지';
  const hits = addresses.filter((a) => inRegions(a.value, regions) === true);
  if (hits.length) {
    return {
      label,
      verdict: 'ok',
      detail: `${hits.map((h) => h.label).join('·')}가 ${regions[0]} 또는 연접지역이라 1순위예요. (기준: ${basis})`,
      page,
    };
  }
  const unknown = addresses.filter((a) => inRegions(a.value, regions) === null);
  if (unknown.length) return ask(label, unknown.map((u) => u.label).join('·'), page);
  return {
    label,
    verdict: rule.onlyRank1 ? 'no' : 'unknown',
    detail: `${basis}가 ${regions[0]}·연접지역이 아니에요.${rule.onlyRank1 ? ' 이번 공고는 1순위만 모집해요.' : ''}`,
    page,
  };
}

function judgeStudent(p: Profile, n: LhHappyNotice): TierJudgment {
  const r = n.student;
  const checks: Check[] = [];
  const page = r.incomeByHousehold.page;
  const st = p.studentStatus;
  if (st === null) checks.push(ask('신분', '학생 신분'));
  else if (st === '해당없음')
    checks.push({ label: '신분', verdict: 'no', detail: '대학생·취업준비생이 아니에요.', page });
  else {
    const detail: Record<Exclude<typeof st, '해당없음'>, string> = {
      재학: '대학 재학생',
      휴학: '다음 학기 복학 예정이면 신청할 수 있어요. 복학 후 1개월 안에 재학증명서를 못 내면 당첨이 취소돼요.',
      입학예정: '합격증명서로 입학을 증빙해야 하고, 입학 후 1개월 안에 입학증명서를 내야 해요.',
      졸업중퇴2년이내미취업: '취업준비생(졸업·중퇴 2년 이내)으로 신청해요.',
    };
    checks.push({ label: '신분', verdict: 'ok', detail: detail[st], page });
  }
  checks.push(...common(p, r, n.noticeDate.value));

  const table = r.incomeByHousehold.value;
  if (!table) checks.push(notFound('본인+부모 소득'));
  else if (p.parentCount === null) checks.push(ask('본인+부모 소득', '부모 수', page));
  else {
    const size = 1 + p.parentCount;
    const income =
      p.incomeSelf === null ? null : p.parentCount === 0 ? p.incomeSelf : p.incomeParents === null ? null : p.incomeSelf + p.incomeParents;
    checks.push(limit(`본인+부모 월소득 (${size}인 가구)`, income, table[size] ?? null, page, won, '본인·부모 월소득'));
  }
  checks.push(limit('본인 총자산', p.assetsSelf, r.assetTotal.value, r.assetTotal.page, manwon, '본인 총자산'));
  if (r.carLimit.value === 0) {
    checks.push(
      p.carSelf === null
        ? ask('자동차', '자동차가액', r.carLimit.page)
        : {
            label: '자동차',
            verdict: p.carSelf > 0 ? 'no' : 'ok',
            detail: p.carSelf > 0 ? '대학생 계층은 자동차가 없어야 해요.' : '자동차 없음',
            page: r.carLimit.page,
          },
    );
  } else if (r.carLimit.value !== null) {
    checks.push(limit('자동차', p.carSelf, r.carLimit.value, r.carLimit.page, manwon, '자동차가액'));
  }
  checks.push(
    rank1Check(r, [
      { label: '사는 곳', value: p.residence },
      { label: '학교', value: p.school.address },
    ]),
  );
  return { tier: '대학생', verdict: combine(checks), checks };
}

function judgeYouth(p: Profile, n: LhHappyNotice): TierJudgment {
  const r = n.youth;
  const checks: Check[] = [];
  const from = r.birthFrom.value;
  const to = r.birthTo.value;
  if (!from || !to) checks.push(notFound('나이'));
  else if (!p.birthDate) checks.push(ask('나이', '생년월일', r.birthFrom.page));
  else {
    const ok = p.birthDate >= from && p.birthDate <= to;
    checks.push({
      label: '나이',
      verdict: ok ? 'ok' : 'no',
      detail: ok ? `만 19~39세(${from} ~ ${to} 출생)` : `출생일이 ${from} ~ ${to} 범위 밖이에요.`,
      page: r.birthFrom.page,
    });
  }
  checks.push(...common(p, r, n.noticeDate.value));

  const role = p.householdRole;
  if (role === null) checks.push(ask('소득·자산 기준', '세대 구분(세대원·단독세대주·세대주)', r.selfIncome.page));
  else if (role === '세대주') {
    checks.push({
      label: '소득·자산 기준',
      verdict: 'unknown',
      detail: '가족과 함께 사는 세대주면 세대 전체 소득·자산으로 판정해요. 공고 표의 가구원수별 기준을 확인하세요.',
      page: r.incomeByHousehold.page,
    });
  } else {
    checks.push(limit('본인 월소득', p.incomeSelf, r.selfIncome.value, r.selfIncome.page, won, '본인 월소득'));
    checks.push(limit('본인 총자산', p.assetsSelf, r.assetTotal.value, r.assetTotal.page, manwon, '본인 총자산'));
    checks.push(limit('자동차', p.carSelf, r.carLimit.value, r.carLimit.page, manwon, '자동차가액'));
  }
  checks.push(
    p.subscriptionCount === null
      ? ask('청약통장', '청약통장 납입 회차')
      : {
          label: '청약통장',
          verdict: 'ok',
          detail: p.subscriptionCount > 0 ? '가입되어 있어요.' : '입주 전까지 주택청약종합저축에 가입해야 해요.',
          page: null,
        },
  );
  checks.push(rank1Check(r, [{ label: '사는 곳', value: p.residence }]));
  return { tier: '청년', verdict: combine(checks), checks };
}

const VERDICT_ORDER: Record<Verdict, number> = { ok: 0, unknown: 1, no: 2 };

export function judgeHappy(p: Profile, n: LhHappyNotice): HappyJudgment {
  const tiers = [judgeStudent(p, n), judgeYouth(p, n)];
  const byTier = new Map(tiers.map((t) => [t.tier, t]));
  const complexes = n.complexes.value ?? [];

  const options: HappyOption[] = [];
  for (const u of n.units.value ?? []) {
    const tier = u.target === '대학생' ? '대학생' : u.target === '청년' ? '청년' : null;
    if (!tier) continue;
    const t = byTier.get(tier)!;
    if (t.verdict === 'no') continue;
    if (u.accessible && !p.disabledSelf) continue;
    let note: string | null = u.accessible ? '주거약자용 (장애인 등만 신청 가능)' : null;
    if (tier === '청년' && p.incomeSelf === 0) note = '소득이 없으면 대학생 계층 임대조건이 적용돼요.';
    options.push({ unit: u, complex: complexes.find((c) => c.name === u.complex) ?? null, tier, verdict: t.verdict, note });
  }
  options.sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict] || a.unit.rent - b.unit.rent);

  const ok = tiers.filter((t) => t.verdict === 'ok');
  const maybe = tiers.filter((t) => t.verdict === 'unknown');
  const sel = n.selection.value ?? '순위 → 추첨';
  let overall: Verdict;
  let headline: string;
  let summary: string;
  if (ok.length) {
    overall = 'ok';
    headline = `${ok.map((t) => t.tier).join('·')} 계층 신청 가능`;
    summary = `1순위로 신청할 수 있어요. 경쟁하면 ${sel.includes('추첨') ? '추첨으로' : sel} 뽑아요 (가점 없음).`;
  } else if (maybe.length) {
    overall = 'unknown';
    headline = '확인 필요';
    summary = `${maybe.map((t) => t.tier).join('·')} 계층 가능성이 있어요. 확인 항목을 채워주세요.`;
  } else {
    overall = 'no';
    headline = '신청 불가';
    summary = '대학생·청년 계층 모두 조건에 맞지 않아요.';
  }
  if (overall !== 'no' && !options.length) summary += ' 다만 내 계층으로 모집하는 주택이 없어요.';

  const tips: string[] = [];
  if (ok.length + maybe.length > 1)
    tips.push('한 세대에 1건만 신청할 수 있어요. 중복 신청하면 모두 무효예요. 계층과 단지를 하나만 고르세요.');
  const slots = (tier: HappyTier) =>
    options.filter((o) => o.tier === tier).reduce((s, o) => s + (o.unit.waitlist ?? 0), 0);
  if (byTier.get('대학생')!.verdict !== 'no' && byTier.get('청년')!.verdict !== 'no') {
    tips.push(`예비자 모집 수: 대학생 계층 ${slots('대학생')}명, 청년 계층 ${slots('청년')}명. 둘 다 추첨이라 자리가 많은 쪽이 유리할 수 있어요.`);
  }
  const youthOnly = complexes.filter(
    (c) => !(n.units.value ?? []).some((u) => u.complex === c.name && u.target === '청년'),
  );
  if (youthOnly.length && byTier.get('대학생')!.verdict !== 'no')
    tips.push(`${youthOnly.map((c) => c.name).join(', ')}은(는) 청년 계층을 모집하지 않아요. 대학생 계층으로만 넣을 수 있어요.`);
  if (n.youth.rank1Basis.value && !/대학/.test(n.youth.rank1Basis.value))
    tips.push(`청년 계층 1순위는 ${n.youth.rank1Basis.value} 기준이에요. 학교 위치는 인정되지 않아요.`);
  if (p.studentStatus === '휴학')
    tips.push('대학생 계층으로 넣으면 휴학증명서 등으로 복학 예정을 증빙하고, 복학 후 1개월 안에 재학증명서를 내야 해요.');
  if (n.units.value?.some((u) => u.accessible) && !p.disabledSelf)
    tips.push('주거약자용 주택은 장애인 등 주거약자만 신청할 수 있어 목록에서 뺐어요.');

  return { tiers, overall, headline, summary, options, tips };
}
