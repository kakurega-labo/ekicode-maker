// 暗号の変換と読み取り。画面には触らない。stations.js と readings.js のあとに読み込む。
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const CITY = { t: '東京', o: '大阪' };
const LINES = [], ST = [], byCode = new Map(), EX = new Map(), byName = new Map();

for (const row of STATIONS.trim().split('\n')) {
  const [c, l, name, color, start, list] = row.split('|');
  const line = { city: c === 'T' ? 't' : 'o', l, name, color, st: [] };
  list.split(' ').forEach((x, i) => {
    const [n, yomi] = x.split(':'), no = String(+start + i).padStart(2, '0');
    const s = { city: line.city, l, no, name: n, yomi, line, code: line.city + l + no };
    line.st.push(s); ST.push(s); byCode.set(s.code, s);
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n).push(s);
    [...n].slice(0, 3).forEach((ch, p) => {
      if (ch === 'ヶ') ch = 'ケ';
      if (!EX.has(ch)) EX.set(ch, []);
      EX.get(ch).push({ s, pos: p + 1 });
    });
  });
  LINES.push(line);
}
const twin = s => byCode.get((s.city === 't' ? 'o' : 't') + s.l + s.no);

// 読み → 使える字
const CHREAD = new Map(STREAD.split(' ').map(x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1).split(',').filter(Boolean)]; }));
const KANJI = new Map(READ.split(' ').map(x => { const i = x.indexOf(':'), [on, kun] = x.slice(i + 1).split(';'); return [x.slice(0, i), { on: on ? on.split(',') : [], kun: kun ? kun.split(',').map(r => r.split('.')[0]) : [], ok: kun ? kun.split(',').map(r => r.split('.')[1] || '') : [] }]; }));
const inCity = (s, cs) => cs === 'b' || s.city === cs;
const cands = (ch, cs) => (EX.get(ch === 'ヶ' ? 'ケ' : ch) || []).filter(c => inCity(c.s, cs));
const maps = {};
function readMap(cs) {
  if (maps[cs]) return maps[cs];
  const m = maps[cs] = new Map(), add = (r, o) => { if (!m.has(r)) m.set(r, []); m.get(r).push(o); };
  for (const ch of EX.keys()) {
    if (!cands(ch, cs).length || ch === 'ー') continue;
    if (/[ぁ-んァ-ヶ]/.test(ch) && !'ケヶツノ'.includes(ch)) add(hira(ch), { ch, pen: .1 });
    (CHREAD.get(ch) || []).forEach((r, i) => add(r, { ch, pen: Math.min(.22 * i, 1.3) }));
  }
  for (const [n, a] of byName) for (const y of new Set(a.filter(s => inCity(s, cs)).map(s => s.yomi)))
    if (y.length > 1) add(y, { ch: n, whole: true, pen: 0 });
  return m;
}

const pair = (a, b) => Object.fromEntries([...a].map((c, i) => [c, b[i]]));
const UNV = pair('がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ', 'かきくけこさしすせそたちつてとはひふへほはひふへほふ');
const BIG = pair('ぁぃぅぇぉゃゅょっゎを', 'あいうえおやゆよつわお');
const VOW = {};
['あかがさざただなはばぱまやらわゃぁ', 'いきぎしじちぢにひびぴみりぃえけげせぜてでねへべぺめれぇ', 'うくぐすずつづぬふぶぷむゆるゅぅおこごそぞとどのほぼぽもよろょぉ'].forEach((r, i) => { for (const c of r) VOW[c] = 'あいう'[i]; });
const flat = s => { let o = ''; for (const c of hira(s)) o += c === 'ー' ? VOW[o.slice(-1)] || '' : c; return o; };

function lookup(m, sub, first) {
  const out = [], put = (r, pen, note) => { for (const o of m.get(r) || []) out.push({ ...o, read: sub, pen: o.pen + pen, note }); };
  put(sub, 0);
  const u = UNV[sub[0]];
  if (u) put(u + sub.slice(1), first ? 1.5 : .5, `「${u}」がにごる`);
  if (sub.length > 1 && sub.endsWith('っ')) for (const e of 'つくちき') put(sub.slice(0, -1) + e, .4, 'つまる音');
  if (sub.length === 1) {
    if (BIG[sub]) put(BIG[sub], .8, `「${BIG[sub]}」で代用`);
    if (sub === 'ぢ') put('じ', .3, '「じ」で代用');
    if (sub === 'づ') put('ず', .3, '「ず」で代用');
    if (!out.length) for (const x of new Set([sub, u || sub])) for (const [r, a] of m) if (r[0] === x && r.length <= 3) for (const o of a)
      if (!o.whole) out.push({ ...o, read: sub, pen: o.pen + 2, note: `「${r}」の頭の音` });
  }
  return out;
}
function split(text, cs, rnd) {
  const s = flat(text), m = readMap(cs), best = [{ cost: 0 }];
  for (let i = 0; i < s.length; i++) {
    if (!best[i]) continue;
    for (let n = 1; n <= 12 && i + n <= s.length; n++) {
      const o = lookup(m, s.slice(i, i + n), i === 0);
      if (!o.length) continue;
      const min = Math.min(...o.map(x => x.pen)), near = o.filter(x => x.pen <= min + .16);
      const tok = near[Math.floor(rnd() * near.length)], cost = best[i].cost + 1 + tok.pen;
      if (!best[i + n] || cost < best[i + n].cost) best[i + n] = { cost, tok, from: i };
    }
  }
  if (!best[s.length]) return null;
  const r = [];
  for (let i = s.length; i > 0; i = best[i].from) r.unshift(best[i].tok);
  return r;
}

const KN = '〇一二三四五六七八九';
function num(n) {
  n = +n; if (!n) return '零'; if (n > 9999) return String(n).split('').map(d => KN[d]).join('');
  return [[1000, '千'], [100, '百'], [10, '十'], [1, '']].map(([b, u]) => { const d = Math.floor(n / b) % 10; return d ? (d === 1 && u ? '' : KN[d]) + u : ''; }).join('');
}
const normalize = s => s.replace(/[０-９：／]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .replace(/(\d{1,2}):(\d{2})/g, (_, h, m) => `${h}時${+m ? +m + '分' : ''}`)
  .replace(/(\d{1,2})\/(\d{1,2})/g, '$1月$2日').replace(/\d+/g, num);
const WORDS = { 戎: 'えびす', 今日: 'きょう', 明日: 'あした', 昨日: 'きのう', 今朝: 'けさ', 明後日: 'あさって', 大人: 'おとな', 一人: 'ひとり', 二人: 'ふたり', 友達: 'ともだち', 部屋: 'へや', 時計: 'とけい', 七夕: 'たなばた', 土産: 'みやげ', 眼鏡: 'めがね', 薔薇: 'ばら', 珈琲: 'こーひー', 上手: 'じょうず', 下手: 'へた', 誕生日: 'たんじょうび', 百合: 'ゆり', 向日葵: 'ひまわり', 紅葉: 'もみじ', 景色: 'けしき', 果物: 'くだもの', 田舎: 'いなか', 美味: 'おい', 可愛: 'かわい', 何時: 'なんじ', 何処: 'どこ' };

const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const isKana = c => /[ぁ-ゖァ-ヺー]/.test(c), isKanji = c => /[\u3400-\u9fff々〇]/.test(c);

// 文章 → [{src, opts, sel, rows}|{src, sep}|{src, bad}]
function build(msg, { city = 'b', trap = true, seed = 1, ov = {} } = {}) {
  const text = [...normalize(msg)], groups = [], seen = {}, used = new Set(), count = { t: 0, o: 0 };
  const names = [...byName.keys()].filter(n => n.length > 1 && [...n].some(isKanji) && byName.get(n).some(s => inCity(s, city))).sort((a, b) => b.length - a.length);
  const push = (src, opts, def = 0) => {
    seen[src] = (seen[src] || 0) + 1;
    const key = src + '#' + seen[src];
    let sel = ov['o:' + key] ?? def; if (!opts[sel]) sel = 0;
    const r = rng(hash(seed + key)), o = opts[sel];
    const toks = o.whole ? [{ ch: o.whole, whole: true, read: byName.get(o.whole)[0].yomi }] : o.chars ? o.chars.map(c => ({ ch: c, read: '' })) : split(o.read, city, r);
    if (!toks) return groups.push({ src, bad: 'この読みに使える駅がありません' });
    const rows = toks.map((t, i) => {
      const k = `${key}/${sel}/${i}`, v = ov[k];
      let row;
      // 同じ駅ばかりにならないよう、使い終えた駅しかない字は、同じ読みの別の字に替える
      if (!v && !t.whole && t.read && cands(t.ch, city).every(c => used.has(c.s.code))) {
        const alt = lookup(readMap(city), t.read, i === 0).filter(o => !o.whole && o.pen <= t.pen + .5 && cands(o.ch, city).some(c => !used.has(c.s.code))).sort((a, b) => a.pen - b.pen)[0];
        if (alt) t = alt;
      }
      if (v && byCode.has(v.code)) row = { ...t, ...(v.ch ? { ch: v.ch, note: '', whole: v.pos === 0 } : {}), s: byCode.get(v.code), pos: v.pos, arrow: !!v.arrow };
      else {
        const pool = t.whole ? byName.get(t.ch).filter(s => inCity(s, city)).map(s => ({ s, pos: 0 })) : cands(t.ch, city);
        const score = c => r() + (used.has(c.s.code) ? -2 : 0) + (used.has(c.s.name) ? -1 : 0) + (trap && twin(c.s) ? .5 : 0) - (count[c.s.city] - count[c.s.city === 't' ? 'o' : 't']) * .35;
        const p = pool.map(c => [score(c), c]).sort((a, b) => b[0] - a[0])[0][1];
        row = { ...t, s: p.s, pos: p.pos };
      }
      used.add(row.s.code).add(row.s.name); count[row.s.city]++;
      row.weak = (row.pen || 0) >= .8 && !(v && v.ch);
      return { ...row, key: k };
    });
    groups.push({ src, key, opts, sel, rows });
  };
  for (let i = 0; i < text.length;) {
    const rest = text.slice(i).join(''), c = text[i], prev = text[i - 1] || '', next = text[i + 1] || '';
    if (/[\s、。，．,.!！?？・「」『』（）()〜~…:：/-]/.test(c)) { groups.push({ src: c, sep: true }); i++; continue; }
    const st = names.find(n => rest.startsWith(n));
    if (st) {
      const cs = [...st], o = [{ label: '駅名をまるごと使う', whole: st }];
      if (cs.every(x => cands(x, city).length)) o.push({ label: '1字ずつ', chars: cs });
      push(st, o); i += cs.length; continue;
    }
    // 使わない街の駅名は、駅名の読みで音に直す
    const far = city === 'b' ? null : [...byName.keys()].filter(n => [...n].length > 1 && [...n].some(isKanji) && rest.startsWith(n)).sort((a, b) => b.length - a.length)[0];
    if (far) { push(far, [{ label: byName.get(far)[0].yomi, read: byName.get(far)[0].yomi }]); i += [...far].length; continue; }
    const w = Object.keys(WORDS).filter(x => rest.startsWith(x)).sort((a, b) => b.length - a.length)[0];
    if (w) {
      const cs = [...w], ex = cs.every(x => cands(x, city).length), o = [{ label: WORDS[w], read: WORDS[w] }];
      if (ex) o.unshift({ label: '漢字のまま', chars: cs });
      push(w, o); i += cs.length; continue;
    }
    if (isKana(c)) {
      let j = i; while (j < text.length && isKana(text[j])) j++;
      const src = text.slice(i, j).join(''); push(src, [{ label: src, read: src }]); i = j; continue;
    }
    if (isKanji(c)) {
      const ex = cands(c, city).length > 0, k = KANJI.get(c) || { on: [], kun: [] }, o = [];
      if (ex) o.push({ label: '漢字のまま', chars: [c] });
      const all = [...k.on, ...k.kun].filter((r, n, a) => a.indexOf(r) === n);
      for (const r of all) if (split(r, city, () => 0)) o.push({ label: r, read: r });
      if (!o.length) groups.push({ src: c, bad: 'ひらがなに直すと使えます' });
      else {
        let want = isKana(next) && /[ぁ-ん]/.test(next) || !(isKanji(prev) || isKanji(next)) ? k.kun[Math.max(0, k.ok?.findIndex(x => next && x.includes(next)))] || k.on[0] : k.on[0] || k.kun[0];
        if (prev && (KN + '十百').includes(prev)) want = { 分: 'ふん', 時: 'じ' }[c] || k.on[0] || want;
        // 「昼二時」は「ひる」、「校門前」は「まえ」と読む
        if ('昼夜朝夕'.includes(c) && (KN.includes(next) || !isKanji(next)) && !'今昨深一二三'.includes(prev || '　')) want = k.kun[0] || want;
        if (c === '前' && isKanji(prev) && prev !== '午') want = 'まえ';
        push(c, o, ex ? 0 : Math.max(0, o.findIndex(x => x.read === want)));
      }
      i++; continue;
    }
    groups.push({ src: c, bad: 'ひらがなに直すと使えます' }); i++;
  }
  return groups;
}

// 記号の3つのマスと、丸の位置
const slots = r => [r.s.l, r.s.no[0], r.s.no[1]];
const answer = r => r.pos === 0 ? r.s.name : [...r.s.name][r.pos - 1];
function memoOf(r, level) {
  if (!level) return '';
  const n = [...r.s.name]; if (level === 2) return r.s.name;
  const show = r.pos === 1 && n.length > 1 ? 1 : 0;
  return r.pos === 0 ? n[0] + '■'.repeat(n.length - 1) : n.map((c, i) => i === show ? c : '■').join('');
}
const circ = c => /[A-Z]/.test(c) ? String.fromCharCode(0x24B6 + c.charCodeAt(0) - 65) : c === '0' ? '⓪' : String.fromCharCode(0x2460 + +c - 1);
const cipherText = (rows, memo = 0) => rows.map(r => {
  const m = memoOf(r, memo), a = slots(r).map((c, i) => r.pos === i + 1 ? circ(c) : c).join('');
  return (r.s.city === 'o' ? '　'.repeat(6) : '') + (r.pos ? a : `(${a})${r.arrow ? (r.s.city === 't' ? '→' : '←') : ''}`) + (m ? '　' + m : '');
}).join('\n');

const encode = p => 'q-' + (p.memo || 0) + p.rows.map(r => (r.s.l + r.s.no + r.s.city + (r.arrow ? 4 : r.pos)).toLowerCase()).join('') +
  '-' + [...Array((p.msg || '').length)].map((_, i) => p.msg.charCodeAt(i).toString(36).padStart(4, '0')).reverse().join('');
function decode(code) {
  const m = /q-([0-2])((?:[a-z]\d\d[to][0-4])+)-((?:[0-9a-z]{4})*)/.exec(code); if (!m) return null;
  const rows = m[2].match(/.{5}/g).map(x => ({ s: byCode.get(x[3] + x[0].toUpperCase() + x.slice(1, 3)), pos: +x[4] % 4, arrow: x[4] === '4' }));
  if (rows.some(r => !r.s || !answer(r))) return null;
  return { rows, memo: +m[1], msg: (m[3].match(/.{4}/g) || []).reverse().map(x => String.fromCharCode(parseInt(x, 36))).join('') };
}
// 暗号の文字列 → 問題。読めない行は bad に入れる
function parse(text) {
  const uncirc = c => { const n = c.codePointAt(0);
    if (n >= 0x24B6 && n <= 0x24CF) return [String.fromCharCode(n - 0x24B6 + 65), 1]; if (n >= 0x24D0 && n <= 0x24E9) return [String.fromCharCode(n - 0x24D0 + 65), 1];
    if (c === '©') return ['C', 1]; if (c === '®') return ['R', 1]; if (c === '⓪') return ['0', 1]; if (n >= 0x2460 && n <= 0x2468) return [String(n - 0x2460 + 1), 1];
    if (n >= 0xFF10 && n <= 0xFF5A) return [String.fromCharCode(n - 0xFEE0).toUpperCase(), 0]; return [c.toUpperCase(), 0]; };
  const rows = [], bad = [];
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const ind = [...raw.match(/^\s*/)[0]].reduce((a, c) => a + (c === ' ' ? 1 : 2), 0), body = [...raw.trim()], whole = /^[(（]/.test(body[0]);
    const cs = body.slice(whole ? 1 : 0).filter(c => c !== ' ').slice(0, 3).map(uncirc);
    if (cs.length === 3) for (const x of cs.slice(1)) if (x[0] === 'O') x[0] = '0';
    const code = cs.map(x => x[0]).join(''); let pos = whole ? 0 : cs.findIndex(x => x[1]) + 1;
    const first = ind >= 2 ? 'o' : 't', s = byCode.get(first + code) || byCode.get((first === 't' ? 'o' : 't') + code);
    if (!/^[A-Z]\d\d$/.test(code) || !s || !whole && !pos || pos > [...s.name].length) { bad.push(raw.trim()); continue; }
    rows.push({ s, pos, arrow: whole && /[→←]/.test(raw) });
  }
  return { rows, bad, memo: 0, msg: '' };
}
if (typeof module !== 'undefined') module.exports = { build, parse, encode, decode, cipherText, answer, split, readMap, ST, EX, LINES, normalize, lookup };
