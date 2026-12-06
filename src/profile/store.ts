// 브라우저 저장소(localStorage). 개인정보는 기기 밖으로 나가지 않는다.
// 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서도 화면은 동작해야 하므로 모두 try/catch.

import type { AnyNotice } from '../notice/types';
import { DEFAULT_PROFILE, type Profile } from './types';

const PROFILE_KEY = 'yhh.profile.v1';
const HISTORY_KEY = 'yhh.history.v1';

export interface HistoryEntry {
  id: string;
  fileName: string;
  savedAt: string; // 로컬 시각 문자열
  notice: AnyNotice;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** 저장된 값에 새로 생긴 필드가 없으면 기본값으로 채운다 */
export function normalizeProfile(raw: Partial<Profile> | null): Profile {
  return {
    ...DEFAULT_PROFILE,
    ...(raw ?? {}),
    school: { ...DEFAULT_PROFILE.school, ...(raw?.school ?? {}) },
  };
}

export function loadProfile(): Profile {
  return normalizeProfile(read<Partial<Profile>>(PROFILE_KEY));
}

export function saveProfile(p: Profile): boolean {
  return write(PROFILE_KEY, p);
}

export function loadHistory(): HistoryEntry[] {
  return read<HistoryEntry[]>(HISTORY_KEY) ?? [];
}

/** 같은 공고를 다시 넣으면 기록을 덮어쓰도록 쓰는 키 */
function noticeKey(h: HistoryEntry): string {
  const n = h.notice;
  if (n.kind === 'LH_YOUTH_PURCHASE' && n.managementNo.value) return n.managementNo.value;
  return `${n.title.value ?? h.fileName}|${n.noticeDate.value ?? ''}`;
}

export function addHistory(entry: HistoryEntry): HistoryEntry[] {
  const key = noticeKey(entry);
  const list = loadHistory().filter((h) => noticeKey(h) !== key);
  list.unshift(entry);
  const trimmed = list.slice(0, 30);
  write(HISTORY_KEY, trimmed);
  return trimmed;
}

export function removeHistory(id: string): HistoryEntry[] {
  const list = loadHistory().filter((h) => h.id !== id);
  write(HISTORY_KEY, list);
  return list;
}

/** 이 기기에 저장된 내 정보와 기록을 모두 지운다 */
export function clearAll(): boolean {
  try {
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem(HISTORY_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 다른 기기로 옮기기용: 프로필을 글자로 내보내기 */
export function exportProfile(p: Profile): string {
  return JSON.stringify({ app: 'youth-housing-helper', version: 1, profile: p });
}

export function importProfile(text: string): Profile {
  const data = JSON.parse(text);
  const raw = data && typeof data === 'object' && 'profile' in data ? data.profile : data;
  if (!raw || typeof raw !== 'object') throw new Error('프로필 형식이 아니에요.');
  return normalizeProfile(raw as Partial<Profile>);
}
