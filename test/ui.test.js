// ทดสอบหน้าจอด้วย jsdom (ต้องติดตั้ง jsdom ไว้ที่อื่น): NODE_PATH=/path/to/node_modules node test/ui.test.js
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const check = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function makeDom() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script src=[^>]+><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window;
  w.matchMedia = () => ({ matches: true });
  const errors = [];
  w.addEventListener('error', e => errors.push(e.message));
  for (const f of ['js/data.js', 'js/engine.js', 'js/ui.js']) w.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  return { w, d: w.document, errors };
}

function play(months, teams, style) {
  const { w, d, errors } = makeDom();
  const $ = id => d.getElementById(id);
  check(!$('setup').hidden, 'setup screen shows first');
  $('optTeams').value = String(teams); $('optTeams').onchange();
  check(d.querySelectorAll('#teamNames input').length === teams, 'name inputs match team count');
  $('tn0').value = 'ทีม <b>ทดสอบ</b>';
  $('optMonths').value = String(months);
  $('btnStart').click();
  check(!$('game').hidden, 'game screen after start');
  check(d.querySelectorAll('.sq').length === 16, '16 squares drawn');
  check(![...d.querySelectorAll('#game b')].some(x => x.textContent === 'ทดสอบ') && d.querySelector('#teams h3').textContent.includes('<b>'), 'team name is escaped');
  let guard = 0, clicks = 0, seen = new Set();
  const modalOpen = () => !$('modal').hidden;
  while ($('results').hidden && guard++ < 20000) {
    if (modalOpen()) {
      const q = s => d.querySelector('#modalBox ' + s);
      let b;
      if ((b = q('#mOk'))) { seen.add('message'); b.click(); }
      else if (q('.buyBtn')) { seen.add('buy'); const en = [...d.querySelectorAll('.buyBtn')].find(x => !x.disabled); (en || q('#mSkip')).click(); }
      else if (q('.auTeam')) {
        seen.add('auction');
        const en = [...d.querySelectorAll('.auTeam')].find(x => !x.disabled);
        if (en && style !== 'skip') { en.click(); q('#pPlus') && q('#pPlus').click(); const t2 = [...d.querySelectorAll('.auTeam')].find(x => !x.disabled); if (t2) { t2.click(); q('#aOk').click(); } else q('#aNone').click(); }
        else q('#aNone').click();
      }
      else if (q('#ckOk')) {
        seen.add('checklist');
        const lot = q('.slip b').textContent; q('#ckLot').value = lot;
        const items = [...d.querySelectorAll('.ckItem')];
        // ทีมทดสอบเดาข้อที่ 3 เสมอเมื่อเล่นแบบ guess
        if (style === 'guess') { items[2].click(); check(!q('#ckBad').disabled, 'select enables return'); q('#ckBad').click(); } else q('#ckOk').click();
      }
      else if ((b = q('#auOk'))) { seen.add('audit'); q('#auLot').value = d.querySelector('.slip b').textContent; b.click(); }
      else if (q('.qBtn')) { seen.add('question'); q('.qBtn').click(); }
      else if (q('.rc') || q('#rcOk')) {
        seen.add('recall');
        const uids = [...new Set([...d.querySelectorAll('.rc')].map(x => x.dataset.uid))];
        for (const u of uids) { const btn = d.querySelector(`#modalBox .rc[data-uid="${u}"][data-v="stop"]`); btn.click(); }
        check(!q('#rcOk').disabled, 'recall confirm enabled after choices');
        q('#rcOk').click();
      }
      else if (q('.pickDev')) { seen.add('pick'); q('.pickDev').click(); if (modalOpen() && q('#rErr') && q('#rErr').textContent) q('#mSkip').click(); }
      else if (q('#oPay')) { seen.add('outage'); (q('#oPay').disabled ? q('#oNo') : q('#oPay')).click(); }
      else if (q('#dClose')) { seen.add('devmenu'); (q('#dPM:not([disabled])') || q('#dClose')).click(); }
      else { check(false, 'unknown modal: ' + $('modalBox').textContent.slice(0, 80)); break; }
      clicks++;
      continue;
    }
    // ก่อนจบตา ลองกดเครื่องของทีมที่ถึงรอบ PM
    const cur = d.querySelector('.team.now');
    const due = cur && cur.querySelector('.dev .dot.due, .dev .dot.overdue');
    if (due && $('btnEnd') && Math.random() < 0.7) { due.closest('.dev').click(); continue; }
    if ($('btnRoll')) $('btnRoll').click();
    else if ($('btnEnd')) $('btnEnd').click();
    else { check(false, 'no roll/end button and no modal'); break; }
    clicks++;
  }
  check(!$('results').hidden, `results shown (${months} months, ${teams} teams, ${style})`);
  check(/ชนะด้วย/.test($('results').textContent), 'winner headline');
  check($('csvBox').value.split('\n').length === teams + 1, 'csv has header + one row per team');
  check(errors.length === 0, 'no script errors: ' + errors.join('; '));
  // หน้ากติกาและหน้าอาจารย์
  $('navRules').click(); check(/ลำดับในแต่ละเดือน/.test($('rules').textContent), 'rules page');
  $('navTeacher').click(); check(/Z-1774-2012/.test($('teacher').textContent), 'teacher page lists real recall numbers');
  $('sheetUrl').value = 'https://evil.example/x'; $('saveUrl').click(); check(/ต้องขึ้นต้น/.test($('urlMsg').textContent), 'bad sheet url refused');
  $('navGame').click(); check(!$('results').hidden, 'back to results');
  return seen;
}

const all = new Set();
for (const [m, t, s] of [[12, 4, 'careful'], [6, 3, 'guess'], [12, 3, 'skip'], [6, 4, 'careful'], [12, 4, 'guess']]) {
  for (let i = 0; i < 4; i++) play(m, t, s).forEach(x => all.add(x));
}
['message', 'buy', 'auction', 'checklist', 'question', 'recall', 'pick', 'outage', 'devmenu'].forEach(k => check(all.has(k), 'UI path used: ' + k));

// เล่นต่อเกมเดิมหลังรีเฟรช
{
  const a = makeDom();
  a.d.getElementById('btnStart').click();
  a.d.getElementById('btnRoll').click();
  const saved = a.w.localStorage.getItem('hbg-save-v1');
  check(!!saved, 'game saved to localStorage');
  const b = makeDom();
  b.w.localStorage.setItem('hbg-save-v1', saved);
  b.d.getElementById('navTeacher').click(); b.d.getElementById('navGame').click();
  check(!b.d.getElementById('btnResume').hidden, 'resume button shows');
  b.d.getElementById('btnResume').click();
  check(!b.d.getElementById('game').hidden, 'resumed game screen');
}
// ชั้นหน้าต่างที่ซ่อนไว้ต้องไม่บังหน้าจอ (CSS ต้องไม่ทับ hidden)
{
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  const dom = new JSDOM('<style>' + css + '</style><div id="m" class="modalBack" hidden></div><div id="o" class="modalBack"></div>');
  const cs = id => dom.window.getComputedStyle(dom.window.document.getElementById(id)).display;
  check(cs('m') === 'none' && cs('o') === 'flex', 'hidden modal layer does not cover the screen');
}
console.log(`ผ่าน ${pass} ไม่ผ่าน ${fail}`);
process.exit(fail ? 1 : 0);
