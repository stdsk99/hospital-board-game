/* หน้าจอของเกม: วาดกระดาน แผงทีม และหน้าต่างตัดสินใจ */
{
  const { Game, data: D } = window.HBG;
  const SAVE_KEY = 'hbg-save-v1', URL_KEY = 'hbg-sheet-url';
  const POS = [[1,1],[1,2],[1,3],[1,4],[1,5],[2,5],[3,5],[4,5],[5,5],[5,4],[5,3],[5,2],[5,1],[4,1],[3,1],[2,1]];
  const DICE = ['', 'ti-dice-1', 'ti-dice-2', 'ti-dice-3', 'ti-dice-4', 'ti-dice-5', 'ti-dice-6'];
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const app = { g: null, anim: null, rolling: false, view: 'game', sel: null, timer: null, timeLeft: 0, recallChoice: {}, auction: null, devMenu: null };
  const hot = window.claude && window.claude.hot;

  /* ---------- บันทึก ---------- */
  function save() {
    if (!app.g) return;
    const json = JSON.stringify(app.g.s);
    store.set(SAVE_KEY, json);
  }
  if (hot && hot.snapshot) hot.snapshot(() => ({ save: app.g ? app.g.s : null, view: app.view }));

  /* ---------- หน้าเริ่มเกม ---------- */
  const NAMES = ['ทีมฟ้า', 'ทีมแดง', 'ทีมเขียว', 'ทีมเหลือง'], COLORS = ['#2f6fdf', '#d6453d', '#1f9d55', '#e0a21b'];
  function drawNameInputs() {
    const n = +$('optTeams').value, old = [...document.querySelectorAll('#teamNames input')].map(i => i.value);
    $('teamNames').innerHTML = Array.from({ length: n }, (_, i) =>
      `<label>ชื่อทีมที่ ${i + 1}<input id="tn${i}" maxlength="24" style="--c:${COLORS[i]}" value="${esc(old[i] || NAMES[i])}"></label>`).join('');
  }

  function startGame() {
    const n = +$('optTeams').value;
    const names = Array.from({ length: n }, (_, i) => ($('tn' + i).value || NAMES[i]).trim().slice(0, 24));
    const num = (id, d) => { const v = parseInt($(id).value, 10); return Number.isFinite(v) && v >= 0 ? v : d; };
    app.g = Game.create({
      seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, teams: n, months: +$('optMonths').value, names,
      settings: { startCoins: num('optStartCoins', 10), monthlyCoins: num('optMonthly', 4), techsPerMonth: num('optTechs', 2) }
    });
    app.g.s.teams.forEach((t, i) => t.color = COLORS[i]);
    save();
    show('game');
  }

  function resume(state) {
    try { app.g = Game.load(state); show(app.g.s.phase === 'gameover' ? 'results' : 'game'); }
    catch (e) { app.g = null; show('setup'); }
  }

  /* ---------- สลับหน้า ---------- */
  function show(view) {
    app.view = view;
    ['setup', 'game', 'results', 'rules', 'teacher'].forEach(v => $(v).hidden = v !== view);
    $('navGame').classList.toggle('on', ['setup', 'game', 'results'].includes(view));
    $('navRules').classList.toggle('on', view === 'rules');
    $('navTeacher').classList.toggle('on', view === 'teacher');
    if (view === 'setup') { $('btnResume').hidden = !store.get(SAVE_KEY); drawNameInputs(); }
    if (view === 'rules') drawRules();
    if (view === 'teacher') drawTeacher();
    render();
  }

  /* ---------- วาดเกม ---------- */
  function render() {
    const g = app.g;
    if (!g || (app.view !== 'game' && app.view !== 'results')) { closeModal(); return; }
    if (g.s.phase === 'gameover' && !g.s.pending) { if (app.view !== 'results') { app.view = 'results'; $('game').hidden = true; $('results').hidden = false; } drawResults(); closeModal(); save(); return; }
    drawBoard(); drawTeams(); drawLog();
    if (app.anim) closeModal(); else drawModal();
    save();
  }

  function posOf(t) { return app.anim && app.anim.team === t.id ? app.anim.pos : t.pos; }

  function drawBoard() {
    const g = app.g, s = g.s, cur = g.team();
    let html = D.BOARD.map((sq, i) => {
      const toks = s.teams.filter(t => posOf(t) === i).map(t => `<span class="tok${t === cur ? ' now' : ''}" style="background:${t.color}" title="${esc(t.name)}"></span>`).join('');
      return `<div class="sq t-${sq.type}${posOf(cur) === i ? ' here' : ''}" style="grid-row:${POS[i][0]};grid-column:${POS[i][1]}" title="${esc(D.SQUARE_HELP[sq.type])}">
        <i class="ti ${sq.icon}" aria-hidden="true"></i><span>${esc(sq.name)}</span><div class="tokens">${toks}</div></div>`;
    }).join('');
    const sq = D.BOARD[cur.pos];
    let acts = '';
    if (!s.pending && !app.anim) {
      if (s.phase === 'roll') acts = `<button id="btnRoll" class="primary big"><i class="ti ti-dice-5" aria-hidden="true"></i> ทอยเต๋า</button>`;
      else acts = `<button id="btnEnd" class="primary big"><i class="ti ti-player-track-next" aria-hidden="true"></i> จบตา</button>`;
    }
    const help = s.phase === 'roll'
      ? (cur.skip ? 'ทีมนี้ต้องเสีย 1 ตา จากการ์ดเรียกคืน กดทอยเต๋าเพื่อข้ามตา' : 'ก่อนทอยหรือหลังทำตามช่อง กดที่เครื่องของทีมเพื่อใช้ช่างทำ PM ซ่อม หรือตรวจรับได้')
      : `ช่อง${esc(sq.name)}: ${esc(D.SQUARE_HELP[sq.type])} ทำเสร็จแล้วใช้ช่างที่เหลือได้ แล้วกดจบตา`;
    html += `<div class="center">
      <div class="month">เดือนที่ ${s.month} จาก ${s.months}</div>
      <div class="who"><span class="tok" style="background:${cur.color}"></span>ตาของ ${esc(cur.name)}</div>
      <div class="dice${app.rolling ? ' rolling' : ''}"><i class="ti ${s.lastRoll ? DICE[s.lastRoll] : 'ti-dice'}" aria-hidden="true"></i></div>
      <div class="help">${help}</div>
      <div class="acts">${acts}</div></div>`;
    $('board').innerHTML = html;
    const r = $('btnRoll'); if (r) r.onclick = doRoll;
    const e = $('btnEnd'); if (e) e.onclick = () => { g.endTurn(); render(); };
  }

  function devState(d) {
    if (d.status === 'pending') return ['none', 'รอตรวจรับ'];
    if (d.status === 'broken') return ['broken', 'เสีย'];
    if (d.status === 'waitparts') return ['off', 'รออะไหล่'];
    if (d.offMonths > 0) return ['off', 'หยุดใช้ชั่วคราว'];
    const p = Game.pmState(d);
    if (p === 'overdue') return ['overdue', 'เลยรอบ PM ' + (-d.pmLeft) + ' เดือน'];
    if (p === 'due') return ['due', 'ถึงรอบ PM'];
    return ['fine', 'ปกติ อีก ' + d.pmLeft + ' เดือนถึงรอบ PM'];
  }

  function drawTeams() {
    const g = app.g, cur = g.team();
    $('teams').innerHTML = g.s.teams.map(t => `
      <div class="team${t === cur ? ' now' : ''}" style="--c:${t.color}">
        <div class="head"><h3>${esc(t.name)}</h3>
          <div class="stats"><span class="star" title="ดาวความปลอดภัยผู้ป่วย"><i class="ti ti-star-filled" aria-hidden="true"></i>${t.stars}</span>
          <span title="เงิน"><i class="ti ti-coin" aria-hidden="true"></i>${t.coins}</span>
          <span title="ช่างที่เหลือเดือนนี้"><i class="ti ti-user-cog" aria-hidden="true"></i>${t.techs}</span>
          ${t.skip ? '<span class="red">เสีย 1 ตา</span>' : ''}${t.discount ? `<span>ส่วนลด ${t.discount}</span>` : ''}${t.freeParts ? '<span>อะไหล่ฟรี</span>' : ''}</div></div>
        <div class="rooms">${D.ROOMS.map(r => `<div class="room"><div class="rn"><i class="ti ${r.icon}" aria-hidden="true"></i>${r.short}</div>
          ${t.devices.filter(d => Game.modelOf(d.model).room === r.id).map(d => {
            const [cls, txt] = devState(d), m = Game.modelOf(d.model);
            return `<button class="dev${d.status === 'pending' ? ' pending' : ''}" data-uid="${d.uid}" title="${esc(Game.deviceLabel(d) + ': ' + txt)}">
              <span class="dot ${cls}"></span><i class="ti ${D.TYPES[m.type].icon}" aria-hidden="true"></i>${m.id}
              <span class="lot">${d.status === 'pending' ? 'รอตรวจรับ' : (d.lotRecorded ? 'ล็อต ' + esc(d.lotRecorded) : 'ล็อต ____')}</span></button>`;
          }).join('')}</div>`).join('')}</div>
      </div>`).join('') +
      `<div class="legend"><span><i class="dot fine dev-dot" style="display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--ok)"></i>ปกติ</span>
       <span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--due)"></i>ถึงรอบ PM</span>
       <span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--over)"></i>เลยรอบ PM</span>
       <span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--off)"></i>หยุดใช้ หรือรออะไหล่</span>
       <span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--broken)"></i>เสีย</span>
       <span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;border:2px dashed var(--muted)"></i>รอตรวจรับ</span></div>`;
    document.querySelectorAll('.dev').forEach(b => b.onclick = () => { app.devMenu = b.dataset.uid; drawModal(); });
  }

  function drawLog() {
    const L = app.g.s.log.slice(-40).reverse();
    $('log').innerHTML = L.map(l => `<div>เดือน ${l.m}: ${esc(l.t)}</div>`).join('');
  }

  /* ---------- ทอยเต๋าและเดิน ---------- */
  function doRoll() {
    const g = app.g, t = g.team(), from = t.pos;
    if (t.skip) { g.roll(); render(); return; }
    app.rolling = true;
    const r = g.roll();
    if (!r) { app.rolling = false; render(); return; }
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { app.rolling = false; render(); return; }
    let step = 0;
    app.anim = { team: t.id, pos: from };
    render();
    const tick = () => {
      step++;
      app.anim.pos = (from + step) % D.BOARD.length;
      if (step >= r) { setTimeout(() => { app.anim = null; app.rolling = false; render(); }, 250); }
      else setTimeout(tick, 220);
      drawBoard();
    };
    setTimeout(tick, 450);
  }

  /* ---------- หน้าต่างตัดสินใจ ---------- */
  function openModal(html) { $('modalBox').innerHTML = html; $('modal').hidden = false; const f = $('modalBox').querySelector('button.primary,button'); if (f) f.focus(); }
  function closeModal() { $('modal').hidden = true; $('modalBox').innerHTML = ''; stopTimer(); }
  function stopTimer() { if (app.timer) { clearInterval(app.timer); app.timer = null; } }
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  const lines = arr => arr.map(l => `<p>${esc(l)}</p>`).join('');
  function modelCard(mid, extra) {
    const m = Game.modelOf(mid), ty = D.TYPES[m.type];
    return `<div class="card"><h3><i class="ti ${ty.icon}" aria-hidden="true"></i> ${esc(m.label || ty.name)}</h3>
      <div class="small">รุ่น ${m.id} ใช้ที่${esc(Game.roomOf(m.room).name)}</div>
      <ul><li><i class="ti ti-coin" aria-hidden="true"></i>ราคา ${m.price} เหรียญ</li>
      <li><i class="ti ti-tool" aria-hidden="true"></i>PM ทุก ${m.pm} เดือน</li>
      <li><i class="ti ${m.parts ? 'ti-package' : 'ti-package-off'}" aria-hidden="true"></i>${m.parts ? 'มีอะไหล่และศูนย์บริการในไทย' : 'ไม่มีอะไหล่ในไทย ซ่อมแพงและรอนาน'}</li>
      <li><i class="ti ti-pencil" aria-hidden="true"></i>ล็อต: ______ (จดตอนตรวจรับ)</li></ul>${extra || ''}</div>`;
  }
  function deviceList(t, filter, btnLabel) {
    const ds = t.devices.filter(filter);
    return `<div class="items">${ds.map(d => `<div class="item"><span>${esc(Game.deviceLabel(d))} <span class="small">(${esc(devState(d)[1])})</span></span>
      <button class="primary pickDev" data-uid="${d.uid}">${btnLabel}</button></div>`).join('')}</div>`;
  }

  function drawModal() {
    const g = app.g; if (!g) return;
    const p = g.s.pending, t = g.team();
    if (!p && app.devMenu) return drawDevMenu();
    if (!p) { closeModal(); return; }
    app.devMenu = null;
    switch (p.type) {
      case 'message': {
        openModal(`<h2>${esc(p.title)}</h2>${lines(p.lines)}<div class="acts"><button id="mOk" class="primary big">ตกลง</button></div>`);
        on('mOk', () => { g.closeMessage(); render(); });
        break;
      }
      case 'buy': {
        openModal(`<span class="kind t-buy"><i class="ti ti-shopping-cart" aria-hidden="true"></i>ช่องซื้อ</span><h2>${esc(t.name)} เลือกซื้อได้ 1 ใบ</h2>
          <p>อีกใบจะเปิดให้ทุกทีมประมูล ทีมมีเงิน ${t.coins} เหรียญ${t.discount ? ' มีส่วนลด ' + t.discount + ' เหรียญ' : ''}</p>
          <div class="cards">${p.cards.map((c, i) => modelCard(c, `<button class="primary buyBtn" data-i="${i}" ${g.price(t, c) > t.coins ? 'disabled' : ''}>ซื้อ ${g.price(t, c)} เหรียญ</button>`)).join('')}</div>
          <div class="acts"><button id="mSkip">ไม่ซื้อ เปิดประมูลทั้งสองใบ</button></div>`);
        document.querySelectorAll('.buyBtn').forEach(b => b.onclick = () => { g.buyChoose(+b.dataset.i); app.auction = null; render(); });
        on('mSkip', () => { g.buyChoose(null); app.auction = null; render(); });
        break;
      }
      case 'auction': {
        if (!app.auction || app.auction.card !== p.card) app.auction = { card: p.card, team: null, price: p.start };
        const a = app.auction;
        openModal(`<span class="kind t-buy"><i class="ti ti-gavel" aria-hidden="true"></i>ประมูล</span><h2>ใครให้ราคาสูงสุด</h2>
          <p>ประมูลปากเปล่า เริ่มที่ ${p.start} เหรียญ แล้วเลือกทีมที่ชนะกับราคาสุดท้าย</p>
          <div class="cards">${modelCard(p.card)}<div>
            <div class="price">ราคา <button id="pMinus" aria-label="ลดราคา">−</button><span id="pVal">${a.price}</span><button id="pPlus" aria-label="เพิ่มราคา">+</button> เหรียญ</div>
            <div class="items" style="margin-top:10px">${g.s.teams.map(x => `<button class="auTeam${a.team === x.id ? ' primary' : ''}" data-id="${x.id}" ${x.coins < a.price ? 'disabled' : ''} style="border-left:10px solid ${x.color}">${esc(x.name)} (มี ${x.coins})</button>`).join('')}</div>
          </div></div>
          <div class="acts"><button id="aOk" class="primary big" ${a.team === null ? 'disabled' : ''}>ขายให้ทีมที่เลือก</button><button id="aNone">ไม่มีใครซื้อ</button></div>`);
        on('pMinus', () => { a.price = Math.max(1, a.price - 1); drawModal(); });
        on('pPlus', () => { a.price++; if (a.team !== null && g.s.teams[a.team].coins < a.price) a.team = null; drawModal(); });
        document.querySelectorAll('.auTeam').forEach(b => b.onclick = () => { a.team = +b.dataset.id; drawModal(); });
        on('aOk', () => { if (g.auctionResolve(a.team, a.price)) { app.auction = null; render(); } });
        on('aNone', () => { g.auctionResolve(null); app.auction = null; render(); });
        break;
      }
      case 'checklist': return drawChecklist(p);
      case 'audit': {
        openModal(`<span class="kind t-accept"><i class="ti ti-clipboard-check" aria-hidden="true"></i>ตรวจทะเบียนเครื่องเก่า</span>
          <h2>${esc(Game.deviceLabel(g.findDevice(p.uid).dev))}</h2>
          <div class="slip"><i class="ti ti-barcode" aria-hidden="true"></i> ป้ายบนตัวเครื่อง: ล็อต <b>${p.lot}</b></div>
          <label>จดเลขล็อตลงทะเบียน <input id="auLot" inputmode="numeric" maxlength="8" autocomplete="off"></label>
          <div class="acts"><button id="auOk" class="primary big">บันทึก</button></div>`);
        on('auOk', () => { g.answerAudit($('auLot').value); render(); });
        break;
      }
      case 'question': {
        const e = D.EVENTS[p.event];
        openModal(`<span class="kind t-event"><i class="ti ti-help-circle" aria-hidden="true"></i>ปัญหาการใช้งาน: ${esc(D.TYPES[e.type].name)}</span>
          <h2>${esc(e.text)}</h2><p class="small">ตอบถูกไม่เสียดาว ตอบผิดเสีย 1 ดาว</p>
          <div class="choices">${e.choices.map((c, i) => `<button class="qBtn" data-i="${i}">${'กขค'[i]}. ${esc(c)}</button>`).join('')}</div>`);
        document.querySelectorAll('.qBtn').forEach(b => b.onclick = () => { g.answerQuestion(+b.dataset.i); render(); });
        break;
      }
      case 'pmFree':
        openModal(`<span class="kind t-pm"><i class="ti ti-tool" aria-hidden="true"></i>PM ฟรี</span><h2>${esc(p.reason)}</h2>
          ${deviceList(t, d => d.status === 'ok' || d.status === 'broken', 'ทำ PM')}<div class="acts"><button id="mSkip">ข้าม</button></div>`);
        document.querySelectorAll('.pickDev').forEach(b => b.onclick = () => { g.pmFree(b.dataset.uid); render(); });
        on('mSkip', () => { g.pmFree(null); render(); });
        break;
      case 'repairFree':
        openModal(`<span class="kind t-repair"><i class="ti ti-hammer" aria-hidden="true"></i>ห้องซ่อม</span><h2>เลือกเครื่องเสียที่จะซ่อม ไม่ต้องใช้ช่าง</h2>
          <p>ค่าอะไหล่ 1 เหรียญ ถ้าไม่มีอะไหล่ในไทย 3 เหรียญ และรอ 1 เดือน${t.freeParts ? ' (ทีมมีอะไหล่ฟรี 1 ครั้ง)' : ''}</p>
          ${deviceList(t, d => d.status === 'broken', 'ซ่อม')}<p id="rErr" class="red"></p><div class="acts"><button id="mSkip">ข้าม</button></div>`);
        document.querySelectorAll('.pickDev').forEach(b => b.onclick = () => { if (g.repairFree(b.dataset.uid)) render(); else $('rErr').textContent = 'เงินไม่พอจ่ายค่าอะไหล่'; });
        on('mSkip', () => { g.repairFree(null); render(); });
        break;
      case 'acceptChoose':
        openModal(`<span class="kind t-accept"><i class="ti ti-clipboard-check" aria-hidden="true"></i>ช่องตรวจรับ</span><h2>เลือกเครื่องที่จะตรวจรับ หรือเครื่องเก่าที่จะจดล็อต</h2>
          ${deviceList(t, d => d.status === 'pending' || (d.status !== 'pending' && d.lotRecorded === ''), 'ตรวจ')}<div class="acts"><button id="mSkip">ข้าม</button></div>`);
        document.querySelectorAll('.pickDev').forEach(b => b.onclick = () => { g.acceptChoose(b.dataset.uid); render(); });
        on('mSkip', () => { g.acceptChoose(null); render(); });
        break;
      case 'outage':
        openModal(`<span class="kind t-outage"><i class="ti ti-bolt-off" aria-hidden="true"></i>ไฟดับ</span><h2>ไฟดับทั้งโรงพยาบาล</h2>
          <p>จ่าย ${D.SETTINGS.outageCost} เหรียญเพื่อใช้ไฟสำรอง หรือยอมให้เครื่องในห้องฉุกเฉินและหอผู้ป่วยหยุด 1 เดือน (ไม่ได้ดาวจากเครื่องเหล่านี้เดือนนี้)</p>
          <div class="acts"><button id="oPay" class="primary big" ${t.coins < D.SETTINGS.outageCost ? 'disabled' : ''}>จ่าย ${D.SETTINGS.outageCost} เหรียญ</button><button id="oNo" class="big">ไม่จ่าย ให้เครื่องหยุด</button></div>`);
        on('oPay', () => { g.outage(true); render(); });
        on('oNo', () => { g.outage(false); render(); });
        break;
      case 'recall': return drawRecall(p);
    }
  }

  function drawChecklist(p) {
    const g = app.g, d = g.findDevice(p.uid).dev;
    if (app.sel === null || app.sel === undefined || app.sel.uid !== p.uid) {
      app.sel = { uid: p.uid, pick: null };
      app.timeLeft = D.SETTINGS.checklistSeconds;
      stopTimer();
      app.timer = setInterval(() => {
        app.timeLeft--;
        const el = $('tLeft'); if (el) el.textContent = app.timeLeft;
        if (app.timeLeft <= 0) { stopTimer(); submit(true); }
      }, 1000);
    }
    const submit = (timeout) => {
      stopTimer();
      const lot = $('ckLot') ? $('ckLot').value : '';
      const pick = timeout && app.sel.pick === null ? -1 : app.sel.pick;
      app.sel = null;
      g.answerChecklist(pick === null ? -1 : pick, lot);
      render();
    };
    const lotTyped = $('ckLot') ? $('ckLot').value : '';
    openModal(`<span class="kind t-accept"><i class="ti ti-clipboard-check" aria-hidden="true"></i>ตรวจรับเครื่อง</span>
      <h2>${esc(Game.deviceLabel(d))}</h2>
      <p>มีจุดผิดได้มากสุด 1 จุด ถ้าเห็นให้กดข้อนั้น ถ้าครบถูกต้องให้กดปุ่มด้านล่าง เหลือเวลา <span class="timer" id="tLeft">${app.timeLeft}</span> วินาที</p>
      <div class="check">${D.CHECKLIST.map((c, i) => `<button class="ckItem${app.sel.pick === i ? ' sel' : ''}" data-i="${i}"><b>${esc(c.item)}</b><span>${esc(p.fault === i ? c.bad : c.ok)}</span></button>`).join('')}</div>
      <div class="slip"><i class="ti ti-file-invoice" aria-hidden="true"></i> ใบส่งของ: ล็อต <b>${p.lot}</b>
        <label>จดเลขล็อตลงทะเบียน <input id="ckLot" inputmode="numeric" maxlength="8" autocomplete="off" value="${esc(lotTyped)}"></label></div>
      <div class="acts"><button id="ckBad" class="danger big" ${app.sel.pick === null ? 'disabled' : ''}>ข้อที่เลือกผิด ส่งคืนผู้ขาย</button>
        <button id="ckOk" class="primary big">ครบถูกต้อง รับเครื่อง</button></div>`);
    document.querySelectorAll('.ckItem').forEach(b => b.onclick = () => {
      const i = +b.dataset.i; app.sel.pick = app.sel.pick === i ? null : i;
      document.querySelectorAll('.ckItem').forEach(x => x.classList.toggle('sel', +x.dataset.i === app.sel.pick));
      $('ckBad').disabled = app.sel.pick === null;
    });
    on('ckBad', () => submit(false));
    on('ckOk', () => { app.sel.pick = null; submit(false); });
  }

  function drawRecall(p) {
    const g = app.g, rc = D.RECALLS[p.recall], m = Game.modelOf(rc.model);
    const shown = p.items.filter(it => !it.hidden);
    shown.forEach(it => { if (!app.recallChoice[it.uid]) app.recallChoice[it.uid] = null; });
    const ready = shown.every(it => app.recallChoice[it.uid]);
    openModal(`<span class="kind t-recall"><i class="ti ti-alert-octagon" aria-hidden="true"></i>ประกาศเรียกคืน มีผลกับทุกทีม</span>
      <div class="card recallCard"><h3>${esc(m.label || D.TYPES[m.type].name)} รุ่น ${m.id}</h3>
        <ul><li><i class="ti ti-barcode" aria-hidden="true"></i>ล็อต ${rc.lots[0]} ถึง ${rc.lots[1]}</li>
        <li><i class="ti ti-alert-triangle" aria-hidden="true"></i>${esc(D.CLASS_HELP[rc.cls])}</li>
        <li><i class="ti ti-info-circle" aria-hidden="true"></i>${esc(rc.reason)}</li></ul>
        <div class="small">ดัดแปลงจากเคสจริง ${esc(rc.source)}</div></div>
      ${p.auto.length ? `<h3 style="margin-top:12px">ทีมที่โดนอัตโนมัติหรือไม่โดน</h3>${lines(p.auto)}` : ''}
      ${shown.length ? `<h3 style="margin-top:12px">ทีมที่จดล็อตตรงกับประกาศ ต้องตัดสินใจ</h3><div class="items">${shown.map(it => {
        const t = g.s.teams[it.team], d = g.findDevice(it.uid).dev, c = app.recallChoice[it.uid];
        return `<div class="item" style="border-left:10px solid ${t.color}"><span>${esc(t.name)}: ${esc(Game.deviceLabel(d))} ล็อต ${esc(d.lotRecorded)}</span>
          <span class="opts"><button class="rc${c === 'stop' ? ' sel' : ''}" data-uid="${it.uid}" data-v="stop">หยุดใช้และส่งแก้ไข</button>
          <button class="rc${c === 'use' ? ' sel' : ''}" data-uid="${it.uid}" data-v="use">ใช้ต่อ</button></span></div>`;
      }).join('')}</div>` : (p.items.length ? '' : (p.auto.length ? '' : '<p>ยังไม่มีทีมใดมีเครื่องรุ่นนี้</p>'))}
      <div class="acts"><button id="rcOk" class="primary big" ${ready ? '' : 'disabled'}>ยืนยัน ดูผล</button></div>`);
    document.querySelectorAll('.rc').forEach(b => b.onclick = () => { app.recallChoice[b.dataset.uid] = b.dataset.v; drawRecall(p); });
    on('rcOk', () => { const dec = Object.assign({}, app.recallChoice); app.recallChoice = {}; g.recallDecide(dec); render(); });
  }

  function drawDevMenu() {
    const g = app.g, f = g.findDevice(app.devMenu);
    if (!f) { app.devMenu = null; closeModal(); return; }
    const { team: t, dev: d } = f, m = Game.modelOf(d.model), mine = t === g.team() && !g.s.pending && !app.anim && g.s.phase !== 'gameover';
    const cost = t.freeParts ? 0 : (m.parts ? D.SETTINGS.repairPartsCost : D.SETTINGS.repairPartsCostImport);
    let acts = '';
    if (mine) {
      if (d.status === 'pending') acts += `<button id="dAcc" class="primary" ${t.techs < 1 || d.returned ? 'disabled' : ''}>ตรวจรับ (ใช้ช่าง 1)</button>`;
      if (d.status === 'ok' || d.status === 'broken') acts += `<button id="dPM" class="primary" ${t.techs < 1 ? 'disabled' : ''}>ทำ PM (ใช้ช่าง 1)</button>`;
      if (d.status === 'broken') acts += `<button id="dFix" class="primary" ${t.techs < 1 || t.coins < cost ? 'disabled' : ''}>ซ่อม (ใช้ช่าง 1 ค่าอะไหล่ ${cost})</button>`;
    }
    openModal(`<h2>${esc(Game.deviceLabel(d))}</h2>
      ${modelCard(d.model)}
      <p>ของ ${esc(t.name)} สถานะ: <b>${esc(devState(d)[1])}</b>${d.status !== 'pending' ? ` ล็อตในทะเบียน: <b>${esc(d.lotRecorded || 'ยังไม่ได้จด')}</b>` : ''}</p>
      ${d.returned ? '<p class="red">ตีกลับไปแล้วรอบหนึ่ง ต้องรอตรวจรับที่ช่องตรวจรับ</p>' : ''}
      ${mine ? `<p class="small">ช่างเหลือ ${t.techs} คน เงิน ${t.coins} เหรียญ</p>` : '<p class="small">ใช้ช่างได้เฉพาะเครื่องของทีมที่กำลังเล่น</p>'}
      <div class="acts">${acts}<button id="dClose">ปิด</button></div>`);
    on('dClose', () => { app.devMenu = null; closeModal(); });
    on('dPM', () => { g.doPM(d.uid); app.devMenu = null; render(); });
    on('dFix', () => { g.doRepair(d.uid); app.devMenu = null; render(); });
    on('dAcc', () => { app.devMenu = null; g.startAcceptance(d.uid); render(); });
  }

  /* ---------- จบเกม ---------- */
  function resultsCSV() {
    const g = app.g, r = g.results(), now = new Date();
    const date = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const head = ['วันที่', 'อันดับ', 'ทีม', 'ดาว', 'เงินเหลือ', 'จำนวนเครื่อง', 'เครื่องเสียเพราะข้าม PM', 'เครื่องเสียสาเหตุอื่น', 'ทำ PM', 'หาจุดผิดตอนตรวจรับเจอ', 'ไม่เห็นจุดผิด', 'รับมือเรียกคืนถูก', 'รับมือเรียกคืนพลาด', 'ไม่ได้จดล็อตตอนเรียกคืน', 'ตอบคำถามถูก', 'ตอบคำถามผิด', 'จำนวนเดือน'];
    const rows = r.map(x => [date, x.rank, x.team, x.stars, x.coins, x.devices, x.stats.breakOverdue, x.stats.breakOther, x.stats.pmDone, x.stats.faultsFound, x.stats.faultsMissed, x.stats.recallGood, x.stats.recallBad, x.stats.missedLot, x.stats.rightAnswers, x.stats.wrongAnswers, g.s.months]);
    return { head, rows, text: [head].concat(rows).map(a => a.map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(',')).join('\n') };
  }

  function drawResults() {
    const g = app.g, r = g.results(), csv = resultsCSV();
    const color = name => (g.s.teams.find(t => t.name === name) || {}).color;
    const url = store.get(URL_KEY) || '';
    $('results').innerHTML = `<div class="doc res">
      <h2>${esc(r[0].team)} ชนะด้วย ${r[0].stars} ดาว</h2>
      <div class="podium">${r.map(x => `<div class="p" style="--c:${color(x.team)}">อันดับ ${x.rank}<h3>${esc(x.team)}</h3><b>${x.stars}</b> ดาว<div class="small">เงินเหลือ ${x.coins} เหรียญ เครื่อง ${x.devices} เครื่อง</div></div>`).join('')}</div>
      <h3>สิ่งที่เกิดขึ้นตลอดปี</h3>
      <div class="scroll"><table><thead><tr><th class="name">ทีม</th><th>เสียเพราะข้าม PM</th><th>ทำ PM</th><th>หาจุดผิดตรวจรับเจอ / พลาด</th><th>เรียกคืน ถูก / พลาด</th><th>ไม่ได้จดล็อต</th><th>ตอบคำถาม ถูก / ผิด</th></tr></thead>
      <tbody>${r.map(x => `<tr><td class="name">${esc(x.team)}</td><td>${x.stats.breakOverdue}</td><td>${x.stats.pmDone}</td><td>${x.stats.faultsFound} / ${x.stats.faultsMissed}</td><td>${x.stats.recallGood} / ${x.stats.recallBad}</td><td>${x.stats.missedLot}</td><td>${x.stats.rightAnswers} / ${x.stats.wrongAnswers}</td></tr>`).join('')}</tbody></table></div>
      <h3>เงินที่ใช้กับเครื่องแต่ละเครื่อง (ราคาซื้อรวมค่าซ่อม)</h3>
      ${r.map(x => `<p><b>${esc(x.team)}:</b> ${x.spend.filter(s => s.spend > 0).map(s => esc(s.label) + ' ' + s.spend + ' เหรียญ').join(', ') || 'ไม่ได้ซื้อหรือซ่อมเครื่อง'}</p>`).join('')}
      <h3>คำถามชวนคุยหลังเกม</h3>
      <ul><li>เครื่องราคาถูกที่ไม่มีอะไหล่ในไทย สุดท้ายคุ้มไหม เมื่อนับค่าซ่อมและเวลาที่รอ</li>
      <li>ถ้าช่างมีไม่พอ ทีมเลือกทำ PM เครื่องไหนก่อน เพราะอะไร</li>
      <li>การจดล็อตตอนตรวจรับช่วยตอนเจอประกาศเรียกคืนอย่างไร</li>
      <li>Class I, II และ III ควรรับมือต่างกันอย่างไร ดูเคสจริงได้ในหน้าสำหรับอาจารย์</li></ul>
      <h3>เก็บผลให้อาจารย์</h3>
      <textarea id="csvBox" readonly>${esc(csv.text)}</textarea>
      <div class="row"><button id="cpCsv" class="primary">คัดลอกผล</button>
        <button id="sendSheet" ${url ? '' : 'disabled'}>ส่งเข้า Google Sheet</button>
        <button id="again">เริ่มเกมใหม่</button></div>
      <p id="sendMsg" class="small">${url ? 'จะส่งไปที่ลิงก์ที่ตั้งไว้ในหน้าสำหรับอาจารย์' : 'ยังไม่ได้ตั้งลิงก์ Google Sheet ตั้งได้ในหน้าสำหรับอาจารย์ หรือกดคัดลอกผลไปวางในชีตเอง'}</p></div>`;
    on('cpCsv', () => copy(csv.text, $('sendMsg')));
    on('again', () => { store.del(SAVE_KEY); app.g = null; show('setup'); });
    on('sendSheet', async () => {
      const msg = $('sendMsg');
      msg.textContent = 'กำลังส่ง...';
      try {
        await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ head: csv.head, rows: csv.rows }) });
        msg.textContent = 'ส่งแล้ว ลองเปิดชีตดูว่ามีแถวใหม่ (หน้าเว็บนี้ตรวจผลจากชีตเองไม่ได้)';
      } catch (e) {
        msg.textContent = 'ส่งไม่ได้จากหน้านี้ ถ้าเปิดเกมผ่านลิงก์ของ Claude จะส่งออกไม่ได้ ให้กดคัดลอกผลแทน หรือเปิดเกมจาก GitHub Pages หรือไฟล์ในเครื่อง';
      }
    });
  }

  function copy(text, msgEl) {
    const done = () => { if (msgEl) msgEl.textContent = 'คัดลอกแล้ว นำไปวางใน Google Sheet ได้'; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() { const b = $('csvBox'); if (b) { b.select(); try { document.execCommand('copy'); done(); } catch (e) { if (msgEl) msgEl.textContent = 'คัดลอกเองได้จากกล่องด้านบน'; } } }
  }

  /* ---------- หน้ากติกา ---------- */
  function drawRules() {
    const S = D.SETTINGS;
    $('rules').innerHTML = `<h2>กติกา</h2>
      <p>ตัวเลขทุกตัวเป็นค่าสมมติ ปรับได้ในหน้าเริ่มเกม</p>
      <h3>การเตรียมเกม</h3><ul><li>แบ่งนักศึกษา 3-4 ทีม ทีมละ 3-5 คน ใช้คอมเครื่องเดียวที่ต่อโปรเจกเตอร์</li>
      <li>แต่ละทีมได้ ${S.startCoins} เหรียญ ช่าง ${S.techsPerMonth} คน และเครื่องเก่า 3 เครื่องใน 3 ห้อง หนึ่งในนั้นยังไม่มีบันทึกล็อต</li></ul>
      <h3>ลำดับในแต่ละเดือน</h3><ol><li>ทุกทีมเล่นครบคนละ 1 ตา นับเป็น 1 เดือน</li>
      <li>ในตาของตัวเอง ทอยเต๋า 1 ลูก เดินตามแต้ม ทำตามช่อง แล้วใช้ช่างทำ PM ซ่อม หรือตรวจรับได้ จากนั้นกดจบตา</li>
      <li>สิ้นเดือน เครื่องที่ใช้งานได้ให้ +1 ดาวต่อเครื่อง ห้องที่ไม่มีเครื่องใช้ได้เลย -1 ดาว เครื่องที่เลยรอบ PM อาจเสีย</li>
      <li>ต้นเดือนถัดไป ทุกทีมได้งบ ${S.monthlyCoins} เหรียญ ช่างกลับมาครบ และนาฬิกา PM เดินลง 1 เดือน</li></ol>
      <h3>ช่องบนกระดาน</h3><ul>${Object.keys(D.SQUARE_HELP).map(k => `<li><b>${esc(D.BOARD.find(b => b.type === k).name)}:</b> ${esc(D.SQUARE_HELP[k])}</li>`).join('')}</ul>
      <h3>ช่าง</h3><ul><li>ทำ PM 1 เครื่อง ใช้ช่าง 1 คน</li><li>ซ่อมเครื่องเสีย ใช้ช่าง 1 คน กับอะไหล่ ${S.repairPartsCost} เหรียญ ถ้าไม่มีอะไหล่ในไทย ${S.repairPartsCostImport} เหรียญ และรอ 1 เดือน</li><li>ตรวจรับเครื่องใหม่นอกช่องตรวจรับ ใช้ช่าง 1 คน</li></ul>
      <h3>PM และเครื่องเสีย</h3><ul><li>ถึงรอบ PM ไฟเป็นสีเหลือง ถ้าปล่อยไว้เป็นสีแดง แล้วทุกสิ้นเดือนเครื่องมีโอกาสเสีย (เลยรอบ 1 เดือน ทอย 1-2 เสีย, 2 เดือนขึ้นไป ทอย 1-4 เสีย)</li>
      <li>การ์ดเครื่องเสีย: ถ้าเครื่องทำ PM ตามรอบ ทอย 1-4 รอด ถ้าเลยรอบหรือมีจุดบกพร่อง เสียทันที</li></ul>
      <h3>ตรวจรับ</h3><ul><li>เช็กลิสต์ 5 ข้อ อาจมีจุดผิด 1 จุด มีเวลา ${S.checklistSeconds} วินาที</li><li>หาจุดผิดเจอ ผู้ขายแก้ไขให้ ไม่เห็นจุดผิด -1 ดาว และเครื่องเสียง่ายกว่าปกติ ตีกลับทั้งที่ไม่มีจุดผิด เครื่องยังรอตรวจรับ</li>
      <li>เลขล็อตเห็นเฉพาะตอนตรวจรับ ทีมต้องจดเอง</li></ul>
      <h3>เรียกคืน</h3><ul><li>มีผลกับทุกทีมที่มีรุ่นนั้น ทีมที่ไม่ได้จดล็อตต้องหยุดใช้ทุกเครื่องรุ่นนั้น 1 เดือนและเสีย 1 ตา</li>
      <li>ล็อตตรง เลือกหยุดใช้ (ใช้ไม่ได้ 1 เดือน) หรือใช้ต่อ: Class I ใช้ต่อ -${S.classIUsePenalty} ดาว, Class II ใช้ต่อทอย 1-2 -${S.classIIUsePenalty} ดาว, Class III ใช้ต่อได้</li>
      <li>จดล็อตผิด ระบบจะถือว่าทีมไม่รู้ว่าโดน และใช้ต่อ</li></ul>
      <h3>ชนะ</h3><p>ครบเดือนสุดท้าย ทีมที่มีดาวมากที่สุดชนะ ดาวเท่ากัน ทีมที่เหลือเงินมากกว่าชนะ</p>`;
  }

  /* ---------- หน้าสำหรับอาจารย์ ---------- */
  function drawTeacher() {
    const url = store.get(URL_KEY) || '';
    $('teacher').innerHTML = `<h2>สำหรับอาจารย์</h2>
      <p class="red">จุดที่ควรตรวจก่อนใช้สอน: ผลของ Class I/II/III ในเกมเป็นแบบย่อที่ตั้งขึ้นเอง ไม่ใช่ขั้นตอนเรียกคืนจริงของไทย และเฉลยคำถามการใช้งาน 8 ข้อควรให้อาจารย์ตรวจ</p>
      <h3>เคสจริงที่ใช้ทำการ์ดเรียกคืน</h3>
      <p>เหตุผลที่เรียกคืนแปลย่อจากชีต Recall ของอาจารย์ (ข้อมูล openFDA) ชื่อรุ่นในเกมเป็นชื่อสมมติ</p>
      <div class="scroll"><table><thead><tr><th class="name">การ์ด</th><th>รุ่นในเกม</th><th>Class</th><th>เคสจริง</th><th>เลขเคส</th></tr></thead><tbody>
      ${D.RECALLS.map(r => `<tr><td class="name">${r.id}</td><td>${r.model}</td><td>${r.cls}</td><td>${esc(r.real)}${r.near ? ' <span class="red">(เคสใกล้เคียง)</span>' : ''}<div class="small">${esc(r.reason)}</div></td><td>${esc(r.source)}<div class="small">${esc(r.date)}</div></td></tr>`).join('')}</tbody></table></div>
      <ul>${D.RECALL_NOTES.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
      <h3>คำถามการใช้งานและเฉลย</h3>
      <ol>${D.EVENTS.filter(e => e.kind === 'question').map(e => `<li>${esc(e.text)}<div><b>เฉลย:</b> ${esc(e.choices[e.answer])}</div><div class="small">${esc(e.explain)}</div></li>`).join('')}</ol>
      <h3>ส่งผลเข้า Google Sheet</h3>
      <ol><li>สร้าง Google Sheet ใหม่ แล้วเปิดเมนู ส่วนขยาย &gt; Apps Script</li>
      <li>วางโค้ดจากไฟล์ apps-script/Code.gs ที่มากับเกม แล้วกดบันทึก</li>
      <li>กด ทำให้ใช้งานได้ &gt; การทำให้ใช้งานได้รายการใหม่ เลือกประเภท เว็บแอป ตั้งค่าให้ทุกคนเข้าถึงได้ แล้วคัดลอกลิงก์ที่ได้</li>
      <li>วางลิงก์ในช่องด้านล่าง ลิงก์จะจำไว้ในเบราว์เซอร์เครื่องนี้</li></ol>
      <div class="row"><label style="flex:1">ลิงก์เว็บแอป Apps Script <input id="sheetUrl" value="${esc(url)}" placeholder="https://script.google.com/macros/s/.../exec"></label><button id="saveUrl" class="primary">บันทึกลิงก์</button></div>
      <p id="urlMsg" class="small">การส่งผลทำงานเมื่อเปิดเกมจาก GitHub Pages หรือไฟล์ในเครื่อง ถ้าเปิดผ่านลิงก์ของ Claude ให้ใช้ปุ่มคัดลอกผลแทน</p>
      <h3>ล้างเกมที่บันทึกไว้</h3><button id="clearSave">ลบเกมที่ค้างไว้ในเครื่องนี้</button>`;
    on('saveUrl', () => {
      const v = $('sheetUrl').value.trim();
      if (v && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) { $('urlMsg').textContent = 'ลิงก์ต้องขึ้นต้นด้วย https://script.google.com/macros/s/ และลงท้ายด้วย /exec'; return; }
      if (v) store.set(URL_KEY, v); else store.del(URL_KEY);
      $('urlMsg').textContent = v ? 'บันทึกลิงก์แล้ว' : 'ลบลิงก์แล้ว';
    });
    on('clearSave', () => { store.del(SAVE_KEY); $('clearSave').textContent = 'ลบแล้ว'; });
  }

  /* ---------- เริ่มต้น ---------- */
  function boot(data) {
    $('optTeams').onchange = drawNameInputs;
    $('btnStart').onclick = startGame;
    $('btnResume').onclick = () => { const raw = store.get(SAVE_KEY); if (raw) resume(JSON.parse(raw)); };
    $('navGame').onclick = () => show(app.g ? (app.g.s.phase === 'gameover' && !app.g.s.pending ? 'results' : 'game') : 'setup');
    $('navRules').onclick = () => show('rules');
    $('navTeacher').onclick = () => show('teacher');
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && app.devMenu) { app.devMenu = null; closeModal(); }
    });
    if (data && data.save) resume(data.save);
    else show('setup');
  }
  if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});
}
