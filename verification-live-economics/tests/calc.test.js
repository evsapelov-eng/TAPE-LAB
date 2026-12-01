#!/usr/bin/env node
/*
 * Автотесты расчётного модуля VERIFICATION / LIVE ECONOMICS 2.4 (свой концерт: аренда / процент; доход = остаток; маркетолог).
 * Группы до «Маркетолог» проверяют модель 2.3 с выключенным маркетологом (результаты не должны измениться).
 * Ядро извлекается из HTML (блок CALC-CORE). Для миграции используются настоящие ядра 2.0, 2.1 и 2.2 из backup/.
 * Запуск: node tests/calc.test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadCore(file) {
  const html = fs.readFileSync(file, 'utf8');
  const m = html.match(/\/\* CALC-CORE-BEGIN \*\/([\s\S]*?)\/\* CALC-CORE-END \*\//);
  if (!m) throw new Error('CALC-CORE block not found in ' + file);
  const sb = { module: { exports: {} }, BigInt };
  vm.createContext(sb);
  vm.runInContext(m[1], sb);
  return sb.module.exports;
}
const ROOT = path.join(__dirname, '..');
const VE = loadCore(path.join(ROOT, 'VERIFICATION_Live_Economics_v2_4.html'));
const V23 = loadCore(path.join(ROOT, 'backup', 'VERIFICATION_Live_Economics_v2.3.html'));
const V22 = loadCore(path.join(ROOT, 'backup', 'VERIFICATION_Live_Economics_v2.2.html'));
const V20 = loadCore(path.join(ROOT, 'backup', 'VERIFICATION_Live_Economics_v2.0.html'));
const V21 = loadCore(path.join(ROOT, 'backup', 'VERIFICATION_Live_Economics_v2.1.html'));

const rub = (k) => (k === null ? null : k / 100);
const K = (r) => Math.round(r * 100);
const plain = (o) => JSON.parse(JSON.stringify(o));

let pass = 0, fail = 0;
const out = [];
function eq(name, actual, expected) { const ok = actual === expected; out.push((ok ? '  ✓ ' : '  ✗ ') + name + (ok ? '' : '  — получено: ' + JSON.stringify(actual) + ', ожидалось: ' + JSON.stringify(expected))); ok ? pass++ : fail++; }
function ok(name, cond, info) { out.push((cond ? '  ✓ ' : '  ✗ ') + name + (cond || info === undefined ? '' : '  — ' + info)); cond ? pass++ : fail++; }
function group(t, fn) { out.push('\n## ' + t); fn(); }

/* Стандарт: 300 мест, 218 билетов × 2 000 ₽, аренда 50 000, свет/звук 20 000, реклама 30 000,
   ансамбль 60 000, звукорежиссёр 15 000 (личных гонораров нет), комиссия 5 %, админ 5 %, налог 6 %, цель — остаток 150 000. */
function base(deal) { const s = plain(VE.defaults()); s.deal = deal || 'rent'; s.marketer.on = false; return s; }
const calc = (s) => VE.compute(s);

group('Аренда: стандартный сценарий', () => {
  const r = calc(base());
  eq('Агент по умолчанию выключен', r.rates.agent, 0);
  eq('Билетная выручка', rub(r.revenue), 436000);
  eq('Билетная комиссия', rub(r.ticketCommission), 21800);
  eq('Аренда', rub(r.rent), 50000);
  eq('Доля площадки = 0', rub(r.venueShare), 0);
  eq('Расходы концерта', rub(r.eventCosts), 100000);
  eq('Ансамбль + звукорежиссёр', rub(r.teamCosts), 75000);
  eq('Администратор', rub(r.adminFee), 21800);
  eq('Налог', rub(r.tax), 26160);
  eq('Все расходы', rub(r.totalExpenses), 244760);
  eq('Остаток (= прежние 91 240 + гонорары 100 000)', rub(r.profit), 191240);
  eq('Безубыточность ⌈175 000 / 1 680⌉', r.breakEven, 105);
  eq('Билетов для остатка 150 000: ⌈325 000 / 1 680⌉', r.targetTickets, 194);
  eq('Контрольная формула', rub(r.controlDiff), 0);
});

group('Аренда + агент 20 % от всей выручки', () => {
  const s = base(); s.agent.on = true; const r = calc(s);
  eq('Агент', rub(r.agentFee), 87200);
  eq('Остаток', rub(r.profit), 104040);
  eq('Безубыточность ⌈175 000 / 1 280⌉', r.breakEven, 137);
  eq('Билетов для цели', r.targetTickets, 254);
});

group('Аренда, агент и админ от чистой выручки', () => {
  const s = base(); s.agent.on = true; s.agent.base = 'net'; s.admin.base = 'net'; const r = calc(s);
  eq('Агент', rub(r.agentFee), 82840);
  eq('Администратор', rub(r.adminFee), 20710);
  eq('Остаток', rub(r.profit), 109490);
  eq('Безубыточность ⌈175 000 / 1 305⌉', r.breakEven, 135);
  eq('Билетов для цели', r.targetTickets, 250);
});

group('Процент площадке 20 %: аренды нет', () => {
  const s = base('share'); const r = calc(s);
  eq('Аренда не учитывается', rub(r.rent), 0);
  eq('Доля площадки 20 % от 436 000', rub(r.venueShare), 87200);
  eq('Расходы концерта (свет/звук + реклама)', rub(r.eventCosts), 50000);
  eq('Чистая выручка = 436 000 − 21 800 − 87 200', rub(r.revenueNet), 327000);
  eq('Остаток: 436 000 − 21 800 − 87 200 − 50 000 − 75 000 − 21 800 − 26 160', rub(r.profit), 154040);
  eq('Безубыточность ⌈125 000 / (2 000 × 0,64)⌉', r.breakEven, 98);
  eq('Билетов для цели ⌈275 000 / 1 280⌉', r.targetTickets, 215);
  eq('Цена билета для цели ⌈275 000 / (218 × 0,64)⌉', r.targetPrice, 1972);
  eq('Значение аренды сохранено в состоянии', s.rent, K(50000));
  eq('Сравнение: на аренде было бы 191 240', rub(r.compare.rentAvailable), 191240);
  eq('Сравнение: разница −37 200', rub(r.compare.diff), -37200);
  eq('Равновыгодная доля = 50 000 / 436 000', r.compare.equalShare, 50000 / 436000);
  // проверка равновыгодной доли: при ~11,47 % оба варианта почти равны
  const s2 = base('share'); s2.venueShareBp = 1147; const a = calc(s2);
  ok('При доле 11,47 % результаты аренды и процента различаются меньше чем на 20 ₽', Math.abs(a.compare.diff) < 2000, rub(a.compare.diff));
  // агент от чистой выручки в режиме процента: база уменьшается и на долю площадки
  const s3 = base('share'); s3.agent.on = true; s3.agent.base = 'net'; const r3 = calc(s3);
  eq('Агент 20 % от чистой (327 000)', rub(r3.agentFee), 65400);
  eq('Равновыгодная доля учитывает агента от чистой', r3.compare.equalShare, 50000 / (436000 * 0.8));
  eq('Контрольная формула (процент + агент от чистой)', Math.abs(r3.controlDiff) < 2, true);
});

group('Резерв 5 %', () => {
  const s = base(); s.reserve.on = true; const r = calc(s);
  eq('Резерв от (100 000 + 75 000)', rub(r.reserve), 8750);
  eq('Остаток до резерва', rub(r.profit), 191240);
  eq('Остаток после резерва', rub(r.available), 182490);
  eq('Безубыточность с резервом ⌈183 750 / 1 680⌉', r.breakEven, 110);
  const s2 = base('share'); s2.reserve.on = true;
  eq('Процент: резерв от 50 000 + 75 000', rub(calc(s2).reserve), 6250);
});

group('Прогноз заполняемости', () => {
  const s = base(); const f = calc(s).forecast;
  [[150, 300000, 77000], [210, 420000, 177800], [270, 540000, 278600], [300, 600000, 329000]].forEach(([n, R, p], i) => {
    eq(n + ' билетов: выручка', rub(f[i].revenue), R);
    eq(n + ' билетов: остаток', rub(f[i].available), p);
  });
  eq('Прогноз не меняет состояние', s.tickets, 218);
  const fs2 = calc(base('share')).forecast;
  eq('Процент, 100 %: 600 000 × (1 − 0,36) − 125 000', rub(fs2[3].available), 259000);
});

group('Прочие проверки из ТЗ', () => {
  let s = base(); s.ensemble.on = false; eq('Без ансамбля: остаток +60 000', rub(calc(s).profit), 251240);
  eq('Без ансамбля: сумма ансамбля сохранена', s.ensemble.cost, K(60000));
  s = base(); s.ensemble.cost = K(40000); eq('Ансамбль 40 000', rub(calc(s).profit), 211240);
  s = base(); s.tickets = 0; let r = calc(s);
  eq('Нулевые продажи: убыток', rub(r.profit), -175000);
  eq('Нулевые продажи: процентные расходы 0', r.adminFee + r.tax + r.ticketCommission + r.venueShare, 0);
  eq('Нулевые продажи: рентабельность не считается', r.margin, null);
  eq('Нулевые продажи: цена для цели не считается', r.targetPrice, null);
  s = base('share'); s.tickets = 0; eq('Процент, нулевые продажи: убыток без аренды', rub(calc(s).profit), -125000);
  s = base(); s.ticketFee.on = false; eq('Комиссия выкл.: остаток', rub(calc(s).profit), 213040);
  ok('Маркетолог в модели 2.4 по умолчанию включён: 5 % от чистой выручки', VE.defaults().marketer.on === true && VE.defaults().marketer.bp === 500 && VE.defaults().marketer.base === 'net');
  ok('Личных гонораров в модели нет', !('evgeny' in base()) && !('ivan' in base()) && !('lineup' in base()));
});

function bruteMin(s, need, limit) {
  for (let n = 0; n <= limit; n++) if (VE.core(Object.assign({}, s, { tickets: n })).available >= need) return n;
  return null;
}

group('Все комбинации: сделка × агент × админ × базы × резерв', () => {
  let combos = 0; const bad = [];
  VE.DEALS.forEach((deal) => [true, false].forEach((agOn) => [true, false].forEach((adOn) => VE.BASES.forEach((ab) => VE.BASES.forEach((db) => [false, true].forEach((resOn) => [null, 'gross', 'net'].forEach((mb) => {
    const s = base(deal);
    s.agent = { on: agOn, bp: 2000, base: ab }; s.admin = { on: adOn, bp: 550, base: db }; s.reserve.on = resOn;
    s.marketer = { on: !!mb, bp: 750, base: mb || 'net' };
    s.tickets = 217; s.ticketPrice = K(1999.5); s.ticketFee.bp = 450; s.venueShareBp = 1750;
    const r = calc(s); combos++;
    const tag = deal + ' агент ' + (agOn ? ab : 'off') + ' / админ ' + (adOn ? db : 'off') + ' / маркетолог ' + (mb || 'off') + (resOn ? ' / резерв' : '');
    const baseOf = (k) => (k === 'gross' ? r.revenue : r.revenueNet);
    if (r.agentFee !== (agOn ? VE.pct(baseOf(ab), 2000) : 0)) bad.push(tag + ': агент');
    if (r.adminFee !== (adOn ? VE.pct(baseOf(db), 550) : 0)) bad.push(tag + ': админ');
    if (r.marketerFee !== (mb ? VE.pct(baseOf(mb), 750) : 0)) bad.push(tag + ': маркетолог');
    if (r.revenueNet !== r.revenue - r.ticketCommission - r.venueShare) bad.push(tag + ': чистая выручка');
    if (r.profit !== r.revenue - r.eventCosts - r.teamCosts - r.ticketCommission - r.venueShare - r.agentFee - r.adminFee - r.marketerFee - r.tax) bad.push(tag + ': прибыль');
    if (Math.abs(r.controlDiff) > 2) bad.push(tag + ': контроль ' + r.controlDiff);
    if (r.breakEven !== bruteMin(s, 0, 5000)) bad.push(tag + ': безубыточность');
    if (r.targetTickets !== bruteMin(s, s.targetProfit, 5000)) bad.push(tag + ': билеты для цели');
    const pOk = (x) => VE.core(Object.assign({}, s, { ticketPrice: x * 100 })).available >= s.targetProfit;
    if (!(pOk(r.targetPrice) && !pOk(r.targetPrice - 1))) bad.push(tag + ': цена для цели');
  })))))));
  ok('Проверено комбинаций: ' + combos + ', расхождений нет', bad.length === 0, bad.slice(0, 8).join('; '));
});

group('Случайные сценарии: минимальность целевых показателей (полный перебор)', () => {
  let seed = 20261201;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const bad = []; let cnt = 0;
  for (let i = 0; i < 400; i++) {
    const s = base(rnd(2) ? 'share' : 'rent');
    s.capacity = 50 + rnd(1500); s.tickets = rnd(s.capacity + 1);
    s.ticketPrice = 50000 + rnd(650001);
    s.rent = rnd(50000001); s.venueShareBp = rnd(121) * 50;
    VE.COST_KEYS.forEach((k) => { s.costs[k] = rnd(3) ? rnd(20000001) : 0; });
    s.engineer = rnd(5000001); s.ensemble = { on: !!rnd(2), cost: rnd(20000001) }; s.extra.other = rnd(2) ? rnd(5000001) : 0;
    s.ticketFee = { on: !!rnd(2), bp: rnd(41) * 50 };
    s.agent = { on: !!rnd(2), bp: rnd(61) * 50, base: VE.BASES[rnd(2)] };
    s.admin = { on: !!rnd(2), bp: rnd(31) * 50 + rnd(2) * 7, base: VE.BASES[rnd(2)] };
    s.marketer = { on: !!rnd(2), bp: rnd(31) * 50, base: VE.BASES[rnd(2)] };
    s.taxBp = rnd(41) * 50; s.reserve = { on: !!rnd(2), bp: rnd(21) * 100 };
    s.targetProfit = rnd(15000001);
    const r = calc(s); cnt++;
    const be = bruteMin(s, 0, 6000), tt = bruteMin(s, s.targetProfit, 6000);
    if (be !== null && r.breakEven !== be) bad.push('#' + i + ' BE ' + r.breakEven + '≠' + be);
    if (tt !== null && r.targetTickets !== tt) bad.push('#' + i + ' target ' + r.targetTickets + '≠' + tt);
    if (r.targetPrice !== null && r.targetPrice < VE.LIMITS.searchRub) {
      const pOk = (x) => VE.core(Object.assign({}, s, { ticketPrice: x * 100 })).available >= s.targetProfit;
      if (!(pOk(r.targetPrice) && (r.targetPrice === 0 || !pOk(r.targetPrice - 1)))) bad.push('#' + i + ' цена');
    }
    ['revenue', 'profit', 'available', 'tax', 'agentFee', 'adminFee', 'marketerFee', 'venueShare'].forEach((k) => { if (!Number.isSafeInteger(r[k])) bad.push('#' + i + ' ' + k); });
  }
  ok('Случайных сценариев: ' + cnt + ', всё совпадает с перебором', bad.length === 0, bad.slice(0, 8).join('; '));
});

group('Округление и границы', () => {
  eq('Половина копейки — вверх', VE.pct(1, 5000), 1);
  let s = base(); s.tickets = 217; s.ticketPrice = K(1999); s.ticketFee.bp = 50;
  eq('0,5 % от 433 783 ₽ = 2 168,92 ₽', rub(calc(s).ticketCommission), 2168.92);
  s = base('share'); s.tickets = 217; s.ticketPrice = K(1999); s.venueShareBp = 1250;
  eq('Доля 12,5 % от 433 783 ₽ = 54 222,875 → 54 222,88 ₽', rub(calc(s).venueShare), 54222.88);
  s = base(); s.capacity = 0; s.tickets = 0; let r = calc(s);
  eq('Вместимость 0: заполняемость не считается', r.occupancy, null);
  eq('Вместимость 0: % безубыточности не считается', r.breakEvenOccupancy, null);
  ok('Вместимость 0: предупреждение', r.warnings.some((w) => w.code === 'beOverCap'));
  s = base(); s.capacity = 100; s.tickets = 100; r = calc(s);
  ok('Не окупается при полном зале: предупреждение', r.warnings.some((w) => w.code === 'beOverCap'));
  s = base('share'); s.venueShareBp = 9000; r = calc(s);
  ok('Нагрузка ≥ 100 % (доля 90 %): цели блокируются', r.rateBlocked && r.breakEven === null && r.warnings.some((w) => w.code === 'rates100'));
  s = base('share'); s.venueShareBp = 10000; s.ticketFee.bp = 500; r = calc(s);
  ok('Доля 100 % + комиссия: чистая выручка не отрицательная', r.revenueNet === 0 && Number.isSafeInteger(r.profit));
  s = base(); s.capacity = 20000; s.tickets = 20000; s.ticketPrice = VE.LIMITS.ticketPrice; s.rent = VE.LIMITS.money; VE.COST_KEYS.forEach((k) => { s.costs[k] = VE.LIMITS.money; });
  ok('Предельные значения: безопасные целые', [calc(s).profit, calc(s).available].every(Number.isSafeInteger));
  s = base(); s.tickets = 301; ok('Продажи сверх вместимости отвергаются', VE.checkState(s).length > 0);
  s = base(); s.rent = -1; ok('Отрицательная аренда отвергается', VE.checkState(s).length > 0);
  s = base(); s.agent.base = 'fee'; ok('База «гонорар» больше не существует', VE.checkState(s).length > 0);
  s = base(); const before = JSON.stringify(s); s.deal = 'share'; calc(s); s.deal = 'rent'; calc(s);
  eq('Переключение аренда ↔ процент не меняет параметры', JSON.stringify(s), before);
});

group('Сценарии 2.2: сохранение и импорт', () => {
  const s = base('share'); s.venueShareBp = 1750; s.costs.transfer = K(12345.67); s.agent = { on: true, bp: 1500, base: 'net' }; s.reserve = { on: true, bp: 300 };
  const sc = plain(VE.makeScenario('Москва / Процент', s));
  eq('Схема v6', sc.schemaVersion, 6);
  const back = VE.parseImport(JSON.stringify(sc));
  ok('Круговой обмен без потерь', back.ok && JSON.stringify(plain(back.scenarios[0].state)) === JSON.stringify(s));
  const t = plain(sc); t.calculated.available = 1e9;
  eq('Сохранённые итоги игнорируются', calc(plain(VE.parseImport(JSON.stringify(t)).scenarios[0].state)).available, calc(s).available);
  ok('Некорректный JSON отклоняется', !VE.parseImport('{x').ok);
  const b1 = plain(sc); b1.inputs.deal = 'external'; ok('Неизвестный тип сделки отклоняется', !VE.parseImport(JSON.stringify(b1)).ok);
  const b2 = plain(sc); b2.inputs.rent = -1; ok('Отрицательная аренда отклоняется', !VE.parseImport(JSON.stringify(b2)).ok);
  const b3 = plain(sc); b3.schemaVersion = 7; ok('Будущая схема отклоняется', !VE.parseImport(JSON.stringify(b3)).ok);
});

const FEES = 10000000;   // Евгений 50 000 + Иван 50 000 по умолчанию, в копейках

group('Маркетолог: контрольный тест ТЗ (SELF, 5 % от выручки после билетной комиссии)', () => {
  // фиксированные расходы проекта 175 000 = ансамбль 60 000 + звукорежиссёр 15 000 + доп. расходы 100 000; цель 50 000
  const s = plain(VE.defaults()); s.extra.other = K(100000); s.targetProfit = K(50000);
  const r = calc(s);
  eq('Маркетолог включён по умолчанию', r.rates.marketer, 500);
  eq('Билетная выручка', rub(r.revenue), 436000);
  eq('Выручка после билетной комиссии', rub(r.revenueNet), 414200);
  eq('Фиксированные расходы проекта', rub(r.teamCosts), 175000);
  eq('Администратор (5 % от полной)', rub(r.adminFee), 21800);
  eq('Вознаграждение маркетолога', rub(r.marketerFee), 20710);
  eq('Общие расходы', rub(r.totalExpenses), 365470);
  eq('Прибыль VERIFICATION', rub(r.profit), 70530);
  eq('Эффективная нагрузка r = 0,05 + 0,05 + 0,05 × 0,95 + 0,06', r.rateEff, 0.2075);
  eq('Точка безубыточности', r.breakEven, 174);
  eq('Билетов для прибыли 50 000', r.targetTickets, 206);
  eq('Контрольная формула', rub(r.controlDiff), 0);
  eq('Рентабельность учитывает маркетолога', r.margin, r.profit / r.revenue);
});

group('Маркетолог: включение, база, независимость от рекламы', () => {
  const s = plain(VE.defaults());
  const on = calc(s);
  s.marketer.on = false; const off = calc(s);
  eq('Отключение: вознаграждение 0', off.marketerFee, 0);
  eq('Отключение: ставка сохранена', s.marketer.bp, 500);
  eq('Отключение: остаток вырос ровно на вознаграждение', off.profit - on.profit, on.marketerFee);
  s.marketer.on = true; eq('Повторное включение: то же вознаграждение', calc(s).marketerFee, on.marketerFee);
  s.marketer.base = 'gross'; eq('База «вся выручка»: 5 % от 436 000', rub(calc(s).marketerFee), 21800);
  s.marketer.base = 'fee'; ok('База «гонорар» недопустима (гонорара в модели нет)', VE.checkState(s).length > 0);
  s.marketer.base = 'gross';
  const a = plain(VE.defaults()), b = plain(VE.defaults()); b.costs.promo += K(10000);
  eq('Рекламный бюджет не влияет на вознаграждение маркетолога', calc(b).marketerFee, calc(a).marketerFee);
  eq('Реклама и маркетолог — разные статьи', calc(a).costs.promo !== calc(a).marketerFee, true);
  const sh = plain(VE.defaults()); sh.deal = 'share';
  eq('Процент площадке: чистая выручка = 436 000 − 21 800 − 87 200; маркетолог 5 %', rub(calc(sh).marketerFee), 16350);
  ok('Процент: безубыточность совпадает с перебором', calc(sh).breakEven === bruteMin(sh, 0, 3000));
  const f = calc(plain(VE.defaults())).forecast[3];
  eq('Прогноз 100 %: маркетолог учтён (5 % от 570 000)', rub(f.revenue - f.profit), 600000 - (600000 - 30000 - 100000 - 75000 - 30000 - 28500 - 36000) );
  const sc = plain(VE.makeScenario('Маркетолог', s));
  ok('Сценарий хранит маркетолога', sc.inputs.marketer && sc.inputs.marketer.enabled === true && sc.inputs.marketer.base === 'gross');
  const back = VE.parseImport(JSON.stringify(sc));
  ok('Импорт сценария 2.4 восстанавливает маркетолога', back.ok && JSON.stringify(plain(back.scenarios[0].state).marketer) === JSON.stringify(s.marketer));
  ok('Сброс: значения по умолчанию', JSON.stringify(plain(VE.defaults()).marketer) === JSON.stringify({ on: true, bp: 500, base: 'net' }));
});

group('Миграция 2.3 (настоящее ядро 2.3): маркетолог выключен, результат прежний', () => {
  [['аренда', (x) => x], ['процент + агент от чистой + резерв', (x) => { x.deal = 'share'; x.agent = { on: true, bp: 2000, base: 'net' }; x.reserve.on = true; return x; }]].forEach(([name, f]) => {
    const s23 = f(plain(V23.defaults()));
    const imp = VE.parseImport(JSON.stringify(V23.makeScenario('2.3 / ' + name, s23)));
    ok(name + ': импорт принят', imp.ok, imp.errors && imp.errors.join('; '));
    if (!imp.ok) return;
    const st = plain(imp.scenarios[0].state), r24 = calc(st), r23 = V23.compute(s23);
    eq(name + ': маркетолог выключен', st.marketer.on, false);
    eq(name + ': остаток как в 2.3', r24.available, r23.available);
    eq(name + ': безубыточность как в 2.3', r24.breakEven, r23.breakEven);
    eq(name + ': билеты для цели как в 2.3', r24.targetTickets, r23.targetTickets);
    ok(name + ': пояснение', imp.notes.some((n) => n.indexOf('Маркетолог отключён') >= 0));
  });
});

group('Миграция 2.2 (настоящее ядро 2.2)', () => {
  [['аренда', (x) => x], ['процент', (x) => { x.deal = 'share'; return x; }], ['COMPACT, агент от чистой, резерв', (x) => { x.lineup = 'compact'; x.agent = { on: true, bp: 2000, base: 'net' }; x.reserve.on = true; return x; }],
   ['Евгений 70 000, Иван 30 000', (x) => { x.evgeny = 7000000; x.ivan = 3000000; return x; }]].forEach(([name, f]) => {
    const s22 = f(plain(V22.defaults()));
    const imp = VE.parseImport(JSON.stringify(V22.makeScenario('2.2 / ' + name, s22)));
    ok(name + ': импорт принят', imp.ok, imp.errors && imp.errors.join('; '));
    if (!imp.ok) return;
    const st = plain(imp.scenarios[0].state), r23 = calc(st), r22 = V22.compute(s22);
    eq(name + ': ансамбль = цена выбранного состава', st.ensemble.cost, s22.strings[s22.lineup]);
    eq(name + ': остаток до резерва = прибыль 2.2 + личные гонорары', r23.profit, r22.profit + s22.evgeny + s22.ivan);
    ok(name + ': пояснение о гонорарах', imp.notes.some((n) => n.indexOf('Евгения и Ивана') >= 0));
    eq(name + ': тип сделки сохранён', st.deal, s22.deal);
  });
});

group('Миграция 2.1 (настоящее ядро 2.1)', () => {
  [['SELF без агента', (x) => { x.mode = 'self'; return x; }],
   ['SELF агент и админ от чистой, резерв 5 %', (x) => { x.mode = 'self'; x.agent.self = { on: true, bp: 2000, base: 'net' }; x.admin.self.base = 'net'; return x; }],
   ['SELF с транспортом, проживанием и прочим', (x) => { x.mode = 'self'; x.org.transport = 1500000; x.org.lodging = 800000; x.org.other = 300000; return x; }]].forEach(([name, f]) => {
    const s21 = f(plain(V21.defaults()));
    const imp = VE.parseImport(JSON.stringify(V21.makeScenario('2.1 / ' + name, s21)));
    ok(name + ': импорт принят', imp.ok, imp.errors && imp.errors.join('; '));
    if (!imp.ok) return;
    const r23 = calc(plain(imp.scenarios[0].state)), r21 = V21.compute(s21);
    eq(name + ': остаток = остаток 2.1 + личные гонорары', r23.available, r21.projectAvailable + FEES);
  });
  const ie = VE.parseImport(JSON.stringify(V21.makeScenario('2.1 EXTERNAL', plain(V21.defaults()))));
  ok('EXTERNAL-сценарий 2.1 импортируется с пояснением', ie.ok && ie.notes.some((n) => n.indexOf('EXTERNAL') >= 0));
  const st = plain(ie.scenarios[0].state);
  eq('Аренда = прежняя аренда площадки', st.rent, K(50000));
  eq('Свет и звук = прежнее техобеспечение', st.costs.tech, K(20000));
});

group('Миграция 2.0 (настоящее ядро 2.0)', () => {
  [['SELF без агента', (x) => { x.mode = 'self'; return x; }], ['SELF с агентом', (x) => { x.mode = 'self'; x.agent.on.self = true; return x; }]].forEach(([name, f]) => {
    const s20 = f(plain(V20.defaults()));
    const imp = VE.parseImport(JSON.stringify(V20.makeScenario('2.0 / ' + name, s20)));
    ok(name + ': импорт принят', imp.ok, imp.errors && imp.errors.join('; '));
    if (!imp.ok) return;
    eq(name + ': остаток = прибыль 2.0 + личные гонорары', rub(calc(plain(imp.scenarios[0].state)).profit), r20p(s20) + 100000);
  });
  function r20p(x) { return V20.compute(x).projectProfit / V20.U_PER_RUB; }
});

group('Миграция 1.1', () => {
  const mi = VE.parseImport(JSON.stringify({ name: 'Старый', tickets: 218, capacity: 300, price: 2000, costs: 100000, strings: 60000, engineer: 15000, evgeny: 50000, ivan: 50000, admin: 5, tax: 6 }));
  ok('Импорт принят', mi.ok, mi.errors && mi.errors.join('; '));
  const st = plain(mi.scenarios[0].state);
  eq('Общие расходы → «Прочее»', st.costs.other, K(100000));
  eq('Струнные → ансамбль', st.ensemble.cost, K(60000));
  eq('Аренда = 0', st.rent, 0);
  eq('Комиссия отключена', st.ticketFee.on, false);
  ok('Отрицательное значение отклоняется', !VE.parseImport(JSON.stringify({ tickets: 200, price: -1, costs: 5 })).ok);
});

console.log(out.join('\n'));
console.log('\nИтого: ' + pass + ' пройдено, ' + fail + ' не пройдено');
process.exit(fail ? 1 : 0);
