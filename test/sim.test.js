// ทดสอบเล่นอัตโนมัติหลายเกม: node test/sim.test.js
require('../js/data.js');
const HBG = require('../js/engine.js');
const G = HBG.Game, D = HBG.data;
let fails = 0, pass = 0;
function check(cond, msg) { if (cond) pass++; else { fails++; console.log('FAIL', msg); } }

function botPlay(seed, months, teams, style) {
  const g = G.create({ seed, months, teams });
  let guard = 0, turns = 0;
  const seenPending = {};
  const rnd = () => g.rand();
  while (g.s.phase !== 'gameover' && guard++ < 5000) {
    const p = g.s.pending;
    if (p) {
      seenPending[p.type] = (seenPending[p.type] || 0) + 1;
      const t = g.team();
      switch (p.type) {
        case 'message': g.closeMessage(); break;
        case 'buy': {
          const afford = p.cards.map((c, i) => g.price(t, c) <= t.coins ? i : -1).filter(i => i >= 0);
          g.buyChoose(afford.length && rnd() < 0.8 ? afford[0] : null); break;
        }
        case 'auction': {
          const bidders = g.s.teams.filter(x => x.coins >= p.start);
          if (bidders.length && rnd() < 0.6) check(g.auctionResolve(bidders[0].id, p.start), 'auction ok');
          else g.auctionResolve(null); break;
        }
        case 'checklist': {
          const ans = style === 'careful' ? p.fault : (rnd() < 0.5 ? -1 : Math.floor(rnd() * 5));
          const lot = style === 'careful' ? String(p.lot) : (rnd() < 0.5 ? String(p.lot) : '');
          g.answerChecklist(ans, lot); break;
        }
        case 'audit': g.answerAudit(String(p.lot)); break;
        case 'question': g.answerQuestion(style === 'careful' ? D.EVENTS[p.event].answer : Math.floor(rnd() * 3)); break;
        case 'pmFree': {
          const d = t.devices.find(d => d.status === 'ok' || d.status === 'broken');
          g.pmFree(d ? d.uid : null); break;
        }
        case 'repairFree': {
          const d = t.devices.find(d => d.status === 'broken' && t.coins >= (G.modelOf(d.model).parts ? 1 : 3));
          g.repairFree(d ? d.uid : null); break;
        }
        case 'acceptChoose': {
          const d = t.devices.find(d => d.status === 'pending' || d.lotRecorded === '');
          check(g.acceptChoose(d ? d.uid : null), 'acceptChoose');
          break;
        }
        case 'outage': g.outage(t.coins >= 2 && rnd() < 0.5); break;
        case 'recall': {
          const dec = {};
          const rc = D.RECALLS[p.recall];
          p.items.forEach(it => { dec[it.uid] = style === 'careful' ? (rc.cls === 'III' ? 'use' : 'stop') : (rnd() < 0.5 ? 'stop' : 'use'); });
          g.recallDecide(dec); break;
        }
        default: check(false, 'unknown pending ' + p.type); g.s.pending = null;
      }
      continue;
    }
    if (g.s.phase === 'roll') { g.roll(); turns++; continue; }
    // ใช้ช่าง
    const t = g.team();
    if (style === 'careful') {
      t.devices.filter(d => d.status !== 'pending' && d.pmLeft <= 0).forEach(d => g.doPM(d.uid));
      t.devices.filter(d => d.status === 'broken').forEach(d => g.doRepair(d.uid));
      t.devices.filter(d => d.status === 'pending' && !d.returned).forEach(d => { if (!g.s.pending) g.startAcceptance(d.uid); });
      if (g.s.pending) continue;
    }
    g.endTurn();
  }
  check(g.s.phase === 'gameover', `seed ${seed} game ends (month ${g.s.month})`);
  check(g.s.month === months, `seed ${seed} played ${months} months, got ${g.s.month}`);
  g.s.teams.forEach(t => {
    check(Number.isFinite(t.stars) && Number.isFinite(t.coins), 'finite numbers');
    check(t.coins >= 0, `seed ${seed} ${t.name} coins >= 0 (${t.coins})`);
    t.devices.forEach(d => check(['ok', 'pending', 'broken', 'waitparts'].includes(d.status) && d.offMonths >= 0, 'device status valid'));
  });
  const json = JSON.stringify(g.s);
  const g2 = new G(JSON.parse(json));
  check(g2.results().length === teams, 'state survives JSON round trip');
  return { g, turns, seenPending };
}

const allSeen = {};
const careful = [], random = [];
for (let seed = 1; seed <= 150; seed++) {
  for (const months of [12, 6]) {
    for (const style of ['careful', 'random']) {
      const teams = 3 + (seed % 2);
      const r = botPlay(seed * 7 + months, months, teams, style);
      Object.keys(r.seenPending).forEach(k => allSeen[k] = (allSeen[k] || 0) + r.seenPending[k]);
      if (months === 12) {
        const avg = r.g.s.teams.reduce((a, t) => a + t.stars, 0) / teams;
        (style === 'careful' ? careful : random).push(avg);
        if (seed === 1 && style === 'careful') console.log('ตาต่อเกม 12 เดือน', teams, 'ทีม:', r.turns);
      }
    }
  }
}
['message', 'buy', 'auction', 'checklist', 'audit', 'question', 'pmFree', 'repairFree', 'acceptChoose', 'outage', 'recall']
  .forEach(k => check(allSeen[k] > 0, 'pending type seen: ' + k));
const mean = a => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
console.log('ดาวเฉลี่ยต่อทีม (12 เดือน) เล่นรอบคอบ:', mean(careful), ' เล่นสุ่ม:', mean(random));
check(+mean(careful) > +mean(random), 'careful play earns more stars than random play');

// กรณีเฉพาะ: ไม่จดล็อตแล้วเจอเรียกคืน
{
  const g = G.create({ seed: 99, months: 12, teams: 3 });
  const t = g.s.teams[0];
  const dev = g.newDevice('ESU-A', 'ok'); dev.lot = 6102; dev.lotRecorded = ''; t.devices.push(dev);
  g.s.recallDeck = [1]; // R2 ESU-A Class I
  g.drawRecall();
  check(t.skip === true && dev.offMonths === 1, 'no-lot team loses a turn and device stops');
  g.recallDecide({});
  check(g.s.pending.type === 'message', 'recall result message shown');
}
// กรณีเฉพาะ: Class I ใช้ต่อ -3 ดาว
{
  const g = G.create({ seed: 5, months: 12, teams: 3 });
  const t = g.s.teams[1];
  const dev = g.newDevice('ESU-A', 'ok'); dev.lot = 6103; dev.lotRecorded = '6103'; t.devices.push(dev);
  const before = t.stars;
  g.s.recallDeck = [1];
  g.drawRecall();
  g.recallDecide({ [dev.uid]: 'use' });
  check(t.stars === before - 3, 'Class I use costs 3 stars');
}
// กรณีเฉพาะ: ตรวจรับหาจุดผิดเจอ
{
  const g = G.create({ seed: 8, months: 12, teams: 3 });
  const t = g.team();
  const dev = g.newDevice('STIM-B', 'pending'); dev.fault = 2; t.devices.push(dev);
  g.s.phase = 'action';
  check(g.startAcceptance(dev.uid), 'acceptance with technician');
  check(g.answerChecklist(2, String(dev.lot)) === 'found', 'fault found');
  check(dev.status === 'ok' && !dev.defect && dev.lotRecorded === String(dev.lot), 'device accepted with lot');
}
console.log(`ผ่าน ${pass} ไม่ผ่าน ${fails}`);
process.exit(fails ? 1 : 0);
