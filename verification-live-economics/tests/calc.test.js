#!/usr/bin/env node
/*
 * Автоматические тесты расчётного модуля VERIFICATION / LIVE ECONOMICS 2.0.
 * Расчётное ядро извлекается прямо из HTML (блок CALC-CORE), поэтому тестируется
 * ровно тот код, который работает в приложении.
 * Запуск: node tests/calc.test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'VERIFICATION_Live_Economics_v2.html'), 'utf8');
const m = html.match(/\/\* CALC-CORE-BEGIN \*\/([\s\S]*?)\/\* CALC-CORE-END \*\//);
if (!m) { console.error('CALC-CORE block not found'); process.exit(2); }
const sandbox = { module: { exports: {} } };
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox);
const VE = sandbox.module.exports;

const RUB = VE.U_PER_RUB;
const rub = (u) => u / RUB;              // точное значение в рублях (может быть дробным)
const K = (r) => Math.round(r * 100);     // ₽ → коп.

let pass = 0, fail = 0;
const results = [];
function eq(name, actual, expected) {
  const ok = Object.is(actual, expected) || actual === expected;
  results.push({ name, ok, actual, expected });
  ok ? pass++ : fail++;
}
function ok(name, cond, info) { results.push({ name, ok: !!cond, actual: info === undefined ? cond : info, expected: true }); cond ? pass++ : fail++; }
function group(title, fn) { results.push({ group: title }); fn(); }

/* Стандартный сценарий ТЗ: расходы организатора 100 000 ₽ (50+30+20). */
function base(mode) { const s = VE.defaults(); s.mode = mode || 'external'; return s; }
function calc(s) { return VE.compute(s); }

group('Тест №1. EXTERNAL — стандартный сценарий', () => {
  const r = calc(base());
  eq('Билетная выручка', rub(r.revenue), 436000);
  eq('Билетная комиссия', rub(r.ticketCommission), 21800);
  eq('Выручка после комиссии', rub(r.revenueNet), 414200);
  eq('Расходы организатора', rub(r.orgCosts), 100000);
  eq('Прибыль организатора', rub(r.orgProfit), 14200);
  eq('Безубыточность организатора', r.orgBreakEven, 211);
  eq('Фиксированные расходы проекта', rub(r.fixedProject), 175000);
  eq('Агент', rub(r.agentFee), 60000);
  eq('Администратор', rub(r.adminFee), 15000);
  eq('Налог', rub(r.tax), 18000);
  eq('Общие расходы проекта', rub(r.projectExpenses), 268000);
  eq('Прибыль проекта', rub(r.projectProfit), 32000);
  eq('Минимальный гонорар', r.minFee, 253624);
  eq('Рекомендуемый гонорар', r.recFee, 326087);
  eq('Максимальный гонорар организатора', r.maxFee, 314200);
  eq('Зона компромисса существует', r.zone, true);
  eq('Желаемая прибыль 50 000 ₽ в зоне недостижима', r.targetInZone, false);
});

group('Тест №2. SELF без агента', () => {
  const r = calc(base('self'));
  eq('Агент выключен по умолчанию в SELF', r.rates.agent, 0);
  eq('Билетная выручка', rub(r.revenue), 436000);
  eq('Билетная комиссия', rub(r.ticketCommission), 21800);
  eq('Расходы организатора', rub(r.orgCosts), 100000);
  eq('Фиксированные расходы проекта', rub(r.fixedProject), 175000);
  eq('Администратор', rub(r.adminFee), 21800);
  eq('Налог', rub(r.tax), 26160);
  eq('Агент', rub(r.agentFee), 0);
  eq('Общие расходы', rub(r.totalExpenses), 344760);
  eq('Прибыль проекта', rub(r.projectProfit), 91240);
  eq('Контрольная формула = основной', r.projectProfitCheck, r.projectProfit);
  eq('Безубыточность', r.breakEven, 164);
  eq('Билетов для прибыли 50 000 ₽', r.targetTickets, 194);
  eq('Гонорар проекта не вычитается', r.fee, 0);
});

group('Тест №3. SELF с агентом 20%', () => {
  const s = base('self'); s.agent.on.self = true;
  const r = calc(s);
  eq('Агент', rub(r.agentFee), 87200);
  eq('Прибыль проекта', rub(r.projectProfit), 4040);
  eq('Контрольная формула', r.projectProfitCheck, r.projectProfit);
});

group('Тест №4. Сокращённый состав', () => {
  const s = base(); s.lineup = 'compact';
  const r = calc(s);
  eq('Струнные', rub(r.strings), 40000);
  eq('Фиксированные расходы', rub(r.fixedProject), 155000);
  eq('Прибыль EXTERNAL', rub(r.projectProfit), 52000);
  s.mode = 'self';
  eq('Прибыль SELF без агента', rub(calc(s).projectProfit), 111240);
  eq('Значение FULL сохранено отдельно', s.strings.full, K(60000));
});

group('Тест №5. Гонорар Евгения 60 000 ₽', () => {
  const s = base(); s.evgeny = K(60000);
  const r = calc(s);
  eq('Прибыль проекта', rub(r.projectProfit), 22000);
  eq('Иван не изменился', rub(r.ivan), 50000);
});

group('Тест №6. Билетная комиссия отключена', () => {
  const s = base(); s.ticketFee.on = false;
  const r = calc(s);
  eq('Комиссия', rub(r.ticketCommission), 0);
  eq('Прибыль организатора', rub(r.orgProfit), 36000);
  eq('Безубыточность', r.orgBreakEven, 200);
  eq('Прибыль проекта', rub(r.projectProfit), 32000);
  eq('Ставка сохранена для повторного включения', s.ticketFee.bp, 500);
  s.ticketFee.on = true;
  eq('После включения прибыль организатора', rub(calc(s).orgProfit), 14200);
});

group('Тест №7. Сравнение гонораров', () => {
  [[200000, -37000, 114200], [250000, -2500, 64200], [300000, 32000, 14200],
   [350000, 66500, -35800], [400000, 101000, -85800], [450000, 135500, -135800]].forEach(([g, pp, po]) => {
    const s = base(); s.fee = K(g); const r = calc(s);
    eq(g + ' ₽ → прибыль проекта', rub(r.projectProfit), pp);
    eq(g + ' ₽ → прибыль организатора', rub(r.orgProfit), po);
  });
});

group('Тест №8. Нулевые продажи', () => {
  const s = base(); s.tickets = 0;
  let r = calc(s);
  eq('EXTERNAL выручка', rub(r.revenue), 0);
  eq('EXTERNAL комиссия', rub(r.ticketCommission), 0);
  eq('EXTERNAL прибыль организатора', rub(r.orgProfit), -400000);
  eq('EXTERNAL прибыль проекта', rub(r.projectProfit), 32000);
  eq('EXTERNAL рентабельность организатора не рассчитывается', r.orgMargin, null);
  s.mode = 'self'; r = calc(s);
  eq('SELF прибыль', rub(r.projectProfit), -275000);
  eq('SELF процентные комиссии', rub(r.adminFee + r.agentFee + r.tax + r.ticketCommission), 0);
  eq('SELF рентабельность не рассчитывается', r.projectMargin, null);
  eq('SELF рекомендуемая цена при N=0', r.targetPrice, null);
});

group('Дополнительно: граничные случаи', () => {
  let s = base(); s.fee = 0; let r = calc(s);
  eq('Нулевой гонорар: рентабельность проекта не рассчитывается', r.projectMargin, null);
  eq('Нулевой гонорар: прибыль проекта = −C', rub(r.projectProfit), -175000);
  ok('Нулевой гонорар: нет NaN', Object.values(r).every(v => typeof v !== 'number' || isFinite(v)));

  s = base(); s.evgeny = 0; s.ivan = 0; r = calc(s);
  eq('Нулевые личные гонорары: прибыль', rub(r.projectProfit), 132000);
  eq('Нулевые личные гонорары: мин. гонорар', r.minFee, Math.ceil(75000 / 0.69));

  // дробные ставки: 5,5% + 20,5% + 6,5% = 32,5%
  s = base(); s.admin.bp = 550; s.agent.bp = 2050; s.taxBp = 650; r = calc(s);
  eq('Дробные ставки: агент', rub(r.agentFee), 61500);
  eq('Дробные ставки: админ', rub(r.adminFee), 16500);
  eq('Дробные ставки: налог', rub(r.tax), 19500);
  eq('Дробные ставки: мин. гонорар (175000/0,675 = 259259,26 → 259260)', r.minFee, 259260);
  // дробная комиссия, дающая доли копейки: 217 × 1 999 ₽ × 0,5% = 2 168,915 ₽
  s = base(); s.tickets = 217; s.ticketPrice = K(1999); s.ticketFee.bp = 50; r = calc(s);
  eq('Доли копейки сохраняются точно', r.ticketCommission, 217 * 199900 * 50);
  eq('Комиссия 2 168,915 ₽', rub(r.ticketCommission), 2168.915);

  // точное округление на границе: C = 69 000, ставки 31% → ровно 100 000, без лишнего рубля
  s = base(); s.strings.full = K(0); s.engineer = 0; s.evgeny = K(34500); s.ivan = K(34500); r = calc(s);
  eq('Граница: мин. гонорар ровно 100 000 ₽ (не 100 001)', r.minFee, 100000);
  s.fee = K(100000); r = calc(s);
  eq('Граница: при мин. гонораре прибыль ровно 0', r.projectProfit, 0);
  s.fee = K(99999); r = calc(s);
  ok('Граница: на рубль меньше — убыток', r.projectProfit < 0, rub(r.projectProfit));

  // граница безубыточности организатора: 211 билетов → прибыль ≥ 0, 210 → < 0
  s = base(); s.tickets = 211; r = calc(s);
  ok('211 билетов: организатор ≥ 0', r.orgProfit >= 0, rub(r.orgProfit));
  s.tickets = 210; r = calc(s);
  ok('210 билетов: организатор < 0', r.orgProfit < 0, rub(r.orgProfit));
  // SELF: 164 → ≥0, 163 → <0
  s = base('self'); s.tickets = 164; r = calc(s); ok('SELF 164 билета ≥ 0', r.projectProfit >= 0, rub(r.projectProfit));
  s.tickets = 163; r = calc(s); ok('SELF 163 билета < 0', r.projectProfit < 0, rub(r.projectProfit));
  // рекомендуемая цена билета обеспечивает цель
  s = base('self'); r = calc(s); const tp = r.targetPrice;
  s.ticketPrice = K(tp); ok('SELF: при рекомендуемой цене прибыль ≥ цели', calc(s).projectProfit >= K(50000) * VE.U, tp);
  s.ticketPrice = K(tp - 1); ok('SELF: на рубль дешевле — ниже цели', calc(s).projectProfit < K(50000) * VE.U, tp - 1);
  // минимальный/рекомендуемый гонорар — точная граница
  s = base(); r = calc(s);
  s.fee = K(r.minFee); ok('Мин. гонорар 253 624 → прибыль ≥ 0', calc(s).projectProfit >= 0);
  s.fee = K(r.minFee - 1); ok('253 623 → убыток', calc(s).projectProfit < 0);
  s.fee = K(r.recFee); ok('Рек. гонорар → прибыль ≥ 50 000', calc(s).projectProfit >= K(50000) * VE.U);
  s.fee = K(r.recFee - 1); ok('Рек. гонорар − 1 → прибыль < 50 000', calc(s).projectProfit < K(50000) * VE.U);
  s = base(); r = calc(s);
  s.fee = K(r.maxFee); ok('Макс. гонорар → организатор ≥ 0', calc(s).orgProfit >= 0);
  s.fee = K(r.maxFee + 1); ok('Макс. гонорар + 1 → организатор < 0', calc(s).orgProfit < 0);

  // ставки ≥ 100%
  s = base(); s.agent.bp = 5000; s.admin.bp = 3000; s.taxBp = 2000; r = calc(s);
  eq('Ставки 100%: расчёт мин. гонорара блокируется', r.minFee, null);
  ok('Ставки 100%: есть предупреждение', r.warnings.some(w => w.code === 'rates100'));
  s.mode = 'self'; s.agent.on.self = true; r = calc(s);
  eq('SELF ставки ≥100%: безубыточность блокируется', r.breakEven, null);
  ok('SELF ставки ≥100%: прибыль конечна', isFinite(r.projectProfit));

  // предельные расходы
  s = base(); Object.keys(s.org).forEach(k => s.org[k] = VE.LIMITS.money); s.tickets = 2000; s.capacity = 2000; s.ticketPrice = VE.LIMITS.ticketPrice;
  r = calc(s); ok('Предельные значения: безопасные целые', [r.revenue, r.orgProfit, r.projectProfit].every(Number.isSafeInteger));
  s.mode = 'self'; r = calc(s); ok('Предельные значения SELF: безопасные целые', Number.isSafeInteger(r.projectProfit));

  // отсутствие зоны компромисса
  s = base(); s.tickets = 150; r = calc(s);
  eq('Нет зоны: zone=false', r.zone, false);
  ok('Нет зоны: maxFee < minFee', r.maxFee < r.minFee, r.maxFee + ' < ' + r.minFee);

  // безубыточность выше вместимости
  s = base('self'); s.capacity = 150; r = calc(s);
  ok('SELF: предупреждение «не окупится при полной заполняемости»', r.warnings.some(w => w.code === 'beOverCap'));
  s.capacity = 180; s.tickets = 170; r = calc(s);
  ok('SELF: цель недостижима при вместимости 180', r.warnings.some(w => w.code === 'targetOverCap'));

  // продано больше вместимости — значение не меняется
  s = base(); s.tickets = 400; r = calc(s);
  eq('Билеты > вместимости: значение не изменено', s.tickets, 400);
  ok('Билеты > вместимости: предупреждение', r.warnings.some(w => w.code === 'overCapacity'));

  // переключение режимов не меняет входных параметров
  s = base(); const before = JSON.stringify(s); s.mode = 'self'; calc(s); s.mode = 'external'; calc(s);
  eq('Переключение режимов не меняет параметры', JSON.stringify(s), before);
  // агент хранится отдельно для режимов
  s = base(); eq('Агент: EXTERNAL вкл', s.agent.on.external, true); eq('Агент: SELF выкл', s.agent.on.self, false);

  // отрицательные / NaN значения отвергаются
  s = base(); s.fee = -1; ok('Отрицательный гонорар отвергается', VE.checkState(s).length > 0);
  s = base(); s.taxBp = NaN; ok('NaN ставка отвергается', VE.checkState(s).length > 0);
  s = base(); s.org.venue = Infinity; let threw = false; try { calc(s); } catch (e) { threw = true; } ok('Infinity не считается', threw);
});

group('Сценарии: сериализация, импорт, миграция', () => {
  const s = base(); s.mode = 'self'; s.fee = K(302123.45); s.taxBp = 650; s.lineup = 'compact'; s.strings.compact = K(42000); s.extra.visuals = K(7000);
  const sc = VE.makeScenario('Москва / Самостоятельный концерт', s);
  eq('Сценарий: версия схемы', sc.schemaVersion, 2);
  ok('Сценарий: даты', !!sc.createdAt && !!sc.updatedAt);
  const back = VE.fromScenarioV2(JSON.parse(JSON.stringify(sc)));
  ok('Сценарий: полный круговой обмен', back.ok && JSON.stringify(back.state) === JSON.stringify(s));
  eq('Сценарий: точная сумма с копейками', back.state.fee, 30212345);

  const imp = VE.parseImport(JSON.stringify(sc));
  ok('Импорт v2', imp.ok && imp.scenarios.length === 1 && imp.scenarios[0].name === 'Москва / Самостоятельный концерт');
  // сохранённые результаты не используются: подменённые «итоги» игнорируются
  const tampered = JSON.parse(JSON.stringify(sc)); tampered.results = { projectProfit: 999999999 };
  const ti = VE.parseImport(JSON.stringify(tampered));
  eq('Импорт: итоги пересчитываются, сохранённые цифры игнорируются', rub(VE.compute(ti.scenarios[0].state).projectProfit), rub(VE.compute(s).projectProfit));

  ok('Некорректный JSON отклоняется', !VE.parseImport('{bad json').ok);
  const neg = JSON.parse(JSON.stringify(sc)); neg.inputs.fee = -5;
  const ni = VE.parseImport(JSON.stringify(neg));
  ok('Отрицательное значение в JSON отклоняет весь импорт', !ni.ok, ni.errors && ni.errors.join('; '));
  const str = JSON.parse(JSON.stringify(sc)); str.inputs.taxPercent = '6';
  ok('Строка вместо числа отклоняется', !VE.parseImport(JSON.stringify(str)).ok);
  const fut = JSON.parse(JSON.stringify(sc)); fut.schemaVersion = 3;
  ok('Будущая версия схемы отклоняется', !VE.parseImport(JSON.stringify(fut)).ok);
  ok('Пустой массив отклоняется', !VE.parseImport('[]').ok);
  ok('Неизвестный объект отклоняется', !VE.parseImport('{"foo":1}').ok);
  const bundle = { scenarios: [sc, VE.makeScenario('Тверь / Гастрольный концерт', base())] };
  const bi = VE.parseImport(JSON.stringify(bundle));
  ok('Импорт пакета сценариев', bi.ok && bi.scenarios.length === 2);

  // v1.1: общий параметр расходов → «Прочие», комиссия выключена, результат сохранён
  const v1 = { name: 'Москва / Полный состав', tickets: 218, capacity: 300, price: 2000, fee: 300000, costs: 100000,
    strings: 60000, engineer: 15000, evgeny: 50000, ivan: 50000, agent: 20, admin: 5, tax: 6 };
  const mi = VE.parseImport(JSON.stringify(v1));
  ok('Импорт v1.1 принят', mi.ok, mi.errors && mi.errors.join('; '));
  if (mi.ok) {
    const ms = mi.scenarios[0].state;
    eq('v1.1: расходы → «Прочие расходы»', ms.org.other, K(100000));
    eq('v1.1: аренда = 0', ms.org.venue, 0);
    eq('v1.1: реклама = 0', ms.org.promo, 0);
    eq('v1.1: тех. = 0', ms.org.tech, 0);
    eq('v1.1: билетная комиссия отключена', ms.ticketFee.on, false);
    eq('v1.1: название', mi.scenarios[0].name, 'Москва / Полный состав');
    const mr = VE.compute(ms);
    eq('v1.1: прибыль организатора как в v1.1 (без комиссии)', rub(mr.orgProfit), 36000);
    eq('v1.1: прибыль проекта', rub(mr.projectProfit), 32000);
  }
  const v1frac = { state: { tickets: 200, price: 2500, fee: 250000, expenses: 80000, agentPct: 0.2, taxRate: 0.06 } };
  const fi = VE.parseImport(JSON.stringify(v1frac));
  ok('v1.1: вложенный объект и ставки-дроби', fi.ok && fi.scenarios[0].state.agent.bp === 2000 && fi.scenarios[0].state.taxBp === 600 && fi.scenarios[0].state.org.other === K(80000));
  const v1neg = { tickets: 200, price: 2500, fee: -1 };
  ok('v1.1: отрицательное значение отклоняется', !VE.parseImport(JSON.stringify(v1neg)).ok);
});

// ---- отчёт ----
let out = [];
for (const r of results) {
  if (r.group) { out.push('\n## ' + r.group); continue; }
  out.push((r.ok ? '  ✓ ' : '  ✗ ') + r.name + (r.ok ? '' : '  — получено: ' + JSON.stringify(r.actual) + ', ожидалось: ' + JSON.stringify(r.expected)));
}
out.push('\nИтого: ' + pass + ' пройдено, ' + fail + ' не пройдено');
console.log(out.join('\n'));
process.exit(fail ? 1 : 0);
