const PRIMW = new Set(['void','char','short','int','long','float','double','signed','unsigned','bool','wchar_t','char16_t','char32_t']);
const QUALS = new Set(['const','volatile','static','extern','inline','constexpr','mutable','register','typename','virtual','explicit','friend','thread_local','noexcept','final','override']);
const STD_TYPES = ['string','vector','map','set','multimap','multiset','unordered_map','unordered_set','pair','stack','queue','deque','list','priority_queue','array','function','unique_ptr','shared_ptr','weak_ptr','ostream','istream','ostringstream','istringstream','stringstream','size_t','ssize_t','int8_t','int16_t','int32_t','int64_t','uint8_t','uint16_t','uint32_t','uint64_t','intptr_t','uintptr_t','ptrdiff_t','time_t','clock_t','initializer_list','less','greater','nullptr_t','numeric_limits'];
const STD_TMPL = ['vector','map','set','multimap','multiset','unordered_map','unordered_set','pair','stack','queue','deque','list','priority_queue','array','function','unique_ptr','shared_ptr','weak_ptr','initializer_list','less','greater','numeric_limits'];
const BINP = {'||':1,'&&':2,'|':3,'^':4,'&':5,'==':6,'!=':6,'<':7,'>':7,'<=':7,'>=':7,'<<':8,'>>':8,'+':9,'-':9,'*':10,'/':10,'%':10};
const ASG = new Set(['=','+=','-=','*=','/=','%=','&=','|=','^=','<<=','>>=']);
class Parser {
  constructor(toks, sh){ this.toks = toks; this.p = 0; this.sh = sh; }
  get tok(){ return this.toks[this.p]; }
  peek(n = 1){ return this.toks[Math.min(this.p + n, this.toks.length - 1)]; }
  next(){ const t = this.toks[this.p]; if(t.t !== 'eof') this.p++; return t; }
  err(m, t){ throw new CError(m, (t || this.tok).line); }
  is(v){ const t = this.tok; return (t.t === 'op' || t.t === 'id') && t.v === v; }
  isOp(v){ return this.tok.t === 'op' && this.tok.v === v; }
  accept(v){ if(this.is(v)){ this.p++; return true; } return false; }
  expect(v){ if(!this.accept(v)) this.err(`expected '${v}' before '${this.tok.raw || 'end of file'}'`); }
  ident(){ if(this.tok.t !== 'id') this.err(`expected identifier before '${this.tok.raw || 'end of file'}'`); return this.next().v; }
  prescan(){
    const T = this.toks, ty = this.sh.types;
    for(let i = 0; i < T.length - 1; i++){
      const t = T[i];
      if(t.t !== 'id') continue;
      if(t.v === 'class' || t.v === 'struct' || t.v === 'union' || t.v === 'enum'){
        let j = i + 1; if(T[j].v === 'class' || T[j].v === 'struct') j++;
        if(T[j].t === 'id' && T[j+1] && ['{', ':', ';'].includes(T[j+1].v) && T[j+1].t === 'op') ty.add(T[j].v);
        else if(T[j].t === 'id' && T[j+1] && T[j+1].v === 'final') ty.add(T[j].v);
      } else if(t.v === 'template' && T[i+1].v === '<'){
        let d = 0, j = i + 1;
        for(; j < T.length; j++){ if(T[j].v === '<') d++; else if(T[j].v === '>') { d--; if(d === 0) break; } else if(T[j].v === '>>') { d -= 2; if(d <= 0) break; }
          else if(d === 1 && (T[j].v === 'typename' || T[j].v === 'class') && T[j+1].t === 'id') ty.add(T[j+1].v); }
      } else if(t.v === 'using' && T[i+1].t === 'id' && T[i+2] && T[i+2].v === '=') ty.add(T[i+1].v);
      else if(t.v === 'namespace' && T[i+1].t === 'id' && T[i+2] && T[i+2].v === '{') this.sh.ns.add(T[i+1].v);
    }
  }
  isTypeName(n){ return this.sh.types.has(n); }
  isTypeStart(k = 0){
    const t = this.peek(k);
    if(t.t !== 'id') return false;
    if(PRIMW.has(t.v) || t.v === 'auto' || QUALS.has(t.v) || t.v === 'struct' || t.v === 'class' || t.v === 'enum' || t.v === 'decltype') return true;
    if(t.v === 'std' && this.peek(k+1).v === '::') return this.isTypeStart(k + 2);
    if(this.sh.ns.has(t.v) && this.peek(k+1).v === '::') return this.isTypeStart(k + 2);
    return this.isTypeName(t.v);
  }
  parseTArgs(){   // after '<'
    const args = [];
    if(this.isOp('>')){ this.p++; return args; }
    for(;;){
      if(this.isTypeStart()){ let ty = this.parseType(); if(this.isOp('(')){ this.p++; const ps = this.parseParams(); this.expect(')'); ty = {k:'fn', ret:ty, params:ps.map(p => p.type)}; } args.push(ty); }
      else args.push({k:'val', e: this.parseTernary(true)});
      if(this.accept(',')) continue;
      this.closeAngle(); break;
    }
    if(this.toks[this.p].v === '>' && this.toks[this.p].t === 'op' && this.toks[this.p].raw === '>' && this.toks[this.p-1] && false) {}
    return args;
  }
  closeAngle(){
    if(this.isOp('>>')){ const t = this.tok; this.toks.splice(this.p, 1, Object.assign({}, t, {v:'>', raw:'>'}), Object.assign({}, t, {v:'>', raw:'>'})); }
    this.expect('>');
  }
  parseBase(){
    let c = false;
    while(this.tok.t === 'id' && QUALS.has(this.tok.v)){ if(this.tok.v === 'const') c = true; this.p++; }
    const t = this.tok;
    if(t.t !== 'id') this.err(`expected type before '${t.raw}'`);
    if(t.v === 'auto'){ this.p++; return {k:'auto', c}; }
    if(t.v === 'decltype'){ this.p++; this.expect('('); const e = this.parseExpr(); this.expect(')'); return {k:'decltype', e}; }
    if(PRIMW.has(t.v)){
      const w = []; while(this.tok.t === 'id' && (PRIMW.has(this.tok.v) || (this.tok.v === 'const'))){ if(this.tok.v === 'const') c = true; else w.push(this.tok.v); this.p++; }
      const u = w.includes('unsigned'), L = w.filter(x => x === 'long').length;
      let n;
      if(w.includes('void')) n = 'void'; else if(w.includes('bool')) n = 'bool'; else if(w.includes('float')) n = 'float'; else if(w.includes('double')) n = 'double';
      else if(w.includes('char')) n = u ? 'uchar' : 'char'; else if(w.includes('short')) n = u ? 'ushort' : 'short';
      else if(L) n = u ? 'ulong' : 'long'; else n = u ? 'uint' : 'int';
      return {k:'name', name:n, args:null, c};
    }
    if(t.v === 'struct' || t.v === 'class' || t.v === 'enum'){ this.p++; if(this.is('class') || this.is('struct')) this.p++; }
    let name = '';
    for(;;){
      let id = this.ident();
      if((id === 'std') && this.isOp('::')){ this.p++; continue; }
      if(this.sh.ns.has(id) && this.isOp('::')){ this.p++; continue; }
      name += (name ? '::' : '') + id;
      let args = null;
      if(this.isOp('<') && (STD_TMPL.includes(id) || this.sh.tmpl.has(id))){ this.p++; args = this.parseTArgs(); }
      if(this.isOp('::') && this.peek().t === 'id' && !(this.peek().v === '*')){ this.p++; name = {base:{k:'name', name, args}, mem: this.ident()}; break; }
      return {k:'name', name, args, c};
    }
    return {k:'dep', base: name.base, mem: name.mem, c};
  }
  ptrOps(ty){
    for(;;){
      if(this.isOp('*')){ this.p++; ty = {k:'ptr', to:ty}; while(this.is('const') || this.is('volatile')) this.p++; }
      else if(this.isOp('&')){ this.p++; ty = {k:'ref', to:ty}; }
      else if(this.isOp('&&')){ this.p++; ty = {k:'ref', to:ty, rv:true}; }
      else break;
    }
    return ty;
  }
  parseType(){ return this.ptrOps(this.parseBase()); }
  arrDims(ty){
    const dims = [];
    while(this.isOp('[')){ this.p++; dims.push(this.isOp(']') ? null : this.parseTernary()); this.expect(']'); }
    for(let i = dims.length - 1; i >= 0; i--) ty = {k:'arr', of:ty, n:dims[i]};
    return ty;
  }
  // declarator: pointer ops, optional name, array dims, function-pointer form
  parseDeclarator(base, needName){
    let ty = this.ptrOps(base), name = null;
    if(this.isOp('(') && this.peek().v === '*'){
      this.p++; let n = 0; while(this.accept('*')) n++;
      if(this.tok.t === 'id') name = this.next().v;
      this.expect(')'); this.expect('(');
      const ps = this.parseParams(); this.expect(')');
      let f = {k:'fn', ret: ty, params: ps.map(p => p.type)};
      return {name, type: f};
    }
    if(this.tok.t === 'id' && !(QUALS.has(this.tok.v) && this.tok.v !== 'final')) name = this.next().v;
    else if(needName) this.err(`expected unqualified-id before '${this.tok.raw || 'end of file'}'`);
    ty = this.arrDims(ty);
    return {name, type: ty};
  }
  parseParams(){
    const ps = [];
    if(this.isOp(')')) return ps;
    if(this.is('void') && this.peek().v === ')'){ this.p++; return ps; }
    for(;;){
      if(this.isOp('...')){ this.p++; ps.push({variadic:true}); break; }
      const base = this.parseBase(); const d = this.parseDeclarator(base, false);
      let def = null; if(this.accept('=')) def = this.parseAssign();
      // array param decays to pointer
      let type = d.type; if(type.k === 'arr') type = {k:'ptr', to:type.of};
      ps.push({type, name: d.name, def});
      if(!this.accept(',')) break;
    }
    return ps;
  }
  // ---------------- expressions ----------------
  parseExpr(){ let e = this.parseAssign(); while(this.isOp(',')){ const l = this.next().line; e = {e:'comma', l:e, r:this.parseAssign(), line:l}; } return e; }
  parseAssign(){
    if(this.is('throw')){ const l = this.next().line; if(this.isOp(';') || this.isOp(')') || this.isOp(',')) return {e:'throw', x:null, line:l}; return {e:'throw', x:this.parseAssign(), line:l}; }
    const l = this.parseTernary();
    if(this.tok.t === 'op' && ASG.has(this.tok.v)){ const op = this.next(); return {e:'asg', op:op.v, l, r:this.parseInit(), line:op.line}; }
    return l;
  }
  parseInit(){ return this.isOp('{') ? this.parseBraced() : this.parseAssign(); }
  parseBraced(){
    const line = this.next().line; const items = [];
    while(!this.isOp('}')){ items.push(this.parseInit()); if(!this.accept(',')) break; }
    this.expect('}'); return {e:'initlist', items, line};
  }
  parseTernary(noGt){
    let c = this.parseBin(1, noGt);
    if(this.isOp('?')){ const line = this.next().line; const a = this.parseAssign(); this.expect(':'); const b = this.parseAssign(); return {e:'cond', c, a, b, line}; }
    return c;
  }
  parseBin(min, noGt){
    let l = this.parseUnary();
    for(;;){
      const t = this.tok;
      if(t.t !== 'op' || !(t.v in BINP) || BINP[t.v] < min) break;
      if(noGt && t.v === '>') break;
      this.p++;
      const r = this.parseBin(BINP[t.v] + 1, noGt);
      l = {e:'bin', op:t.v, l, r, line:t.line};
    }
    return l;
  }
  parseUnary(){
    const t = this.tok;
    if(t.t === 'op'){
      if(['+','-','!','~','*','&'].includes(t.v)){ this.p++; return {e:'un', op:t.v, x:this.parseUnary(), line:t.line}; }
      if(t.v === '++' || t.v === '--'){ this.p++; return {e:'un', op:t.v, x:this.parseUnary(), pre:true, line:t.line}; }
      if(t.v === '(' && this.isTypeStart(1)){
        const save = this.p; this.p++;
        try { const ty = this.parseType(); if(this.isOp(')')){ this.p++;
          const n = this.tok; if(n.t === 'id' || n.t === 'num' || n.t === 'str' || n.t === 'chr' || (n.t === 'op' && ['(','-','+','!','~','*','&','++','--'].includes(n.v)))
            return {e:'cast', type:ty, x:this.parseUnary(), line:t.line}; } } catch(e){ if(!(e instanceof CError)) throw e; }
        this.p = save;
      }
    }
    if(t.t === 'id'){
      if(t.v === 'sizeof'){ this.p++;
        if(this.isOp('(') && this.isTypeStart(1)){ this.p++; const ty = this.parseType(); this.expect(')'); return {e:'sizeof', type:ty, line:t.line}; }
        return {e:'sizeof', x:this.parseUnary(), line:t.line}; }
      if(t.v === 'new'){ this.p++; return this.parseNew(t.line); }
      if(t.v === 'delete'){ this.p++; let arr = false; if(this.isOp('[')){ this.p++; this.expect(']'); arr = true; } return {e:'del', x:this.parseUnary(), arr, line:t.line}; }
    }
    return this.parsePostfix(this.parsePrimary());
  }
  parseNew(line){
    let base = this.parseBase(); let ty = base;
    while(this.isOp('*')){ this.p++; ty = {k:'ptr', to:ty}; }
    let arrN = null, args = null, init = null;
    if(this.isOp('[')){ this.p++; arrN = this.parseExpr(); this.expect(']'); }
    if(this.isOp('(')){ this.p++; args = []; if(!this.isOp(')')) for(;;){ args.push(this.parseAssign()); if(!this.accept(',')) break; } this.expect(')'); }
    else if(this.isOp('{')){ init = this.parseBraced(); }
    return {e:'new', type:ty, arrN, args, init, line};
  }
  parsePrimary(){
    const t = this.tok;
    if(t.t === 'num'){ this.p++; return {e:'num', v:t.v, f:t.f, fl:t.fl, u:t.u, l:t.l, line:t.line}; }
    if(t.t === 'str'){ let s = ''; while(this.tok.t === 'str') s += this.next().v; return {e:'str', v:s, line:t.line}; }
    if(t.t === 'chr'){ this.p++; return {e:'chr', v:t.v, line:t.line}; }
    if(t.t === 'op'){
      if(t.v === '('){ this.p++; const e = this.parseExpr(); this.expect(')'); return {e:'paren', x:e, line:t.line}; }
      if(t.v === '[') return this.parseLambda();
      if(t.v === '{') return this.parseBraced();
      if(t.v === '::'){ this.p++; return this.parsePrimary(); }
      this.err(`expected primary-expression before '${t.raw}'`);
    }
    if(t.t === 'eof') this.err('expected primary-expression before end of file');
    const id = t.v;
    if(id === 'true' || id === 'false'){ this.p++; return {e:'bool', v:id === 'true', line:t.line}; }
    if(id === 'nullptr' || id === 'NULL'){ this.p++; return {e:'null', line:t.line}; }
    if(id === 'this'){ this.p++; return {e:'this', line:t.line}; }
    if(['static_cast','dynamic_cast','reinterpret_cast','const_cast'].includes(id)){
      this.p++; this.expect('<'); const ty = this.parseType(); this.closeAngle();
      this.expect('('); const x = this.parseExpr(); this.expect(')'); return {e:'cast', type:ty, x, kind:id, line:t.line};
    }
    // type-start: functional cast / construction
    if(this.isTypeStart() && !(this.isTypeName(id) && false)){
      const save = this.p;
      if(PRIMW.has(id) || this.isTypeName(id) || id === 'std' || this.sh.ns.has(id)){
        const ty = this.parseBase();
        if(ty.k === 'dep' && !(ty.base && ty.base.name === 'numeric_limits')){ this.p = save; }
        else if(this.isOp('(')){ this.p++; const args = this.parseArgs(); return {e:'ctor', type:ty, args, line:t.line}; }
        else if(this.isOp('{')){ const b = this.parseBraced(); return {e:'ctor', type:ty, args:b.items, brace:true, line:t.line}; }
        else this.p = save;
      }
    }
    // identifier (possibly qualified)
    this.p++;
    let name = id; let targs = null;
    if(id === 'std' && this.isOp('::')){ this.p++; name = this.ident(); }
    while(this.isOp('::') && this.peek().t === 'id'){
      this.p++; const nx = this.ident();
      if(this.sh.ns.has(name)) name = nx; else name = name + '::' + nx;
    }
    if(this.isOp('<') && this.sh.tmpl.has(name)){
      const save = this.p; this.p++;
      try { targs = this.parseTArgs(); } catch(e){ if(!(e instanceof CError)) throw e; this.p = save; targs = null; }
    }
    return {e:'id', name, targs, line:t.line};
  }
  parseArgs(){ const a = []; if(!this.isOp(')')) for(;;){ a.push(this.parseInit()); if(!this.accept(',')) break; } this.expect(')'); return a; }
  parsePostfix(e){
    for(;;){
      const t = this.tok; if(t.t !== 'op') break;
      if(t.v === '('){ this.p++; e = {e:'call', f:e, args:this.parseArgs(), line:t.line}; }
      else if(t.v === '['){ this.p++; const i = this.parseExpr(); this.expect(']'); e = {e:'idx', a:e, i, line:t.line}; }
      else if(t.v === '.' || t.v === '->'){ this.p++; if(this.is('template')) this.p++; let n; if(this.isOp('~')){ this.p++; n = '~' + this.ident(); } else n = this.ident(); let targs = null;
        if(this.isOp('<') && this.sh.tmpl.has(n)){ this.p++; targs = this.parseTArgs(); }
        e = {e:'mem', o:e, name:n, arrow:t.v === '->', targs, line:t.line}; }
      else if(t.v === '++' || t.v === '--'){ this.p++; e = {e:'un', op:t.v, x:e, post:true, line:t.line}; }
      else break;
    }
    return e;
  }
  parseLambda(){
    const line = this.next().line; const caps = {def:null, list:[]};
    while(!this.isOp(']')){
      if(this.isOp('=')){ this.p++; caps.def = '='; }
      else if(this.isOp('&') && (this.peek().v === ',' || this.peek().v === ']')){ this.p++; caps.def = '&'; }
      else { let ref = false; if(this.accept('&')) ref = true; if(this.is('this')){ this.p++; } else caps.list.push({name:this.ident(), ref}); if(this.accept('=')) this.parseAssign(); }
      if(!this.accept(',')) break;
    }
    this.expect(']');
    let params = [], ret = null;
    if(this.isOp('(')){ this.p++; params = this.parseParams(); this.expect(')'); }
    while(this.is('mutable') || this.is('noexcept') || this.is('constexpr')) this.p++;
    if(this.accept('->')) ret = this.parseType();
    const body = this.parseBlock();
    return {e:'lam', caps, params, ret, body, line};
  }
  // ---------------- statements ----------------
  parseBlock(){
    const line = this.tok.line; this.expect('{'); const body = [];
    while(!this.isOp('}')){ if(this.tok.t === 'eof') this.err("expected '}' at end of input"); body.push(this.parseStmt()); }
    this.p++; return {s:'block', body, line};
  }
  looksLikeDecl(){
    if(!this.isTypeStart()) return false;
    const t = this.tok;
    if(t.v === 'static_cast' ) return false;
    const save = this.p;
    try {
      this.parseType();
      const n = this.tok;
      if(n.t === 'id' && !QUALS.has(n.v)) return true;
      if(n.t === 'op' && n.v === '(' && this.peek().v === '*') return true;
      if(n.t === 'op' && n.v === '[' && this.peek().v === ']') return true;
      if(n.t === 'op' && n.v === '[' && this.toks[save].v === 'auto') return true;
      return false;
    } catch(e){ if(!(e instanceof CError)) throw e; return false; }
    finally { this.p = save; }
  }
  parseDeclStmt(){
    const line = this.tok.line; const base = this.parseBase(); const decls = [];
    let isStatic = false;
    if((this.isOp('&') || this.isOp('&&')) && this.peek().v === '[') this.p++;
    for(;;){
      if(this.isOp('[') && base.k === 'auto'){   // structured binding
        this.p++; const names = []; for(;;){ names.push(this.ident()); if(!this.accept(',')) break; } this.expect(']');
        this.expect('='); const init = this.parseAssign(); decls.push({bind:names, type:base, init:{kind:'copy', e:init}, line}); break;
      }
      const d = this.parseDeclarator(base, true);
      let init = null;
      if(this.accept('=')) init = {kind:'copy', e:this.parseInit()};
      else if(this.isOp('(')){ this.p++; init = {kind:'ctor', args:this.parseArgs()}; }
      else if(this.isOp('{')){ const b = this.parseBraced(); init = {kind:'brace', items:b.items}; }
      decls.push({type:d.type, name:d.name, init, line});
      if(!this.accept(',')) break;
    }
    this.expect(';');
    return {s:'decl', decls, line, stat: this.toks.slice(this.p - 50, this.p).length && false};
  }
  parseStmt(){
    const t = this.tok, line = t.line;
    if(t.t === 'op'){
      if(t.v === '{') return this.parseBlock();
      if(t.v === ';'){ this.p++; return {s:'empty', line}; }
    }
    if(t.t === 'id'){
      switch(t.v){
        case 'if': { this.p++; this.expect('('); let init = null;
          if(this.looksLikeDecl()){ init = this.parseDeclStmtNoSemi(); this.expect(';'); }
          const c = this.parseExpr(); this.expect(')'); const a = this.parseStmt(); let b = null; if(this.accept('else')) b = this.parseStmt(); return {s:'if', init, c, a, b, line}; }
        case 'while': { this.p++; this.expect('('); const c = this.parseExpr(); this.expect(')'); return {s:'while', c, body:this.parseStmt(), line}; }
        case 'do': { this.p++; const body = this.parseStmt(); this.expect('while'); this.expect('('); const c = this.parseExpr(); this.expect(')'); this.expect(';'); return {s:'do', c, body, line}; }
        case 'for': return this.parseFor();
        case 'return': { this.p++; let x = null; if(!this.isOp(';')) x = this.parseInit(); this.expect(';'); return {s:'return', x, line}; }
        case 'break': this.p++; this.expect(';'); return {s:'break', line};
        case 'continue': this.p++; this.expect(';'); return {s:'continue', line};
        case 'switch': { this.p++; this.expect('('); const c = this.parseExpr(); this.expect(')'); this.expect('{'); const cases = [];
          while(!this.isOp('}')){
            let cs;
            if(this.accept('case')){ const v = this.parseTernary(); this.expect(':'); cs = {v, body:[]}; }
            else if(this.accept('default')){ this.expect(':'); cs = {v:null, body:[]}; }
            else this.err("expected 'case' or 'default'");
            while(!this.isOp('}') && !this.is('case') && !this.is('default')) cs.body.push(this.parseStmt());
            cases.push(cs);
          }
          this.p++; return {s:'switch', c, cases, line}; }
        case 'try': { this.p++; const body = this.parseBlock(); const catches = [];
          while(this.accept('catch')){ this.expect('('); let type = null, name = null;
            if(this.isOp('...')) this.p++; else { const base = this.parseBase(); const d = this.parseDeclarator(base, false); type = d.type; name = d.name; }
            this.expect(')'); catches.push({type, name, body:this.parseBlock()}); }
          return {s:'try', body, catches, line}; }
        case 'using': { this.p++; if(this.accept('namespace')){ while(!this.isOp(';')) this.p++; this.p++; return {s:'empty', line}; }
          if(this.peek().v === '='){ const n = this.ident(); this.p++; const ty = this.parseType(); this.expect(';'); this.sh.types.add(n); return {s:'alias', name:n, type:ty, line}; }
          while(!this.isOp(';')) this.p++; this.p++; return {s:'empty', line}; }
        case 'typedef': { this.p++; const base = this.parseBase(); const d = this.parseDeclarator(base, true); this.expect(';'); this.sh.types.add(d.name); return {s:'alias', name:d.name, type:d.type, line}; }
        case 'class': case 'struct': case 'enum': case 'union':
          if(this.peek().t === 'id' && (this.peek(2).v === '{' || this.peek(2).v === ':' || (t.v === 'enum' && this.peek(2).t === 'id'))){ const d = this.parseTop(null); return {s:'localdef', d, line}; }
      }
    }
    if(this.looksLikeDecl()) return this.parseDeclStmt();
    const x = this.parseExpr(); this.expect(';');
    return {s:'expr', x, line};
  }
  parseDeclStmtNoSemi(){
    const line = this.tok.line; const base = this.parseBase(); const d = this.parseDeclarator(base, true); let init = null;
    if(this.accept('=')) init = {kind:'copy', e:this.parseInit()}; else if(this.isOp('{')){ const b = this.parseBraced(); init = {kind:'brace', items:b.items}; }
    else if(this.isOp('(')){ this.p++; init = {kind:'ctor', args:this.parseArgs()}; }
    return {s:'decl', decls:[{type:d.type, name:d.name, init, line}], line};
  }
  parseFor(){
    const line = this.next().line; this.expect('(');
    if(this.looksLikeDecl()){
      const save = this.p; const base = this.parseBase();
      if((this.isOp('&') || this.isOp('&&')) && this.peek().v === '[') this.p++;
      if(this.isOp('[')){   // for (auto [a,b] : m)
        this.p++; const names = []; for(;;){ names.push(this.ident()); if(!this.accept(',')) break; } this.expect(']'); this.expect(':');
        const r = this.parseExpr(); this.expect(')'); return {s:'rfor', type:base, bind:names, range:r, body:this.parseStmt(), line};
      }
      const d = this.parseDeclarator(base, true);
      if(this.accept(':')){ const r = this.parseInit(); this.expect(')'); return {s:'rfor', type:d.type, name:d.name, range:r, body:this.parseStmt(), line}; }
      this.p = save;
      const init = this.parseDeclStmt(); return this.finishFor(init, line);
    }
    let init = null; if(!this.isOp(';')){ init = {s:'expr', x:this.parseExpr(), line}; } this.expect(';');
    return this.finishFor(init, line, true);
  }
  finishFor(init, line, semiDone){
    let c = null, step = null;
    if(!this.isOp(';')) c = this.parseExpr(); this.expect(';');
    if(!this.isOp(')')) step = this.parseExpr(); this.expect(')');
    return {s:'for', init, c, step, body:this.parseStmt(), line};
  }
  // ---------------- top level ----------------
  parseUnit(){ this.prescan(); const items = []; while(this.tok.t !== 'eof'){ const d = this.parseTop(null); if(d) items.push(...[].concat(d)); } return items; }
  parseTParams(){
    this.expect('template'); this.expect('<'); const ps = [];
    while(!this.isOp('>')){
      if(this.is('typename') || this.is('class')){ this.p++; let pack = false; if(this.accept('...')) pack = true; const n = this.tok.t === 'id' ? this.ident() : '_'; let def = null; if(this.accept('=')) def = this.parseType(); ps.push({name:n, type:true, def, pack}); }
      else { const ty = this.parseBase(); const n = this.ident(); let def = null; if(this.accept('=')) def = this.parseTernary(true); ps.push({name:n, type:false, ty, def}); }
      if(!this.accept(',')) break;
    }
    this.expect('>'); return ps;
  }
  parseTop(tp){
    const t = this.tok, line = t.line;
    if(this.accept(';')) return null;
    if(t.t === 'id'){
      if(t.v === 'template'){ const ps = this.parseTParams(); ps.forEach(p => this.sh.types.add(p.name)); const d = this.parseTop(ps);
        for(const x of [].concat(d)) if(x && x.name) this.sh.tmpl.add(x.name); return d; }
      if(t.v === 'using'){ this.p++;
        if(this.is('namespace')){ while(!this.isOp(';')) this.p++; this.p++; return null; }
        if(this.peek().v === '='){ const n = this.ident(); this.p++; const ty = this.parseType(); this.expect(';'); this.sh.types.add(n); return {k:'alias', name:n, type:ty, tp, line}; }
        while(!this.isOp(';')) this.p++; this.p++; return null; }
      if(t.v === 'typedef'){ this.p++; const base = this.parseBase(); const d = this.parseDeclarator(base, true); this.expect(';'); this.sh.types.add(d.name); return {k:'alias', name:d.name, type:d.type, line}; }
      if(t.v === 'namespace'){ this.p++; const n = this.tok.t === 'id' ? this.ident() : null; if(n) this.sh.ns.add(n); this.expect('{'); const items = [];
        while(!this.isOp('}')){ if(this.tok.t === 'eof') this.err("expected '}'"); const d = this.parseTop(null); if(d) items.push(...[].concat(d)); } this.p++; return items; }
      if(t.v === 'extern' && this.peek().t === 'str'){ this.p += 2; if(this.isOp('{')){ this.p++; const items = []; while(!this.isOp('}')){ const d = this.parseTop(null); if(d) items.push(...[].concat(d)); } this.p++; return items; } return this.parseTop(tp); }
      if(t.v === 'static_assert'){ while(!this.isOp(';')) this.p++; this.p++; return null; }
      if(t.v === 'enum') return this.parseEnum(tp);
      if((t.v === 'class' || t.v === 'struct' || t.v === 'union') && this.peek().t === 'id' && (this.peek(2).v === '{' || this.peek(2).v === ':' || this.peek(2).v === 'final' || this.peek(2).v === ';')) return this.parseClass(tp);
    }
    return this.parseFuncOrVar(tp, null);
  }
  parseEnum(tp){
    const line = this.next().line; let scoped = false; if(this.is('class') || this.is('struct')){ this.p++; scoped = true; }
    const name = this.tok.t === 'id' ? this.ident() : '$anon'; if(name !== '$anon') this.sh.types.add(name);
    if(this.accept(':')) this.parseType();
    const items = [];
    if(this.accept('{')){ while(!this.isOp('}')){ const n = this.ident(); let v = null; if(this.accept('=')) v = this.parseTernary(); items.push({name:n, v}); if(!this.accept(',')) break; } this.expect('}'); }
    let vars = null; if(this.tok.t === 'id'){ vars = this.ident(); }
    this.expect(';'); return {k:'enum', name, scoped, items, line, vars};
  }
  parseClass(tp){
    const line = this.tok.line; const kw = this.next().v; const name = this.ident(); this.sh.types.add(name);
    if(this.is('final')) this.p++;
    if(this.accept(';')) return {k:'fwd', name};
    const bases = [];
    if(this.accept(':')){ for(;;){ let acc = kw === 'class' ? 'private' : 'public', virt = false;
        while(['public','private','protected','virtual'].includes(this.tok.v)){ if(this.tok.v === 'virtual') virt = true; else acc = this.tok.v; this.p++; }
        bases.push({type:this.parseBase(), acc, virt}); if(!this.accept(',')) break; } }
    this.expect('{');
    const cls = {k:'class', name, kw, bases, members:[], tp, line};
    let acc = kw === 'class' ? 'private' : 'public';
    while(!this.isOp('}')){
      if(this.tok.t === 'eof') this.err("expected '}' at end of input");
      if((this.is('public') || this.is('private') || this.is('protected')) && this.peek().v === ':'){ acc = this.next().v; this.p++; continue; }
      if(this.accept(';')) continue;
      if(this.is('friend')){
        this.p++;
        if(this.is('class') || this.is('struct') || this.is('template')){ while(!this.isOp(';')) this.p++; this.p++; continue; }
        const f = this.parseFuncOrVar(null, null);
        for(const x of [].concat(f || [])) if(x.k === 'func' && x.body){ (cls.friends = cls.friends || []).push(x); }
        continue;
      }
      if(this.is('using')){ while(!this.isOp(';')) this.p++; this.p++; continue; }
      if(this.is('template')){ const ps = this.parseTParams(); ps.forEach(p => this.sh.types.add(p.name)); const m = this.parseFuncOrVar(ps, cls); if(m) cls.members.push(...[].concat(m).map(x => Object.assign(x, {acc}))); continue; }
      if(this.is('typedef') || (this.is('using') )){ const d = this.parseTop(null); continue; }
      if((this.is('class') || this.is('struct') || this.is('enum') || this.is('union')) && (this.peek().t === 'id') && (this.peek(2).v === '{' || this.peek(2).v === ':' || this.peek(2).v === ';' || this.is('enum'))){
        const d = this.parseTop(null); if(d) (cls.nested = cls.nested || []).push(...[].concat(d)); continue; }
      const m = this.parseFuncOrVar(null, cls);
      if(m) cls.members.push(...[].concat(m).map(x => Object.assign(x, {acc})));
    }
    this.expect('}');
    let vars = []; while(this.tok.t === 'id'){ vars.push(this.ident()); if(!this.accept(',')) break; }
    this.expect(';'); if(vars.length) cls.vars = vars;
    return cls.friends ? [cls, ...cls.friends] : cls;
  }
  parseOpName(){
    this.expect('operator'); const t = this.tok;
    if(t.t === 'op'){
      if(t.v === '(' && this.peek().v === ')'){ this.p += 2; return 'operator()'; }
      if(t.v === '[' && this.peek().v === ']'){ this.p += 2; return 'operator[]'; }
      this.p++; return 'operator' + t.v;
    }
    if(t.t === 'id' && (t.v === 'new' || t.v === 'delete')){ this.p++; return 'operator' + t.v; }
    const ty = this.parseType(); return {conv: ty};
  }
  // function or variable declaration (top level or class member)
  parseFuncOrVar(tp, cls){
    const line = this.tok.line; const flags = {};
    for(let i = this.p; this.toks[i].t === 'id' && QUALS.has(this.toks[i].v); i++) flags[this.toks[i].v] = true;
    // constructors / destructors / conversion operators (no return type)
    let isCtor = false, isDtor = false, name = null, qual = null, ret = null;
    {
      const save = this.p;
      while(this.tok.t === 'id' && QUALS.has(this.tok.v)) this.p++;
      if(this.isOp('~')){ this.p++; name = '~' + this.ident(); isDtor = true; }
      else if(this.is('operator')){ const o = this.parseOpName(); if(typeof o === 'object'){ name = 'operator conv'; ret = o.conv; } else name = o; this.p = save; }
      else if(this.tok.t === 'id' && this.peek().v === '(' && ((cls && this.tok.v === cls.name) || (!cls && false))){ name = this.ident(); isCtor = true; }
      else if(this.tok.t === 'id' && this.peek().v === '::' && this.peek(2).t === 'id' && (this.peek(2).v === this.tok.v) && this.peek(3).v === '('){ qual = this.ident(); this.p++; name = this.ident(); isCtor = true; }
      else if(this.tok.t === 'id' && this.peek().v === '::' && this.peek(2).v === '~'){ qual = this.ident(); this.p += 2; name = '~' + this.ident(); isDtor = true; }
      else this.p = save;
    }
    if(!name){
      const base = this.parseBase();
      // operator declared after return type, qualified names
      let ty = this.ptrOps(base);
      if(this.is('operator')){ const o = this.parseOpName(); name = typeof o === 'string' ? o : 'operator conv'; ret = ty; }
      else {
        if(this.tok.t !== 'id') this.err(`expected unqualified-id before '${this.tok.raw || 'end of file'}'`);
        name = this.ident();
        while(this.isOp('::')){ this.p++; qual = qual ? qual + '::' + name : name; if(this.is('operator')){ const o = this.parseOpName(); name = typeof o === 'string' ? o : 'operator conv'; } else if(this.isOp('~')){ this.p++; name = '~' + this.ident(); isDtor = true; } else name = this.ident(); }
        if(this.sh.ns.has(qual)) qual = null;
        ret = ty;
        if(!this.isOp('(')){   // variable(s)
          const out = []; let first = true;
          for(;;){
            let type = first ? this.arrDims(ty) : null; let nm = name;
            if(!first){ const d = this.parseDeclarator(base, true); type = d.type; nm = d.name; }
            first = false;
            let init = null;
            if(this.accept('=')) init = {kind:'copy', e:this.parseInit()};
            else if(this.isOp('{')){ const b = this.parseBraced(); init = {kind:'brace', items:b.items}; }
            else if(this.isOp('(') ){ this.p++; init = {kind:'ctor', args:this.parseArgs()}; }
            out.push({k:'var', name:nm, qual, type, init, stat:!!flags.static, constexpr: !!flags.constexpr, isConst: base.c, line});
            if(!this.accept(',')) break;
          }
          this.expect(';'); return out;
        }
      }
    }
    // function
    this.expect('('); const params = this.parseParams(); this.expect(')');
    const f = {k:'func', name, qual, ret, params, tp, isCtor, isDtor, virt:!!flags.virtual, stat:!!flags.static, explicit:!!flags.explicit, line, cls: cls ? cls.name : null};
    for(;;){
      if(this.is('const')){ this.p++; f.isConst = true; }
      else if(this.is('noexcept') || this.is('override') || this.is('final') || this.is('volatile')){ if(this.tok.v === 'override') f.override = true; this.p++; if(this.isOp('(') && this.toks[this.p-1].v === 'noexcept'){ this.p++; this.parseExpr(); this.expect(')'); } }
      else if(this.isOp('&') || this.isOp('&&')) this.p++;
      else if(this.isOp('->')){ this.p++; f.ret = this.parseType(); }
      else break;
    }
    if(this.accept('=')){
      if(this.tok.t === 'num'){ this.p++; f.pure = true; } else if(this.is('default')){ this.p++; f.dflt = true; } else if(this.is('delete')){ this.p++; f.deleted = true; }
      this.expect(';'); return f;
    }
    if(isCtor && this.isOp(':')){
      this.p++; f.inits = [];
      for(;;){ let n = this.ident(); while(this.isOp('::')){ this.p++; n = this.ident(); }
        if(this.isOp('<') && this.sh.tmpl.has(n)){ this.p++; this.parseTArgs(); }
        let args; if(this.accept('(')) args = this.parseArgs(); else { const b = this.parseBraced(); args = b.items; }
        f.inits.push({name:n, args}); if(!this.accept(',')) break; }
    }
    if(this.isOp('{')) f.body = this.parseBlock(); else this.expect(';');
    return f;
  }
}
