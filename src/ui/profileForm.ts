// 내 정보 입력 폼. 소득은 만원 단위로 받고 원 단위로 저장한다.

import type { Profile, StudentStatus, WelfareType } from '../profile/types';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Opt = [value: string, label: string];

function seg(name: string, label: string, current: string, opts: Opt[], hint = ''): string {
  return `<div class="f" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span>
    <div class="seg">${opts
      .map(
        ([v, l]) =>
          `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === current ? 'checked' : ''}><span>${esc(l)}</span></label>`,
      )
      .join('')}</div>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</div>`;
}

function num(name: string, label: string, value: number | null, unit: string, hint = ''): string {
  return `<label class="f"><span>${esc(label)}</span>
    <span class="unit"><input name="${name}" id="f-${name}" type="number" inputmode="decimal" min="0" step="any" value="${value ?? ''}" placeholder="모르면 비워두세요"><em>${esc(unit)}</em></span>
    ${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</label>`;
}

const tri = (v: boolean | null) => (v === null ? '' : String(v));
const toMan = (won: number | null) => (won === null ? null : Math.round(won / 1000) / 10);

const STUDENT: Opt[] = [
  ['재학', '대학교 재학'],
  ['휴학', '대학교 휴학 (복학 예정)'],
  ['입학예정', '대학교 입학 예정'],
  ['졸업중퇴2년이내미취업', '졸업·중퇴 2년 이내 미취업'],
  ['해당없음', '해당 없음 (직장인 등)'],
];
const WELFARE: Opt[] = [
  ['없음', '해당 없음'],
  ['수급자-본인', '본인이 수급자 (생계·의료·주거급여)'],
  ['수급자-부모', '부모가 수급자'],
  ['차상위-본인', '본인이 차상위계층'],
  ['차상위-부모', '부모가 차상위계층'],
  ['한부모-본인', '본인이 한부모가족 지원대상'],
];

export function renderProfileForm(p: Profile): string {
  const sel = (name: string, cur: string | null, opts: Opt[]) =>
    `<select name="${name}" id="f-${name}"><option value="" ${cur === null ? 'selected' : ''}>선택 안 함</option>${opts
      .map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`)
      .join('')}</select>`;

  return `
  <p id="saved" class="saved" role="status" aria-live="polite"></p>
  <fieldset><legend>기본 정보</legend>
    <label class="f"><span>생년월일</span><input type="date" name="birthDate" id="f-birthDate" value="${esc(p.birthDate ?? '')}"><span class="hint">만 나이는 공고일 기준으로 자동 계산해요.</span></label>
    ${seg('gender', '성별', p.gender ?? '', [['남', '남성'], ['여', '여성']], '남성전용·여성전용 주택을 거를 때 써요.')}
    <div class="two">
      ${seg('married', '혼인', tri(p.married), [['false', '미혼'], ['true', '기혼']])}
      ${seg('ownsHouse', '본인 주택', tri(p.ownsHouse), [['false', '없음'], ['true', '있음']])}
    </div>
    <label class="f"><span>학생 신분</span>${sel('studentStatus', p.studentStatus, STUDENT)}</label>
    <label class="f"><span>지금 사는 곳 (주민등록 주소)</span><input name="residence" id="f-residence" value="${esc(p.residence ?? '')}" placeholder="예: 서울 광진구, 경기 수원시"><span class="hint">시·구까지만 적어도 돼요. 행복주택 1순위 판정에 써요.</span></label>
    ${seg('householdRole', '주민등록상 세대 구분', p.householdRole ?? '', [['세대원', '부모님 등본에 같이'], ['단독세대주', '혼자 세대주'], ['세대주', '가족과 사는 세대주']], '행복주택 청년 계층은 이에 따라 소득·자산 기준이 달라요.')}
  </fieldset>

  <fieldset><legend>1순위 해당 여부</legend>
    <label class="f"><span>수급자·차상위·한부모</span>${sel('welfare', p.welfare, WELFARE)}</label>
    ${seg('sameRegistryWithParent', '부모와 같은 주민등록등본에 있나요?', tri(p.sameRegistryWithParent), [['true', '예'], ['false', '아니오'], ['', '모름']], '부모가 수급자·차상위일 때만 필요해요.')}
  </fieldset>

  <fieldset><legend>소득 (월평균, 세전)</legend>
    ${num('incomeSelf', '본인 월평균 소득', toMan(p.incomeSelf), '만원', '알바·장학금 외 근로·사업소득. 소득이 없으면 0.')}
    ${seg('parentCount', '소득·자산을 함께 보는 부모 수', p.parentCount === null ? '' : String(p.parentCount), [['2', '2명'], ['1', '1명'], ['0', '없음'], ['', '모름']], '2순위 판정에 써요. 이혼·사망 등은 공고 첨부 Q&A의 부모 범위를 확인하세요.')}
    ${num('incomeParents', '부모 월평균 소득 합계', toMan(p.incomeParents), '만원', '2순위 판정용. 홈택스에서 조회할 수 있어요.')}
  </fieldset>

  <fieldset><legend>자산</legend>
    <div class="two">
      ${num('assetsSelf', '본인 총자산', p.assetsSelf, '만원', '예금·주식·보증금·차 포함, 대출 차감')}
      ${num('carSelf', '본인 자동차가액', p.carSelf, '만원', '차가 없으면 0')}
      ${num('assetsParents', '부모 총자산 합계', p.assetsParents, '만원', '2순위 판정용')}
      ${num('carParents', '부모 차 중 가장 비싼 차', p.carParents, '만원', '없으면 0')}
    </div>
  </fieldset>

  <fieldset><legend>가점</legend>
    ${seg('parentsNoHome', '부모 무주택', tri(p.parentsNoHome), [['true', '예'], ['false', '아니오'], ['', '모름']])}
    <div class="two">
      ${seg('disabledSelf', '본인 장애', tri(p.disabledSelf), [['false', '아니오'], ['true', '예']])}
      ${seg('disabledParent', '부모 장애', tri(p.disabledParent), [['false', '아니오'], ['true', '예']])}
    </div>
    ${num('subscriptionCount', '청약통장 납입 인정 회차', p.subscriptionCount, '회', '은행 앱이나 청약홈에서 확인할 수 있어요.')}
  </fieldset>

  <fieldset><legend>학교</legend>
    <label class="f"><span>학교 이름</span><input name="schoolName" id="f-schoolName" value="${esc(p.school.name)}" placeholder="예: 한국대학교 서울캠퍼스"></label>
    <label class="f"><span>학교 주소</span><input name="schoolAddress" id="f-schoolAddress" value="${esc(p.school.address)}" placeholder="예: 서울 ○○구 ○○로 123"><span class="hint">통학 시간 계산의 도착지예요.</span></label>
  </fieldset>

  <fieldset><legend>다른 기기로 옮기기</legend>
    <p class="note" style="margin-top:0">내 정보는 이 기기 브라우저에만 저장돼요. PC와 휴대폰에서 같이 쓰려면 복사해서 다른 기기에 붙여 넣으세요.</p>
    <div class="row" style="margin-top:0"><button type="button" class="btn" id="copy-profile">내 정보 복사</button></div>
    <label class="f" style="margin-top:12px"><span>붙여 넣기</span><textarea id="io-text" rows="3" placeholder="복사한 내 정보를 여기에 붙여 넣으세요"></textarea></label>
    <div class="row" style="margin-top:0;margin-bottom:12px"><button type="button" class="btn" id="import-profile">불러오기</button></div>
    <p id="io-msg" class="note" role="status"></p>
  </fieldset>

  <fieldset class="danger"><legend>이 기기에서 지우기</legend>
    <p class="note" style="margin-top:0">이 기기에 저장된 내 정보와 분석 기록을 모두 지워요. 되돌릴 수 없어요.</p>
    <div class="row" style="margin-top:0;margin-bottom:12px"><button type="button" class="btn danger-btn" id="clear-all">내 정보·기록 모두 지우기</button></div>
    <p id="clear-msg" class="note" role="status"></p>
  </fieldset>

  <div class="sticky-save"><button type="submit" class="btn primary">저장하고 결과 보기</button></div>`;
}

export function readProfileForm(form: HTMLFormElement, prev: Profile): Profile {
  const fd = new FormData(form);
  const str = (k: string) => {
    const v = fd.get(k);
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
  };
  const n = (k: string) => {
    const v = str(k);
    if (v === null) return null;
    const x = Number(v.replace(/,/g, ''));
    return Number.isFinite(x) && x >= 0 ? x : null;
  };
  const b = (k: string) => {
    const v = str(k);
    return v === null ? null : v === 'true';
  };
  const wonFromMan = (k: string) => {
    const v = n(k);
    return v === null ? null : Math.round(v * 10000);
  };
  const pc = str('parentCount');

  return {
    ...prev,
    birthDate: str('birthDate'),
    gender: (str('gender') as Profile['gender']) ?? null,
    married: b('married'),
    ownsHouse: b('ownsHouse'),
    studentStatus: (str('studentStatus') as StudentStatus | null) ?? null,
    residence: str('residence'),
    householdRole: (str('householdRole') as Profile['householdRole']) ?? null,
    welfare: (str('welfare') as WelfareType | null) ?? null,
    sameRegistryWithParent: b('sameRegistryWithParent'),
    incomeSelf: wonFromMan('incomeSelf'),
    parentCount: pc === null ? null : (Number(pc) as 0 | 1 | 2),
    incomeParents: wonFromMan('incomeParents'),
    assetsSelf: n('assetsSelf'),
    carSelf: n('carSelf'),
    assetsParents: n('assetsParents'),
    carParents: n('carParents'),
    parentsNoHome: b('parentsNoHome'),
    disabledSelf: b('disabledSelf'),
    disabledParent: b('disabledParent'),
    subscriptionCount: n('subscriptionCount'),
    school: {
      name: str('schoolName') ?? '',
      address: str('schoolAddress') ?? '',
    },
  };
}
