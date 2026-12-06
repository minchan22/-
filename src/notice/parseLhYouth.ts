// LH 청년매입임대 공고문 텍스트 → 구조화된 값.
// LH 공고는 문구가 회차마다 거의 같아서 정규식으로 뽑는다.
// 못 찾은 값은 null로 두고 missing에 이름을 남긴다 (화면에서 "원문 확인"으로 표시).

import type {
  AssetLimit,
  Found,
  IncomeByHousehold,
  LhYouthNotice,
  NoticeKind,
  ScoreRule,
} from './types';

const WEEKDAY = '[월화수목금토일]';

/** 쪽마다 줄바꿈을 공백으로 합친 텍스트 (표 셀이 여러 줄로 쪼개져도 정규식이 걸리도록) */
function flatten(page: string): string {
  return page.replace(/\s+/g, ' ');
}

function toNum(s: string): number {
  return Number(s.replace(/,/g, ''));
}

function ymd(y: string | number, m: string | number, d: string | number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 모든 쪽에서 처음 맞는 곳을 찾아 변환 */
function findFirst<T>(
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

export function detectKind(pages: string[]): NoticeKind {
  const head = flatten(pages.slice(0, 2).join(' '));
  if (/청년\s*매입\s*임대/.test(head) && /모집\s*공고/.test(head)) return 'LH_YOUTH_PURCHASE';
  if (/행복주택/.test(head) && /모집\s*공고/.test(head)) return 'LH_HAPPY';
  if (/주택\s*(내역|목록)/.test(head) && /(소재지|주소)/.test(head) && !/모집\s*공고/.test(head))
    return 'HOUSING_LIST';
  return 'UNKNOWN';
}

/** "12.18" 같은 월.일을 공고일 기준 연도로 보정 (공고일보다 몇 달 앞이면 다음 해) */
export function resolveMonthDay(md: string, noticeDate: string | null): string | null {
  const m = md.match(/^(\d{1,2})\.(\d{1,2})$/);
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (!noticeDate) return null;
  const [ny, nm] = noticeDate.split('-').map(Number);
  const year = month < nm - 2 ? ny + 1 : ny;
  return ymd(year, month, day);
}

/** 쪽 텍스트에서 "(1인) 4,576,036원" 패턴을 순서대로 모두 꺼낸다 */
function incomeEntries(text: string): { size: 1 | 2 | 3; amount: number }[] {
  const out: { size: 1 | 2 | 3; amount: number }[] = [];
  for (const m of text.matchAll(/\(([123])인\)\s*([\d,]{6,})\s*원/g)) {
    out.push({ size: Number(m[1]) as 1 | 2 | 3, amount: toNum(m[2]) });
  }
  return out;
}

function parseIncome(flat: string[]) {
  const rank2: Found<IncomeByHousehold> = { value: null, page: null };
  const rank3: Found<IncomeByHousehold> = { value: null, page: null };
  const half: Found<IncomeByHousehold> = { value: null, page: null };

  for (let i = 0; i < flat.length; i++) {
    const t = flat[i];
    if (!rank2.value && /소득\s*·?\s*자산\s*기준/.test(t) && /2순위/.test(t)) {
      // 2순위 문구 이후: (1인)(2인)(3인)… 다음 (1인)이 3순위
      const start = t.search(/2순위\s*가구당|2순위/);
      const entries = incomeEntries(t.slice(Math.max(0, start)));
      const r2: IncomeByHousehold = {};
      let idx = 0;
      while (idx < entries.length && r2[entries[idx].size] === undefined) {
        r2[entries[idx].size] = entries[idx].amount;
        idx++;
      }
      if (r2[1] !== undefined) {
        rank2.value = r2;
        rank2.page = i + 1;
      }
      const rest = entries.slice(idx);
      if (rest.length && rest[0].size === 1) {
        rank3.value = { 1: rest[0].amount };
        rank3.page = i + 1;
      }
    }
    if (!half.value && /50%\s*이하/.test(t)) {
      const at = t.search(/소득기준\s*50%\s*이하/);
      if (at >= 0) {
        const entries = incomeEntries(t.slice(at));
        const h: IncomeByHousehold = {};
        for (const e of entries) if (h[e.size] === undefined) h[e.size] = e.amount;
        if (h[1] !== undefined) {
          half.value = h;
          half.page = i + 1;
        }
      }
    }
  }
  return { rank2, rank3, half };
}

function parseAssets(flat: string[]) {
  const pick = (anchor: RegExp): Found<AssetLimit> => {
    for (let i = 0; i < flat.length; i++) {
      const t = flat[i];
      const a = t.search(anchor);
      if (a < 0) continue;
      const after = t.slice(a);
      const total = after.match(/총자산\s*([\d,]+)\s*만\s*원\s*이하/);
      const car = after.match(/자동차\s*([\d,]+)\s*만\s*원\s*이하/);
      if (total && car) return { value: { total: toNum(total[1]), car: toNum(car[1]) }, page: i + 1 };
    }
    return { value: null, page: null };
  };
  return {
    rank2: pick(/국민임대주택\s*자산기준\s*충족/),
    rank3: pick(/행복주택\s*\(청년\)\s*자산기준\s*충족/),
  };
}

function parseSchedule(flat: string[], noticeDate: string | null) {
  const md = (re: RegExp): Found<string> =>
    findFirst(flat, re, (m) => resolveMonthDay(m[1], noticeDate));
  const full = (re: RegExp): Found<string> => findFirst(flat, re, (m) => ymd(m[1], m[2], m[3]));

  // 청약신청 시작: "공급단계 일정" 표에서 첫 날짜
  const applyStart = md(new RegExp(`공급단계\\s*일정.*?(\\d{1,2}\\.\\d{1,2})\\(${WEEKDAY}\\)`));
  const applyEnd = md(new RegExp(`마감일\\s*\\((\\d{1,2}\\.\\d{1,2})\\(${WEEKDAY}\\)\\)`));

  let docTargetAnnounce = full(
    /서류제출\s*대상자\s*발표\s*:\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\./,
  );
  if (!docTargetAnnounce.value)
    docTargetAnnounce = md(new RegExp(`서류제출\\s*(\\d{1,2}\\.\\d{1,2})\\(${WEEKDAY}\\)`));

  const period = findFirst(
    flat,
    /서류제출\s*기간\s*:\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\..*?~\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\./,
    (m) => [ymd(m[1], m[2], m[3]), ymd(m[4], m[5], m[6])] as const,
  );
  const docSubmitStart: Found<string> = { value: period.value?.[0] ?? null, page: period.page };
  const docSubmitEnd: Found<string> = { value: period.value?.[1] ?? null, page: period.page };

  const waitlistAnnounce = md(new RegExp(`예비자\\s*(\\d{1,2}\\.\\d{1,2})\\(${WEEKDAY}\\)`));

  return { applyStart, applyEnd, docTargetAnnounce, docSubmitStart, docSubmitEnd, waitlistAnnounce };
}

function parsePoints(flat: string[]) {
  const num = (re: RegExp) => findFirst(flat, re, (m) => Number(m[1]));
  const subscription = findFirst(flat, /청약저축\s*또는\s*주택청약종합저축\s*납입횟수/, () => true);
  let rules: Found<ScoreRule[]> = { value: null, page: null };
  if (subscription.page) {
    const t = flat[subscription.page - 1];
    const list: ScoreRule[] = [];
    for (const m of t.matchAll(/(\d+)회\s*이상(?:\s*\d+회\s*미만)?\s*(\d)\s*점/g)) {
      list.push({ minCount: Number(m[1]), points: Number(m[2]) });
    }
    if (list.length) {
      list.sort((a, b) => b.minCount - a.minCount);
      rules = { value: list, page: subscription.page };
    }
  }
  return {
    welfare: findFirst(
      flat,
      /(\d)\s*점\s*수급자\s*중\s*하나에|수급자\s*중\s*하나에\s*해당하는\s*자\s*(\d)\s*점/,
      (m) => Number(m[1] ?? m[2]),
    ),
    parentNoHome: num(/부모\s*무주택\s*(\d)\s*점/),
    disabledSelf: num(/본인이\s*장애인인\s*경우\s*(\d)\s*점/),
    disabledParent: num(/부모가\s*장애인인\s*경우\s*(\d)\s*점/),
    lowIncome: num(/50%\s*이하인\s*경우\s*(\d)\s*점/),
    subscription: rules,
  };
}

export function parseLhYouthNotice(pages: string[]): LhYouthNotice {
  const flat = pages.map(flatten);
  const kind = detectKind(pages);

  const firstLine = (pages[0] ?? '').split('\n').find((l) => l.trim()) ?? '';
  const title: Found<string> = firstLine ? { value: firstLine.trim(), page: 1 } : { value: null, page: null };
  const region = findFirst(flat, /([가-힣]+지역본부)/, (m) => m[1]);
  const managementNo = findFirst(flat, /주택관리번호\)?\s*:?\s*(\d{4}-\d+)/, (m) => m[1]);
  const totalUnits = findFirst(flat, /총\s*([\d,]+)\s*호/, (m) => toNum(m[1]));

  let noticeDate = findFirst(flat, /모집공고일은\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\./, (m) => ymd(m[1], m[2], m[3]));
  if (!noticeDate.value)
    noticeDate = findFirst(flat, /공고일\s*현재\s*\((\d{4})\.(\d{1,2})\.(\d{1,2})\.?\)/, (m) => ymd(m[1], m[2], m[3]));

  const birth = findFirst(
    flat,
    /\((\d{4})\.(\d{1,2})\.(\d{1,2})\.?\s*~\s*(\d{4})\.(\d{1,2})\.(\d{1,2})\.?\s*출생자\)/,
    (m) => [ymd(m[1], m[2], m[3]), ymd(m[4], m[5], m[6])] as const,
  );
  const under30BirthFrom = findFirst(
    flat,
    /30세\s*미만\s*\((\d{4})\.(\d{1,2})\.(\d{1,2})\.?\s*이후\s*출생\)/,
    (m) => ymd(m[1], m[2], m[3]),
  );

  const income = parseIncome(flat);
  const assets = parseAssets(flat);
  const schedule = parseSchedule(flat, noticeDate.value);
  const points = parsePoints(flat);

  const notice: LhYouthNotice = {
    kind,
    title,
    region,
    managementNo,
    totalUnits,
    noticeDate,
    youthBirthFrom: { value: birth.value?.[0] ?? null, page: birth.page },
    youthBirthTo: { value: birth.value?.[1] ?? null, page: birth.page },
    under30BirthFrom,
    rank2Income: income.rank2,
    rank3Income: income.rank3,
    halfIncome: income.half,
    rank2Assets: assets.rank2,
    rank3Assets: assets.rank3,
    schedule,
    points,
    missing: [],
  };

  const required: [string, Found<unknown>][] = [
    ['모집공고일(기준일)', notice.noticeDate],
    ['청년 출생일 범위', notice.youthBirthFrom],
    ['2순위 소득기준', notice.rank2Income],
    ['3순위 소득기준', notice.rank3Income],
    ['2순위 자산기준', notice.rank2Assets],
    ['3순위 자산기준', notice.rank3Assets],
    ['소득 50% 가점 기준', notice.halfIncome],
    ['청약 신청 시작일', notice.schedule.applyStart],
    ['청약 신청 마감일', notice.schedule.applyEnd],
    ['서류제출 기간', notice.schedule.docSubmitStart],
    ['청약통장 가점표', notice.points.subscription],
  ];
  notice.missing = required.filter(([, f]) => f.value === null).map(([name]) => name);
  return notice;
}
