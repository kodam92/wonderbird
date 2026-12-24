// 기록 랭킹. config.js에 저장소 주소가 있으면 모두가 함께 보는 랭킹을, 없거나 연결이 안 되면 이 브라우저의 기록을 쓴다.
import { RANK_DB } from './config.js';
export const TOP = 5, shared = !!RANK_DB;
const sort = l => l.filter(e => e && Number.isFinite(e.score)).sort((a, b) => b.score - a.score || (a.at || 0) - (b.at || 0)).slice(0, TOP);

// ---- 이 브라우저
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (kind, l) => { try { localStorage.setItem('wb-rank-' + kind, JSON.stringify(l)); return true; } catch { return false; } };
// 랭킹이 생기기 전의 최고 점수가 있으면 첫 줄로 옮긴다 (처음 한 번만)
for (const [kind, old] of [['story', 'wb-best'], ['free', 'wb-bestfree']]) if (!Array.isArray(read('wb-rank-' + kind))) { const s = read(old); write(kind, s > 0 ? [{ name: '이전 기록', score: s }] : []); }
const mine = kind => { const l = read('wb-rank-' + kind); return sort(Array.isArray(l) ? l : []); };

// ---- 함께 쓰는 저장소 (Firebase REST)
const call = async (path, query, opt) => { const u = new URL(RANK_DB); u.pathname = `/rank/${path}.json`; for (const k in query) u.searchParams.set(k, query[k]); const r = await fetch(u, { ...opt, cache: 'no-store', signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const everyone = async kind => sort(Object.entries(await call(kind, { orderBy: '"score"', limitToLast: TOP }) || {}).map(([run, e]) => ({ ...e, run, name: String(e.name), bird: String(e.bird || '') })));

// 결과의 from: 'all'(모두의 랭킹) 또는 'me'(이 브라우저)
export async function list(kind) { if (shared) try { return { list: await everyone(kind), from: 'all' }; } catch { } return { list: mine(kind), from: 'me' }; }
// 몇 위인지(1~5). 순위 밖이면 0. 같은 비행(run)에서 이미 남긴 기록은 더 높을 때만 바꾼다
export async function place(kind, score, run) { if (!(score > 0)) return 0; const { list: l } = await list(kind), old = l.find(e => e.run === run); if (old && old.score >= score) return 0; const n = l.filter(e => e !== old && e.score >= score).length + 1; return n <= TOP ? n : 0; }
// 저장한 곳: 'all', 'me', 둘 다 안 되면 ''
export async function add(kind, { name, score, bird, run }) {
  const local = write(kind, sort([...mine(kind).filter(e => e.run !== run), { name, score, bird, run, at: Date.now() }]));
  if (shared) try { await call(`${kind}/${run}`, {}, { method: 'PUT', body: JSON.stringify({ name, score: Math.round(score), bird, at: { '.sv': 'timestamp' } }) }); return 'all'; } catch { }
  return local ? 'me' : '';
}
