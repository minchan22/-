// LH 행복주택 공고문 텍스트 → 단지, 임대조건, 계층별 자격, 일정.
// 행복주택 공고는 단지 주소와 임대조건이 공고문 안에 있고, 계층(대학생·청년 등)마다 기준이 다르다.

import type {
  Found,
  HappyComplex,
  HappyTierRule,
  HappyUnit,
  LhHappyNotice,
  Schedule,
} from './types';
import { findFirst, flatten, toNum, ymd } from './util';

const NONE = { value: null, page: null } as const;
const TILDE = '[~∼〜～-]';

/** 여러 쪽을 이어 붙인 텍스트에서 위치 → 쪽 번호를 찾을 수 있게 한다 */
class Doc {
  readonly text: string;
  private starts: number[] = [];
  constructor(pages: string[]) {
    let t = '';
    for (const p of pages) {
      this.starts.push(t.length);
      t += flatten(p) + ' ';
    }
    this.text = t;
  }
  pageAt(index: number): number {
    let page = 1;
    for (let i = 0; i < this.starts.length; i++) if (this.starts[i] <= index) page = i + 1;
    return page;
  }
  /** start 패턴부터 end 패턴 직전까지 (end가 없으면 끝까지) */
  section(start: RegExp, end: RegExp | null): { text: string; offset: number } | null {
    const s = this.text.search(start);
    if (s < 0) return null;
    const rest = this.text.slice(s);
    const e = end ? rest.slice(1).search(end) : -1;
    return { text: e >= 0 ? rest.slice(0, e + 1) : rest, offset: s };
  }
}

function found<T>(doc: Doc, sec: { offset: number } | null, idx: number | undefined, value: T | null): Found<T> {
  if (value === null || !sec || idx === undefined) return { value: null, page: null };
  return { value, page: doc.pageAt(sec.offset + idx) };
}

/** "2026. 11. 30." 같이 띄어 쓴 날짜도 읽는다 */
const DATE = String.raw`(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?`;

function parseComplexes(doc: Doc): Found<HappyComplex[]> {
  const sec = doc.section(/건설\s*위치/, /•|2\.\s*임대/);
  if (!sec) return NONE;
  const list: HappyComplex[] = [];
  const re = /-\s*([가-힣A-Za-z0-9·⁃\s]+?행복주택)\s*:\s*(.+?)\s+(?:행복주택\s+)?([\d,]+)\s*호/g;
  for (const m of sec.text.matchAll(re)) {
    const address = m[2].trim();
    const district = address.match(/([가-힣]+[구군])\s/)?.[1] ?? address.match(/([가-힣]+시)\s/)?.[1] ?? null;
    list.push({ name: m[1].replace(/\s+/g, ' ').trim(), address, district, units: toNum(m[3]) });
  }
  return list.length ? { value: list, page: doc.pageAt(sec.offset) } : NONE;
}

const TARGETS: [RegExp, string][] = [
  [/대학생/, '대학생'],
  [/청년/, '청년'],
  [/주거급여/, '주거급여수급자'],
  [/신혼부부|한부모/, '신혼부부·한부모가족'],
  [/고령자/, '고령자'],
];

function targetOf(line: string): string | null {
  for (const [re, name] of TARGETS) if (re.test(line)) return name;
  return null;
}

/**
 * 임대조건 표: 줄마다 "보증금합계 계약금 잔금 월임대료" 네 숫자가 붙어 나온다.
 * 계약금 = 보증금의 5%, 계약금 + 잔금 = 보증금 인 조합만 받아서 다른 숫자와 헷갈리지 않게 한다.
 */
export function parseUnitLine(line: string): { deposit: number; rent: number; index: number } | null {
  // 숫자 토큰을 모두 꺼낸 뒤 연속된 네 개씩 검사 (겹쳐서 찾기 위해)
  const tokens = [...line.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)];
  for (let i = 0; i + 3 < tokens.length; i++) {
    const four = tokens.slice(i, i + 4).map((t) => t[0]);
    if (four.some((x) => x.includes('.'))) continue;
    const [total, down, rest, rent] = four.map(toNum);
    if (total >= 1000 && down + rest === total && Math.abs(down * 20 - total) <= 20 && rent >= 10000) {
      return { deposit: total * 1000, rent, index: tokens[i].index ?? 0 };
    }
  }
  return null;
}

function parseUnits(pages: string[], complexes: HappyComplex[]): Found<HappyUnit[]> {
  const units: HappyUnit[] = [];
  let inTable = false;
  let complex = complexes.length === 1 ? complexes[0].name : null;
  let lastTarget: string | null = null;
  let lastType: string | null = null;
  let lastArea: number | null = null;
  let firstPage: number | null = null;

  for (let pi = 0; pi < pages.length; pi++) {
    const lines = pages[pi].split('\n');
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (/임대대상\s*및\s*임대조건/.test(line)) inTable = true;
      if (/^\s*3\.\s*신청자격/.test(line)) return units.length ? { value: units, page: firstPage } : NONE;
      if (!inTable) continue;

      const head = line.match(/^■\s*(.+?)\s*행복주택/);
      if (head) {
        const short = head[1].replace(/\s+/g, '');
        complex = complexes.find((c) => c.name.replace(/\s+/g, '').includes(short))?.name ?? `${head[1]} 행복주택`;
        lastTarget = lastType = null;
        lastArea = null;
        continue;
      }

      // 주택형·전용면적: "14A 대학생 184 100 14.97 …", "36 25 30 36.39 …", "16.19 14.6521 …"
      const typeAtStart = line.match(/^(\d{2}[A-Z]?)\s+(?=[가-힣(]|\d{1,4}\s+\d{1,4}\s+\d{2}\.\d|\d{2}\.\d)/);
      if (typeAtStart) lastType = typeAtStart[1];
      const area = line.match(/(?:^|\s)(\d{2}\.\d{2})(?=\s+\d+\.\d{3,})/);
      if (area) lastArea = Number(area[1]);
      const leadCounts = line.match(/^\d{2}[A-Z]?\s+(\d{1,4})\s+(\d{1,4})\s+\d{2}\.\d{2}\s/);

      const t = targetOf(line);
      const unit = parseUnitLine(line);
      if (!unit) {
        if (t) lastTarget = t;
        continue;
      }
      const target: string | null = t ?? lastTarget ?? (lines[li - 1] ? targetOf(lines[li - 1]) : null);
      if (!target) continue;
      lastTarget = target;

      // 대상 바로 뒤 두 숫자 = 공급호수, 모집 예비자수
      const counts =
        line.match(/(?:대학생|청년|주거급여|신혼부부\S*|한부모가족|고령자|\(주거약자용\))\s+(\d{1,4})\s+(\d{1,4})\s/) ?? leadCounts;
      const accessible = /주거약자/.test(line) || /주거약자/.test(lines[li - 1] ?? '');
      const type = lastType ?? (lastArea ? String(Math.floor(lastArea)) : null);
      // 같은 형별의 면적만 조금 다른 줄(호수 없음)은 앞 줄과 같은 주택으로 본다
      const prev = units[units.length - 1];
      if (!counts && prev && prev.complex === (complex ?? '단지') && prev.target === target) continue;
      units.push({
        complex: complex ?? '단지',
        type,
        target,
        area: lastArea,
        supply: counts ? Number(counts[1]) : null,
        waitlist: counts ? Number(counts[2]) : null,
        deposit: unit.deposit,
        rent: unit.rent,
        accessible,
        page: pi + 1,
      });
      firstPage ??= pi + 1;
    }
  }
  return units.length ? { value: units, page: firstPage } : NONE;
}

function parseRegions(doc: Doc, sec: { text: string; offset: number } | null) {
  if (!sec) return { regions: NONE as Found<string[]>, basis: NONE as Found<string>, onlyRank1: false };
  const m = sec.text.match(
    /주택건설지역\s*\(([^)]+)\)\s*또는\s*연접지역\s*\(([^)]+)\)\s*이\s*(.+?)인\s*자/,
  );
  let regions: Found<string[]> = NONE;
  let basis: Found<string> = NONE;
  if (m) {
    const list = [m[1], ...m[2].replace(/\d순위/g, ' ').split(/[,，]/)]
      .map((s) => s.replace(/\s+/g, '').trim())
      .filter(Boolean);
    regions = found(doc, sec, m.index, list);
    basis = found(doc, sec, m.index, m[3].replace(/\s+/g, ' ').trim());
  }
  const onlyRank1 = /2순위\s*,?\s*3순위\s*이번\s*공고에서는\s*모집하지\s*않음/.test(sec.text);
  return { regions, basis, onlyRank1 };
}

/** "1인 4,576,036원 이하 120%" 같은 줄을 가구원수별로 (처음 나온 표만) */
function incomeTable(text: string): Record<number, number> | null {
  const out: Record<number, number> = {};
  for (const m of text.matchAll(/([1-6])인\s*([\d,]{7,})원\s*이하\s*\d{3}%/g)) {
    const n = Number(m[1]);
    if (out[n] === undefined) out[n] = toNum(m[2]);
    else break;
  }
  return out[1] !== undefined ? out : null;
}

function parseTier(doc: Doc, start: RegExp, end: RegExp, kind: 'student' | 'youth'): HappyTierRule {
  const sec = doc.section(start, end);
  const rule: HappyTierRule = {
    incomeByHousehold: NONE,
    selfIncome: NONE,
    assetTotal: NONE,
    carLimit: NONE,
    birthFrom: NONE,
    birthTo: NONE,
    rank1Regions: NONE,
    rank1Basis: NONE,
    onlyRank1: false,
  };
  if (!sec) return rule;
  const t = sec.text;

  const incomeAt = t.search(/월평균소득/);
  const table = incomeTable(t);
  if (table) rule.incomeByHousehold = found(doc, sec, incomeAt >= 0 ? incomeAt : 0, table);

  const self = t.match(/세대원\s*\(본인\)\s*1인\s*([\d,]{7,})\s*원/);
  if (self) rule.selfIncome = found(doc, sec, self.index, toNum(self[1]));

  const asset = t.match(/총\s*자산가액(?:\s*합산기준)?(?:이|은)?\s*([\d,]+)\s*만\s*원\s*이하/);
  if (asset) rule.assetTotal = found(doc, sec, asset.index, toNum(asset[1]));

  const noCar = t.match(/자동차를\s*소유하고\s*있지\s*않을\s*것/);
  const car = t.match(/자동차가액이\s*([\d,]+)\s*만\s*원\s*이하/);
  if (noCar) rule.carLimit = found(doc, sec, noCar.index, 0);
  else if (car) rule.carLimit = found(doc, sec, car.index, toNum(car[1]));

  if (kind === 'youth') {
    const b = t.match(new RegExp(`출생일\\s*${DATE}\\s*${TILDE}\\s*${DATE}`));
    if (b) {
      rule.birthFrom = found(doc, sec, b.index, ymd(b[1], b[2], b[3]));
      rule.birthTo = found(doc, sec, b.index, ymd(b[4], b[5], b[6]));
    }
  }

  const r = parseRegions(doc, sec);
  rule.rank1Regions = r.regions;
  rule.rank1Basis = r.basis;
  rule.onlyRank1 = r.onlyRank1;
  return rule;
}

function parseSchedule(flat: string[]): Schedule {
  const y2 = (y: string) => (y.length === 2 ? `20${y}` : y);
  const apply = findFirst(
    flat,
    new RegExp(
      String.raw`접수시작일\s*'?(\d{2,4})\.(\d{1,2})\.(\d{1,2})\.?\s*\([^)]\)\s*\d{1,2}:\d{2}\s*시?부터\s*'?(\d{2,4})\.(\d{1,2})\.(\d{1,2})\.?\s*\([^)]\)\s*(\d{1,2}:\d{2})`,
    ),
    (m) => [ymd(y2(m[1]), m[2], m[3]), ymd(y2(m[4]), m[5], m[6]), m[7]] as const,
  );
  const docTarget = findFirst(
    flat,
    /서류제출\s*대상자\s*발표일\s*:\s*'?(\d{2,4})\.(\d{1,2})\.(\d{1,2})/,
    (m) => ymd(y2(m[1]), m[2], m[3]),
  );
  // 1쪽 요약 일정: (‘26.12.14∼15) (’26.12.21) (‘26.12.22∼24) (‘27.03.31) → 신청, 서류대상 발표, 서류접수, 당첨 발표
  const summary = findFirst(flat, /입주자\s*선정절차\s*및\s*공급일정/, () => true);
  let submit: [string, string] | null = null;
  if (summary.page) {
    const dates = [
      ...flat[summary.page - 1].matchAll(
        new RegExp(String.raw`\(\s*['‘’]?(\d{2})\.(\d{1,2})\.(\d{1,2})(?:\s*${TILDE}\s*(\d{1,2}))?\s*\)`, 'g'),
      ),
    ];
    if (dates.length >= 3 && dates[2][4]) {
      const d = dates[2];
      submit = [ymd(y2(d[1]), d[2], d[3]), ymd(y2(d[1]), d[2], d[4])];
    }
  }
  const winner = findFirst(flat, new RegExp(`당첨\\s*발표\\s*\\[?\\s*${DATE}`), (m) => ymd(m[1], m[2], m[3]));

  return {
    applyStart: { value: apply.value?.[0] ?? null, page: apply.page },
    applyEnd: { value: apply.value?.[1] ?? null, page: apply.page },
    applyEndTime: { value: apply.value?.[2] ?? null, page: apply.page },
    docTargetAnnounce: docTarget,
    docSubmitStart: { value: submit?.[0] ?? null, page: submit ? summary.page : null },
    docSubmitEnd: { value: submit?.[1] ?? null, page: submit ? summary.page : null },
    waitlistAnnounce: winner,
  };
}

export function parseLhHappyNotice(pages: string[]): LhHappyNotice {
  const flat = pages.map(flatten);
  const doc = new Doc(pages);

  const firstLine = (pages[0] ?? '').split('\n').find((l) => l.trim()) ?? '';
  let noticeDate = findFirst(flat, new RegExp(`입주자\\s*모집\\s*공고일\\s*:?\\s*${DATE}`), (m) => ymd(m[1], m[2], m[3]));
  if (!noticeDate.value)
    noticeDate = findFirst(flat, new RegExp(`모집공고일은\\s*${DATE}`), (m) => ymd(m[1], m[2], m[3]));

  const complexes = parseComplexes(doc);
  const units = parseUnits(pages, complexes.value ?? []);
  const selection = findFirst(flat, /경쟁\s*시\s*입주자\s*선정기준\s*입주자\s*선정\s*순서\s*(순위\s*→\s*추첨|추첨)/, (m) =>
    m[1].replace(/\s+/g, ' '),
  );

  const notice: LhHappyNotice = {
    kind: 'LH_HAPPY',
    title: firstLine ? { value: firstLine.trim(), page: 1 } : NONE,
    noticeDate,
    complexes,
    units,
    student: parseTier(doc, /\d-\d\.\s*대학생\s*계층/, /\d-\d\.\s*청년\s*계층|\d\.\s*공급일정/, 'student'),
    youth: parseTier(doc, /\d-\d\.\s*청년\s*계층/, /\d-\d\.\s*신혼부부|\d-\d\.\s*주거급여|\d\.\s*공급일정/, 'youth'),
    selection,
    schedule: parseSchedule(flat),
    missing: [],
  };

  const required: [string, Found<unknown>][] = [
    ['모집공고일(기준일)', notice.noticeDate],
    ['단지 위치', notice.complexes],
    ['임대조건 표', notice.units],
    ['대학생 계층 소득기준', notice.student.incomeByHousehold],
    ['대학생 계층 자산기준', notice.student.assetTotal],
    ['대학생 계층 1순위 지역', notice.student.rank1Regions],
    ['청년 계층 출생일 범위', notice.youth.birthFrom],
    ['청년 계층 소득기준', notice.youth.selfIncome],
    ['청년 계층 자산기준', notice.youth.assetTotal],
    ['청년 계층 1순위 지역', notice.youth.rank1Regions],
    ['청약 신청 기간', notice.schedule.applyStart],
  ];
  notice.missing = required.filter(([, f]) => f.value === null).map(([n]) => n);
  return notice;
}
