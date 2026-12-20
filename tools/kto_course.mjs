// 한국관광공사 관광정보(KorService2)의 '여행코스'를 받아, 앱에 있는 명소가 3곳 이상 들어간 코스만 tools/out/course.json 에 적는다.
// 사진이 없는 명소 몇 곳의 사진 후보도 같이 찾아 적는다. 인증키는 환경 변수 KTO_KEY 로만 받는다. 저장소·로그·결과 파일 어디에도 남기지 않는다.
import fs from 'node:fs';
const KEY = process.env.KTO_KEY; if (!KEY) { console.error('KTO_KEY 가 없어요.'); process.exit(1); }
const load = f => { const window = {}; new Function('window', fs.readFileSync(f, 'utf8'))(window); return window; };
const L = load('js/data.js').LANDMARKS, MEDIA = load('js/media.js').MEDIA || {}; const SEED = JSON.parse(fs.readFileSync('tools/kto_seed.json', 'utf8'));
const safe = s => String(s).split(KEY).join('***').split(encodeURIComponent(KEY)).join('***'); const sleep = ms => new Promise(r => setTimeout(r, ms));
let calls = 0, fatal = ''; const LIMIT = 930;
async function call(base, op, params) { if (fatal || calls >= LIMIT) return []; calls++;
  const q = new URLSearchParams({ MobileOS: 'ETC', MobileApp: 'landmark', _type: 'json', ...params });
  for (let i = 0; i < 2; i++) { try { const r = await fetch(`https://apis.data.go.kr/B551011/${base}/${op}?serviceKey=${encodeURIComponent(KEY)}&${q}`); const t = await r.text();
      if (t.trim().startsWith('{')) { const j = JSON.parse(t); const code = j?.response?.header?.resultCode; if (code && code !== '0000') { console.log(op, '응답 코드', code); if (code === '22') fatal = '한도'; return []; } const it = j?.response?.body?.items?.item; return Array.isArray(it) ? it : it ? [it] : []; }
      console.log(op, 'JSON 아님:', r.status, safe(t.slice(0, 120)).replace(/\s+/g, ' ')); if (/LIMITED|EXCEEDS/.test(t)) { fatal = '한도'; return []; } } catch (e) { console.log('요청 실패', safe(e.message)); } await sleep(1200); }
  return []; }
const nrm = s => String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[\s·.,'"‘’“”\-~]/g, '').toLowerCase();
const byCid = {}; Object.entries(SEED).forEach(([id, v]) => { if (v && v.cid) byCid[String(v.cid)] = id; });
const names = L.map(p => ({ id: p.id, k: nrm(p.name), sido: p.sido, lat: p.lat, lng: p.lng })).filter(x => x.k.length >= 2);
function match(sub) { const cid = String(sub.subcontentid || ''); if (byCid[cid]) return { id: byCid[cid], how: 'cid' }; const k = nrm(sub.subname); if (!k) return null;
  let hit = names.find(n => n.k === k); if (hit) return { id: hit.id, how: 'name' };
  hit = names.filter(n => n.k.length >= 3 && (k.includes(n.k) || (k.length >= 3 && n.k.includes(k)))); if (hit.length === 1) return { id: hit[0].id, how: 'part' }; return null; }
// 1) 코스 목록
let list = []; for (let page = 1; page <= 3; page++) { const it = await call('KorService2', 'areaBasedList2', { contentTypeId: '25', numOfRows: '1000', pageNo: String(page), arrange: 'A' }); list = list.concat(it); if (it.length < 1000) break; }
console.log('여행코스', list.length, '개');
// 2) 코스마다 들르는 곳
const out = []; let done = 0;
for (const c of list) { if (fatal || calls >= LIMIT - 80) break; done++;
  const subs = (await call('KorService2', 'detailInfo2', { contentId: c.contentid, contentTypeId: '25' })).sort((a, b) => (+a.subnum || 0) - (+b.subnum || 0));
  const stops = subs.map(s => ({ name: s.subname, m: match(s) })); const ids = [...new Set(stops.filter(s => s.m).map(s => s.m.id))];
  if (ids.length >= 3) out.push({ cid: c.contentid, title: c.title, addr: c.addr1 || '', area: c.areacode, cat: [c.cat1, c.cat2, c.cat3].filter(Boolean).join('/'), img: c.firstimage ? String(c.firstimage).replace(/^http:/, 'https:') : '', total: stops.length, matched: ids.length, stops: stops.map(s => ({ name: s.name, id: s.m ? s.m.id : null, how: s.m ? s.m.how : null })) });
  if (done % 100 === 0) console.log(done, '/', list.length, '확인 ·', out.length, '개 해당 · 호출', calls); await sleep(120); }
// 3) 해당 코스의 거리·소요 시간
for (const c of out) { if (fatal || calls >= LIMIT - 40) break; const it = (await call('KorService2', 'detailIntro2', { contentId: c.cid, contentTypeId: '25' }))[0]; if (it) { c.distance = it.distance || ''; c.taketime = it.taketime || ''; c.theme = it.theme || ''; } await sleep(120); }
// 4) 사진 없는 명소의 사진 후보
const KW = { '예술의전당': ['예술의전당', '예술의 전당', '서울 예술의전당'], '도락산': ['도락산', '단양 도락산'], '황석산': ['황석산', '함양 황석산', '황석산성'], '뮤지엄 산': ['뮤지엄산', '뮤지엄 산', '뮤지엄SAN', '원주 뮤지엄산'], '구병산': ['구병산', '보은 구병산'], '백덕산': ['백덕산', '평창 백덕산', '영월 백덕산'], '희양산': ['희양산', '봉암사', '문경 희양산'] };
const photos = {};
for (const p of L.filter(p => !(MEDIA[p.id] && MEDIA[p.id].img))) { const kws = KW[p.name] || [p.name]; const info = [], gal = [], s1 = new Set(), s2 = new Set();
  for (const kw of kws) { if (fatal || calls >= LIMIT) break;
    for (const it of await call('KorService2', 'searchKeyword2', { keyword: kw, numOfRows: '15', pageNo: '1', arrange: 'A' })) { if (!it.firstimage || s1.has(it.contentid)) continue; s1.add(it.contentid); info.push({ kw, title: it.title, addr: it.addr1, img: String(it.firstimage).replace(/^http:/, 'https:'), cc: it.cpyrhtDivCd, cid: it.contentid, type: it.contenttypeid }); }
    for (const it of await call('PhotoGalleryService1', 'gallerySearchList1', { keyword: kw, numOfRows: '20', pageNo: '1', arrange: 'A' })) { if (!it.galWebImageUrl || s2.has(it.galContentId)) continue; s2.add(it.galContentId); gal.push({ kw, title: it.galTitle, loc: it.galPhotographyLocation, by: it.galPhotographer, tags: it.galSearchKeyword, img: String(it.galWebImageUrl).replace(/^http:/, 'https:') }); }
    await sleep(150); }
  photos[p.id] = { name: p.name, sido: p.sido, gu: p.gu, info, gal }; }
fs.mkdirSync('tools/out', { recursive: true });
fs.writeFileSync('tools/out/course.json', safe(JSON.stringify({ at: new Date().toISOString(), listed: list.length, checked: done, calls, fatal, courses: out, photos }, null, 1)));
console.log('끝: 코스', out.length, '개 · 사진 후보', Object.values(photos).map(p => `${p.name} ${p.info.length}+${p.gal.length}`).join(', '), '· 호출', calls, fatal ? '· ' + fatal : '');
