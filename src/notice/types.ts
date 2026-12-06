/** 공고에서 뽑은 값 하나. page는 원문 쪽수(1부터), 못 찾으면 value=null */
export interface Found<T> {
  value: T | null;
  page: number | null;
}

export type NoticeKind = 'LH_YOUTH_PURCHASE' | 'LH_HAPPY' | 'HOUSING_LIST' | 'UNKNOWN';

/** 가구원수(1~3인)별 월평균소득 기준 (원) */
export type IncomeByHousehold = Partial<Record<1 | 2 | 3, number>>;

export interface AssetLimit {
  /** 총자산 상한 (만원) */
  total: number;
  /** 자동차가액 상한 (만원) */
  car: number;
}

export interface ScoreRule {
  minCount: number;
  points: number;
}

export interface Schedule {
  applyStart: Found<string>;
  applyEnd: Found<string>;
  /** 신청 마감 시각 (예: 16:00) */
  applyEndTime: Found<string>;
  docTargetAnnounce: Found<string>;
  docSubmitStart: Found<string>;
  docSubmitEnd: Found<string>;
  /** 예비입주자 순번(당첨자) 발표 */
  waitlistAnnounce: Found<string>;
}

export interface LhYouthNotice {
  kind: 'LH_YOUTH_PURCHASE';
  title: Found<string>;
  region: Found<string>;
  managementNo: Found<string>;
  totalUnits: Found<number>;
  /** 모집공고일 = 자격 판단 기준일 (YYYY-MM-DD) */
  noticeDate: Found<string>;
  /** 19~39세 청년 출생일 범위 (YYYY-MM-DD) */
  youthBirthFrom: Found<string>;
  youthBirthTo: Found<string>;
  /** 수급자·차상위 부모와 분리 거주해도 되는 30세 미만 기준 출생일 */
  under30BirthFrom: Found<string>;
  rank2Income: Found<IncomeByHousehold>;
  rank3Income: Found<IncomeByHousehold>;
  /** 가점: 소득기준 50% 이하 금액 */
  halfIncome: Found<IncomeByHousehold>;
  rank2Assets: Found<AssetLimit>;
  rank3Assets: Found<AssetLimit>;
  schedule: Schedule;
  points: {
    welfare: Found<number>;
    parentNoHome: Found<number>;
    disabledSelf: Found<number>;
    disabledParent: Found<number>;
    lowIncome: Found<number>;
    subscription: Found<ScoreRule[]>;
  };
  /** 추출에 실패한 항목 이름 */
  missing: string[];
}

// ---------------- 행복주택 ----------------

export interface HappyComplex {
  /** 예: 서울휘경 행복주택 */
  name: string;
  address: string;
  /** 예: 동대문구 */
  district: string | null;
  units: number | null;
}

/** 임대조건 표의 한 줄 (단지 × 형별 × 공급대상) */
export interface HappyUnit {
  complex: string;
  /** 주택형 (예: 14A, 16) */
  type: string | null;
  /** 공급대상 (대학생, 청년, 주거급여수급자, 신혼부부·한부모가족) */
  target: string;
  /** 주거전용면적 ㎡ */
  area: number | null;
  supply: number | null;
  /** 모집 예비자 수 */
  waitlist: number | null;
  /** 임대보증금 (원) */
  deposit: number;
  /** 월임대료 (원) */
  rent: number;
  /** 주거약자용 (장애인 등만 신청 가능) */
  accessible: boolean;
  page: number;
}

export interface HappyTierRule {
  /** 가구원수별 월평균소득 기준 (원). 대학생: 본인+부모, 청년: 세대 기준 */
  incomeByHousehold: Found<Record<number, number>>;
  /** 청년 계층에서 세대원·단독세대주일 때 본인 소득 기준 (원) */
  selfIncome: Found<number>;
  /** 총자산 상한 (만원) */
  assetTotal: Found<number>;
  /** 자동차가액 상한 (만원). 0이면 차를 가지고 있으면 안 됨 */
  carLimit: Found<number>;
  birthFrom: Found<string>;
  birthTo: Found<string>;
  /** 1순위 지역 (주택건설지역 + 연접지역) */
  rank1Regions: Found<string[]>;
  /** 1순위 판단 근거 (예: 거주지나 재학 중인 대학 소재지) */
  rank1Basis: Found<string>;
  /** 2·3순위를 모집하지 않는 공고인지 */
  onlyRank1: boolean;
}

export interface LhHappyNotice {
  kind: 'LH_HAPPY';
  title: Found<string>;
  noticeDate: Found<string>;
  complexes: Found<HappyComplex[]>;
  units: Found<HappyUnit[]>;
  student: HappyTierRule;
  youth: HappyTierRule;
  /** 경쟁 시 선정 방법 (예: 순위 → 추첨) */
  selection: Found<string>;
  schedule: Schedule;
  missing: string[];
}

export type AnyNotice = LhYouthNotice | LhHappyNotice;
