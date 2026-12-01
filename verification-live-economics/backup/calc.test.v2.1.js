#!/usr/bin/env node
/*
 * Автотесты расчётного модуля VERIFICATION / LIVE ECONOMICS 2.1.
 * Ядро извлекается из HTML (блок CALC-CORE), то есть проверяется ровно тот код, что работает в приложении.
 * Для проверки миграции используется настоящее ядро версии 2.0 из backup/.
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
const ROOT = path.join(__dirname, '..');  // запускать из backup/
const VE = loadCore(path.join(ROOT, 'backup', 'VERIFICATION_Live_Economics_v2.1.html'));
const V20 = loadCore(path.join(ROOT, 'backup', 'VERIFICATION_Live_Economics_v2.0.html'));

const rub = (k) => (k === null ? null : k / 100);   // копейки → рубли
const K = (r) => Math.round(r * 100);
const plain = (o) => JSON.parse(JSON.stringify(o)); // объект из vm-контекста → обычный

let pass = 0, fail = 0;
const out = [];
function eq(name, actual, expected) { const ok = actual === expected; out.push((ok ? '  ✓ ' : '  ✗ ') + name + (ok ? '' : '  — получено: ' + JSON.stringify(actual) + ', ожидалось: ' + JSON.stringify(expected))); ok ? pass++ : fail++; }
function ok(name, cond, info) { out.push((cond ? '  ✓ ' : '  ✗ ') + name + (cond || info === undefined ? '' : '  — ' + info)); cond ? pass++ : fail++; }
function group(t, fn) { out.push('\n## ' + t); fn(); }

function base(mode) { const s = plain(VE.defaults()); s.mode = mode || 'external'; return s; }
const calc = (s) => VE.compute(s);

/* ===================== Обязательные тесты (раздел 24) ===================== */

group('Тест №1. EXTERNAL, агент и администратор от гонорара', () => {
  const r = calc(base());
  eq('Билетная выручка', rub(r.revenue), 436000);
  eq('Билетная комиссия', rub(r.ticketCommission), 21800);
  eq('Выручка после комиссии', rub(r.revenueNet), 414200);
  eq('Прибыль организатора', rub(r.orgProfit), 14200);
  eq('Безубыточность организатора', r.orgBreakEven, 211);
  eq('Фиксированные расходы проекта', rub(r.fixedProject), 175000);
  eq('Агент', rub(r.agentFee), 60000);
  eq('Администратор', rub(r.adminFee), 15000);
  eq('Налог', rub(r.tax), 18000);
  eq('Прибыль VERIFICATION', rub(r.projectProfit), 32000);
  eq('Минимальный гонорар', r.minFee, 253624);
  eq('Рекомендуемый гонорар', r.recFee, 326087);
  eq('Максимальный гонорар', r.maxFee, 314200);
  eq('Зона существует', r.zone, true);
  eq('Рекомендуемый гонорар вне зоны', r.targetInZone, false);
});

group('Тест №2. SELF без агента, администратор от полной выручки', () => {
  const r = calc(base('self'));
  eq('Агент выключен по умолчанию', r.rates.agent, 0);
  eq('База администратора по умолчанию — полная выручка', r.adminBaseKind, 'gross');
  eq('Билетная выручка', rub(r.revenue), 436000);
  eq('Билетная комиссия', rub(r.ticketCommission), 21800);
  eq('Администратор', rub(r.adminFee), 21800);
  eq('Налог', rub(r.tax), 26160);
  eq('Общие расходы', rub(r.totalExpenses), 344760);
  eq('Прибыль проекта', rub(r.projectProfit), 91240);
  eq('Безубыточность', r.breakEven, 164);
  eq('Билетов для желаемой прибыли', r.targetTickets, 194);
  eq('Контрольная формула', rub(r.controlDiff), 0);
  eq('Гонорар не вычитается', r.fee, 0);
});

group('Тест №3. SELF с агентом от полной выручки', () => {
  const s = base('self'); s.agent.self.on = true;
  const r = calc(s);
  eq('База агента при ручном включении — полная выручка', r.agentBaseKind, 'gross');
  eq('Агент', rub(r.agentFee), 87200);
  eq('Прибыль проекта', rub(r.projectProfit), 4040);
  eq('Безубыточность', r.breakEven, 215);
  eq('Билетов для желаемой прибыли', r.targetTickets, 254);
});

group('Тест №4. SELF, комиссии от выручки после билетной комиссии', () => {
  const s = base('self'); s.agent.self.on = true; s.agent.self.base = 'net'; s.admin.self.base = 'net';
  const r = calc(s);
  eq('Агент', rub(r.agentFee), 82840);
  eq('Администратор', rub(r.adminFee), 20710);
  eq('Налог (от полной выручки)', rub(r.tax), 26160);
  eq('Прибыль проекта', rub(r.projectProfit), 9490);
  eq('Безубыточность', r.breakEven, 211);
  eq('Билетов для желаемой прибыли', r.targetTickets, 250);
  eq('Эффективная нагрузка 34,75%', r.rateEff, 0.3475);
});

group('Тест №5. EXTERNAL, агент от выручки после комиссии', () => {
  const s = base(); s.agent.external.base = 'net';
  const r = calc(s);
  eq('Агент', rub(r.agentFee), 82840);
  eq('Администратор (от гонорара)', rub(r.adminFee), 15000);
  eq('Прибыль проекта', rub(r.projectProfit), 9160);
  eq('q = налог + администратор = 11%', r.q, 1100);
  eq('F = агент', rub(r.F), 82840);
  eq('Минимальный гонорар', r.minFee, 289708);
  eq('Рекомендуемый гонорар', r.recFee, 345888);
  eq('Прибыль организатора', rub(r.orgProfit), 14200);
  eq('Смена базы агента не меняет базу администратора', s.admin.external.base, 'fee');
});

group('Тест №6. Резерв 5% в EXTERNAL', () => {
  const s = base(); s.reserve.org.on = true; s.reserve.project.on = true;
  const r = calc(s);
  eq('Резерв организатора', rub(r.reserveOrg), 5000);
  eq('Резерв проекта', rub(r.reserveProject), 8750);
  eq('Прибыль организатора до резерва', rub(r.orgProfit), 14200);
  eq('Остаток организатора после резерва', rub(r.orgAvailable), 9200);
  eq('Прибыль проекта до резерва', rub(r.projectProfit), 32000);
  eq('Остаток проекта после резерва', rub(r.projectAvailable), 23250);
  eq('Мин. гонорар с резервом: ⌈183 750 / 0,69⌉', r.minFee, 266305);
  eq('Макс. гонорар с резервом: 414 200 − 100 000 − 5 000', r.maxFee, 309200);
  eq('Безубыточность организатора с резервом: ⌈405 000 / 1 900⌉', r.orgBreakEven, 214);
  eq('Разница с целью считается от остатка', rub(r.profitGap), 23250 - 50000);
});

group('Тест №7. Резерв 5% в SELF, без агента', () => {
  const s = base('self'); s.reserve.self.on = true;
  const r = calc(s);
  eq('Общий резерв', rub(r.reserveSelf), 13750);
  eq('Прибыль до резерва', rub(r.projectProfit), 91240);
  eq('Остаток после резерва', rub(r.projectAvailable), 77490);
  eq('Безубыточность с резервом', r.breakEven, 172);
  eq('Резерв не начисляется на налог и комиссии (база = O + C)', rub(r.reserveSelf), (100000 + 175000) * 0.05);
});

group('Тест №8. Прогноз заполняемости', () => {
  const rows = [[5000, 150, 300000, -115000, -23000], [7000, 210, 420000, -1000, 77800], [9000, 270, 540000, 113000, 178600], [10000, 300, 600000, 170000, 229000]];
  const se = base(), ss = base('self');
  const fe = calc(se).forecast, fs2 = calc(ss).forecast;
  rows.forEach(([occ, n, R, org, self], i) => {
    const p = occ / 100 + '%';
    eq(p + ': билеты', fe[i].tickets, n);
    eq(p + ': выручка', rub(fe[i].revenue), R);
    eq(p + ': остаток внешнего организатора', rub(fe[i].orgAvailable), org);
    eq(p + ': прибыль SELF без агента', rub(fs2[i].projectAvailable), self);
  });
  eq('Прогноз не меняет основное состояние', se.tickets, 218);
  eq('Основной расчёт не зависит от прогноза', rub(calc(se).orgProfit), 14200);
  const s = base(); s.capacity = 333; const f = calc(s).forecast;
  eq('Округление вниз: 333 × 70% = 233', f[1].tickets, 233);
  eq('Округление вниз: 333 × 90% = 299', f[2].tickets, 299);
});

group('Тест №9. Сравнение гонораров', () => {
  [[200000, -37000, 114200], [250000, -2500, 64200], [300000, 32000, 14200],
   [350000, 66500, -35800], [400000, 101000, -85800], [450000, 135500, -135800]].forEach(([g, pp, po]) => {
    const s = base(); s.fee = K(g); const r = calc(s);
    eq(g + ' ₽ → прибыль проекта', rub(r.projectProfit), pp);
    eq(g + ' ₽ → прибыль организатора', rub(r.orgProfit), po);
  });
});

group('Тест №10. Сокращённый состав', () => {
  const s = base(); s.lineup = 'compact';
  eq('Прибыль EXTERNAL', rub(calc(s).projectProfit), 52000);
  s.mode = 'self';
  eq('Прибыль SELF без агента', rub(calc(s).projectProfit), 111240);
  eq('Стоимость FULL хранится отдельно', s.strings.full, K(60000));
});

group('Тест №11. Гонорар Евгения 60 000 ₽', () => {
  const s = base(); s.evgeny = K(60000); const r = calc(s);
  eq('Прибыль проекта', rub(r.projectProfit), 22000);
  eq('Иван без изменений', rub(r.ivan), 50000);
});

group('Тест №12. Билетная комиссия отключена', () => {
  const s = base(); s.ticketFee.on = false; const r = calc(s);
  eq('Прибыль организатора', rub(r.orgProfit), 36000);
  eq('Безубыточность организатора', r.orgBreakEven, 200);
  eq('Прибыль проекта', rub(r.projectProfit), 32000);
  eq('Ставка сохранена', s.ticketFee.bp, 500);
});

group('Тест №13. Нулевые продажи', () => {
  const s = base(); s.tickets = 0; let r = calc(s);
  eq('EXTERNAL убыток организатора', rub(r.orgProfit), -400000);
  eq('EXTERNAL прибыль проекта', rub(r.projectProfit), 32000);
  eq('EXTERNAL рентабельность организатора — прочерк', r.orgMargin, null);
  s.mode = 'self'; r = calc(s);
  eq('SELF убыток', rub(r.projectProfit), -275000);
  eq('SELF процентные расходы от выручки', rub(r.adminFee + r.agentFee + r.tax + r.ticketCommission), 0);
  eq('SELF рентабельность не рассчитывается', r.projectMargin, null);
  eq('SELF цена билета при N = 0 не рассчитывается', r.targetPrice, null);
});

/* ===================== Дополнительные тесты ===================== */

/* независимые эталоны полным перебором */
function bruteMinTickets(s, field, need, limit) {
  for (let n = 0; n <= limit; n++) { const c = VE.core(Object.assign({}, s, { tickets: n })); if (c[field] >= need) return n; }
  return null;
}
function feeOk(s, rubFee, need) { return VE.core(Object.assign({}, s, { fee: rubFee * 100 })).projectAvailable >= need; }

group('Все комбинации баз комиссий (вкл/выкл × базы × режимы)', () => {
  let combos = 0, bad = [];
  ['external', 'self'].forEach((m) => {
    const bases = VE.BASES[m];
    [true, false].forEach((agOn) => [true, false].forEach((adOn) => bases.forEach((ab) => bases.forEach((db) => [false, true].forEach((resOn) => {
      const s = base(m);
      s.agent[m] = { on: agOn, bp: 2000, base: ab }; s.admin[m] = { on: adOn, bp: 550, base: db };
      s.reserve.org.on = resOn; s.reserve.project.on = resOn; s.reserve.self.on = resOn;
      s.tickets = 217; s.ticketPrice = K(1999.5); s.ticketFee.bp = 450;
      const r = calc(s); combos++;
      const tag = m + ' агент ' + (agOn ? ab : 'off') + ' / админ ' + (adOn ? db : 'off') + (resOn ? ' / резерв' : '');
      const baseOf = (k) => (k === 'fee' ? r.fee : k === 'gross' ? r.revenue : r.revenueNet);
      if (r.agentFee !== (agOn ? VE.pct(baseOf(ab), 2000) : 0)) bad.push(tag + ': агент');
      if (r.adminFee !== (adOn ? VE.pct(baseOf(db), 550) : 0)) bad.push(tag + ': админ');
      if (m === 'external') {
        if (r.projectProfit !== r.fee - r.fixedProject - r.agentFee - r.adminFee - r.tax) bad.push(tag + ': прибыль проекта');
        if (r.orgProfit !== r.revenue - r.ticketCommission - r.fee - r.orgCosts) bad.push(tag + ': прибыль организатора');
        if (!(feeOk(s, r.minFee, 0) && !feeOk(s, r.minFee - 1, 0))) bad.push(tag + ': минимальность MinFee');
        if (!(feeOk(s, r.recFee, s.targetProfit) && !feeOk(s, r.recFee - 1, s.targetProfit))) bad.push(tag + ': минимальность RecFee');
        if (r.orgBreakEven !== bruteMinTickets(s, 'orgAvailable', 0, 5000)) bad.push(tag + ': безубыточность организатора');
        // формула 15.3 совпадает с проверенным значением в пределах 1 ₽ (округление статей до копеек)
        if (Math.abs(r.minFee - r.minFeeTheory) > 1) bad.push(tag + ': MinFee далеко от формулы');
      } else {
        if (r.projectProfit !== r.revenue - r.orgCosts - r.fixedProject - r.ticketCommission - r.agentFee - r.adminFee - r.tax) bad.push(tag + ': прибыль SELF');
        if (Math.abs(r.controlDiff) > 2) bad.push(tag + ': контрольная формула ' + r.controlDiff);
        if (r.breakEven !== bruteMinTickets(s, 'projectAvailable', 0, 5000)) bad.push(tag + ': безубыточность');
        if (r.targetTickets !== bruteMinTickets(s, 'projectAvailable', s.targetProfit, 5000)) bad.push(tag + ': билеты для цели');
        const pOk = (x) => VE.core(Object.assign({}, s, { ticketPrice: x * 100 })).projectAvailable >= s.targetProfit;
        if (!(pOk(r.targetPrice) && !pOk(r.targetPrice - 1))) bad.push(tag + ': минимальность цены билета');
      }
    })))));
  });
  ok('Проверено комбинаций: ' + combos + ', расхождений нет', bad.length === 0, bad.slice(0, 8).join('; '));
});

group('Случайные сценарии: минимальность целевых показателей (полный перебор)', () => {
  let seed = 20261201;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const bad = []; let cnt = 0;
  for (let i = 0; i < 300; i++) {
    const m = rnd(2) ? 'self' : 'external';
    const s = base(m);
    s.capacity = 50 + rnd(1500); s.tickets = rnd(s.capacity + 1);
    s.ticketPrice = 50000 + rnd(650001);             // 500–7000 ₽ с копейками
    s.fee = rnd(80000001);
    ['venue', 'promo', 'tech', 'transport', 'lodging', 'other'].forEach((k) => { s.org[k] = rnd(3) ? rnd(20000001) : 0; });
    s.engineer = rnd(5000001); s.evgeny = rnd(10000001); s.ivan = rnd(10000001); s.extra.other = rnd(2) ? rnd(5000001) : 0;
    s.ticketFee = { on: !!rnd(2), bp: rnd(41) * 50 };
    const bs = VE.BASES[m];
    s.agent[m] = { on: !!rnd(2), bp: rnd(61) * 50, base: bs[rnd(bs.length)] };
    s.admin[m] = { on: !!rnd(2), bp: rnd(31) * 50 + rnd(2) * 7, base: bs[rnd(bs.length)] };
    s.taxBp = rnd(41) * 50;
    s.reserve.org = { on: !!rnd(2), bp: rnd(21) * 100 }; s.reserve.project = { on: !!rnd(2), bp: rnd(21) * 100 }; s.reserve.self = { on: !!rnd(2), bp: rnd(21) * 100 };
    s.targetProfit = rnd(15000001);
    const r = calc(s); cnt++;
    if (m === 'external') {
      if (r.minFee !== null && !(feeOk(s, r.minFee, 0) && (r.minFee === 0 || !feeOk(s, r.minFee - 1, 0)))) bad.push('#' + i + ' MinFee');
      if (r.recFee !== null && !(feeOk(s, r.recFee, s.targetProfit) && (r.recFee === 0 || !feeOk(s, r.recFee - 1, s.targetProfit)))) bad.push('#' + i + ' RecFee');
      const mf = VE.core(Object.assign({}, s, { fee: r.maxFee * 100 })), mf1 = VE.core(Object.assign({}, s, { fee: (r.maxFee + 1) * 100 }));
      if (r.maxFee >= 0 && !(mf.orgAvailable >= 0 && mf1.orgAvailable < 0)) bad.push('#' + i + ' MaxFee');
      const be = bruteMinTickets(s, 'orgAvailable', 0, 6000);
      if (be !== null && r.orgBreakEven !== be) bad.push('#' + i + ' BE org ' + r.orgBreakEven + '≠' + be);
    } else {
      const be = bruteMinTickets(s, 'projectAvailable', 0, 6000);
      if (be !== null && r.breakEven !== be) bad.push('#' + i + ' BE ' + r.breakEven + '≠' + be);
      const tt = bruteMinTickets(s, 'projectAvailable', s.targetProfit, 6000);
      if (tt !== null && r.targetTickets !== tt) bad.push('#' + i + ' target ' + r.targetTickets + '≠' + tt);
      if (r.rateBlocked !== (r.breakEven === null)) bad.push('#' + i + ' blocked');
    }
    ['revenue', 'projectProfit', 'projectAvailable', 'tax', 'agentFee', 'adminFee'].forEach((k) => { if (!Number.isSafeInteger(r[k])) bad.push('#' + i + ' ' + k + ' не целое'); });
  }
  ok('Случайных сценариев: ' + cnt + ', все показатели минимальны и совпадают с перебором', bad.length === 0, bad.slice(0, 8).join('; '));
});

group('Округление до копеек', () => {
  eq('Половина копейки — вверх: 1 коп × 50%', VE.pct(1, 5000), 1);
  eq('Меньше половины — вниз: 1 коп × 49,99%', VE.pct(1, 4999), 0);
  const s = base(); s.tickets = 217; s.ticketPrice = K(1999); s.ticketFee.bp = 50;
  const r = calc(s);
  eq('Комиссия 0,5% от 433 783 ₽ = 2 168,915 → 2 168,92 ₽', rub(r.ticketCommission), 2168.92);
  eq('Выручка после комиссии из округлённой комиссии', rub(r.revenueNet), 433783 - 2168.92);
  eq('Прибыль организатора из округлённых статей', r.orgProfit, r.revenue - r.ticketCommission - r.fee - r.orgCosts);
  const s2 = base('self'); s2.tickets = 217; s2.ticketPrice = K(1999); s2.admin.self.base = 'net'; s2.admin.self.bp = 550;
  const r2 = calc(s2);
  eq('Админ 5,5% от выручки после комиссии округлён до копейки', r2.adminFee, VE.pct(r2.revenueNet, 550));
  ok('Все суммы — целые копейки', [r2.adminFee, r2.tax, r2.ticketCommission, r2.projectProfit].every(Number.isInteger));
  // граница округления: C = 69 000, 31% → ровно 100 000, не 100 001
  const s3 = base(); s3.strings.full = 0; s3.engineer = 0; s3.evgeny = K(34500); s3.ivan = K(34500);
  const r3 = calc(s3);
  eq('Мин. гонорар ровно 100 000 ₽ (без лишнего рубля)', r3.minFee, 100000);
  s3.fee = K(100000); eq('Прибыль при нём ровно 0', calc(s3).projectProfit, 0);
});

group('Граничные значения', () => {
  let s = base(); s.capacity = 0; s.tickets = 0; let r = calc(s);
  eq('Нулевая вместимость: заполняемость не рассчитывается', r.occupancy, null);
  eq('Нулевая вместимость: % для безубыточности не рассчитывается', r.breakEvenOccupancy, null);
  ok('Нулевая вместимость: прогноз — 0 билетов', r.forecast.every((f) => f.tickets === 0));
  ok('Нулевая вместимость: предупреждение о безубыточности', r.warnings.some((w) => w.code === 'beOverCap'));

  s = base(); s.fee = 0; r = calc(s);
  eq('Нулевой гонорар: рентабельность не рассчитывается', r.projectMargin, null);
  eq('Нулевой гонорар: прибыль = −C', rub(r.projectProfit), -175000);

  s = base(); s.admin.external.bp = 550; s.agent.external.bp = 2050; s.taxBp = 650; r = calc(s);
  eq('Дробные ставки: мин. гонорар ⌈175 000 / 0,675⌉', r.minFee, 259260);

  s = base(); ['venue', 'promo', 'tech', 'transport', 'lodging', 'other'].forEach((k) => { s.org[k] = VE.LIMITS.money; });
  s.capacity = 20000; s.tickets = 20000; s.ticketPrice = VE.LIMITS.ticketPrice; s.fee = VE.LIMITS.money;
  r = calc(s); ok('Предельные значения EXTERNAL: целые без переполнения', [r.revenue, r.orgProfit, r.projectProfit, r.maxFee].every(Number.isSafeInteger));
  s.mode = 'self'; s.agent.self.on = true; r = calc(s);
  ok('Предельные значения SELF: целые', [r.projectProfit, r.projectAvailable].every(Number.isSafeInteger));

  s = base('self'); s.capacity = 150; s.tickets = 150; r = calc(s);
  ok('Недостижимая заполняемость: предупреждение', r.warnings.some((w) => w.code === 'beOverCap'));
  ok('Заполняемость для безубыточности > 100%', r.breakEvenOccupancy > 1);
  s.capacity = 180; s.tickets = 170; r = calc(s);
  ok('Недостижимая цель: предупреждение', r.warnings.some((w) => w.code === 'targetOverCap'));

  s = base(); s.tickets = 150; r = calc(s);
  eq('Нет зоны компромисса', r.zone, false);
  ok('Нет зоны: предупреждение', r.warnings.some((w) => w.code === 'noZone'));
  s = base(); s.tickets = 20; r = calc(s);
  ok('MaxFee < 0: «организатор не окупает даже собственные расходы»', r.maxFee < 0 && r.warnings.some((w) => w.code === 'orgNegative'));

  s = base(); s.agent.external.bp = 5000; s.admin.external.bp = 3000; s.taxBp = 2000; r = calc(s);
  ok('EXTERNAL нагрузка от гонорара 100%: мин. гонорар блокируется', r.minFee === null && r.warnings.some((w) => w.code === 'rates100'));
  s.agent.external.base = 'gross'; r = calc(s);
  ok('Если агент считается от выручки, q < 100% — расчёт возможен', r.minFee !== null);
  s = base('self'); s.agent.self.on = true; s.agent.self.bp = 6000; s.admin.self.bp = 2500; s.taxBp = 1000; r = calc(s);
  ok('SELF нагрузка ≥ 100%: безубыточность блокируется', r.breakEven === null && r.rateBlocked);
  s.agent.self.base = 'net'; r = calc(s);
  ok('SELF от чистой выручки эффективная нагрузка < 100%', !r.rateBlocked && r.breakEven !== null);

  s = base(); s.tickets = 301;
  ok('Продажи сверх вместимости отвергаются', VE.checkState(s).some((e) => e.indexOf('больше вместимости') >= 0));
  let threw = false; try { calc(s); } catch (e) { threw = true; } ok('…и не рассчитываются', threw);
  s = base(); s.fee = -1; ok('Отрицательный гонорар отвергается', VE.checkState(s).length > 0);
  s = base(); s.taxBp = NaN; ok('NaN отвергается', VE.checkState(s).length > 0);
  s = base(); s.agent.self.base = 'fee'; ok('База «гонорар» в SELF отвергается', VE.checkState(s).length > 0);
});

group('Переключение режимов и независимость настроек', () => {
  const s = base(); const before = JSON.stringify(s);
  s.mode = 'self'; calc(s); s.mode = 'external'; calc(s);
  eq('Переключение не меняет параметры', JSON.stringify(s), before);
  eq('Агент EXTERNAL вкл / SELF выкл', s.agent.external.on + '/' + s.agent.self.on, 'true/false');
  eq('Базы по умолчанию: агент fee/gross', s.agent.external.base + '/' + s.agent.self.base, 'fee/gross');
  eq('Базы по умолчанию: админ fee/gross', s.admin.external.base + '/' + s.admin.self.base, 'fee/gross');
  s.agent.self.bp = 1500; s.mode = 'external';
  eq('Ставка агента SELF не влияет на EXTERNAL', rub(calc(s).agentFee), 60000);
  eq('Резервы по умолчанию отключены', [s.reserve.org.on, s.reserve.project.on, s.reserve.self.on].join(), 'false,false,false');
  const r = calc(s), f = r.forecast.map((x) => x.tickets).join();
  eq('Прогноз не изменил продажи', s.tickets, 218);
  eq('Прогноз детерминирован', calc(s).forecast.map((x) => x.tickets).join(), f);
});

group('Сценарии: сохранение, импорт, версии', () => {
  const s = base('self'); s.fee = K(302123.45); s.taxBp = 650; s.lineup = 'compact'; s.strings.compact = K(42000);
  s.agent.self = { on: true, bp: 1750, base: 'net' }; s.admin.external.base = 'gross'; s.reserve.self = { on: true, bp: 700 };
  const sc = plain(VE.makeScenario('Москва / Самостоятельный концерт', s));
  eq('Схема v3 (2.1)', sc.schemaVersion, 3);
  ok('Даты и итоговый снимок', !!sc.createdAt && !!sc.updatedAt && sc.calculated && typeof sc.calculated.projectAvailable === 'number');
  const back = VE.parseImport(JSON.stringify(sc));
  ok('Круговой обмен без потерь (включая копейки, базы и резервы)', back.ok && JSON.stringify(plain(back.scenarios[0].state)) === JSON.stringify(s));
  const t = plain(sc); t.calculated.projectAvailable = 999999999;
  const ti = VE.parseImport(JSON.stringify(t));
  eq('Сохранённые итоги игнорируются', calc(plain(ti.scenarios[0].state)).projectAvailable, calc(s).projectAvailable);
  ok('Некорректный JSON отклоняется', !VE.parseImport('{oops').ok);
  const neg = plain(sc); neg.inputs.fee = -5; ok('Отрицательное значение отклоняет импорт', !VE.parseImport(JSON.stringify(neg)).ok);
  const bb = plain(sc); bb.inputs.commissions.self.agent.base = 'fee'; ok('Недопустимая база в SELF отклоняется', !VE.parseImport(JSON.stringify(bb)).ok);
  const ov = plain(sc); ov.inputs.tickets = 999; ok('Продажи сверх вместимости в файле отклоняются', !VE.parseImport(JSON.stringify(ov)).ok);
  const fut = plain(sc); fut.schemaVersion = 4; ok('Будущая версия схемы отклоняется', !VE.parseImport(JSON.stringify(fut)).ok);
  ok('Пакет сценариев', VE.parseImport(JSON.stringify({ scenarios: [sc, plain(VE.makeScenario('Тверь', base()))] })).scenarios.length === 2);
});

group('Миграция версии 2.0 (настоящие файлы ядра 2.0)', () => {
  const cases = [
    ['EXTERNAL стандарт', (s) => s],
    ['SELF без агента', (s) => { s.mode = 'self'; return s; }],
    ['SELF с агентом', (s) => { s.mode = 'self'; s.agent.on.self = true; return s; }],
    ['COMPACT, Евгений 60 000, дробные ставки', (s) => { s.lineup = 'compact'; s.evgeny = 6000000; s.taxBp = 650; s.admin.bp = 550; return s; }],
    ['Комиссия выкл., админ выкл.', (s) => { s.ticketFee.on = false; s.admin.on = false; return s; }]
  ];
  cases.forEach(([name, f]) => {
    const s20 = f(plain(V20.defaults()));
    const file = JSON.stringify(V20.makeScenario('2.0 / ' + name, s20));
    const imp = VE.parseImport(file);
    ok(name + ': импорт принят', imp.ok, imp.errors && imp.errors.join('; '));
    if (!imp.ok) return;
    const st = plain(imp.scenarios[0].state), r21 = calc(st), r20 = V20.compute(s20);
    eq(name + ': прибыль проекта совпадает с 2.0', rub(r21.projectProfit), r20.projectProfit / V20.U_PER_RUB);
    if (s20.mode === 'external') {
      eq(name + ': прибыль организатора совпадает', rub(r21.orgProfit), r20.orgProfit / V20.U_PER_RUB);
      eq(name + ': мин. гонорар совпадает', r21.minFee, r20.minFee);
      eq(name + ': рек. гонорар совпадает', r21.recFee, r20.recFee);
    } else {
      eq(name + ': безубыточность совпадает', r21.breakEven, r20.breakEven);
      eq(name + ': билеты для цели совпадают', r21.targetTickets, r20.targetTickets);
    }
    ok(name + ': резервы отключены', !st.reserve.org.on && !st.reserve.project.on && !st.reserve.self.on);
    eq(name + ': базы — fee / gross', st.agent.external.base + '/' + st.agent.self.base + '/' + st.admin.external.base + '/' + st.admin.self.base, 'fee/gross/fee/gross');
  });
});

group('Миграция версии 1.1', () => {
  const v1 = { name: 'Москва / Полный состав', tickets: 218, capacity: 300, price: 2000, fee: 300000, costs: 100000,
    strings: 60000, engineer: 15000, evgeny: 50000, ivan: 50000, agent: 20, admin: 5, tax: 6 };
  const mi = VE.parseImport(JSON.stringify(v1));
  ok('Импорт v1.1 принят', mi.ok, mi.errors && mi.errors.join('; '));
  const st = plain(mi.scenarios[0].state), r = calc(st);
  eq('Расходы → «Прочие расходы»', st.org.other, K(100000));
  eq('Новые статьи = 0', st.org.venue + st.org.promo + st.org.tech + st.org.transport + st.org.lodging, 0);
  eq('Билетная комиссия отключена', st.ticketFee.on, false);
  eq('Базы — гонорар', st.agent.external.base + '/' + st.admin.external.base, 'fee/fee');
  eq('Резервы отключены', [st.reserve.org.on, st.reserve.project.on, st.reserve.self.on].join(), 'false,false,false');
  eq('Прибыль организатора (модель v1.1, без комиссии)', rub(r.orgProfit), 36000);
  eq('Прибыль проекта', rub(r.projectProfit), 32000);
  ok('v1.1 ставки-дроби и вложенный объект', (() => { const x = VE.parseImport(JSON.stringify({ state: { tickets: 200, capacity: 300, price: 2500, fee: 250000, expenses: 80000, agentPct: 0.2, taxRate: 0.06 } })); return x.ok && x.scenarios[0].state.agent.external.bp === 2000 && x.scenarios[0].state.taxBp === 600; })());
  ok('v1.1 отрицательное значение отклоняется', !VE.parseImport(JSON.stringify({ tickets: 200, price: 2500, fee: -1 })).ok);
});

console.log(out.join('\n'));
console.log('\nИтого: ' + pass + ' пройдено, ' + fail + ' не пройдено');
process.exit(fail ? 1 : 0);
