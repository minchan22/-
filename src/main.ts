// 글꼴을 앱 안에 포함 (외부 CDN 접속 없음)
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './style.css';
import { judge, type Check, type Judgment, type Verdict } from './eligibility/judge';
import { judgeHappy, type HappyJudgment, type HappyOption } from './eligibility/judgeHappy';
import { parseLhHappyNotice } from './notice/parseLhHappy';
import { detectKind, parseLhYouthNotice } from './notice/parseLhYouth';
import type { AnyNotice, Found, LhHappyNotice, LhYouthNotice, Schedule } from './notice/types';
import {
  addHistory,
  exportProfile,
  importProfile,
  loadHistory,
  loadProfile,
  clearAll,
  removeHistory,
  saveProfile,
  type HistoryEntry,
} from './profile/store';
import { DEFAULT_PROFILE, type Profile } from './profile/types';
import { renderProfileForm, readProfileForm } from './ui/profileForm';

{
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

  let profile: Profile = loadProfile();
  let current: { notice: AnyNotice; fileName: string } | null = null;

  // ---------- 탭 ----------
  const views = ['analyze', 'profile', 'history'] as const;
  type View = (typeof views)[number];
  function show(view: View) {
    for (const v of views) {
      $(`view-${v}`).hidden = v !== view;
      $(`tab-${v}`).setAttribute('aria-selected', String(v === view));
    }
    if (view === 'history') renderHistory();
    if (location.hash !== `#${view}`) history.replaceState(null, '', `#${view}`);
    window.scrollTo({ top: 0 });
  }
  for (const v of views) $(`tab-${v}`).addEventListener('click', () => show(v));
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1) as View;
    if (views.includes(h)) show(h);
  });

  // ---------- 날짜 ----------
  function today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function daysUntil(ymd: string): number {
    const [y, m, d] = ymd.split('-').map(Number);
    const [ty, tm, td] = today().split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
  }
  function fmtDate(ymd: string): string {
    const [y, m, d] = ymd.split('-').map(Number);
    const wd = '일월화수목금토'[new Date(y, m - 1, d).getDay()];
    return `${m}.${d}(${wd})`;
  }
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
  const manwon = (n: number) => `${n.toLocaleString('ko-KR')}만원`;
  const pg = (p: number | null) => (p ? `<span class="pg">원문 ${p}쪽</span>` : '');

  // ---------- 결과 그리기 ----------
  const VERDICT_WORD: Record<Verdict, string> = { ok: '가능', no: '불가', unknown: '확인' };

  function checkRows(checks: Check[]): string {
    return `<ul class="checks">${checks
      .map(
        (c) => `<li><span class="badge ${c.verdict}">${VERDICT_WORD[c.verdict]}</span>
        <div><span class="c-label">${esc(c.label)}</span>${pg(c.page)}<span class="c-detail">${esc(c.detail)}</span></div></li>`,
      )
      .join('')}</ul>`;
  }

  /** 예전에 저장된 기록에는 마감 시각이 없을 수 있다 */
  const endTime = (s: Schedule) => s.applyEndTime?.value ?? null;

  function deadlineChip(s: Schedule): string {
    const end = s.applyEnd.value;
    if (!end) return '';
    const left = daysUntil(end);
    if (left < 0) return `<span class="chip">신청 기간 지남</span>`;
    const t = endTime(s);
    return `<span class="chip hot">신청 마감 ${left === 0 ? `오늘${t ? ` ${esc(t)}` : ''}` : `D-${left}`}</span>`;
  }

  function scheduleCard(s: Schedule, winnerLabel: string): string {
    const t = endTime(s);
    const rows: [string, Found<string>, Found<string> | null][] = [
      [`청약 신청${t ? ` (마감일 ${t})` : ''}`, s.applyStart, s.applyEnd],
      ['서류제출 대상자 발표', s.docTargetAnnounce, null],
      ['서류 제출', s.docSubmitStart, s.docSubmitEnd],
      [winnerLabel, s.waitlistAnnounce, null],
    ];
    let nextMarked = false;
    const items = rows
      .filter(([, a]) => a.value)
      .map(([label, a, b]) => {
        const end = b?.value ?? a.value!;
        const left = daysUntil(end);
        const past = left < 0;
        const isNext = !past && !nextMarked;
        if (isNext) nextMarked = true;
        const range =
          b?.value && b.value !== a.value
            ? `${esc(fmtDate(a.value!))}<br>~ ${esc(fmtDate(b.value))}`
            : esc(fmtDate(a.value!));
        const dday = isNext ? `<span class="dday">${left === 0 ? '오늘 마감' : `D-${left}`}</span>` : '';
        return `<li class="${past ? 'past' : isNext ? 'next' : ''}"><span class="d">${range}</span><span>${esc(label)}${dday}${pg(a.page)}</span></li>`;
      })
      .join('');
    if (!items) return '';
    return `<div class="card"><h2>일정</h2><ul class="sched">${items}</ul>
      <p class="note">신청은 LH청약플러스 앱이나 apply.lh.or.kr에서 해요. 시작일·마감일을 빼면 24시간 신청할 수 있어요.</p></div>`;
  }

  function verdictCard(n: LhYouthNotice, j: Judgment): string {
    const big = j.overall === 'ok' ? `${j.bestRank}순위 신청 가능` : j.overall === 'no' ? '신청 불가' : '확인 필요';
    const chips = [
      j.route ? `<span class="chip">${esc(j.route)}으로 신청</span>` : '',
      j.score ? `<span class="chip">예상 가점 ${j.score.total}/${j.score.max}점</span>` : '',
      deadlineChip(n.schedule),
      n.totalUnits.value ? `<span class="chip">총 ${n.totalUnits.value}호</span>` : '',
    ].join('');
    return `<div class="verdict ${j.overall}">
      <div class="v-notice">${esc(n.title.value ?? current?.fileName ?? '공고')}${n.managementNo.value ? ` · ${esc(n.managementNo.value)}` : ''}</div>
      <div class="v-big">${esc(big)}</div>
      <p class="v-sum">${esc(j.summary)}</p>
      <div class="v-meta">${chips}</div>
    </div>`;
  }

  const RANK_DESC: Record<1 | 2 | 3, string> = {
    1: '수급자·차상위·한부모 · 시세 40%',
    2: '본인+부모 소득·자산 · 시세 50%',
    3: '본인 소득·자산 · 시세 50%',
  };

  function ranksCard(j: Judgment): string {
    const body = j.ranks
      .map(
        (r) => `<details class="rank" ${r.verdict !== 'no' && r.rank === (j.bestRank ?? j.score?.rank) ? 'open' : ''}>
        <summary><span class="badge ${r.verdict}">${VERDICT_WORD[r.verdict]}</span><span class="r-name">${r.rank}순위</span><span class="r-desc">${RANK_DESC[r.rank]}</span></summary>
        ${checkRows(r.checks)}</details>`,
      )
      .join('');
    return `<div class="card"><h2>순위별 판정<small>높은 순위가 먼저 뽑혀요</small></h2>${body}</div>`;
  }

  function scoreCard(j: Judgment): string {
    if (!j.score) return '';
    const s = j.score;
    const items = s.items
      .map(
        (i) => `<li><span>${esc(i.label)}</span><span class="pts">${i.points} / ${i.max}점</span>
        <span class="bar"><i style="width:${i.max ? (i.points / i.max) * 100 : 0}%"></i></span>
        <span class="why">${esc(i.detail)}</span></li>`,
      )
      .join('');
    return `<div class="card"><h2>예상 가점<small>${s.rank}순위 안에서 경합할 때</small></h2>
      <div class="score-total">${s.total}<span> / ${s.max}점</span></div>
      <ul class="meter">${items}</ul>
      <p class="note">점수가 같으면 추첨해요. 증빙서류를 내지 않으면 가점을 인정받지 못해요.</p></div>`;
  }

  function criteriaCard(n: LhYouthNotice): string {
    const inc = (f: Found<Partial<Record<1 | 2 | 3, number>>>) =>
      f.value
        ? Object.entries(f.value)
            .map(([k, v]) => `${k}인 ${won(v!)}`)
            .join(' · ')
        : '찾지 못함';
    const as = (f: Found<{ total: number; car: number }>) =>
      f.value ? `총자산 ${manwon(f.value.total)} · 자동차 ${manwon(f.value.car)}` : '찾지 못함';
    const rows: [string, string, number | null][] = [
      ['기준일 (모집공고일)', n.noticeDate.value ?? '찾지 못함', n.noticeDate.page],
      ['청년 출생일', n.youthBirthFrom.value ? `${n.youthBirthFrom.value} ~ ${n.youthBirthTo.value}` : '찾지 못함', n.youthBirthFrom.page],
      ['2순위 월소득 (본인+부모)', inc(n.rank2Income), n.rank2Income.page],
      ['2순위 자산', as(n.rank2Assets), n.rank2Assets.page],
      ['3순위 월소득 (본인)', inc(n.rank3Income), n.rank3Income.page],
      ['3순위 자산', as(n.rank3Assets), n.rank3Assets.page],
      ['가점 소득 50% 기준', inc(n.halfIncome), n.halfIncome.page],
    ];
    return `${missingCard(n.missing)}<div class="card"><h2>공고에서 읽은 기준<small>원문과 대조해 보세요</small></h2>
      <table class="kv"><tbody>${rows
        .map(([k, v, p]) => `<tr><th>${esc(k)}</th><td class="num">${esc(v)}${pg(p)}</td></tr>`)
        .join('')}</tbody></table></div>`;
  }

  function nextStepCard(): string {
    const school = { name: profile.school.name || '학교', address: profile.school.address };
    const map = `https://map.kakao.com/link/search/${encodeURIComponent(school.address || school.name)}`;
    return `<div class="card"><h2>다음 단계: 단지별 통학 시간</h2>
      <p class="note" style="margin-top:0">단지 주소·면적·임대료는 공고에 함께 첨부된 「주택내역」 파일에 있어요. 이 파일을 읽어 모집단위(구)별로 ${esc(school.name)}까지 통학 시간을 비교하는 기능을 준비 중이에요.</p>
      <div class="row"><a class="btn" href="${esc(map)}" target="_blank" rel="noopener">카카오맵에서 학교 위치 보기</a></div></div>`;
  }

  function missingCard(missing: string[]): string {
    return missing.length
      ? `<div class="card warn"><h2>원문에서 직접 확인할 항목</h2><p class="note" style="margin:0">공고 서식이 달라 다음 값을 찾지 못했어요: ${esc(missing.join(', '))}. 해당 판정은 "확인"으로 표시돼요.</p></div>`
      : '';
  }

  // ---------- 행복주택 ----------
  const cleanAddr = (a: string) => a.replace(/\([^)]*\)/g, '').trim();
  const manFromWon = (n: number) => manwon(Math.round(n / 10000));

  function optionItem(o: HappyOption): string {
    const u = o.unit;
    const addr = o.complex ? cleanAddr(o.complex.address) : u.complex;
    const dest = profile.school.address || profile.school.name;
    if (!dest) {
      return `<li class="opt">${optionBody(o)}<div class="opt-meta">내 정보에 학교를 입력하면 길찾기 버튼이 생겨요.</div></li>`;
    }
    const google = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(addr)}&destination=${encodeURIComponent(dest)}&travelmode=transit`;
    const kakao = `https://map.kakao.com/?sName=${encodeURIComponent(addr)}&eName=${encodeURIComponent(profile.school.name || dest)}`;
    return `<li class="opt">${optionBody(o)}
      <div class="row"><a class="btn" href="${esc(google)}" target="_blank" rel="noopener">구글 대중교통 길찾기</a><a class="btn" href="${esc(kakao)}" target="_blank" rel="noopener">카카오맵 길찾기</a></div>
    </li>`;
  }

  function optionBody(o: HappyOption): string {
    const u = o.unit;
    return `
      <div class="opt-head"><span class="opt-name">${esc(u.complex)}</span>${o.complex?.district ? `<span class="chip">${esc(o.complex.district)}</span>` : ''}<span class="badge ${o.verdict}">${esc(o.tier)}</span></div>
      <div class="opt-money"><span><b>월 ${esc(won(u.rent))}</b></span><span>보증금 ${esc(manFromWon(u.deposit))}</span></div>
      <div class="opt-meta">${u.type ? `${esc(u.type)}형 · ` : ''}${u.area ? `전용 ${u.area}㎡ · ` : ''}${u.waitlist !== null ? `예비자 ${u.waitlist}명 모집` : ''}${pg(u.page)}</div>
      ${o.note ? `<div class="opt-meta">${esc(o.note)}</div>` : ''}
      <div class="opt-meta">${esc(o.complex?.address ?? '')}</div>`;
  }

  function renderHappy(n: LhHappyNotice): string {
    const j: HappyJudgment = judgeHappy(profile, n);
    const complexes = n.complexes.value ?? [];
    const chips = [
      j.overall !== 'no' ? `<span class="chip">1순위 · ${(n.selection.value ?? '추첨').includes('추첨') ? '추첨' : esc(n.selection.value)}</span>` : '',
      deadlineChip(n.schedule),
      complexes.length ? `<span class="chip">단지 ${complexes.length}곳</span>` : '',
    ].join('');
    const verdict = `<div class="verdict ${j.overall}">
      <div class="v-notice">${esc(n.title.value ?? current?.fileName ?? '공고')} · 행복주택</div>
      <div class="v-big">${esc(j.headline)}</div>
      <p class="v-sum">${esc(j.summary)}</p>
      <div class="v-meta">${chips}</div></div>`;
    const needInfo = j.overall === 'unknown' ? `<div class="row"><a class="btn primary" href="#profile">내 정보 채우기</a></div>` : '';
    const opts = j.options.length
      ? `<div class="card"><h2>신청할 수 있는 주택<small>월세 낮은 순</small></h2><ul class="opts">${j.options.map(optionItem).join('')}</ul>
         <p class="note">길찾기는 단지 주소에서 ${esc(profile.school.name || '학교')}까지 경로를 지도 앱에서 열어요. 통학 시간 자동 계산은 다음 단계에서 추가돼요.</p></div>`
      : '';
    const tiers = `<div class="card"><h2>계층별 판정<small>1건만 신청할 수 있어요</small></h2>${j.tiers
      .map(
        (t) => `<details class="rank" ${t.verdict !== 'no' ? 'open' : ''}>
        <summary><span class="badge ${t.verdict}">${VERDICT_WORD[t.verdict]}</span><span class="r-name">${t.tier} 계층</span><span class="r-desc">${t.tier === '대학생' ? '재학·복학 예정, 본인+부모 소득' : '만 19~39세, 본인 기준'}</span></summary>
        ${checkRows(t.checks)}</details>`,
      )
      .join('')}</div>`;
    const tips = j.tips.length
      ? `<div class="card"><h2>신청 전에 확인하세요</h2><ul class="tips">${j.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
      : '';
    const inc = (r: Record<number, number> | null) =>
      r ? Object.entries(r).slice(0, 4).map(([k, v]) => `${k}인 ${won(v)}`).join(' · ') : '찾지 못함';
    const s = n.student;
    const y = n.youth;
    const rows: [string, string, number | null][] = [
      ['기준일 (모집공고일)', n.noticeDate.value ?? '찾지 못함', n.noticeDate.page],
      ['대학생 · 본인+부모 월소득', inc(s.incomeByHousehold.value), s.incomeByHousehold.page],
      ['대학생 · 자산', s.assetTotal.value !== null ? `본인 총자산 ${manwon(s.assetTotal.value)}${s.carLimit.value === 0 ? ' · 자동차 없어야 함' : ''}` : '찾지 못함', s.assetTotal.page],
      ['대학생 · 1순위', s.rank1Basis.value ? `${s.rank1Basis.value}가 ${s.rank1Regions.value?.[0] ?? ''}·연접지역` : '찾지 못함', s.rank1Regions.page],
      ['청년 · 출생일', y.birthFrom.value ? `${y.birthFrom.value} ~ ${y.birthTo.value}` : '찾지 못함', y.birthFrom.page],
      ['청년 · 본인 월소득 (세대원)', y.selfIncome.value !== null ? won(y.selfIncome.value) : '찾지 못함', y.selfIncome.page],
      ['청년 · 자산', y.assetTotal.value !== null ? `총자산 ${manwon(y.assetTotal.value)} · 자동차 ${manwon(y.carLimit.value ?? 0)}` : '찾지 못함', y.assetTotal.page],
      ['청년 · 1순위', y.rank1Basis.value ? `${y.rank1Basis.value}가 ${y.rank1Regions.value?.[0] ?? ''}·연접지역` : '찾지 못함', y.rank1Regions.page],
      ['연접지역', y.rank1Regions.value?.slice(1).join(', ') ?? '찾지 못함', y.rank1Regions.page],
    ];
    const criteria = `<div class="card"><h2>공고에서 읽은 기준<small>원문과 대조해 보세요</small></h2>
      <table class="kv"><tbody>${rows.map(([k, v, p]) => `<tr><th>${esc(k)}</th><td class="num">${esc(v)}${pg(p)}</td></tr>`).join('')}</tbody></table></div>`;
    return verdict + needInfo + scheduleCard(n.schedule, '당첨자(예비입주자) 발표') + opts + tiers + tips + missingCard(n.missing) + criteria;
  }

  function renderResult() {
    const box = $('result');
    if (!current) {
      box.innerHTML = '';
      return;
    }
    $('drop').classList.add('compact');
    $('drop').querySelector('.drop-title')!.textContent = '다른 공고문 선택';
    if (current.notice.kind === 'LH_HAPPY') {
      box.innerHTML = renderHappy(current.notice);
      return;
    }
    const n = current.notice;
    const j = judge(profile, n);
    const tips = `<div class="card"><h2>신청 전에 확인하세요</h2><ul class="tips">${j.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
    const needInfo = j.overall === 'unknown'
      ? `<div class="row"><a class="btn primary" href="#profile">내 정보 채우기</a></div>`
      : '';
    box.innerHTML =
      verdictCard(n, j) +
      needInfo +
      scheduleCard(n.schedule, '예비입주자 순번 발표') +
      ranksCard(j) +
      `<div class="card"><h2>공통 자격</h2>${checkRows(j.basic)}</div>` +
      scoreCard(j) +
      tips +
      criteriaCard(n) +
      nextStepCard();
  }

  // ---------- PDF 읽기 ----------
  async function handleFile(file: File) {
    const status = $('status');
    status.className = 'status';
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      status.className = 'status err';
      status.textContent = 'PDF 파일만 읽을 수 있어요. HWP 공고는 한글에서 PDF로 저장한 뒤 넣어주세요.';
      return;
    }
    status.textContent = `${file.name} 읽는 중…`;
    try {
      const [{ extractPdfText }, pdfjs] = await Promise.all([import('./pdf/extract'), import('./pdf/loadPdfjs').then((m) => m.loadPdfjs())]);
      const data = new Uint8Array(await file.arrayBuffer());
      const { pages } = await extractPdfText(pdfjs, data);
      const text = pages.join('');
      if (text.replace(/\s/g, '').length < 50) {
        throw new Error('글자를 찾지 못했어요. 스캔한 이미지 PDF는 아직 읽을 수 없어요.');
      }
      const kind = detectKind(pages);
      if (kind === 'HOUSING_LIST') throw new Error('주택내역(단지 목록) 파일 같아요. 단지 목록 분석은 다음 단계에서 추가돼요. 지금은 공고문 PDF를 넣어주세요.');
      const notice: AnyNotice = kind === 'LH_HAPPY' ? parseLhHappyNotice(pages) : parseLhYouthNotice(pages);
      if (kind === 'UNKNOWN' && notice.missing.length > 6) {
        throw new Error('LH 청년매입임대·행복주택 공고문이 아닌 것 같아요. 공고문 PDF를 넣어주세요.');
      }
      current = { notice, fileName: file.name };
      const d = new Date();
      addHistory({
        id: `${d.getTime()}`,
        fileName: file.name,
        savedAt: `${today()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
        notice,
      });
      status.textContent = `${pages.length}쪽을 읽었어요.`;
      renderResult();
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      status.className = 'status err';
      status.textContent = e instanceof Error ? e.message : '파일을 읽지 못했어요.';
    }
  }

  const input = $<HTMLInputElement>('file');
  input.addEventListener('change', () => {
    const f = input.files?.[0];
    if (f) void handleFile(f);
    input.value = '';
  });
  const drop = $('drop');
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('dragging');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('dragging');
    const f = e.dataTransfer?.files?.[0];
    if (f) void handleFile(f);
  });

  // ---------- 내 정보 ----------
  const form = $<HTMLFormElement>('profile-form');
  function drawForm() {
    form.innerHTML = renderProfileForm(profile);
  }
  drawForm();
  let saveTimer = 0;
  function persist(msg: string) {
    profile = readProfileForm(form, profile);
    const ok = saveProfile(profile);
    const s = form.querySelector<HTMLElement>('#saved');
    if (s) s.textContent = ok ? msg : '이 브라우저에서는 저장이 안 돼요. 아래 "복사"로 따로 보관하세요.';
    renderResult();
  }
  form.addEventListener('input', () => {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => persist('자동 저장됨'), 400);
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    persist('저장했어요');
    if (current) show('analyze');
  });
  form.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const msg = form.querySelector<HTMLElement>('#io-msg');
    if (t.id === 'copy-profile') {
      try {
        await navigator.clipboard.writeText(exportProfile(profile));
        if (msg) msg.textContent = '복사했어요. 메모 앱 등에 붙여 넣어 보관하세요.';
      } catch {
        const ta = form.querySelector<HTMLTextAreaElement>('#io-text');
        if (ta) {
          ta.value = exportProfile(profile);
          ta.select();
        }
        if (msg) msg.textContent = '자동 복사가 막혀 있어요. 아래 칸의 글자를 직접 복사하세요.';
      }
    }
    if (t.id === 'clear-all') {
      // 확인 창(confirm)을 못 쓰는 환경이 있어 두 번 눌러야 지우게 한다
      if (t.dataset.armed !== '1') {
        t.dataset.armed = '1';
        t.textContent = '정말 지울까요? 한 번 더 누르세요';
        const cm = form.querySelector<HTMLElement>('#clear-msg');
        if (cm) cm.textContent = '5초 안에 다시 누르면 지워져요.';
        window.setTimeout(() => {
          if (t.isConnected && t.dataset.armed === '1') {
            t.dataset.armed = '';
            t.textContent = '내 정보·기록 모두 지우기';
            if (cm) cm.textContent = '';
          }
        }, 5000);
        return;
      }
      clearTimeout(saveTimer);
      const ok = clearAll();
      profile = structuredClone(DEFAULT_PROFILE);
      current = null;
      drawForm();
      renderResult();
      $('drop').classList.remove('compact');
      $('drop').querySelector('.drop-title')!.textContent = '공고문 PDF 선택';
      $('status').textContent = '';
      const cm = form.querySelector<HTMLElement>('#clear-msg');
      if (cm) cm.textContent = ok ? '모두 지웠어요.' : '저장소에 접근할 수 없어 지우지 못했어요.';
      return;
    }
    if (t.id === 'import-profile') {
      const ta = form.querySelector<HTMLTextAreaElement>('#io-text');
      try {
        profile = importProfile(ta?.value ?? '');
        saveProfile(profile);
        drawForm();
        renderResult();
        const m = form.querySelector<HTMLElement>('#io-msg');
        if (m) m.textContent = '불러왔어요.';
      } catch {
        if (msg) msg.textContent = '불러오지 못했어요. 복사한 글자 전체를 붙여 넣었는지 확인하세요.';
      }
    }
  });

  // ---------- 기록 ----------
  function renderHistory() {
    const list = loadHistory();
    const box = $('history');
    if (!list.length) {
      box.innerHTML = `<p class="empty">아직 분석한 공고가 없어요.<br>공고 분석 탭에서 PDF를 넣으면 여기에 쌓여요.</p>`;
      return;
    }
    box.innerHTML = `<p class="note" style="margin:0 0 10px">저장된 공고는 지금 내 정보로 다시 판정해요.</p><ul class="hist">${list
      .map((h) => {
        const n = h.notice;
        let overall: Verdict;
        let word: string;
        let sub: string;
        if (n.kind === 'LH_HAPPY') {
          const j = judgeHappy(profile, n);
          overall = j.overall;
          word = j.overall === 'ok' ? j.headline.replace(' 신청 가능', ' 가능') : j.overall === 'no' ? '불가' : '확인 필요';
          sub = '행복주택';
        } else {
          const j = judge(profile, n);
          overall = j.overall;
          word = j.overall === 'ok' ? `${j.bestRank}순위 가능` : j.overall === 'no' ? '불가' : '확인 필요';
          sub = n.managementNo.value ?? '청년매입임대';
        }
        return `<li><div><div class="t">${esc(n.title.value ?? h.fileName)}</div>
          <div class="m"><span class="badge ${overall}" style="padding:1px 8px">${esc(word)}</span> ${esc(sub)} · 마감 ${esc(h.notice.schedule.applyEnd.value ?? '?')} · ${esc(h.savedAt)} 분석</div></div>
          <div class="row" style="margin:0"><button class="btn" data-open="${esc(h.id)}">열기</button><button class="btn" data-del="${esc(h.id)}" aria-label="삭제">삭제</button></div></li>`;
      })
      .join('')}</ul>`;
  }
  $('history').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const open = t.getAttribute('data-open');
    const del = t.getAttribute('data-del');
    if (open) {
      const h = loadHistory().find((x: HistoryEntry) => x.id === open);
      if (h) {
        current = { notice: h.notice, fileName: h.fileName };
        $('status').textContent = '';
        renderResult();
        show('analyze');
      }
    }
    if (del) {
      removeHistory(del);
      renderHistory();
    }
  });

  // ---------- 시작 ----------
  const start = location.hash.slice(1) as View;
  const hasBasics = profile.birthDate !== null;
  show(views.includes(start) ? start : hasBasics ? 'analyze' : 'profile');
  if (!hasBasics) {
    const s = form.querySelector<HTMLElement>('#saved');
    if (s) s.textContent = '처음이면 생년월일부터 입력해 주세요. 입력하는 대로 이 기기에 저장돼요.';
  }
}
