// UI logic for the C++ compiler page. Needs cc.js (the compiler) loaded first.
const $ = id => document.getElementById(id), code = $('code'), out = $('out'), hlc = $('hlc');
const EX = {
"Hello World": "#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << \"Hello, World!\" << endl;\n    return 0;\n}\n",
"Read input (cin)": "#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string name;\n    int age;\n    cout << \"Your name: \";\n    getline(cin, name);\n    cout << \"Your age: \";\n    cin >> age;\n    cout << \"Hello, \" << name << \"! Next year you will be \" << age + 1 << \".\" << endl;\n    return 0;\n}\n",
"Classes & inheritance": "#include <iostream>\n#include <string>\nusing namespace std;\nclass Animal {\nprotected:\n    string name; int age;\npublic:\n    Animal(string n, int a) : name(n), age(a) { cout << \"Animal ctor \" << name << endl; }\n    virtual ~Animal() { cout << \"Animal dtor \" << name << endl; }\n    virtual void speak() const { cout << name << \" makes a sound\" << endl; }\n    string getName() const { return name; }\n    int getAge() const { return age; }\n    void birthday() { age++; }\n};\nclass Dog : public Animal {\n    string breed;\npublic:\n    Dog(string n, int a, string b) : Animal(n, a), breed(b) { cout << \"Dog ctor\" << endl; }\n    ~Dog() { cout << \"Dog dtor \" << name << endl; }\n    void speak() const override { cout << name << \" (\" << breed << \") says Woof!\" << endl; }\n    void fetch() { cout << name << \" fetches\" << endl; }\n};\nclass Cat : public Animal {\npublic:\n    Cat(string n, int a) : Animal(n, a) {}\n    void speak() const override { cout << name << \" says Meow\" << endl; }\n};\nint main() {\n    Animal a(\"Generic\", 3);\n    a.speak();\n    Dog d(\"Rex\", 5, \"Lab\");\n    d.speak(); d.fetch(); d.birthday();\n    cout << d.getName() << \" is \" << d.getAge() << endl;\n    Animal* p = new Cat(\"Tom\", 2);\n    p->speak();\n    delete p;\n    Animal* q = &d;\n    q->speak();\n    {\n        Dog tmp(\"Scoped\", 1, \"Pug\");\n        tmp.speak();\n    }\n    cout << \"end\" << endl;\n    return 0;\n}\n",
"Operators, templates, STL": "#include <iostream>\n#include <vector>\n#include <string>\n#include <map>\n#include <algorithm>\nusing namespace std;\nclass Vec2 {\npublic:\n    double x, y;\n    Vec2(double x = 0, double y = 0) : x(x), y(y) {}\n    Vec2 operator+(const Vec2& o) const { return Vec2(x + o.x, y + o.y); }\n    Vec2 operator*(double k) const { return Vec2(x * k, y * k); }\n    bool operator==(const Vec2& o) const { return x == o.x && y == o.y; }\n    Vec2& operator+=(const Vec2& o) { x += o.x; y += o.y; return *this; }\n    friend ostream& operator<<(ostream& os, const Vec2& v) { os << \"(\" << v.x << \", \" << v.y << \")\"; return os; }\n};\nstruct Student { string name; int score; };\ntemplate <typename T>\nT maxOf(T a, T b) { return a > b ? a : b; }\ntemplate <typename T>\nclass Stack {\n    vector<T> items;\npublic:\n    void push(const T& v) { items.push_back(v); }\n    T pop() { T v = items.back(); items.pop_back(); return v; }\n    bool empty() const { return items.empty(); }\n    size_t size() const { return items.size(); }\n};\nint main() {\n    Vec2 a(1, 2), b(3, 4);\n    Vec2 c = a + b * 2;\n    c += a;\n    cout << c << \" \" << (a == b) << endl;\n    cout << maxOf(3, 7) << \" \" << maxOf(2.5, 1.5) << \" \" << maxOf(string(\"a\"), string(\"b\")) << endl;\n    Stack<int> s; for (int i = 1; i <= 3; i++) s.push(i * i);\n    while (!s.empty()) cout << s.pop() << \" \";\n    cout << endl;\n    vector<Student> v = {{\"Ann\", 90}, {\"Bob\", 72}, {\"Cy\", 85}};\n    sort(v.begin(), v.end(), [](const Student& x, const Student& y) { return x.score > y.score; });\n    for (auto& st : v) cout << st.name << \":\" << st.score << \" \";\n    cout << endl;\n    map<string, int> m; m[\"x\"] = 1; m[\"y\"] += 5; m[\"x\"]++;\n    for (auto& kv : m) cout << kv.first << \"=\" << kv.second << \" \";\n    cout << endl;\n    vector<int> nums = {5, 3, 8, 1};\n    sort(nums.begin(), nums.end());\n    int sum = 0; for (int n : nums) sum += n;\n    cout << sum << \" \" << nums.size() << \" \" << 7 / 2 << \" \" << 7 / 2.0 << endl;\n    try { throw runtime_error(\"boom\"); } catch (const exception& e) { cout << \"caught \" << e.what() << endl; }\n    return 0;\n}\n",
"Polymorphism & smart pointers": "#include <iostream>\n#include <vector>\n#include <memory>\n#include <cmath>\n#include <iomanip>\nusing namespace std;\nclass Shape {\npublic:\n    static int count;\n    Shape() { count++; }\n    virtual ~Shape() { count--; }\n    virtual double area() const = 0;\n    virtual string name() const { return \"shape\"; }\n    void describe() const { cout << name() << \" area=\" << fixed << setprecision(2) << area() << endl; }\n};\nint Shape::count = 0;\nclass Circle : public Shape {\n    double r;\npublic:\n    Circle(double r) : r(r) {}\n    double area() const override { return M_PI * r * r; }\n    string name() const override { return \"circle\"; }\n};\nclass Rect : public Shape {\nprotected:\n    double w, h;\npublic:\n    Rect(double w, double h) : w(w), h(h) {}\n    double area() const override { return w * h; }\n    string name() const override { return \"rect\"; }\n};\nclass Square : public Rect {\npublic:\n    Square(double s) : Rect(s, s) {}\n    string name() const override { return \"square\"; }\n};\nclass Counter {\n    int* data; int n;\npublic:\n    Counter(int n) : n(n) { data = new int[n]; for (int i = 0; i < n; i++) data[i] = i * 10; cout << \"alloc \" << n << endl; }\n    Counter(const Counter& o) : n(o.n) { data = new int[n]; for (int i = 0; i < n; i++) data[i] = o.data[i]; cout << \"copy\" << endl; }\n    Counter& operator=(const Counter& o) { if (this != &o) { delete[] data; n = o.n; data = new int[n]; for (int i = 0; i < n; i++) data[i] = o.data[i]; } cout << \"assign\" << endl; return *this; }\n    ~Counter() { delete[] data; cout << \"free \" << n << endl; }\n    int& operator[](int i) { return data[i]; }\n    int size() const { return n; }\n};\nint main() {\n    vector<Shape*> shapes;\n    shapes.push_back(new Circle(1.5));\n    shapes.push_back(new Rect(2, 3));\n    shapes.push_back(new Square(4));\n    for (Shape* s : shapes) s->describe();\n    cout << \"count=\" << Shape::count << endl;\n    for (auto s : shapes) delete s;\n    cout << \"count=\" << Shape::count << endl;\n    unique_ptr<Shape> up = make_unique<Circle>(2.0);\n    up->describe();\n    shared_ptr<Shape> sp = make_shared<Square>(2.0);\n    shared_ptr<Shape> sp2 = sp;\n    cout << sp.use_count() << endl;\n    Counter c1(3);\n    Counter c2 = c1;\n    c2[1] = 99;\n    Counter c3(2);\n    c3 = c2;\n    cout << c1[1] << \" \" << c2[1] << \" \" << c3[1] << \" \" << c3.size() << endl;\n    return 0;\n}\n",
"STL containers tour": "#include <iostream>\n#include <vector>\n#include <set>\n#include <map>\n#include <stack>\n#include <queue>\n#include <string>\n#include <algorithm>\n#include <sstream>\n#include <numeric>\n#include <climits>\n#include <cstdio>\nusing namespace std;\nenum Color { RED, GREEN = 5, BLUE };\nenum class Level { LOW, HIGH };\nstruct P { int x, y; bool operator<(const P& o) const { return x < o.x || (x == o.x && y < o.y); } };\nint main() {\n    string s = \"Hello, World\";\n    cout << s.length() << \" \" << s.substr(7, 5) << \" \" << s.find(\"World\") << \" \" << (s.find(\"zzz\") == string::npos) << endl;\n    for (char& c : s) c = toupper(c);\n    cout << s << endl;\n    s += \"!\"; s.push_back('?'); cout << s << \" \" << s[0] << s.back() << endl;\n    set<int> st = {5, 1, 3, 1, 5};\n    for (int x : st) cout << x << \" \"; cout << st.size() << endl;\n    map<string, vector<int>> mv; mv[\"a\"].push_back(1); mv[\"a\"].push_back(2); mv[\"b\"].push_back(3);\n    for (auto& [k, v] : mv) { cout << k << \":\"; for (int x : v) cout << x << \",\"; cout << \" \"; } cout << endl;\n    stack<int> stk; stk.push(1); stk.push(2); cout << stk.top() << stk.size(); stk.pop(); cout << stk.top() << endl;\n    queue<string> q; q.push(\"a\"); q.push(\"b\"); cout << q.front() << q.back() << q.size() << endl;\n    priority_queue<int> pq; pq.push(3); pq.push(9); pq.push(1); cout << pq.top(); pq.pop(); cout << pq.top() << endl;\n    priority_queue<int, vector<int>, greater<int>> mn; mn.push(3); mn.push(1); cout << mn.top() << endl;\n    vector<int> v = {4, 2, 9, 7};\n    cout << accumulate(v.begin(), v.end(), 0) << \" \" << *max_element(v.begin(), v.end()) << \" \" << count(v.begin(), v.end(), 9) << endl;\n    auto it = find(v.begin(), v.end(), 9); cout << (it - v.begin()) << \" \" << *it << endl;\n    v.erase(v.begin()); v.insert(v.begin() + 1, 100); for (auto x : v) cout << x << \" \"; cout << endl;\n    reverse(v.begin(), v.end()); for (auto it2 = v.begin(); it2 != v.end(); ++it2) cout << *it2 << \" \"; cout << endl;\n    stringstream ss; ss << \"x=\" << 42 << \" y=\" << 3.14159; cout << ss.str() << endl;\n    istringstream in(\"10 20 abc\"); int a, b; string w; in >> a >> b >> w; cout << a + b << w << endl;\n    cout << RED << GREEN << BLUE << \" \" << (int)Level::HIGH << endl;\n    set<P> ps = {{2, 1}, {1, 5}, {1, 2}}; for (auto& p : ps) cout << p.x << \",\" << p.y << \" \"; cout << endl;\n    int arr[5] = {5, 4, 3, 2, 1}; sort(arr, arr + 5); for (int x : arr) cout << x; cout << endl;\n    int grid[2][3] = {{1, 2, 3}, {4, 5, 6}}; int t = 0; for (auto& r : grid) for (int x : r) t += x; cout << t << endl;\n    long long big = 1; for (int i = 1; i <= 15; i++) big *= i; cout << big << \" \" << INT_MAX << endl;\n    printf(\"%5.2f|%-4d|%c|%s\\n\", 3.14159, 42, 'z', \"ok\");\n    int x = 10; int& r = x; r += 5; int* p = &x; *p *= 2; cout << x << \" \" << *p << endl;\n    auto add = [&x](int k) { x += k; return x; }; cout << add(1) << \" \" << x << endl;\n    return 0;\n}\n",
"Exceptions, namespaces, multiple inheritance": "#include <iostream>\n#include <string>\n#include <vector>\n#include <stdexcept>\n#include <functional>\nusing namespace std;\nnamespace geo { const double PI2 = 6.28; struct Pt { int x = 0, y = 0; }; int sq(int v) { return v * v; } }\nclass MyErr : public exception {\n    string msg;\npublic:\n    MyErr(const string& m) : msg(m) {}\n    const char* what() const noexcept override { return msg.c_str(); }\n};\nclass Flyer { public: virtual void fly() { cout << \"flap\" << endl; } virtual ~Flyer() {} };\nclass Swimmer { public: void swim() { cout << \"paddle\" << endl; } };\nclass Duck : public Flyer, public Swimmer { public: void fly() override { cout << \"duck flap\" << endl; } };\nclass Account {\n    static int nextId;\n    int id; double bal;\npublic:\n    Account(double b = 0) : id(nextId++), bal(b) {}\n    Account() = delete;\n};\nclass Temp {\n    int v;\npublic:\n    Temp() : Temp(7) { cout << \"default\" << endl; }\n    Temp(int v) : v(v) { cout << \"int \" << v << endl; }\n    ~Temp() { cout << \"~Temp \" << v << endl; }\n    Temp& operator++() { ++v; return *this; }\n    Temp operator++(int) { Temp t(*this); v++; return t; }\n    int get() const { return v; }\n};\nclass Matrix {\n    vector<vector<int>> d;\npublic:\n    Matrix(int r, int c) : d(r, vector<int>(c, 0)) {}\n    int& at(int r, int c) { return d[r][c]; }\n    int rows() const { return d.size(); }\n};\ntemplate <typename K, typename V>\nstruct Pairs { K k; V v; void show() const { cout << k << \"->\" << v << endl; } };\nint fib(int n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }\nvoid process(int n) { if (n < 0) throw MyErr(\"negative: \" + to_string(n)); if (n == 0) throw 42; cout << \"ok \" << n << endl; }\nint main() {\n    int n; string name;\n    cin >> n >> name;\n    cout << \"Hello \" << name << \" x\" << n << endl;\n    string line; getline(cin, line); getline(cin, line);\n    cout << \"[\" << line << \"]\" << endl;\n    geo::Pt p; p.x = geo::sq(4); cout << p.x << p.y << endl;\n    Duck d; d.fly(); d.swim(); Flyer* f = &d; f->fly();\n    for (int v : {1, 0, -3}) {\n        try { process(v); }\n        catch (const MyErr& e) { cout << \"MyErr: \" << e.what() << endl; }\n        catch (int code) { cout << \"code \" << code << endl; }\n    }\n    try { vector<int> v(2); v.at(5) = 1; } catch (const out_of_range& e) { cout << \"oor\" << endl; }\n    try { throw invalid_argument(\"bad\"); } catch (const logic_error& e) { cout << e.what() << endl; }\n    {\n        Temp t1; ++t1; Temp t2 = t1++;\n        cout << t1.get() << t2.get() << endl;\n    }\n    Matrix m(2, 3); m.at(1, 2) = 5; m.at(0, 0) += 2; cout << m.at(1, 2) + m.at(0, 0) << \" \" << m.rows() << endl;\n    Pairs<string, int> pr{\"k\", 3}; pr.show();\n    function<int(int)> twice = [](int x) { return x * 2; }; cout << twice(21) << endl;\n    function<int(int)> fact = [&](int x) -> int { return x <= 1 ? 1 : x * fact(x - 1); }; cout << fact(10) << \" \" << fib(20) << endl;\n    unsigned int u = 5; u -= 6; cout << u << \" \" << (char)('a' + 2) << \" \" << 10 % 3 << \" \" << -7 / 2 << \" \" << (5 > 3 ? \"y\" : \"n\") << endl;\n    double avg = 7 / 2; cout << avg << \" \" << 1.0 / 3 << \" \" << 1e10 << \" \" << 100000.0 << \" \" << 0.00001234 << endl;\n    return 0;\n}\n"
};

// ---------- syntax highlighting ----------
const CTL = new Set('if else for while do switch case default break continue return goto sizeof throw try catch new delete this operator'.split(' '));
const TYPES = new Set('int char short long float double void signed unsigned struct union enum class typedef static const extern volatile inline auto bool string vector map set unordered_map unordered_set stack queue deque list pair array priority_queue unique_ptr shared_ptr function size_t ostream istream stringstream template typename namespace using public private protected virtual override final explicit friend mutable constexpr nullptr_t'.split(' '));
const CONSTS = new Set('NULL nullptr true false EOF cin cout cerr endl npos INT_MAX INT_MIN M_PI'.split(' '));
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(^[ \t]*#[ \t]*\w+)|(<[A-Za-z_][\w.\/]*>)|(\b0[xX][0-9a-fA-F]+[uUlL]*\b|\b\d+\.?\d*(?:[eE][+-]?\d+)?[fFuUlL]*\b|\.\d+\b)|([A-Za-z_]\w*)|([\s\S])/gm;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function highlight(src){
  let html = '';
  TOKEN.lastIndex = 0;
  let m, afterInclude = false;
  while((m = TOKEN.exec(src)) !== null){
    const t = m[0];
    if(m[1]) html += `<span class="k-com">${esc(t)}</span>`;
    else if(m[2]) html += `<span class="k-str">${esc(t)}</span>`;
    else if(m[3]){ html += `<span class="k-pre">${esc(t)}</span>`; afterInclude = /include/.test(t); continue; }
    else if(m[4]) html += afterInclude ? `<span class="k-str">${esc(t)}</span>` : esc(t);
    else if(m[5]) html += `<span class="k-num">${esc(t)}</span>`;
    else if(m[6]){
      let cls = '';
      if(CTL.has(t)) cls = 'k-ctl';
      else if(TYPES.has(t)) cls = 'k-type';
      else if(CONSTS.has(t) || (/^[A-Z][A-Z0-9_]{2,}$/.test(t))) cls = 'k-const';
      else if(/^\s*\(/.test(src.slice(TOKEN.lastIndex, TOKEN.lastIndex + 40))) cls = 'k-fn';
      html += cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t);
    } else html += esc(t);
    if(!/^\s*$/.test(t)) afterInclude = false;
  }
  return html + '\n ';
}
const SAVE_KEY = 'cpp-code';   // sessionStorage: survives page reloads in this tab, cleared when the tab is closed
function paint(){ hlc.innerHTML = highlight(code.value); syncScroll(); try { sessionStorage.setItem(SAVE_KEY, code.value); } catch(e){} }
function syncScroll(){ hlc.style.transform = `translate(${-code.scrollLeft}px, ${-code.scrollTop}px)`; }
code.addEventListener('input', paint);
code.addEventListener('scroll', syncScroll);
code.addEventListener('keydown', e => {
  if(e.key === 'Tab'){ e.preventDefault(); code.setRangeText('    ', code.selectionStart, code.selectionEnd, 'end'); paint(); }
  else if(e.key === 'Enter' && (e.ctrlKey || e.metaKey)){ e.preventDefault(); run(); }
  else if(e.key === 'Enter' && !e.shiftKey && !e.altKey){
    const s = code.selectionStart, v = code.value, ls = v.lastIndexOf('\n', s - 1) + 1;
    let ind = /^[ \t]*/.exec(v.slice(ls, s))[0];
    if(/\{\s*$/.test(v.slice(ls, s))) ind += '    ';
    e.preventDefault(); code.setRangeText('\n' + ind, s, code.selectionEnd, 'end'); paint();
  }
});
for(const k in EX){ const o = document.createElement('option'); o.textContent = k; $('ex').appendChild(o); }
$('ex').onchange = () => { code.value = EX[$('ex').value]; code.scrollTop = 0; paint(); };
let saved = null; try { saved = sessionStorage.getItem(SAVE_KEY); } catch(e){}
code.value = saved !== null ? saved : EX["Hello World"]; paint();

// ---------- run / interactive console ----------
let sess = null, worker = null, runId = 0, workerBroken = false, pending = null, live = null;
const FALLBACK_TIMEOUT = 20000;   // only used when Web Workers are unavailable (e.g. opened from file://)
function span(cls, text){ const s = document.createElement('span'); if(cls) s.className = cls; s.textContent = text; return s; }

// --- live (streamed) output while a program is still running ---
function showLive(){
  if(!live || live.shown) return;
  live.shown = true; out.textContent = '';
  $('stop').style.display = ''; $('hint').textContent = 'Running... press Stop to cancel.';
  const buf = live.buf; live.buf = []; appendLive(buf);
}
function pushLive(chunks){ if(!live) return; if(live.shown) appendLive(chunks); else live.buf.push(...chunks); }
function appendLive(chunks){
  const near = out.scrollHeight - out.scrollTop - out.clientHeight < 40;
  for(const c of chunks){
    const dec = live.decs[c.s] || (live.decs[c.s] = new TextDecoder('utf-8'));
    const text = dec.decode(Uint8Array.from(c.t, ch => ch.charCodeAt(0)), {stream: true});
    if(!text) continue;
    if(!live.cur || live.cur.s !== c.s){
      const sp = document.createElement('span');
      if(c.s === 2) sp.className = 'e'; out.appendChild(sp); live.cur = {s: c.s, sp};
    }
    live.cur.sp.appendChild(document.createTextNode(text));   // many small nodes: appending to one huge node copies it every time
  }
  if(near) out.scrollTop = out.scrollHeight;
}
function endLive(){ if(live){ clearTimeout(live.timer); live = null; } $('stop').style.display = 'none'; }

function showPrompt(r){
    const inp = document.createElement('input');
    inp.setAttribute('aria-label', 'Program input'); inp.autocomplete = 'off'; inp.spellcheck = false;
    inp.oninput = () => { inp.style.width = Math.max(6, inp.value.length + 1) + 'ch'; };
    inp.onkeydown = e => {
      if(e.key === 'Enter'){ e.preventDefault(); submit(); }
      else if(e.ctrlKey && e.key.toLowerCase() === 'd'){ e.preventDefault(); sendEOF(); }
    };
    pending = {inp, outLen: r.outLen};
    out.appendChild(inp); inp.focus();
    $('send').style.display = ''; $('eof').style.display = '';
    $('hint').textContent = 'Waiting for input. Type it, then press Enter or Send.';
}

// --- final render (adds the echoed input lines) ---
function render(r){
  endLive();
  out.textContent = '';
  const names = {1: '', 2: 'e', 3: 'in'};
  for(const c of r.chunks) out.appendChild(span(names[c.stream], c.text));
  $('eof').style.display = 'none'; $('send').style.display = 'none'; $('hint').textContent = ''; pending = null;
  if(r.needInput) showPrompt(r);
  else {
    if(r.error) out.appendChild(span('e', '\n' + r.error + '\n'));
    out.appendChild(span('m', `\n[Program exited with code ${r.code} after ${r.ms} ms]`));
  }
  out.scrollTop = out.scrollHeight;
}

function finishStreamed(r){
  endLive(); $('hint').textContent = '';
  if(r.needInput){ showPrompt(r); return; }
  if(r.error) out.appendChild(span('e', '\n' + r.error + '\n'));
  out.appendChild(span('m', `\n[Program exited with code ${r.code} after ${r.ms} ms]`));
  out.scrollTop = out.scrollHeight;
}
// --- running: worker first, main thread as fallback ---
function makeWorker(){
  if(workerBroken) return null;
  try { return new Worker('worker.js'); } catch(e){ workerBroken = true; return null; }
}
(function probe(){
  const w = makeWorker(); if(!w) return;
  const t = setTimeout(() => { workerBroken = true; w.terminate(); }, 2500);
  w.onmessage = e => { if(e.data && e.data.t === 'pong'){ clearTimeout(t); w.terminate(); } };
  w.onerror = ev => { clearTimeout(t); workerBroken = true; if(ev.preventDefault) ev.preventDefault(); };
  w.postMessage({ping: 1});
})();
const runOpts = () => ({stdin: sess.input, eof: sess.eof, marks: sess.marks, startTime: sess.t0});
function stepMain(){
  endLive(); $('hint').textContent = 'Running...';
  const id = runId;
  setTimeout(() => {
    if(id !== runId || !sess) return;
    const o = runOpts(); o.timeoutMs = sess.ticks ? FALLBACK_TIMEOUT : 0;
    render(CC.run(sess.comp, o));
  }, 20);
}
function fallBackToMain(){
  endLive(); sess.useWorker = false;
  if(!sess.ticks){ sess.comp = CC.compile(sess.src, {ticks: true}); sess.ticks = true; }
  stepMain();
}
function step(){
  const id = ++runId;
  if(worker){ worker.terminate(); worker = null; }
  endLive();
  if(sess.deep || !sess.useWorker){ stepMain(); return; }
  const w = makeWorker();
  if(!w){ fallBackToMain(); return; }
  worker = w;
  live = {buf: [], shown: false, decs: {}, cur: null, timer: setTimeout(showLive, 150)};
  w.onmessage = e => {
    if(id !== runId) return;
    const m = e.data;
    if(m.t === 'out') pushLive(m.chunks);
    else if(m.t === 'done'){
      w.terminate(); worker = null;
      if(m.r.error && /stack overflow/i.test(m.r.error) && !sess.deep){
        sess.deep = true; stepMain(); return;   // the page's own thread has a deeper JS stack than a worker
      }
      if(m.r.streamed){ showLive(); finishStreamed(m.r); return; }
      render(m.r);
    }
  };
  w.onerror = ev => { if(id !== runId) return; if(ev.preventDefault) ev.preventDefault(); w.terminate(); worker = null; workerBroken = true; fallBackToMain(); };
  w.postMessage({comp: sess.comp, opts: runOpts()});
}

// --- input handling ---
function commit(){
  if(!pending) return false;
  const v = pending.inp.value;
  sess.marks.push({pos: pending.outLen, text: v + '\n'}); sess.input += v + '\n';
  return true;
}
function submit(){ if(commit()) step(); }
function sendEOF(){
  if(!pending) return;
  if(pending.inp.value !== '') commit();   // keep text typed but not yet sent
  sess.eof = true; step();
}
$('send').onclick = submit;
$('eof').onclick = sendEOF;
$('stop').onclick = () => {
  runId++; if(worker){ worker.terminate(); worker = null; }
  if(live && !live.shown) showLive();
  endLive(); sess = null; pending = null;
  out.appendChild(span('m', '\n[Stopped]')); $('hint').textContent = '';
};
out.addEventListener('click', () => { const i = out.querySelector('input'); if(i && !getSelection().toString()) i.focus(); });

function run(){
  endLive(); runId++; if(worker){ worker.terminate(); worker = null; }
  out.textContent = ''; $('hint').textContent = 'Compiling...'; $('send').style.display = $('eof').style.display = 'none';
  setTimeout(() => {
    const useWorker = !workerBroken;
    let comp;
    try { comp = CC.compile(code.value, {ticks: !useWorker}); }
    catch(e){
      $('hint').textContent = '';
      out.appendChild(span('e', e.line !== undefined ? `main.cpp:${e.line}: error: ${e.message}\n` : 'Compiler error: ' + e.message + '\n'));
      return;
    }
    sess = {comp, src: code.value, ticks: !useWorker, useWorker, input: '', eof: false, marks: [], t0: Date.now(), deep: false};
    step();
  }, 15);
}
$('run').onclick = run;

// ---------- download / open ----------
function download(name, text){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type: 'text/plain'})); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
$('dl-c').onclick = () => download('main.cpp', code.value);
$('dl-out').onclick = () => download('output.txt', [...out.childNodes].filter(n => n.nodeName !== 'INPUT').map(n => n.textContent).join(''));
$('open').onchange = e => {
  const f = e.target.files[0]; if(!f) return;
  const rd = new FileReader(); rd.onload = () => { code.value = String(rd.result); code.scrollTop = 0; paint(); }; rd.readAsText(f); e.target.value = '';
};
