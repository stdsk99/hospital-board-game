/* ตัวเกม (กติกาทั้งหมด) แยกจากหน้าจอ เพื่อให้ทดสอบได้
   หน้าจอเรียกใช้ผ่าน HBG.Game */
(function (root) {
  var D = root.HBG_DATA || (typeof require !== 'undefined' ? require('./data.js') : null);
  var S = D.SETTINGS;

  function modelOf(id) { for (var i = 0; i < D.MODELS.length; i++) if (D.MODELS[i].id === id) return D.MODELS[i]; return null; }
  function roomOf(id) { for (var i = 0; i < D.ROOMS.length; i++) if (D.ROOMS[i].id === id) return D.ROOMS[i]; return null; }
  function deviceLabel(dev) {
    var m = modelOf(dev.model);
    return (m.label || D.TYPES[m.type].name) + ' ' + m.id;
  }

  var TEAM_COLORS = ['#2f6fdf', '#d6453d', '#1f9d55', '#e0a21b'];
  var TEAM_NAMES = ['ทีมฟ้า', 'ทีมแดง', 'ทีมเขียว', 'ทีมเหลือง'];

  function Game(state) { this.s = state; }

  /* ---------- สุ่มแบบทำซ้ำได้ ---------- */
  Game.prototype.rand = function () {
    var t = (this.s.rng = (this.s.rng + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Game.prototype.die = function () { return 1 + Math.floor(this.rand() * 6); };
  Game.prototype.pick = function (arr) { return arr[Math.floor(this.rand() * arr.length)]; };
  Game.prototype.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(this.rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  };

  /* ---------- เริ่มเกม ---------- */
  Game.create = function (opts) {
    var n = Math.max(2, Math.min(4, opts.teams || 4));
    if (opts.settings) Object.keys(opts.settings).forEach(function (k) { if (k in S) S[k] = opts.settings[k]; });
    var st = {
      version: 1, rng: (opts.seed >>> 0) || 12345, months: opts.months === 6 ? 6 : 12, month: 1,
      current: 0, phase: 'roll', pending: null, lastRoll: null, devCounter: 0, log: [],
      teams: [], deviceDeck: [], eventDeck: [], recallDeck: [], recallSeen: [],
      settings: JSON.parse(JSON.stringify(S))
    };
    var g = new Game(st);
    st.deviceDeck = g.shuffle(D.MODELS.map(function (m) { return m.id; }));
    st.eventDeck = g.shuffle(D.EVENTS.map(function (_, i) { return i; }));
    st.recallDeck = g.shuffle(D.RECALLS.map(function (_, i) { return i; }));
    for (var i = 0; i < n; i++) {
      var name = (opts.names && opts.names[i]) || TEAM_NAMES[i];
      var t = { id: i, name: name, color: TEAM_COLORS[i], pos: 0, coins: S.startCoins, techs: S.techsPerMonth,
        stars: 0, devices: [], skip: false, discount: 0, freeParts: false, extraTech: 0,
        stats: { breakOverdue: 0, breakOther: 0, recallGood: 0, recallBad: 0, missedLot: 0, wrongAnswers: 0, rightAnswers: 0, faultsFound: 0, faultsMissed: 0, pmDone: 0 } };
      st.teams.push(t);
      // เครื่องเก่า 3 เครื่อง ใน 3 ห้องที่สุ่ม 1 เครื่องไม่มีบันทึกล็อต
      var rooms = g.shuffle(D.ROOMS.map(function (r) { return r.id; })).slice(0, 3);
      var noLot = Math.floor(g.rand() * 3);
      for (var k = 0; k < 3; k++) {
        var options = D.MODELS.filter(function (m) { return m.room === rooms[k]; });
        var m = g.pick(options);
        var dev = g.newDevice(m.id, 'ok');
        dev.old = true;
        dev.pmLeft = 1 + Math.floor(g.rand() * m.pm);
        dev.lotRecorded = k === noLot ? '' : String(dev.lot);
        t.devices.push(dev);
      }
    }
    g.log('เริ่มเกม ' + n + ' ทีม เล่น ' + st.months + ' เดือน');
    g.log('เดือนที่ 1 เริ่มแล้ว');
    return g;
  };

  Game.prototype.newDevice = function (modelId, status) {
    var m = modelOf(modelId);
    var lot = m.lots[0] + Math.floor(this.rand() * (m.lots[1] - m.lots[0] + 1));
    this.s.devCounter++;
    return { uid: 'd' + this.s.devCounter, model: modelId, lot: lot, lotRecorded: '', status: status,
      pmLeft: m.pm, offMonths: 0, defect: false, fault: -1, spend: 0, old: false };
  };

  /* ---------- ตัวช่วย ---------- */
  Game.prototype.team = function () { return this.s.teams[this.s.current]; };
  Game.prototype.log = function (text) {
    this.s.log.push({ m: this.s.month, t: text });
    if (this.s.log.length > 400) this.s.log.shift();
  };
  Game.prototype.findDevice = function (uid) {
    for (var i = 0; i < this.s.teams.length; i++) {
      var t = this.s.teams[i];
      for (var j = 0; j < t.devices.length; j++) if (t.devices[j].uid === uid) return { team: t, dev: t.devices[j] };
    }
    return null;
  };
  Game.isWorking = function (dev) { return dev.status === 'ok' && dev.offMonths === 0; };
  Game.pmState = function (dev) {
    if (dev.status === 'pending') return 'none';
    if (dev.pmLeft < 0) return 'overdue';
    if (dev.pmLeft === 0) return 'due';
    return 'fine';
  };
  Game.prototype.drawFrom = function (deckName, refill) {
    var deck = this.s[deckName];
    if (!deck.length) this.s[deckName] = deck = this.shuffle(refill());
    return deck.shift();
  };
  Game.prototype.spend = function (team, amount, dev) {
    team.coins -= amount;
    if (dev) dev.spend += amount;
  };

  /* ---------- ลำดับตา ---------- */
  Game.prototype.canAct = function () { return this.s.phase !== 'gameover' && !this.s.pending; };

  Game.prototype.roll = function () {
    var st = this.s, t = this.team();
    if (st.phase !== 'roll' || st.pending) return null;
    if (t.skip) {
      t.skip = false;
      this.log(t.name + ' เสีย 1 ตา (จากการ์ดเรียกคืน)');
      st.pending = { type: 'message', title: t.name + ' เสีย 1 ตา', lines: ['เพราะไม่ได้จดล็อตของเครื่องที่ถูกเรียกคืน'], then: 'endTurn' };
      return 0;
    }
    var r = this.die();
    st.lastRoll = r;
    var before = t.pos;
    t.pos = (t.pos + r) % D.BOARD.length;
    this.log(t.name + ' ทอยได้ ' + r + ' เดินไปช่อง ' + D.BOARD[t.pos].name);
    st.phase = 'action';
    this.resolveSquare(t, before);
    return r;
  };

  Game.prototype.resolveSquare = function (t, before) {
    var sq = D.BOARD[t.pos], st = this.s, self = this;
    switch (sq.type) {
      case 'start':
        t.coins += S.startExactBonus;
        this.msg('ตกช่องเริ่มพอดี', ['ได้โบนัส ' + S.startExactBonus + ' เหรียญ']);
        break;
      case 'buy': {
        var cards = [this.drawFrom('deviceDeck', function () { return D.MODELS.map(function (m) { return m.id; }); }),
                     this.drawFrom('deviceDeck', function () { return D.MODELS.map(function (m) { return m.id; }); })];
        st.pending = { type: 'buy', cards: cards };
        break;
      }
      case 'event': this.drawEvent(t); break;
      case 'pm': {
        var c = t.devices.filter(function (d) { return d.status === 'ok' || d.status === 'broken'; });
        if (!c.length) this.msg('ช่อง PM', ['ยังไม่มีเครื่องให้ทำ PM']);
        else st.pending = { type: 'pmFree', reason: 'ช่อง PM: เลือกเครื่องที่จะทำ PM ฟรี 1 เครื่อง' };
        break;
      }
      case 'inspect': this.inspect(t); break;
      case 'accept': {
        var a = t.devices.filter(function (d) { return d.status === 'pending' || (d.status !== 'pending' && d.lotRecorded === ''); });
        if (!a.length) this.msg('ช่องตรวจรับ', ['ไม่มีเครื่องรอตรวจรับ และเครื่องทุกเครื่องมีบันทึกล็อตแล้ว']);
        else st.pending = { type: 'acceptChoose' };
        break;
      }
      case 'recall': this.drawRecall(); break;
      case 'repair': {
        var b = t.devices.filter(function (d) { return d.status === 'broken'; });
        if (!b.length) this.msg('ห้องซ่อม', ['ไม่มีเครื่องเสีย']);
        else st.pending = { type: 'repairFree' };
        break;
      }
      case 'outage': {
        var hit = t.devices.filter(function (d) { var m = modelOf(d.model); return (m.room === 'er' || m.room === 'ward') && Game.isWorking(d); });
        if (!hit.length) this.msg('ไฟดับ', ['ไม่มีเครื่องที่ใช้งานอยู่ในห้องฉุกเฉินหรือหอผู้ป่วย ไม่เกิดผล']);
        else st.pending = { type: 'outage' };
        break;
      }
    }
  };

  Game.prototype.msg = function (title, lines, then) {
    this.s.pending = { type: 'message', title: title, lines: lines || [], then: then || null };
  };

  Game.prototype.closeMessage = function () {
    var p = this.s.pending;
    if (!p || p.type !== 'message') return;
    this.s.pending = null;
    if (p.then === 'endTurn') this.endTurn();
    else if (p.then === 'gameover') { this.s.phase = 'gameover'; }
  };

  Game.prototype.endTurn = function () {
    var st = this.s;
    if (st.pending || st.phase === 'gameover') return;
    st.current++;
    st.lastRoll = null;
    st.phase = 'roll';
    if (st.current >= st.teams.length) {
      st.current = 0;
      var lines = this.endMonth();
      if (st.month >= st.months) {
        this.log('จบเกม');
        st.phase = 'action';
        st.pending = { type: 'message', title: 'สรุปเดือนที่ ' + st.month + ' (เดือนสุดท้าย)', lines: lines, then: 'gameover' };
        return;
      }
      st.month++;
      var startLines = this.startMonth();
      st.pending = { type: 'message', title: 'สรุปเดือนที่ ' + (st.month - 1), lines: lines.concat(startLines) };
    }
  };

  /* ---------- สิ้นเดือน: เครื่องเสียจากการข้าม PM แล้วนับดาว ---------- */
  Game.prototype.endMonth = function () {
    var self = this, lines = [];
    this.s.teams.forEach(function (t) {
      var parts = [];
      t.devices.forEach(function (d) {
        if (d.status !== 'ok') return;
        if (d.pmLeft < 0) {
          var limit = -d.pmLeft >= 2 ? 4 : 2;
          var r = self.die();
          if (r <= limit) { d.status = 'broken'; t.stats.breakOverdue++; parts.push(deviceLabel(d) + ' เสีย เพราะเลยรอบ PM'); self.log(t.name + ': ' + deviceLabel(d) + ' เสียเพราะเลยรอบ PM'); }
        } else if (d.defect && self.die() === 1) {
          d.status = 'broken'; t.stats.breakOther++; parts.push(deviceLabel(d) + ' เสีย จากจุดบกพร่องที่ไม่เห็นตอนตรวจรับ');
        }
      });
      var working = t.devices.filter(Game.isWorking);
      var gain = working.length * S.starPerWorkingDevice;
      var empty = D.ROOMS.filter(function (r) { return !working.some(function (d) { return modelOf(d.model).room === r.id; }); });
      var lose = empty.length * S.emptyRoomPenalty;
      t.stars += gain - lose;
      var line = t.name + ': เครื่องใช้งานได้ ' + working.length + ' เครื่อง +' + gain + ' ดาว';
      if (lose) line += ', ห้องที่ไม่มีเครื่องใช้ได้ (' + empty.map(function (r) { return r.short; }).join(' ') + ') -' + lose + ' ดาว';
      lines.push(line);
      parts.forEach(function (p) { lines.push('  ' + p); });
      self.log(line);
    });
    return lines;
  };

  /* ---------- ต้นเดือน ---------- */
  Game.prototype.startMonth = function () {
    var self = this, lines = ['เดือนที่ ' + this.s.month + ' เริ่มแล้ว ทุกทีมได้งบ ' + S.monthlyCoins + ' เหรียญ และช่างกลับมาครบ'];
    this.s.teams.forEach(function (t) {
      t.coins += S.monthlyCoins;
      t.techs = S.techsPerMonth;
      t.devices.forEach(function (d) {
        if (d.offMonths > 0) d.offMonths--;
        if (d.status === 'waitparts') { d.status = 'ok'; lines.push(t.name + ': อะไหล่มาถึงแล้ว ' + deviceLabel(d) + ' ใช้งานได้'); }
        if (d.status !== 'pending') d.pmLeft--;
      });
      var due = t.devices.filter(function (d) { return d.status !== 'pending' && d.pmLeft === 0; });
      if (due.length) lines.push(t.name + ': ถึงรอบ PM ' + due.map(deviceLabel).join(', '));
    });
    this.log('เดือนที่ ' + this.s.month + ' เริ่มแล้ว');
    return lines;
  };

  /* ---------- ช่าง ---------- */
  Game.prototype.techAvailable = function (t) { return t.techs > 0; };

  Game.prototype.doPM = function (uid, free) {
    var f = this.findDevice(uid); if (!f) return false;
    var t = f.team, d = f.dev;
    if (t !== this.team()) return false;
    if (d.status === 'pending' || d.status === 'waitparts') return false;
    if (!free) { if (t.techs <= 0 || this.s.pending) return false; t.techs--; }
    d.pmLeft = modelOf(d.model).pm;
    t.stats.pmDone++;
    this.log(t.name + ' ทำ PM ' + deviceLabel(d));
    return true;
  };

  Game.prototype.doRepair = function (uid, free) {
    var f = this.findDevice(uid); if (!f) return { ok: false };
    var t = f.team, d = f.dev, m = modelOf(d.model);
    if (t !== this.team() || d.status !== 'broken') return { ok: false };
    if (!free && (t.techs <= 0 || this.s.pending)) return { ok: false, why: 'ไม่มีช่างเหลือ' };
    var cost = m.parts ? S.repairPartsCost : S.repairPartsCostImport;
    if (t.freeParts) cost = 0;
    if (t.coins < cost) return { ok: false, why: 'เงินไม่พอ ต้องใช้ ' + cost + ' เหรียญ' };
    if (!free) t.techs--;
    if (t.freeParts) t.freeParts = false;
    this.spend(t, cost, d);
    if (m.parts || cost === 0) { d.status = 'ok'; this.log(t.name + ' ซ่อม ' + deviceLabel(d) + ' เสร็จ ค่าอะไหล่ ' + cost); return { ok: true, wait: false, cost: cost }; }
    d.status = 'waitparts';
    this.log(t.name + ' ซ่อม ' + deviceLabel(d) + ' ต้องรออะไหล่จากต่างประเทศ 1 เดือน ค่าอะไหล่ ' + cost);
    return { ok: true, wait: true, cost: cost };
  };

  Game.prototype.startAcceptance = function (uid, free) {
    var f = this.findDevice(uid); if (!f) return false;
    var t = f.team, d = f.dev;
    if (t !== this.team()) return false;
    if (d.status === 'pending') {
      if (!free) { if (t.techs <= 0 || this.s.pending) return false; t.techs--; }
      this.s.pending = { type: 'checklist', uid: uid, fault: d.fault, lot: d.lot };
      return true;
    }
    if (d.lotRecorded === '' && free) { this.s.pending = { type: 'audit', uid: uid, lot: d.lot }; return true; }
    return false;
  };

  /* answer = เลขข้อที่ทีมชี้ว่าผิด หรือ -1 = ครบถูกต้อง  lotTyped = ล็อตที่ทีมจด */
  Game.prototype.answerChecklist = function (answer, lotTyped) {
    var p = this.s.pending; if (!p || p.type !== 'checklist') return null;
    var f = this.findDevice(p.uid), t = f.team, d = f.dev, res;
    var typed = String(lotTyped || '').trim();
    this.s.pending = null;
    if (p.fault >= 0 && answer === p.fault) {
      d.status = 'ok'; d.fault = -1; d.defect = false; t.stats.faultsFound++;
      res = { result: 'found', lines: ['หาเจอ: ' + D.CHECKLIST[p.fault].item + ' ' + D.CHECKLIST[p.fault].bad, 'ผู้ขายแก้ไขให้แล้ว รับเครื่องเข้าใช้งาน'] };
    } else if (p.fault >= 0) {
      d.status = 'ok'; d.fault = -1; d.defect = true; t.stats.faultsMissed++;
      t.stars -= S.hiddenDefectPenalty;
      res = { result: 'missed', lines: ['ไม่เห็นจุดผิด: ' + D.CHECKLIST[p.fault].item + ' ' + D.CHECKLIST[p.fault].bad, 'รับเครื่องที่มีปัญหาเข้ามา -' + S.hiddenDefectPenalty + ' ดาว และเครื่องนี้เสียง่ายกว่าปกติ'] };
    } else if (answer === -1) {
      d.status = 'ok';
      res = { result: 'ok', lines: ['เครื่องครบถูกต้อง รับเข้าใช้งาน'] };
    } else {
      d.returned = true;
      res = { result: 'false', lines: ['เครื่องไม่มีจุดผิด แต่ทีมตีกลับไป', 'เครื่องยังรอตรวจรับ ต้องตรวจรับใหม่ภายหลัง'] };
    }
    if (d.status === 'ok') {
      d.pmLeft = modelOf(d.model).pm;
      d.lotRecorded = typed;
      if (!typed) res.lines.push('ทีมไม่ได้จดล็อต ระวังการ์ดเรียกคืน');
      else if (typed !== String(d.lot)) res.lines.push('ล็อตที่จดไว้ไม่ตรงกับของจริง (' + typed + ')');
      else res.lines.push('จดล็อต ' + typed + ' ไว้แล้ว');
    }
    this.log(t.name + ' ตรวจรับ ' + deviceLabel(d) + ': ' + res.lines[0]);
    this.msg('ผลการตรวจรับ ' + deviceLabel(d), res.lines);
    return res.result;
  };

  Game.prototype.answerAudit = function (lotTyped) {
    var p = this.s.pending; if (!p || p.type !== 'audit') return;
    var f = this.findDevice(p.uid);
    var typed = String(lotTyped || '').trim();
    f.dev.lotRecorded = typed;
    this.s.pending = null;
    this.log(f.team.name + ' บันทึกล็อตเครื่องเก่า ' + deviceLabel(f.dev) + ': ' + (typed || 'ไม่ได้จด'));
    this.msg('บันทึกทะเบียนเครื่องเก่า', [typed ? (typed === String(f.dev.lot) ? 'จดล็อต ' + typed + ' ลงทะเบียนแล้ว' : 'ล็อตที่จดไม่ตรงกับของจริง') : 'ยังไม่ได้จดล็อต']);
  };

  /* ---------- ซื้อและประมูล ---------- */
  Game.prototype.price = function (t, modelId) {
    return Math.max(1, modelOf(modelId).price - (t.discount || 0));
  };
  Game.prototype.buyChoose = function (index) {
    var p = this.s.pending; if (!p || p.type !== 'buy') return false;
    var t = this.team(), rest = p.cards.slice();
    if (index !== null && index !== undefined) {
      var mid = p.cards[index], price = this.price(t, mid);
      if (t.coins < price) return false;
      var dev = this.newDevice(mid, 'pending');
      dev.fault = this.rand() < S.faultChance ? Math.floor(this.rand() * D.CHECKLIST.length) : -1;
      this.spend(t, price, dev);
      t.discount = 0;
      t.devices.push(dev);
      this.log(t.name + ' ซื้อ ' + deviceLabel(dev) + ' ราคา ' + price + ' เหรียญ');
      rest.splice(index, 1);
      this.s.pending = { type: 'auction', card: rest[0], start: Math.max(1, modelOf(rest[0]).price - 1) };
    } else {
      this.s.pending = { type: 'auction', card: rest[0], start: Math.max(1, modelOf(rest[0]).price - 1), other: rest[1] };
    }
    return true;
  };
  /* winner = เลขทีม หรือ null ถ้าไม่มีใครซื้อ */
  Game.prototype.auctionResolve = function (winner, price) {
    var p = this.s.pending; if (!p || p.type !== 'auction') return false;
    if (winner !== null && winner !== undefined) {
      var w = this.s.teams[winner];
      price = Math.max(1, Math.floor(price || 0));
      if (!w || w.coins < price) return false;
      var dev = this.newDevice(p.card, 'pending');
      dev.fault = this.rand() < S.faultChance ? Math.floor(this.rand() * D.CHECKLIST.length) : -1;
      this.spend(w, price, dev);
      w.devices.push(dev);
      this.log(w.name + ' ประมูลได้ ' + deviceLabel(dev) + ' ราคา ' + price + ' เหรียญ');
    } else {
      this.s.deviceDeck.push(p.card);
      this.log('ไม่มีทีมใดประมูล ' + p.card);
    }
    var other = p.other;
    this.s.pending = null;
    if (other) {
      // ทีมเจ้าของช่องไม่ซื้อทั้งสองใบ: ใบที่สองเปิดประมูลต่อ
      this.s.pending = { type: 'auction', card: other, start: Math.max(1, modelOf(other).price - 1) };
    }
    return true;
  };

  /* ---------- การ์ดเหตุการณ์ ---------- */
  Game.prototype.drawEvent = function (t) {
    var idx = this.drawFrom('eventDeck', function () { return D.EVENTS.map(function (_, i) { return i; }); });
    var e = D.EVENTS[idx], self = this;
    switch (e.kind) {
      case 'break': {
        var pool = t.devices.filter(function (d) { return Game.isWorking(d) && (e.room === 'any' || modelOf(d.model).room === e.room); });
        if (!pool.length) { this.msg('การ์ดเหตุการณ์', [e.text, 'แต่ทีมไม่มีเครื่องที่ใช้งานอยู่ในห้องนั้น ไม่เกิดผล']); break; }
        var d = this.pick(pool), lines = [e.text, 'เครื่องที่โดน: ' + deviceLabel(d)];
        if (d.pmLeft < 0 || d.defect) {
          d.status = 'broken'; t.stats[d.pmLeft < 0 ? 'breakOverdue' : 'breakOther']++;
          lines.push(d.pmLeft < 0 ? 'เครื่องเลยรอบ PM อยู่แล้ว จึงเสียทันที' : 'เครื่องมีจุดบกพร่องจากการตรวจรับ จึงเสียทันที');
        } else {
          var r = this.die();
          if (r >= 5) { d.status = 'broken'; t.stats.breakOther++; lines.push('ทอยได้ ' + r + ' เครื่องเสีย'); }
          else lines.push('ทอยได้ ' + r + ' เครื่องทำ PM ตามรอบ จึงยังทำงานได้');
        }
        this.log(t.name + ': ' + lines.slice(1).join(' '));
        this.msg('การ์ดเหตุการณ์', lines);
        break;
      }
      case 'coins': t.coins += e.amount; this.msg('การ์ดเหตุการณ์', [e.text]); break;
      case 'tech': t.techs += e.amount; this.msg('การ์ดเหตุการณ์', [e.text]); break;
      case 'star': t.stars += e.amount; this.msg('การ์ดเหตุการณ์', [e.text]); break;
      case 'discount': t.discount = e.amount; this.msg('การ์ดเหตุการณ์', [e.text]); break;
      case 'freeparts': t.freeParts = true; this.msg('การ์ดเหตุการณ์', [e.text]); break;
      case 'freepm': {
        var c = t.devices.filter(function (d) { return d.status === 'ok' || d.status === 'broken'; });
        if (!c.length) this.msg('การ์ดเหตุการณ์', [e.text, 'แต่ยังไม่มีเครื่องให้ทำ PM']);
        else this.s.pending = { type: 'pmFree', reason: e.text + ': เลือกเครื่อง 1 เครื่อง' };
        break;
      }
      case 'question': this.s.pending = { type: 'question', event: idx }; break;
    }
    if (e.kind !== 'break') this.log(t.name + ' จั่วการ์ดเหตุการณ์: ' + e.text);
  };

  Game.prototype.answerQuestion = function (choice) {
    var p = this.s.pending; if (!p || p.type !== 'question') return null;
    var e = D.EVENTS[p.event], t = this.team(), right = choice === e.answer;
    this.s.pending = null;
    if (right) t.stats.rightAnswers++; else { t.stats.wrongAnswers++; t.stars -= S.questionWrongPenalty; }
    this.log(t.name + (right ? ' ตอบถูก' : ' ตอบผิด -' + S.questionWrongPenalty + ' ดาว'));
    this.msg(right ? 'ตอบถูก ไม่เสียดาว' : 'ตอบผิด -' + S.questionWrongPenalty + ' ดาว', ['คำตอบที่ถูก: ' + e.choices[e.answer], e.explain]);
    return right;
  };

  Game.prototype.pmFree = function (uid) {
    var p = this.s.pending; if (!p || p.type !== 'pmFree') return false;
    this.s.pending = null;
    if (uid && this.doPM(uid, true)) { var f = this.findDevice(uid); this.msg('ทำ PM แล้ว', [deviceLabel(f.dev) + ' เริ่มนับรอบ PM ใหม่']); }
    return true;
  };
  Game.prototype.repairFree = function (uid) {
    var p = this.s.pending; if (!p || p.type !== 'repairFree') return false;
    if (!uid) { this.s.pending = null; return true; }
    this.s.pending = null;
    var r = this.doRepair(uid, true);
    if (!r.ok) { this.s.pending = p; return false; }
    this.msg('ห้องซ่อม', [r.wait ? 'สั่งอะไหล่จากต่างประเทศแล้ว เครื่องใช้ได้ต้นเดือนหน้า' : 'ซ่อมเสร็จ ใช้งานได้ทันที', 'ค่าอะไหล่ ' + r.cost + ' เหรียญ']);
    return true;
  };
  Game.prototype.acceptChoose = function (uid) {
    var p = this.s.pending; if (!p || p.type !== 'acceptChoose') return false;
    this.s.pending = null;
    if (!uid) return true;
    if (!this.startAcceptance(uid, true)) { this.s.pending = p; return false; }
    return true;
  };

  /* ---------- ไฟดับ ---------- */
  Game.prototype.outage = function (pay) {
    var p = this.s.pending; if (!p || p.type !== 'outage') return false;
    var t = this.team();
    if (pay) {
      if (t.coins < S.outageCost) return false;
      t.coins -= S.outageCost;
      this.s.pending = null;
      this.log(t.name + ' จ่าย ' + S.outageCost + ' เหรียญใช้ไฟสำรอง');
      this.msg('ไฟดับ', ['ใช้ไฟสำรอง เครื่องทุกเครื่องทำงานต่อได้']);
    } else {
      t.devices.forEach(function (d) { var m = modelOf(d.model); if (m.room === 'er' || m.room === 'ward') d.offMonths = Math.max(d.offMonths, 1); });
      this.s.pending = null;
      this.log(t.name + ' ไม่ใช้ไฟสำรอง เครื่องในห้องฉุกเฉินและหอผู้ป่วยหยุด 1 เดือน');
      this.msg('ไฟดับ', ['เครื่องในห้องฉุกเฉินและหอผู้ป่วยหยุดทำงานเดือนนี้ ไม่ได้ดาวจากเครื่องเหล่านี้']);
    }
    return true;
  };

  /* ---------- ตรวจประเมิน ---------- */
  Game.prototype.inspect = function (t) {
    var accepted = t.devices.filter(function (d) { return d.status !== 'pending'; });
    var lotBad = accepted.filter(function (d) { return d.lotRecorded !== String(d.lot); });
    var overdue = accepted.filter(function (d) { return d.pmLeft < 0; });
    var lines = [], change = 0;
    if (!lotBad.length && !overdue.length) { change = S.inspectionBonus; lines.push('บันทึกครบ ไม่มีเครื่องเลยรอบ PM +' + change + ' ดาว'); }
    else {
      if (lotBad.length) { change -= 1; lines.push('ล็อตไม่ได้จดหรือจดผิด: ' + lotBad.map(deviceLabel).join(', ') + ' (-1 ดาว)'); }
      if (overdue.length) { change -= 1; lines.push('เครื่องเลยรอบ PM: ' + overdue.map(deviceLabel).join(', ') + ' (-1 ดาว)'); }
    }
    t.stars += change;
    this.log(t.name + ' ถูกตรวจประเมิน ' + (change >= 0 ? '+' : '') + change + ' ดาว');
    this.msg('ผู้ตรวจประเมินมาเยี่ยม', lines);
  };

  /* ---------- เรียกคืน ---------- */
  Game.prototype.drawRecall = function () {
    var idx = this.drawFrom('recallDeck', function () { return D.RECALLS.map(function (_, i) { return i; }); });
    var rc = D.RECALLS[idx], items = [], auto = [], self = this;
    this.s.recallSeen.push(idx);
    this.s.teams.forEach(function (t) {
      var devs = t.devices.filter(function (d) { return d.model === rc.model && d.status !== 'pending'; });
      if (!devs.length) return;
      var noLot = devs.filter(function (d) { return d.lotRecorded === ''; });
      if (noLot.length) {
        devs.forEach(function (d) { d.offMonths = Math.max(d.offMonths, 1); });
        t.skip = true; t.stats.missedLot++;
        auto.push(t.name + ': มีรุ่น ' + rc.model + ' แต่ไม่ได้จดล็อต ต้องหยุดใช้ทุกเครื่องรุ่นนี้ 1 เดือน และเสีย 1 ตา');
        self.log(t.name + ' ไม่ได้จดล็อตรุ่น ' + rc.model + ' โดนหยุดใช้และเสีย 1 ตา');
        return;
      }
      devs.forEach(function (d) {
        var typed = parseInt(d.lotRecorded, 10);
        var typedIn = typed >= rc.lots[0] && typed <= rc.lots[1];
        var realIn = d.lot >= rc.lots[0] && d.lot <= rc.lots[1];
        if (typedIn) items.push({ team: t.id, uid: d.uid, real: realIn });
        else if (realIn) items.push({ team: t.id, uid: d.uid, real: true, hidden: true });
        else auto.push(t.name + ': ' + deviceLabel(d) + ' ล็อต ' + d.lotRecorded + ' ไม่อยู่ในช่วงที่เรียกคืน ใช้ต่อได้');
      });
    });
    this.log('การ์ดเรียกคืน ' + rc.model + ' Class ' + rc.cls);
    this.s.pending = { type: 'recall', recall: idx, items: items, auto: auto };
  };

  /* decisions = { uid: 'stop' | 'use' }  เครื่องที่จดล็อตผิด (hidden) ระบบถือว่าใช้ต่อ */
  Game.prototype.recallDecide = function (decisions) {
    var p = this.s.pending; if (!p || p.type !== 'recall') return null;
    var rc = D.RECALLS[p.recall], self = this, lines = p.auto.slice();
    decisions = decisions || {};
    p.items.forEach(function (it) {
      var t = self.s.teams[it.team], d = self.findDevice(it.uid).dev, label = t.name + ': ' + deviceLabel(d);
      var choice = it.hidden ? 'use' : (decisions[it.uid] || 'use');
      if (it.hidden) lines.push(label + ' จดล็อตผิด จึงไม่รู้ว่าโดนเรียกคืน และยังใช้ต่อ');
      if (choice === 'stop') {
        d.offMonths = Math.max(d.offMonths, 1);
        if (it.real) t.stats.recallGood++;
        lines.push(label + ' หยุดใช้และส่งแก้ไข ใช้ไม่ได้ 1 เดือน' + (rc.cls === 'III' ? ' (Class III ใช้ต่อได้ จึงเสียดาวเดือนนี้โดยไม่จำเป็น)' : ''));
        return;
      }
      if (!it.real) { lines.push(label + ' ใช้ต่อ (ล็อตจริงไม่อยู่ในช่วงเรียกคืน ไม่เกิดผล)'); return; }
      if (rc.cls === 'I') { t.stars -= S.classIUsePenalty; t.stats.recallBad++; lines.push(label + ' ใช้ต่อทั้งที่เป็น Class I -' + S.classIUsePenalty + ' ดาว'); }
      else if (rc.cls === 'II') {
        var r = self.die();
        if (r <= 2) { t.stars -= S.classIIUsePenalty; t.stats.recallBad++; lines.push(label + ' ใช้ต่อ ทอยได้ ' + r + ' เกิดเหตุกับผู้ป่วย -' + S.classIIUsePenalty + ' ดาว'); }
        else { t.stats.recallBad++; lines.push(label + ' ใช้ต่อ ทอยได้ ' + r + ' รอดไป แต่เสี่ยงมาก'); }
      } else { t.stats.recallGood++; lines.push(label + ' ใช้ต่อและแก้ไขตามประกาศ เหมาะกับ Class III'); }
    });
    if (!lines.length) lines.push('ไม่มีทีมใดมีเครื่องรุ่น ' + rc.model + ' ไม่มีผลกับใคร');
    this.s.pending = null;
    lines.forEach(function (l) { self.log(l); });
    this.msg('ผลการเรียกคืน ' + rc.model + ' Class ' + rc.cls, lines);
    return lines;
  };

  /* ---------- ผลจบเกม ---------- */
  Game.prototype.results = function () {
    var ranking = this.s.teams.slice().sort(function (a, b) { return b.stars - a.stars || b.coins - a.coins; });
    return ranking.map(function (t, i) {
      var spendByDevice = t.devices.map(function (d) { return { label: deviceLabel(d), spend: d.spend, status: d.status }; });
      return { rank: i + 1, team: t.name, stars: t.stars, coins: t.coins, devices: t.devices.length, stats: t.stats, spend: spendByDevice };
    });
  };

  /* โหลดเกมที่บันทึกไว้: คืนค่าตัวเลขของเกมนั้นก่อน */
  Game.load = function (state) {
    if (state && state.settings) Object.keys(state.settings).forEach(function (k) { if (k in S) S[k] = state.settings[k]; });
    return new Game(state);
  };
  Game.modelOf = modelOf; Game.roomOf = roomOf; Game.deviceLabel = deviceLabel;
  root.HBG = { Game: Game, data: D };
  if (typeof module !== 'undefined') module.exports = root.HBG;
})(typeof window !== 'undefined' ? window : globalThis);
