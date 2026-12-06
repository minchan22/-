/** 모르는 값은 null로 둔다 → 판정에서 "확인 필요"로 표시 */
export type StudentStatus = '재학' | '휴학' | '입학예정' | '졸업중퇴2년이내미취업' | '해당없음';

/** 1순위(수급자·차상위·한부모) 해당 여부 */
export type WelfareType =
  | '없음'
  | '수급자-본인'
  | '수급자-부모'
  | '차상위-본인'
  | '차상위-부모'
  | '한부모-본인';

export interface Profile {
  birthDate: string | null; // YYYY-MM-DD
  gender: '남' | '여' | null;
  married: boolean | null;
  /** 본인이 주택·분양권을 가지고 있는지 */
  ownsHouse: boolean | null;
  studentStatus: StudentStatus | null;
  /** 지금 주민등록상 사는 곳 (예: 서울 광진구). 행복주택 1순위 판정용 */
  residence: string | null;
  /** 주민등록상 세대 구분. 행복주택 청년 계층 소득·자산 기준이 달라짐 */
  householdRole: '세대원' | '단독세대주' | '세대주' | null;

  welfare: WelfareType | null;
  /** 수급자·차상위 부모와 같은 주민등록표에 있는지 (부모가 해당자일 때만 의미) */
  sameRegistryWithParent: boolean | null;

  /** 본인 월평균 소득 (원) */
  incomeSelf: number | null;
  /** 소득·자산 검증 대상 부모 수 (0~2) */
  parentCount: 0 | 1 | 2 | null;
  /** 부모 월평균 소득 합 (원) */
  incomeParents: number | null;

  /** 본인 총자산 (만원, 자동차 포함, 부채 차감) */
  assetsSelf: number | null;
  /** 본인 자동차가액 (만원, 없으면 0) */
  carSelf: number | null;
  /** 부모 총자산 합 (만원) */
  assetsParents: number | null;
  /** 부모가 가진 차 중 가장 비싼 차량가액 (만원, 없으면 0) */
  carParents: number | null;

  parentsNoHome: boolean | null;
  disabledSelf: boolean | null;
  disabledParent: boolean | null;
  /** 청약통장 납입 인정 회차 */
  subscriptionCount: number | null;

  school: { name: string; address: string };
}

export const DEFAULT_PROFILE: Profile = {
  birthDate: null,
  gender: null,
  married: false,
  ownsHouse: false,
  studentStatus: '휴학',
  residence: null,
  householdRole: null,
  welfare: '없음',
  sameRegistryWithParent: null,
  incomeSelf: null,
  parentCount: null,
  incomeParents: null,
  assetsSelf: null,
  carSelf: 0,
  assetsParents: null,
  carParents: null,
  parentsNoHome: null,
  disabledSelf: false,
  disabledParent: false,
  subscriptionCount: null,
  school: { name: '건국대학교 서울캠퍼스', address: '서울 광진구 능동로 120' },
};
