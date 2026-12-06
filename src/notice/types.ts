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
  docTargetAnnounce: Found<string>;
  docSubmitStart: Found<string>;
  docSubmitEnd: Found<string>;
  waitlistAnnounce: Found<string>;
}

export interface LhYouthNotice {
  kind: NoticeKind;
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
