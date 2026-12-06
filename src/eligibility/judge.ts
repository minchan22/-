// 프로필 × 공고 → 자격 판정. AI 없이 규칙으로만 판단해 결과를 재현할 수 있게 한다.

import type { Found, LhYouthNotice } from '../notice/types';
import type { Profile } from '../profile/types';

export type Verdict = 'ok' | 'no' | 'unknown';

export interface Check {
  label: string;
  verdict: Verdict;
  detail: string;
  page: number | null;
}

export interface RankResult {
  rank: 1 | 2 | 3;
  verdict: Verdict;
  checks: Check[];
}

export interface ScoreItem {
  label: string;
  points: number;
  max: number;
  verdict: Verdict;
  detail: string;
}

export interface Judgment {
  /** 공통 요건 (나이·신분, 혼인, 무주택) */
  basic: Check[];
  /** 신청 자격 경로: 청년 / 대학생 / 취업준비생 */
  route: '청년' | '대학생' | '취업준비생' | null;
  ranks: RankResult[];
  /** 신청 가능한 가장 높은 순위. 없으면 null */
  bestRank: 1 | 2 | 3 | null;
  overall: Verdict;
  summary: string;
  /** bestRank(없으면 가능성이 있는 순위) 기준 예상 가점 */
  score: { rank: 1 | 2 | 3; total: number; max: number; items: ScoreItem[] } | null;
  tips: string[];
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const manwon = (n: number) => `${n.toLocaleString('ko-KR')}만원`;

function combine(checks: Check[]): Verdict {
  if (checks.some((c) => c.verdict === 'no')) return 'no';
  if (checks.some((c) => c.verdict === 'unknown')) return 'unknown';
  return 'ok';
}

function missingRule(label: string, f: Found<unknown>): Check {
  return { label, verdict: 'unknown', detail: '공고에서 기준을 찾지 못했어요. 원문을 확인하세요.', page: f.page };
}

function needInput(label: string, what: string, page: number | null): Check {
  return { label, verdict: 'unknown', detail: `내 정보에 ${what}을(를) 입력하면 판정할 수 있어요.`, page };
}

function limitCheck(
  label: string,
  value: number | null,
  limit: number | null,
  page: number | null,
  fmt: (n: number) => string,
  what: string,
): Check {
  if (limit === null) return { label, verdict: 'unknown', detail: '공고에서 기준을 찾지 못했어요.', page };
  if (value === null) return needInput(label, what, page);
  const ok = value <= limit;
  return {
    label,
    verdict: ok ? 'ok' : 'no',
    detail: `${fmt(value)} ${ok ? '≤' : '>'} 기준 ${fmt(limit)}`,
    page,
  };
}

function judgeBasic(p: Profile, n: LhYouthNotice): { checks: Check[]; route: Judgment['route'] } {
  const checks: Check[] = [];
  let route: Judgment['route'] = null;

  // 나이 → 청년(①). ①이 아니면 대학생(②)·취업준비생(③)
  const from = n.youthBirthFrom.value;
  const to = n.youthBirthTo.value;
  const page = n.youthBirthFrom.page;
  if (!from || !to) {
    checks.push(missingRule('나이·신분', n.youthBirthFrom));
  } else if (!p.birthDate) {
    checks.push(needInput('나이·신분', '생년월일', page));
  } else if (p.birthDate >= from && p.birthDate <= to) {
    route = '청년';
    const extra =
      p.studentStatus === '휴학' || p.studentStatus === '재학'
        ? ' 대학생이 아니라 청년으로 신청하므로 휴학 여부는 상관없고 재학증명서도 필요 없어요.'
        : '';
    checks.push({
      label: '나이·신분',
      verdict: 'ok',
      detail: `만 19~39세 청년(출생 ${from} ~ ${to})에 해당해요.${extra}`,
      page,
    });
  } else {
    const st = p.studentStatus;
    if (st === '재학' || st === '휴학' || st === '입학예정') {
      route = '대학생';
      const doc =
        st === '휴학'
          ? '복학예정자로 신청: 휴학증명서와 각서를 내고, 선정되면 복학 후 1개월 안에 재학증명서를 내야 해요.'
          : st === '입학예정'
            ? '입학예정자로 신청: 입학증명서(또는 등록금 납부확인서)와 각서가 필요해요.'
            : '재학증명서가 필요해요.';
      checks.push({ label: '나이·신분', verdict: 'ok', detail: `청년 나이 범위 밖이라 대학생으로 신청해요. ${doc}`, page });
    } else if (st === '졸업중퇴2년이내미취업') {
      route = '취업준비생';
      checks.push({
        label: '나이·신분',
        verdict: 'ok',
        detail: '청년 나이 범위 밖이라 취업준비생으로 신청해요. 졸업(제적)증명서와 건강보험 자격득실확인서가 필요해요.',
        page,
      });
    } else if (st === null) {
      checks.push(needInput('나이·신분', '학생 신분', page));
    } else {
      checks.push({
        label: '나이·신분',
        verdict: 'no',
        detail: `출생일이 청년 범위(${from} ~ ${to}) 밖이고 대학생·취업준비생도 아니에요.`,
        page,
      });
    }
  }

  const np = n.noticeDate.page;
  checks.push(
    p.married === null
      ? needInput('미혼', '혼인 여부', np)
      : { label: '미혼', verdict: p.married ? 'no' : 'ok', detail: p.married ? '미혼 청년만 신청할 수 있어요.' : '미혼', page: n.youthBirthFrom.page },
  );
  checks.push(
    p.ownsHouse === null
      ? needInput('무주택', '주택 소유 여부', np)
      : {
          label: '무주택',
          verdict: p.ownsHouse ? 'no' : 'ok',
          detail: p.ownsHouse
            ? '공고일 기준 무주택자여야 해요. 분양권·입주권도 주택으로 볼 수 있어요.'
            : `공고일(${n.noticeDate.value ?? '?'}) 기준 무주택. 부모가 집이 있어도 신청 가능해요.`,
          page: n.youthBirthFrom.page,
        },
  );
  return { checks, route };
}

function judgeRank1(p: Profile, n: LhYouthNotice): RankResult {
  const checks: Check[] = [];
  const w = p.welfare;
  if (w === null) checks.push(needInput('수급자·차상위·한부모', '1순위 해당 여부', 3));
  else if (w === '없음')
    checks.push({ label: '수급자·차상위·한부모', verdict: 'no', detail: '해당 없음', page: 3 });
  else if (w.endsWith('본인'))
    checks.push({ label: '수급자·차상위·한부모', verdict: 'ok', detail: `${w.replace('-', ' ')} 해당`, page: 3 });
  else {
    // 부모가 수급자·차상위: 같은 주민등록표 또는 30세 미만
    const under30 = n.under30BirthFrom.value;
    const young = p.birthDate && under30 ? p.birthDate >= under30 : null;
    if (p.sameRegistryWithParent) {
      checks.push({ label: '수급자·차상위 부모', verdict: 'ok', detail: '부모와 같은 주민등록표에 있어 인정돼요.', page: 3 });
    } else if (young) {
      checks.push({
        label: '수급자·차상위 부모',
        verdict: 'ok',
        detail: `30세 미만(${under30} 이후 출생)이라 부모와 따로 살아도 인정돼요.`,
        page: n.under30BirthFrom.page,
      });
    } else if (p.sameRegistryWithParent === null || young === null) {
      checks.push(needInput('수급자·차상위 부모', '부모와 같은 주민등록표 여부·생년월일', 3));
    } else {
      checks.push({
        label: '수급자·차상위 부모',
        verdict: 'no',
        detail: '30세 이상이면 부모와 같은 주민등록표에 있어야 해요.',
        page: 3,
      });
    }
  }
  return { rank: 1, verdict: combine(checks), checks };
}

function householdSize(p: Profile): 1 | 2 | 3 | null {
  return p.parentCount === null ? null : ((1 + p.parentCount) as 1 | 2 | 3);
}

function judgeRank2(p: Profile, n: LhYouthNotice): RankResult {
  const checks: Check[] = [];
  const inc = n.rank2Income;
  const size = householdSize(p);
  if (!inc.value) checks.push(missingRule('본인+부모 소득', inc));
  else if (size === null) checks.push(needInput('본인+부모 소득', '부모 수', inc.page));
  else {
    const total = p.incomeSelf !== null && p.incomeParents !== null ? p.incomeSelf + p.incomeParents : null;
    const income = size === 1 ? p.incomeSelf : total;
    checks.push(
      limitCheck(`본인+부모 월소득 (${size}인 가구)`, income, inc.value[size] ?? null, inc.page, won, '본인·부모 월소득'),
    );
  }
  const as = n.rank2Assets;
  if (!as.value) checks.push(missingRule('본인+부모 자산', as));
  else {
    const assets =
      p.assetsSelf !== null && (p.parentCount === 0 || p.assetsParents !== null)
        ? p.assetsSelf + (p.parentCount === 0 ? 0 : (p.assetsParents ?? 0))
        : null;
    checks.push(limitCheck('본인+부모 총자산', assets, as.value.total, as.page, manwon, '본인·부모 총자산'));
    const car =
      p.carSelf !== null && (p.parentCount === 0 || p.carParents !== null)
        ? Math.max(p.carSelf, p.parentCount === 0 ? 0 : (p.carParents ?? 0))
        : null;
    checks.push(limitCheck('가장 비싼 자동차', car, as.value.car, as.page, manwon, '자동차가액'));
  }
  return { rank: 2, verdict: combine(checks), checks };
}

function judgeRank3(p: Profile, n: LhYouthNotice): RankResult {
  const checks: Check[] = [];
  const inc = n.rank3Income;
  if (!inc.value) checks.push(missingRule('본인 소득', inc));
  else checks.push(limitCheck('본인 월소득', p.incomeSelf, inc.value[1] ?? null, inc.page, won, '본인 월소득'));
  const as = n.rank3Assets;
  if (!as.value) checks.push(missingRule('본인 자산', as));
  else {
    checks.push(limitCheck('본인 총자산', p.assetsSelf, as.value.total, as.page, manwon, '본인 총자산'));
    checks.push(limitCheck('본인 자동차', p.carSelf, as.value.car, as.page, manwon, '자동차가액'));
  }
  return { rank: 3, verdict: combine(checks), checks };
}

function scoreFor(rank: 1 | 2 | 3, p: Profile, n: LhYouthNotice): Judgment['score'] {
  const items: ScoreItem[] = [];
  const pt = n.points;

  const yn = (label: string, rule: number | null, v: boolean | null, what: string) => {
    if (rule === null) return;
    items.push({
      label,
      points: v ? rule : 0,
      max: rule,
      verdict: v === null ? 'unknown' : v ? 'ok' : 'no',
      detail: v === null ? `${what}을(를) 입력하세요` : v ? `+${rule}점` : '해당 없음',
    });
  };

  if (rank === 1) {
    const w = p.welfare;
    const hit = w === null ? null : w.startsWith('수급자') || w.startsWith('한부모');
    yn('수급자·한부모', pt.welfare.value, hit, '1순위 유형');
  }
  yn('부모 무주택', pt.parentNoHome.value, p.parentsNoHome, '부모 무주택 여부');

  if (pt.disabledSelf.value !== null) {
    const self = p.disabledSelf;
    const parent = p.disabledParent;
    const pts = self ? pt.disabledSelf.value : parent ? (pt.disabledParent.value ?? 0) : 0;
    const unknown = self === null || (!self && parent === null);
    items.push({
      label: '장애',
      points: pts,
      max: pt.disabledSelf.value,
      verdict: unknown ? 'unknown' : pts > 0 ? 'ok' : 'no',
      detail: unknown ? '장애 여부를 입력하세요' : pts > 0 ? `+${pts}점` : '해당 없음',
    });
  }

  if (rank !== 1 && pt.lowIncome.value !== null && n.halfIncome.value) {
    const size = rank === 3 ? 1 : householdSize(p);
    const limit = size ? (n.halfIncome.value[size] ?? null) : null;
    const income =
      rank === 3
        ? p.incomeSelf
        : p.incomeSelf !== null && (p.parentCount === 0 || p.incomeParents !== null)
          ? p.incomeSelf + (p.parentCount === 0 ? 0 : (p.incomeParents ?? 0))
          : null;
    const hit = income === null || limit === null ? null : income <= limit;
    items.push({
      label: '소득 50% 이하',
      points: hit ? pt.lowIncome.value : 0,
      max: pt.lowIncome.value,
      verdict: hit === null ? 'unknown' : hit ? 'ok' : 'no',
      detail:
        hit === null
          ? '소득을 입력하세요'
          : `${won(income!)} ${hit ? '≤' : '>'} ${won(limit!)}${hit ? ` → +${pt.lowIncome.value}점` : ''}`,
    });
  }

  const rules = pt.subscription.value;
  if (rules) {
    const max = Math.max(...rules.map((r) => r.points));
    const c = p.subscriptionCount;
    const got = c === null ? 0 : (rules.find((r) => c >= r.minCount)?.points ?? 0);
    const next = c === null ? null : [...rules].reverse().find((r) => c < r.minCount);
    items.push({
      label: '청약통장 납입횟수',
      points: got,
      max,
      verdict: c === null ? 'unknown' : got > 0 ? 'ok' : 'no',
      detail:
        c === null
          ? '납입 회차를 입력하세요'
          : `${c}회 → ${got}점${next ? ` (${next.minCount}회부터 ${next.points}점)` : ''}`,
    });
  }

  return {
    rank,
    total: items.reduce((s, i) => s + i.points, 0),
    max: items.reduce((s, i) => s + i.max, 0),
    items,
  };
}

export function judge(p: Profile, n: LhYouthNotice): Judgment {
  const { checks: basic, route } = judgeBasic(p, n);
  const ranks = [judgeRank1(p, n), judgeRank2(p, n), judgeRank3(p, n)];
  const basicVerdict = combine(basic);

  const okRank = ranks.find((r) => r.verdict === 'ok');
  const maybeRank = ranks.find((r) => r.verdict === 'unknown');
  const bestRank = basicVerdict === 'ok' && okRank ? okRank.rank : null;

  let overall: Verdict;
  let summary: string;
  if (basicVerdict === 'no') {
    overall = 'no';
    summary = '공통 자격을 충족하지 않아요.';
  } else if (ranks.every((r) => r.verdict === 'no')) {
    overall = 'no';
    summary = '1~3순위 어디에도 해당하지 않아요.';
  } else if (bestRank && basicVerdict === 'ok') {
    overall = 'ok';
    summary =
      bestRank === 1
        ? '수급자·차상위·한부모 자격으로 가장 먼저 뽑혀요. 임대료는 시세의 40%, 보증금 100만원이에요.'
        : bestRank === 2
          ? '본인과 부모 소득·자산이 기준 안이에요. 임대료는 시세의 50%, 보증금 200만원이에요.'
          : '본인 소득·자산이 기준 안이에요. 임대료는 시세의 50%, 보증금 200만원이에요.';
  } else {
    overall = 'unknown';
    const r = okRank ?? maybeRank;
    summary = r ? `${r.rank}순위 가능성이 있어요. 확인 필요 항목을 채워주세요.` : '확인 필요 항목을 채워주세요.';
  }

  const scoreRank = bestRank ?? okRank?.rank ?? maybeRank?.rank ?? null;
  const score = scoreRank ? scoreFor(scoreRank, p, n) : null;

  const tips: string[] = [];
  if (bestRank === 3 && ranks[1].verdict !== 'no')
    tips.push('2순위 가능성도 있어요. 부모 소득·자산을 입력하면 확인할 수 있어요. 신청 후에는 순위를 바꿀 수 없어요.');
  if (bestRank === 2 || scoreRank === 2)
    tips.push('2순위로 신청하면 청약할 때 세대원에 부모 인적사항을 꼭 넣어야 해요.');
  if (p.parentsNoHome)
    tips.push('부모 무주택 가점을 받으려면 부모와 따로 살아도 세대원에 부모를 추가해야 해요.');
  tips.push('모집단위(구) 하나만 골라 신청할 수 있고, 1인 1주택만 신청할 수 있어요.');
  if (p.gender) tips.push(`주택목록의 성별용도 구분을 확인하세요. ${p.gender === '남' ? '여성' : '남성'}전용 주택에 신청하면 부적격이에요.`);

  return { basic, route, ranks, bestRank, overall, summary, score, tips };
}
