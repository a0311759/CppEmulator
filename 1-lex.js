class CError extends Error { constructor(m, line){ super(m); this.line = line; } }
const P3 = ['<<=', '>>=', '...', '->*'];
const P2 = ['::', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '.*'];
const ESC = {n:10, t:9, r:13, '0':0, a:7, b:8, f:12, v:11, '\\':92, "'":39, '"':34, '?':63};
function stripComments(s){
  let o = '', i = 0; const n = s.length;
  while(i < n){
    const c = s[i];
    if(c === '"' || c === "'"){ let j = i + 1; while(j < n && s[j] !== c && s[j] !== '\n'){ if(s[j] === '\\') j++; j++; } o += s.slice(i, j + 1); i = j + 1; }
    else if(c === '/' && s[i+1] === '/'){ while(i < n && s[i] !== '\n') i++; }
    else if(c === '/' && s[i+1] === '*'){ let j = s.indexOf('*/', i + 2); if(j < 0) j = n; o += s.slice(i, j).replace(/[^\n]/g, ''); i = j + 2; }
    else { o += c; i++; }
  }
  return o;
}
function readEsc(s, j, line){
  const c = s[j];
  if(c === 'x'){ let k = j + 1, v = 0; while(/[0-9a-fA-F]/.test(s[k] || '')) v = v * 16 + parseInt(s[k++], 16); return {v, next: k}; }
  if(/[0-7]/.test(c)){ let k = j, v = 0, m = 0; while(m < 3 && /[0-7]/.test(s[k] || '')){ v = v * 8 + +s[k]; k++; m++; } return {v, next: k}; }
  if(c in ESC) return {v: ESC[c], next: j + 1};
  return {v: c.charCodeAt(0), next: j + 1};
}
function lex(src, line0){
  const toks = []; let i = 0, line = line0 || 1; const n = src.length;
  while(i < n){
    const c = src[i];
    if(c === '\n'){ line++; i++; continue; }
    if(c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v'){ i++; continue; }
    if(/[A-Za-z_]/.test(c)){
      let j = i + 1; while(j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j);
      if((w === 'R' || w === 'u8R') && src[j] === '"'){   // raw string literal
        const m = /^"([^(\s]*)\(/.exec(src.slice(j, j + 20));
        if(m){ const end = ')' + m[1] + '"'; const k = src.indexOf(end, j + m[0].length); if(k < 0) throw new CError('unterminated raw string', line);
          const text = src.slice(j + m[0].length, k); toks.push({t:'str', v:text, raw:'"..."', line}); line += (text.match(/\n/g) || []).length; i = k + end.length; continue; }
      }
      toks.push({t:'id', v:w, raw:w, line}); i = j; continue;
    }
    if(/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i+1] || ''))){
      const m = /^(0[xX][0-9a-fA-F']+|0[bB][01']+|(?:\d[\d']*\.?[\d']*|\.\d[\d']*)(?:[eE][+-]?\d+)?)([uUlLfF]*)/.exec(src.slice(i, i + 80));
      const text = m[1].replace(/'/g, ''), suf = m[2].toLowerCase();
      let v, f = false;
      if(/^0[xX]/.test(text)) v = parseInt(text, 16);
      else if(/^0[bB]/.test(text)) v = parseInt(text.slice(2), 2);
      else if(/[.eE]/.test(text)) { v = parseFloat(text); f = true; }
      else if(text.length > 1 && text[0] === '0') v = parseInt(text, 8);
      else v = Number(text);
      toks.push({t:'num', v, f, fl: suf.includes('f'), u: suf.includes('u'), l: suf.includes('l'), raw: m[0], line}); i += m[0].length; continue;
    }
    if(c === '"'){
      let j = i + 1, s = '';
      while(j < n && src[j] !== '"'){
        if(src[j] === '\n') throw new CError('missing terminating " character', line);
        if(src[j] === '\\'){ const r = readEsc(src, j + 1, line); s += String.fromCharCode(r.v); j = r.next; }
        else { s += src[j]; j++; }
      }
      if(j >= n) throw new CError('missing terminating " character', line);
      toks.push({t:'str', v:s, raw:src.slice(i, j + 1), line}); i = j + 1; continue;
    }
    if(c === "'"){
      let j = i + 1, v;
      if(src[j] === '\\'){ const r = readEsc(src, j + 1, line); v = r.v; j = r.next; }
      else { v = src.codePointAt(j); j += v > 0xFFFF ? 2 : 1; }
      if(src[j] !== "'") throw new CError("missing terminating ' character", line);
      toks.push({t:'chr', v, raw:src.slice(i, j + 1), line}); i = j + 1; continue;
    }
    let op = null; const s3 = src.substr(i, 3), s2 = src.substr(i, 2);
    if(P3.includes(s3)) op = s3; else if(P2.includes(s2)) op = s2;
    else if('+-*/%&|^~!<>=?:;,.(){}[]#'.includes(c)) op = c;
    if(!op) throw new CError(`stray '${c}' in program`, line);
    toks.push({t:'op', v:op, raw:op, line}); i += op.length;
  }
  toks.push({t:'eof', v:'', raw:'', line});
  return toks;
}
function expandTokens(list, macros, hide){
  const out = [];
  for(let i = 0; i < list.length; i++){
    const t = list[i];
    const m = t.t === 'id' && macros.get(t.v);
    if(!m || hide.has(t.v)){ out.push(t); continue; }
    const h2 = new Set(hide); h2.add(t.v);
    if(!m.params){ out.push(...expandTokens(m.body.map(x => Object.assign({}, x, {line: t.line})), macros, h2)); continue; }
    if(!(list[i+1] && list[i+1].v === '(' && list[i+1].t === 'op')){ out.push(t); continue; }
    let j = i + 2, depth = 1; const args = [[]];
    for(; j < list.length; j++){
      const u = list[j];
      if(u.t === 'eof') throw new CError('unterminated argument list invoking macro ' + t.v, t.line);
      if(u.t === 'op' && (u.v === '(' || u.v === '[' || u.v === '{')) depth++;
      if(u.t === 'op' && (u.v === ')' || u.v === ']' || u.v === '}')){ depth--; if(depth === 0) break; }
      if(u.t === 'op' && u.v === ',' && depth === 1){ args.push([]); continue; }
      args[args.length - 1].push(u);
    }
    i = j;
    const body = [];
    for(let k = 0; k < m.body.length; k++){
      const b = m.body[k];
      if(b.t === 'op' && b.v === '#' && m.body[k+1] && m.params.includes(m.body[k+1].v)){
        const a = args[m.params.indexOf(m.body[k+1].v)] || [];
        body.push({t:'str', v:a.map(x => x.raw).join(' '), raw:'""', line: t.line}); k++; continue;
      }
      const pi = b.t === 'id' ? m.params.indexOf(b.v) : -1;
      if(pi >= 0){ body.push(...expandTokens(args[pi] || [], macros, hide)); continue; }
      body.push(Object.assign({}, b, {line: t.line}));
    }
    out.push(...expandTokens(body, macros, h2));
  }
  return out;
}
function preprocess(src){
  src = stripComments(src.replace(/\\\r?\n/g, ''));
  const lines = src.split('\n'), out = [], macros = new Map(), stack = [];
  let active = true;
  const evalCond = expr => {
    expr = expr.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_, a, b) => macros.has(a || b) ? '1' : '0');
    const toks = expandTokens(lex(expr), macros, new Set()).filter(x => x.t !== 'eof');
    const s = toks.map(x => x.t === 'id' ? '0' : x.raw).join(' ');
    if(!/^[\d\s()!&|<>=+\-*\/%]*$/.test(s)) return false;
    try { return !!Function('return (' + s + ')')(); } catch(e){ return false; }
  };
  for(let i = 0; i < lines.length; i++){
    const L = lines[i], m = /^\s*#\s*(\w*)\s*(.*)$/.exec(L);
    if(!m){ out.push(active ? L : ''); continue; }
    out.push('');
    const d = m[1], rest = m[2];
    if(d === 'ifdef' || d === 'ifndef' || d === 'if'){
      const v = d === 'if' ? evalCond(rest) : (macros.has(rest.trim()) === (d === 'ifdef'));
      stack.push({parent: active, taken: v}); active = active && v;
    } else if(d === 'elif'){ const s = stack[stack.length-1]; if(s){ const v = !s.taken && evalCond(rest); if(v) s.taken = true; active = s.parent && v; } }
    else if(d === 'else'){ const s = stack[stack.length-1]; if(s){ active = s.parent && !s.taken; s.taken = true; } }
    else if(d === 'endif'){ const s = stack.pop(); if(s) active = s.parent; }
    else if(!active) continue;
    else if(d === 'define'){
      const dm = /^(\w+)(\(([^)]*)\))?\s*(.*)$/.exec(rest);
      if(dm){ const body = lex(dm[4]).filter(x => x.t !== 'eof');
        macros.set(dm[1], {params: dm[2] ? dm[3].split(',').map(s => s.trim()).filter(Boolean) : null, body}); }
    } else if(d === 'undef') macros.delete(rest.trim());
    else if(d === 'error') throw new CError('#error ' + rest, i + 1);
  }
  return {text: out.join('\n'), macros};
}
