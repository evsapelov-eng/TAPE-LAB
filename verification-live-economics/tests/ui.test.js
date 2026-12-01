#!/usr/bin/env node
/*
 * UI-тесты 2.4 в Chromium (эмуляция, не реальные устройства).
 * Запуск: node tests/ui.test.js [--shots]   (скриншоты — в tests/screenshots/)
 */
'use strict';
const path = require('path');
const fs = require('fs');
const http = require('http');
const { chromium, webkit } = require('playwright');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.argv.includes('--shots');
let pass = 0, fail = 0;
function ok(name, cond, info) { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || info === undefined ? '' : '  — ' + info)); cond ? pass++ : fail++; }

function serve() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
  const srv = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((r) => srv.listen(0, () => r(srv)));
}

(async () => {
  const srv = await serve();
  const URL = 'http://localhost:' + srv.address().port + '/VERIFICATION_Live_Economics_v2_4.html';
  const browser = await chromium.launch();
  const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/ /g, ' ').replace(/\s+/g, ' '));
  const st = (page) => page.evaluate(() => VE_APP.getState());
  const errors = [];

  console.log('\n## Адаптивность');
  if (SHOTS) fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
  for (const w of [320, 375, 390, 430, 768, 1024, 1440]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(w + ': ' + e.message));
    await page.goto(URL);
    for (const deal of ['rent', 'share']) {
      await page.click('[data-deal=' + deal + ']');
      const m = await page.evaluate(() => {
        const de = document.documentElement, clipped = [];
        document.querySelectorAll('.money, .kpi .n, .lv').forEach((e) => { if (e.offsetParent && e.scrollWidth > e.clientWidth + 1) clipped.push(e.textContent); });
        return { sw: de.scrollWidth, cw: de.clientWidth, clipped };
      });
      ok(w + 'px ' + deal + ': нет горизонтальной прокрутки', m.sw <= m.cw, m.sw + ' > ' + m.cw);
      ok(w + 'px ' + deal + ': суммы не обрезаны', m.clipped.length === 0, m.clipped.join(' | '));
      if (SHOTS && (w === 390 || w === 1024)) await page.screenshot({ path: path.join(__dirname, 'screenshots', w + '-' + deal + '.png'), fullPage: true });
    }
    await ctx.close();
  }

  console.log('\n## Взаимодействие');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Москва / Аренда' : undefined));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  ok('Внешнего организатора и гонорара больше нет', !(await page.$('#f_fee')) && !(await page.$('[data-mode]')));
  ok('Нет полей Евгения, Ивана и выбора состава', !(await page.$('#f_evgeny')) && !(await page.$('#f_ivan')) && !(await page.$('#f_strings')));
  // маркетолог: по умолчанию включён, 5 % от чистой выручки
  ok('Маркетолог включён: 20 710 ₽ от чистой выручки', await page.isVisible('#row_marketer') && (await text(page, '#blk_marketer')).includes('20 710 ₽'));
  ok('Старт с маркетологом: остаток 170 530 ₽', (await text(page, '#kpis')).includes('170 530 ₽'));
  ok('Маркетолог отдельной строкой и сегментом', (await text(page, '#payouts')).includes('Маркетолог (5%)20 710 ₽') && (await text(page, '#charts')).includes('Маркетолог'));
  await page.click('#blk_marketer .seg button[data-v=gross]');
  ok('База «вся выручка»: 21 800 ₽', (await text(page, '#blk_marketer')).includes('21 800 ₽'));
  await page.fill('#f_marketer', '7,5'); await page.click('h2');
  ok('Ручной ввод 7,5 %: 32 700 ₽', (await text(page, '#blk_marketer')).includes('32 700 ₽'));
  await page.fill('#f_marketer', '5'); await page.click('h2');
  await page.click('#blk_marketer .seg button[data-v=net]');
  await page.click('#blk_marketer .sw');
  ok('Маркетолог выкл.: ставка скрыта, строки нет, остаток 191 240 ₽', !(await page.isVisible('#row_marketer')) && !(await text(page, '#payouts')).includes('Маркетолог') && (await text(page, '#kpis')).includes('191 240 ₽'));
  await page.click('#blk_marketer .sw');
  ok('Повторное включение: ставка 5 восстановлена', (await page.inputValue('#f_marketer')) === '5' && (await text(page, '#kpis')).includes('170 530 ₽'));
  await page.click('#blk_marketer .sw');   // дальше — проверки модели 2.3 без маркетолога
  ok('Старт: остаток 191 240 ₽', (await text(page, '#kpis')).includes('191 240 ₽'));
  ok('Старт: безубыточность 105, цель 194', (await text(page, '#recs')).includes('105 билетов') && (await text(page, '#recs')).includes('194 билета'));
  ok('Агент по умолчанию выключен', !(await page.isVisible('#row_agent')));

  // вместимость / продажи (исправленный баг)
  await page.fill('#f_capacity', '150');
  ok('Вместимость 150: ждёт подтверждения', (await st(page)).capacity === 300 && await page.isVisible('#row_capacity .note'));
  await page.press('#f_capacity', 'Enter');
  let s = await st(page);
  ok('Вместимость 150 принята, продажи уменьшены до 150', s.capacity === 150 && s.tickets === 150);
  ok('Шкала бегунка продаж 0–150', (await page.$eval('#row_tickets input[type=range]', (e) => e.max)) === '150');
  await page.fill('#f_tickets', '151');
  ok('151 при вместимости 150 не принимается', (await st(page)).tickets === 150 && (await text(page, '#row_tickets .err')).includes('Больше вместимости'));
  await page.click('h2');
  await page.fill('#f_capacity', '300'); await page.press('#f_capacity', 'Enter');
  await page.fill('#f_tickets', '218'); await page.click('h2');
  s = await st(page);
  ok('Возврат 300 / 218', s.capacity === 300 && s.tickets === 218);

  // аренда ↔ процент
  ok('Режим аренды: поле аренды видно, доли — нет', await page.isVisible('#row_rent') && !(await page.isVisible('#row_share')));
  await page.click('[data-deal=share]');
  ok('Процент: аренда скрыта, доля видна', !(await page.isVisible('#row_rent')) && await page.isVisible('#row_share'));
  ok('Процент 20 %: остаток 154 040 ₽', (await text(page, '#kpis')).includes('154 040 ₽'));
  ok('Процент: безубыточность 98', (await text(page, '#recs')).includes('98 билетов'));
  ok('Процент: строка «Площадке» в выплатах', (await text(page, '#payouts')).includes('Площадке (20%)87 200 ₽'));
  ok('Сравнение с арендой и равновыгодная доля', (await text(page, '#cmpNote')).includes('191 240 ₽') && (await text(page, '#cmpNote')).includes('11,5%'));
  await page.fill('#f_share', '10'); await page.click('h2');
  ok('Доля 10 %: процент выгоднее', (await text(page, '#cmpNote')).includes('процент выгоднее'));
  await page.fill('#f_share', '20'); await page.click('h2');
  await page.click('[data-deal=rent]');
  ok('Возврат к аренде: аренда 50 000 сохранена', (await page.inputValue('#f_rent')) === '50 000' && (await text(page, '#kpis')).includes('191 240 ₽'));

  // агент: включение и база
  await page.click('#blk_agent .sw');
  ok('Агент вкл.: остаток 104 040 ₽', (await text(page, '#kpis')).includes('104 040 ₽'));
  await page.click('#blk_agent .seg button[data-v=net]'); await page.click('#blk_admin .seg button[data-v=net]');
  ok('От чистой выручки: остаток 109 490 ₽', (await text(page, '#kpis')).includes('109 490 ₽'));
  await page.click('#blk_agent .seg button[data-v=gross]'); await page.click('#blk_admin .seg button[data-v=gross]'); await page.click('#blk_agent .sw');

  // резерв
  await page.click('#dRes summary'); await page.click('#dRes .sw');
  ok('Резерв 5 %: остаток 182 490, безубыточность 110', (await text(page, '#payouts')).includes('182 490 ₽') && (await text(page, '#recs')).includes('110 билетов'));
  await page.click('#dRes .sw');

  // билетная комиссия
  await page.fill('#f_tf', '7,5');
  await page.click('#p01 .sw');
  ok('Комиссия выкл.: ставка скрыта, остаток 213 040', !(await page.isVisible('#row_tf')) && (await text(page, '#kpis')).includes('213 040 ₽'));
  await page.click('#p01 .sw');
  ok('Комиссия вкл.: ставка 7,5 восстановлена', (await page.inputValue('#f_tf')) === '7,5');
  await page.fill('#f_tf', '5'); await page.click('h2');

  // ансамбль: тумблер + сумма
  ok('Ансамбль включён, 60 000', await page.isChecked('#c03 .sw input') && (await page.inputValue('#f_ensemble')) === '60 000');
  await page.click('#c03 .sw');
  ok('Без ансамбля: сумма скрыта, остаток 251 240', !(await page.isVisible('#row_ensemble')) && (await text(page, '#kpis')).includes('251 240 ₽'));
  await page.click('#c03 .sw');
  await page.fill('#f_ensemble', '45 000'); await page.click('h2');
  ok('Ансамбль 45 000: остаток 206 240', (await text(page, '#kpis')).includes('206 240 ₽'));
  await page.fill('#f_ensemble', '60 000'); await page.click('h2');

  // прогноз и диаграмма
  const fc = await text(page, '#forecast');
  ok('Прогноз: 150 билетов → 77 000, 300 → 329 000', fc.includes('77 000 ₽') && fc.includes('329 000 ₽'));
  ok('Прогноз: 4 полосы', (await page.$$eval('#forecast .dv', (d) => d.length)) === 4);
  const widths = await page.$$eval('#charts .bar', (bars) => bars.map((b) => [...b.children].reduce((a, i) => a + parseFloat(i.style.width), 0)));
  ok('Диаграмма: сумма сегментов 100 %', widths.every((x) => Math.abs(x - 100) < 0.01), widths.join(','));
  await page.fill('#f_tickets', '0');
  ok('Нулевые продажи: убыток красным, структура расходов видна', (await text(page, '#charts')).includes('Убыток: −175 000 ₽') && (await page.$$eval('#charts .bar i', (x) => x.length)) > 0);
  await page.fill('#f_tickets', '218'); await page.click('h2');
  await page.fill('#f_price', '300');
  ok('Цена 300 ₽: «не окупится при полном зале» — в панели 05, а не сверху', (await text(page, '#recNote')).includes('Даже при полной заполняемости') && (await page.$$('#alerts .alert')).length === 0);
  await page.fill('#f_price', '2000'); await page.click('h2');

  // сценарии
  await page.click('[data-act=saveAs]');
  ok('Сценарий сохранён', (await text(page, '#scnName')).includes('Москва / Аренда'));
  await page.fill('#f_engineer', '25 000');
  await page.waitForTimeout(400);
  await page.reload();
  ok('Автосохранение: звукорежиссёр 25 000, остаток 181 240', (await page.inputValue('#f_engineer')) === '25 000' && (await text(page, '#kpis')).includes('181 240 ₽'));
  const id = await page.$eval('#scnList', (x) => x.options[1].value);
  await page.selectOption('#scnList', id); await page.click('[data-act=load]');
  ok('Загрузка: звукорежиссёр 15 000', (await page.inputValue('#f_engineer')) === '15 000');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
  const exported = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok('Экспорт: схема v6, 2.4, маркетолог', exported.schemaVersion === 6 && exported.appVersion === '2.4' && exported.inputs.marketer && exported.inputs.marketer.enabled === false);

  let alertMsg = '';
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { alertMsg = d.message(); d.accept(); });
  const bad = path.join(__dirname, 'tmp-bad.json');
  fs.writeFileSync(bad, JSON.stringify(Object.assign({}, exported, { inputs: Object.assign({}, exported.inputs, { rent: -1 }) })));
  await page.setInputFiles('#fileIn', bad); await page.waitForTimeout(200);
  ok('Некорректный импорт отклонён, состояние прежнее', alertMsg.includes('Импорт отклонён') && (await page.inputValue('#f_rent')) === '50 000');
  fs.unlinkSync(bad);
  const old = path.join(__dirname, 'tmp-v21.json');
  fs.writeFileSync(old, JSON.stringify({ format: 'verification-live-economics', schemaVersion: 3, name: 'Файл 2.1', mode: 'self',
    inputs: { capacity: 300, tickets: 218, ticketPrice: 2000, fee: 300000, organizerCosts: { venue: 60000, promo: 30000, tech: 20000, transport: 10000, lodging: 5000, other: 1000 },
      ticketCommission: { enabled: true, percent: 5 }, lineup: 'full', strings: { full: 60000, compact: 40000 }, soundEngineer: 15000, evgeny: 50000, ivan: 50000,
      projectExtras: { rehearsals: 0, visuals: 0, specialists: 0, insurance: 0, other: 0 },
      commissions: { external: { agent: { enabled: true, percent: 20, base: 'fee' }, admin: { enabled: true, percent: 5, base: 'fee' } }, self: { agent: { enabled: false, percent: 20, base: 'gross' }, admin: { enabled: true, percent: 5, base: 'gross' } } },
      taxPercent: 6, reserves: { organizer: { enabled: false, percent: 5 }, project: { enabled: false, percent: 5 }, self: { enabled: false, percent: 5 } }, targetProfit: 50000 } }));
  await page.setInputFiles('#fileIn', old); await page.waitForTimeout(200);
  ok('Импорт 2.1: аренда 60 000, трансфер 10 000, прочее 6 000', (await page.inputValue('#f_rent')) === '60 000' && (await page.inputValue('#f_transfer')) === '10 000' && (await page.inputValue('#f_other')) === '6 000');
  fs.unlinkSync(old);

  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('[data-act=copy]');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok('Копирование расчёта', clip.includes('LIVE ECONOMICS 2.4') && clip.includes('Остаток VERIFICATION') && clip.includes('Маркетолог') && clip.includes('Сравнение'));
  await page.emulateMedia({ media: 'print' });
  ok('Печать: блок сценариев скрыт', !(await page.isVisible('#pAct')));
  if (SHOTS) await page.pdf({ path: path.join(__dirname, 'screenshots', 'print.pdf'), format: 'A4', printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  await ctx.close();

  console.log('\n## localStorage недоступен');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } }); });
  const p2 = await ctx2.newPage(); const e2 = [];
  p2.on('pageerror', (e) => e2.push(e.message));
  await p2.goto(URL);
  ok('Работает без localStorage', (await text(p2, '#kpis')).includes('170 530 ₽'));
  ok('Предупреждение показано', (await text(p2, '#alerts')).includes('Локальное хранилище недоступно'));
  ok('Нет JS-ошибок', e2.length === 0, e2.join('; '));
  await ctx2.close();

  console.log('\n## Перенос данных 2.1 / 2.0 из localStorage');
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p4 = await ctx3.newPage();
  await p4.goto(URL);
  await p4.evaluate(() => {
    localStorage.clear();
    const inputs = { capacity: 300, tickets: 218, ticketPrice: 2500, fee: 350000, organizerCosts: { venue: 70000, promo: 30000, tech: 20000, transport: 0, lodging: 0, other: 0 },
      ticketCommission: { enabled: true, percent: 5 }, lineup: 'full', strings: { full: 60000, compact: 40000 }, soundEngineer: 15000, evgeny: 50000, ivan: 50000,
      admin: { enabled: true, percent: 5 }, agent: { percent: 20, enabledExternal: true, enabledSelf: false }, taxPercent: 6,
      projectExtras: { rehearsals: 0, visuals: 0, specialists: 0, insurance: 0, other: 0 }, targetProfit: 50000 };
    const sc = { format: 'verification-live-economics', schemaVersion: 2, name: 'Старый 2.0', mode: 'self', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', inputs };
    localStorage.setItem('ve2.scenarios', JSON.stringify([Object.assign({ id: 'old1' }, sc)]));
    localStorage.setItem('ve2.autosave', JSON.stringify({ current: { id: 'old1', name: 'Старый 2.0' }, scenario: sc }));
  });
  await p4.reload();
  ok('Автосохранение 2.0 перенесено (аренда 70 000, цена 2 500)', (await p4.inputValue('#f_rent')) === '70 000' && (await p4.inputValue('#f_price')) === '2 500');
  ok('Библиотека 2.0 перенесена', (await p4.$$eval('#scnList option', (o) => o.map((x) => x.textContent).join())).includes('Старый 2.0'));
  await ctx3.close();

  ok('Нет JS-ошибок на странице', errors.length === 0, errors.join('; '));

  console.log('\n## WebKit (движок Safari)');
  try {
    const wk = await webkit.launch();
    const p3 = await wk.newPage({ viewport: { width: 390, height: 844 } });
    await p3.goto(URL);
    ok('WebKit: расчёт отображается', (await text(p3, '#kpis')).includes('170 530 ₽'));
    await wk.close();
  } catch (e) { console.log('  – WebKit недоступен в окружении: ' + e.message.split('\n')[0]); }

  await browser.close();
  srv.close();
  console.log('\nИтого: ' + pass + ' пройдено, ' + fail + ' не пройдено');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
