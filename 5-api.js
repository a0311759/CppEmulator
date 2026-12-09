function buildChunks(raw, marks){
  const dec = b => new TextDecoder().decode(Uint8Array.from(b, ch => ch.charCodeAt(0)));
  const out = []; let pos = 0, mi = 0;
  const push = (stream, bin) => { if(bin) out.push({stream, text: dec(bin)}); };
  marks = marks.slice().sort((a, b) => a.pos - b.pos);
  for(const c of raw){
    let t = c.t;
    while(mi < marks.length && marks[mi].pos <= pos + t.length){
      const cut = marks[mi].pos - pos; push(c.s, t.slice(0, cut)); out.push({stream: 3, text: marks[mi].text}); t = t.slice(cut); pos += cut; mi++;
    }
    push(c.s, t); pos += t.length;
  }
  while(mi < marks.length) out.push({stream: 3, text: marks[mi++].text});
  return out;
}
function run(comp, o){
  o = o || {};
  const rt = createRuntime(o); const names = Object.keys(rt.lib);
  let code = 0, error = null, needInput = false; const t0 = Date.now();
  try {
    const fn = new Function('$rt', `const {${names.join(',')}} = $rt;\n` + comp.js);
    code = Number(fn(rt.lib)) | 0;
  } catch(e){
    if(e instanceof NeedInput) needInput = true;
    else if(e instanceof ExitSignal) code = e.code;
    else if(e instanceof ExObj){ error = rt.describeEx(e) + '\nAborted (core dumped)'; code = 134; }
    else if(e && e.fault){ error = e.message; code = e.code; }
    else if(e instanceof RangeError) { error = /call stack/i.test(e.message) ? 'Segmentation fault (stack overflow)' : 'Segmentation fault (invalid memory access)'; code = 139; }
    else if(e instanceof TypeError && /null|undefined/.test(e.message)) { error = 'Segmentation fault (null pointer dereference)'; code = 139; }
    else { error = 'Internal error: ' + (e && e.message); code = 1; }
  }
  rt.flush();
  const streamed = !!o.onOutput && rt.dropped();
  return {code, error, needInput, streamed, outLen: rt.outLen(), ms: Date.now() - t0, chunks: streamed ? [] : buildChunks(rt.output(), o.marks || [])};
}
