// ---------------- types ----------------
const mkN = n => ({k:'n', n});
const TY = {void:{k:'void'}, bool:mkN('bool'), char:mkN('char'), uchar:mkN('uchar'), short:mkN('short'), ushort:mkN('ushort'), int:mkN('int'), uint:mkN('uint'), long:mkN('long'), ulong:mkN('ulong'), size:mkN('size'), float:mkN('float'), double:mkN('double'), str:{k:'str'}, null:{k:'null'}, manip:{k:'manip'}};
const STDT = n => a => ({k:'std', n, a: a || []});
const OSTREAM = {k:'std', n:'ostream', a:[]}, ISTREAM = {k:'std', n:'istream', a:[]};
const ALIAS = {size_t:'size', ssize_t:'long', ptrdiff_t:'long', intptr_t:'long', uintptr_t:'ulong', int8_t:'char', int16_t:'short', int32_t:'int', int64_t:'long', uint8_t:'uchar', uint16_t:'ushort', uint32_t:'uint', uint64_t:'ulong', time_t:'long', clock_t:'long', wchar_t:'int', char16_t:'ushort', char32_t:'uint', string:'str'};
const isNum = t => t.k === 'n';
const isFlt = t => t.k === 'n' && (t.n === 'float' || t.n === 'double');
const isIntT = t => t.k === 'n' && !isFlt(t);
const isPrim = t => t.k === 'n' || t.k === 'str' || t.k === 'ptr' || t.k === 'fn' || t.k === 'null' || t.k === 'manip';
const RANK = {bool:0, char:0, uchar:0, short:0, ushort:0, int:1, uint:2, long:3, ulong:4, size:4, float:5, double:6};
function arith(a, b){
  const ra = RANK[a.n], rb = RANK[b.n], r = Math.max(ra, rb);
  if(r === 6) return TY.double; if(r === 5) return TY.float; if(r === 0) return TY.int;
  return [null, TY.int, TY.uint, TY.long, TY.ulong][r];
}
function tkey(t){
  switch(t.k){
    case 'n': return t.e ? 'e' + t.e : t.n;
    case 'str': return 'str'; case 'void': return 'void'; case 'null': return 'null';
    case 'cls': return t.c.js.slice(2);
    case 'ptr': return 'p' + tkey(t.to);
    case 'ref': return tkey(t.to);
    case 'arr': return 'a' + tkey(t.of);
    case 'std': return t.n + t.a.map(tkey).join('');
    case 'fn': return 'fn' + t.params.map(tkey).join('') + 'R' + tkey(t.ret);
    case 'auto': return 'auto';
  }
  return t.k;
}
function tname(t){
  switch(t.k){
    case 'n': return t.e || ({uchar:'unsigned char', ushort:'unsigned short', uint:'unsigned int', ulong:'unsigned long', size:'unsigned long', long:'long'}[t.n] || t.n);
    case 'str': return 'std::string'; case 'void': return 'void'; case 'null': return 'std::nullptr_t';
    case 'cls': return t.c.name;
    case 'ptr': return tname(t.to) + '*';
    case 'ref': return tname(t.to) + '&';
    case 'arr': return tname(t.of) + '[]';
    case 'std': return 'std::' + t.n + (t.a.length ? '<' + t.a.map(tname).join(', ') + '>' : '');
    case 'fn': return 'function';
  }
  return t.k;
}
const sameT = (a, b) => tkey(a) === tkey(b);
const unref = t => t.k === 'ref' ? t.to : t;
const isCls = t => t.k === 'cls';
const JSRES = new Set(['abstract','arguments','await','boolean','byte','debugger','delete','do','double','enum','eval','export','extends','final','finally','float','function','goto','implements','import','in','instanceof','interface','let','native','null','of','package','private','protected','public','static','super','synchronized','throw','throws','transient','try','typeof','var','void','volatile','with','yield','Math','String','Number','BigInt','Array','Object','Map','Set','undefined','NaN','Infinity','Error','Date','Symbol','JSON','Function','Boolean','Promise']);
const jsName = n => JSRES.has(n) ? n + '$' : n;
const safeId = s => s.replace(/[^A-Za-z0-9_]/g, c => '$' + c.charCodeAt(0).toString(16));
const OPNAME = {'+':'add','-':'sub','*':'mul','/':'div','%':'mod','==':'eq','!=':'ne','<':'lt','>':'gt','<=':'le','>=':'ge','<<':'shl','>>':'shr','[]':'idx','()':'call','=':'asg','+=':'adda','-=':'suba','*=':'mula','/=':'diva','%=':'moda','++':'inc','--':'dec','!':'not','&&':'and','||':'or','&':'band','|':'bor','^':'bxor','~':'bnot','->':'arrow'};
function wrapN(c, n){
  switch(n){
    case 'int': return `(${c}|0)`; case 'uint': return `(${c}>>>0)`; case 'char': return `(${c}<<24>>24)`; case 'uchar': return `(${c}&255)`;
    case 'short': return `(${c}<<16>>16)`; case 'ushort': return `(${c}&65535)`; case 'float': return `Math.fround(${c})`;
  }
  return c;
}
// numeric conversion of JS value code between numeric kinds
function convN(c, from, to){
  if(from === to) return c;
  if(to === 'bool') return from === 'bool' ? c : `(${c}!==0)`;
  if(from === 'bool') c = `(${c}?1:0)`;
  const fF = from === 'float' || from === 'double';
  if(to === 'double') return c;
  if(to === 'float') return `Math.fround(${c})`;
  if(to === 'long' || to === 'ulong' || to === 'size'){ if(fF) c = `Math.trunc(${c})`; if(to !== 'long' && (from === 'int' || from === 'short' || from === 'char')) return `$u64(${c})`; return c; }
  // to a 32-bit-or-smaller integer
  const widthOf = {char:8, uchar:8, short:16, ushort:16, int:32, uint:32};
  const sFrom = {bool:1, char:1, uchar:1, short:1, ushort:1};
  if(!fF && (from === 'char' || from === 'bool') && (to === 'int' || to === 'short' || to === 'long')) return c;
  if((from === 'uchar' || from === 'ushort') && (to === 'int' || to === 'uint' || to === 'long')) return c;
  if(from === 'short' && to === 'int') return c;
  return wrapN(fF ? `Math.trunc(${c})` : c, to) === `(${c}|0)` && fF ? `(${c}|0)` : wrapN(c, to);
}
