// 개인 기록 랭킹. 이 브라우저 안(localStorage)에만 저장한다.
export const TOP = 5;
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (kind, l) => { try { localStorage.setItem('wb-rank-' + kind, JSON.stringify(l)); return true; } catch { return false; } };
// 랭킹이 생기기 전의 최고 점수가 있으면 첫 줄로 옮긴다 (처음 한 번만)
for (const [kind, old] of [['story', 'wb-best'], ['free', 'wb-bestfree']]) if (!Array.isArray(read('wb-rank-' + kind))) { const s = read(old); write(kind, s > 0 ? [{ name: '이전 기록', score: s }] : []); }
export const list = kind => { const l = read('wb-rank-' + kind); return (Array.isArray(l) ? l : []).filter(e => e && Number.isFinite(e.score)).sort((a, b) => b.score - a.score || (a.at || 0) - (b.at || 0)).slice(0, TOP); };
// 몇 위인지(1~5). 순위 밖이면 0. 같은 비행(run)에서 이미 남긴 기록은 더 높을 때만 바꾼다
export function place(kind, score, run) { if (!(score > 0)) return 0; const l = list(kind), mine = l.find(e => e.run === run); if (mine && mine.score >= score) return 0; const n = l.filter(e => e !== mine && e.score >= score).length + 1; return n <= TOP ? n : 0; }
export function add(kind, entry) { const l = list(kind).filter(e => e.run !== entry.run); l.push(entry); l.sort((a, b) => b.score - a.score); return write(kind, l.slice(0, TOP)); }
