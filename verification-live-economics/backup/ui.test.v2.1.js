#!/usr/bin/env node
/*
 * UI-тесты в Chromium (эмуляция, не реальные устройства).
 * Запуск: node tests/ui.test.js [--shots]
 * С флагом --shots сохраняет скриншоты в tests/screenshots/.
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
  const URL = 'http://localhost:' + srv.address().port + '/VERIFICATION_Live_Economics_v2_1.html';
  const browser = await chromium.launch();
  const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/ /g, ' '));
  const errors = [];

  console.log('\n## Адаптивность (ширина экрана, обе модели)');
  if (SHOTS) fs.mkdirSync(path.join(__dirname, 'screenshots'), { recursive: true });
  for (const w of [320, 375, 390, 430, 768, 1024, 1440]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(w + ': ' + e.message));
    await page.goto(URL);
    for (const mode of ['external', 'self']) {
      await page.click('[data-mode=' + mode + ']');
      const m = await page.evaluate(() => {
        const de = document.documentElement;
        const clipped = [];
        document.querySelectorAll('.money, .kpi .n, .num, .lv').forEach((e) => { if (e.offsetParent && e.scrollWidth > e.clientWidth + 1) clipped.push(e.textContent); });
        return { sw: de.scrollWidth, cw: de.clientWidth, clipped };
      });
      ok(w + 'px ' + mode + ': нет горизонтальной прокрутки', m.sw <= m.cw, m.sw + ' > ' + m.cw);
      ok(w + 'px ' + mode + ': денежные значения не обрезаны', m.clipped.length === 0, m.clipped.join(' | '));
      if (SHOTS && (w === 390 || w === 1024)) await page.screenshot({ path: path.join(__dirname, 'screenshots', w + '-' + mode + '.png'), fullPage: true });
    }
    await ctx.close();
  }

  console.log('\n## Взаимодействие');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Москва / Полный состав' : undefined));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const kpis = async () => (await text(page, '#kpis')).replace(/\s+/g, ' ');
  ok('Стартовые значения: прибыль проекта 32 000 ₽', (await kpis()).includes('Прибыль VERIFICATION32 000 ₽'));
  ok('Стартовые значения: прибыль организатора 14 200 ₽', (await kpis()).includes('Прибыль организатора14 200 ₽'));
  ok('Минимальный гонорар 253 624 ₽', (await text(page, '#recs')).includes('253 624 ₽'));
  ok('Предупреждение «зона компромисса»: цель недостижима', (await text(page, '#recNote')).includes('недостижима'));

  // быстрые кнопки и ручной ввод
  await page.click('.quick button:nth-child(5)');
  ok('Кнопка 400 000 ₽ → поле гонорара', (await page.inputValue('#f_fee')) === '400 000');
  ok('Кнопка активна', await page.$eval('.quick button:nth-child(5)', (e) => e.classList.contains('on')));
  await page.fill('#f_fee', '302 123');
  ok('Ручной ввод 302 123: точное значение', (await page.evaluate(() => VE_APP.getState().fee)) === 30212300);
  ok('Ручной ввод: ни одна быстрая кнопка не активна', (await page.$$('.quick button.on')).length === 0);
  await page.fill('#f_fee', '-5');
  ok('Отрицательное значение: ошибка, состояние прежнее', (await page.evaluate(() => VE_APP.getState().fee)) === 30212300 && await page.isVisible('#row_fee .err'));
  await page.click('h2');
  ok('После blur значение восстановлено', (await page.inputValue('#f_fee')) === '302 123');
  await page.$eval('#row_fee input[type=range]', (e) => { e.value = '300000'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  ok('Бегунок → 300 000 и синхронизация поля', (await page.inputValue('#f_fee')) === '300 000');

  // билеты больше вместимости
  await page.fill('#f_tickets', '350');
  ok('350 > 300: значение не принято', (await page.evaluate(() => VE_APP.getState().tickets)) === 218);
  ok('350 > 300: предупреждение у поля', (await text(page, '#row_tickets .err')).includes('Больше вместимости'));
  await page.click('h2');
  ok('После blur восстановлено 218', (await page.inputValue('#f_tickets')) === '218');
  ok('Шкала бегунка продаж = вместимость (0–300)', (await page.$eval('#row_tickets input[type=range]', (e) => e.max)) === '300');
  // баг 2.1: вместимость 150 → продажи ровно 150
  await page.fill('#f_capacity', '150');
  ok('Ввод вместимости 150: применяется по Enter, пока не изменено', (await page.evaluate(() => VE_APP.getState().capacity)) === 300 && await page.isVisible('#row_capacity .note'));
  await page.press('#f_capacity', 'Enter');
  ok('Вместимость 150 принята, продажи видимо уменьшены до 150', JSON.stringify(await page.evaluate(() => { const s = VE_APP.getState(); return [s.capacity, s.tickets]; })) === '[150,150]');
  const rb = await (await page.$('#row_tickets input[type=range]')).boundingBox();
  await page.mouse.click(rb.x + 3, rb.y + rb.height / 2);
  await page.mouse.click(rb.x + rb.width - 2, rb.y + rb.height / 2);
  ok('Бегунок продаж в правом крае = ровно 150', (await page.evaluate(() => VE_APP.getState().tickets)) === 150);
  await page.fill('#f_capacity', '300'); await page.press('#f_capacity', 'Enter');
  await page.fill('#f_tickets', '218'); await page.click('h2');
  ok('Возврат к 300 / 218', JSON.stringify(await page.evaluate(() => { const s = VE_APP.getState(); return [s.capacity, s.tickets]; })) === '[300,218]');

  // режимы
  await page.click('[data-mode=self]');
  ok('SELF: гонорар скрыт', !(await page.isVisible('#row_fee')));
  ok('SELF: прибыль 91 240 ₽', (await kpis()).includes('91 240 ₽'));
  ok('SELF: агент выключен', !(await page.isVisible('#row_agent')));
  ok('SELF: база «гонорар» недоступна', !(await page.isVisible('#blk_admin .seg button[data-v=fee]')));
  await page.click('#blk_agent .sw');
  ok('SELF: агент включён вручную, база — полная выручка', await page.$eval('#blk_agent .seg button[data-v=gross]', (e) => e.classList.contains('on')));
  ok('SELF с агентом: прибыль 4 040 ₽', (await kpis()).includes('4 040 ₽'));
  await page.click('#blk_agent .seg button[data-v=net]'); await page.click('#blk_admin .seg button[data-v=net]');
  ok('SELF, комиссии от чистой выручки: прибыль 9 490 ₽', (await kpis()).includes('9 490 ₽'));
  ok('SELF, комиссии от чистой выручки: безубыточность 211', (await text(page, '#recs')).includes('211 билетов'));
  await page.click('#blk_agent .seg button[data-v=gross]'); await page.click('#blk_admin .seg button[data-v=gross]'); await page.click('#blk_agent .sw');
  await page.click('#d06 summary');
  await page.click('#blk_res_self .sw');
  ok('SELF резерв 5%: остаток 77 490 ₽', (await text(page, '#payouts')).includes('77 490 ₽'));
  ok('SELF резерв 5%: безубыточность 172', (await text(page, '#recs')).includes('172 билета'));
  await page.click('#blk_res_self .sw');
  await page.click('[data-mode=external]');
  ok('Возврат в EXTERNAL: гонорар сохранён', (await page.inputValue('#f_fee')) === '300 000');
  ok('EXTERNAL: агент включён', await page.isVisible('#row_agent'));
  ok('EXTERNAL: настройки SELF не повлияли (агент от гонорара)', await page.$eval('#blk_agent .seg button[data-v=fee]', (e) => e.classList.contains('on')));
  await page.click('#blk_agent .seg button[data-v=net]');
  ok('EXTERNAL, агент от чистой выручки: мин. гонорар 289 708', (await text(page, '#recs')).includes('289 708 ₽'));
  ok('Смена базы агента не меняет базу админа', await page.$eval('#blk_admin .seg button[data-v=fee]', (e) => e.classList.contains('on')));
  await page.click('#blk_agent .seg button[data-v=fee]');
  await page.click('#blk_res_org .sw'); await page.click('#blk_res_project .sw');
  ok('EXTERNAL резервы: остаток организатора 9 200, проекта 23 250', (await kpis()).includes('9 200 ₽') && (await text(page, '#payouts')).includes('23 250 ₽'));
  await page.click('#blk_res_org .sw'); await page.click('#blk_res_project .sw');
  const fc = (await text(page, '#forecast')).replace(/\s+/g, ' ');
  ok('Прогноз 70%: 210 билетов, организатор −1 000 ₽', fc.includes('210 билетов') && fc.includes('−1 000 ₽'));
  const fcBars = await page.$$eval('#forecast .dv', (d) => d.length);
  ok('Прогноз EXTERNAL: 8 полос (организатор + VERIFICATION)', fcBars === 8);
  ok('Прогноз не изменил продажи', (await page.inputValue('#f_tickets')) === '218');

  // билетная комиссия: выключение сохраняет ставку
  await page.fill('#f_tf', '7,5');
  await page.click('#p01 .sw');
  ok('Комиссия выключена: бегунок скрыт', !(await page.isVisible('#row_tf')));
  ok('Комиссия выключена: прибыль организатора 36 000', (await kpis()).includes('36 000 ₽'));
  await page.click('#p01 .sw');
  ok('Комиссия снова включена: ставка 7,5 восстановлена', (await page.inputValue('#f_tf')) === '7,5');
  await page.fill('#f_tf', '5'); await page.click('h2');

  // состав
  await page.click('#c03 .seg button:nth-child(2)');
  ok('COMPACT: струнные 40 000', (await page.inputValue('#f_strings')) === '40 000');
  ok('COMPACT: прибыль 52 000', (await kpis()).includes('52 000 ₽'));
  await page.click('#c03 .seg button:nth-child(1)');

  // диаграммы
  const widths = await page.$$eval('#charts .bar', (bars) => bars.map((b) => [...b.children].reduce((a, i) => a + parseFloat(i.style.width), 0)));
  ok('Диаграммы: сумма сегментов = 100%', widths.every((x) => Math.abs(x - 100) < 0.01), widths.join(','));
  await page.fill('#f_tickets', '0');
  ok('Убыток организатора показан красным числом', (await text(page, '#charts')).includes('Убыток: −400 000 ₽'));
  ok('Нулевая выручка: структура расходов видна', (await page.$$eval('#charts .bar', (b) => b[0].children.length)) > 0);
  const negW = await page.$$eval('#charts .bar i', (is) => is.filter((i) => parseFloat(i.style.width) < 0).length);
  ok('Нет отрицательных сегментов', negW === 0);
  await page.fill('#f_tickets', '218'); await page.click('h2');

  // сохранение сценария, автосохранение
  await page.click('[data-act=saveAs]');
  ok('Сценарий сохранён и показан в шапке', (await text(page, '#scnName')).includes('Москва / Полный состав'));
  await page.fill('#f_evgeny', '60 000');
  await page.waitForTimeout(400);
  await page.reload();
  ok('Автосохранение: после перезагрузки гонорар Евгения 60 000', (await page.inputValue('#f_evgeny')) === '60 000');
  ok('Автосохранение: прибыль 22 000', (await kpis()).includes('22 000 ₽'));
  // загрузка сохранённого сценария (Евгений = 50 000)
  const id = await page.$eval('#scnList', (s) => s.options[1].value);
  await page.selectOption('#scnList', id);
  await page.click('[data-act=load]');
  ok('Загрузка сценария: Евгений 50 000', (await page.inputValue('#f_evgeny')) === '50 000');

  // экспорт
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
  const exported = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok('Экспорт JSON: схема v3 (2.1), имя, режим', exported.schemaVersion === 3 && exported.appVersion === '2.1' && exported.name === 'Москва / Полный состав' && exported.mode === 'external');

  // импорт некорректного JSON — состояние не меняется
  let alertMsg = '';
  page.removeAllListeners('dialog');
  page.on('dialog', (d) => { alertMsg = d.message(); d.accept(); });
  const bad = path.join(__dirname, 'tmp-bad.json');
  fs.writeFileSync(bad, '{ "schemaVersion": 2, "mode": "external", "inputs": { "fee": -1 } }');
  await page.setInputFiles('#fileIn', bad);
  await page.waitForTimeout(200);
  ok('Некорректный импорт отклонён с сообщением', alertMsg.includes('Импорт отклонён'));
  ok('Некорректный импорт: гонорар не изменён', (await page.inputValue('#f_fee')) === '300 000');
  const v1 = path.join(__dirname, 'tmp-v1.json');
  fs.writeFileSync(v1, JSON.stringify({ name: 'Старый v1.1', tickets: 218, capacity: 300, price: 2000, fee: 300000, costs: 100000 }));
  await page.setInputFiles('#fileIn', v1);
  await page.waitForTimeout(200);
  ok('Импорт v1.1: расходы в «Прочие расходы»', (await page.inputValue('#f_org_other')) === '100 000' && (await page.inputValue('#f_org_venue')) === '0');
  ok('Импорт v1.1: комиссия выключена', !(await page.isChecked('#p01 .sw input')));
  const v20 = path.join(__dirname, 'tmp-v20.json');
  fs.writeFileSync(v20, JSON.stringify({ format: 'verification-live-economics', schemaVersion: 2, name: 'Файл 2.0', mode: 'self',
    inputs: { capacity: 300, tickets: 218, ticketPrice: 2000, fee: 300000, organizerCosts: { venue: 50000, promo: 30000, tech: 20000, transport: 0, lodging: 0, other: 0 },
      ticketCommission: { enabled: true, percent: 5 }, lineup: 'full', strings: { full: 60000, compact: 40000 }, soundEngineer: 15000, evgeny: 50000, ivan: 50000,
      admin: { enabled: true, percent: 5 }, agent: { percent: 20, enabledExternal: true, enabledSelf: false }, taxPercent: 6,
      projectExtras: { rehearsals: 0, visuals: 0, specialists: 0, insurance: 0, other: 0 }, targetProfit: 50000 } }));
  await page.setInputFiles('#fileIn', v20);
  await page.waitForTimeout(200);
  ok('Импорт 2.0: SELF, прибыль 91 240 ₽ как в 2.0', (await kpis()).includes('91 240 ₽'));
  fs.unlinkSync(v20);
  fs.unlinkSync(bad); fs.unlinkSync(v1);

  // копирование
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('[data-act=copy]');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok('Копирование расчёта в буфер', clip.includes('VERIFICATION / LIVE ECONOMICS 2.1') && clip.includes('Прогноз заполняемости') && clip.includes('Доступный остаток проекта'));

  // печать (рендер print-медиа)
  await page.emulateMedia({ media: 'print' });
  ok('Печать: блок действий скрыт', !(await page.isVisible('#pAct')));
  await page.emulateMedia({ media: 'screen' });
  if (SHOTS) {
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(__dirname, 'screenshots', 'print.pdf'), format: 'A4', printBackground: true });
    await page.emulateMedia({ media: 'screen' });
  }
  await ctx.close();

  console.log('\n## localStorage недоступен');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError'); } });
  });
  const p2 = await ctx2.newPage();
  const e2 = [];
  p2.on('pageerror', (e) => e2.push(e.message));
  await p2.goto(URL);
  ok('Приложение работает без localStorage', (await (await p2.$('#kpis')).textContent()).replace(/ /g, ' ').includes('32 000 ₽'));
  ok('Пользователь предупреждён', (await p2.textContent('#alerts')).includes('Локальное хранилище недоступно'));
  ok('Нет JS-ошибок без localStorage', e2.length === 0, e2.join('; '));
  await ctx2.close();

  console.log('\n## Перенос данных версии 2.0 из localStorage');
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p4 = await ctx3.newPage();
  await p4.goto(URL);
  await p4.evaluate(() => {
    localStorage.clear();
    const inputs = { capacity: 300, tickets: 218, ticketPrice: 2000, fee: 350000, organizerCosts: { venue: 50000, promo: 30000, tech: 20000, transport: 0, lodging: 0, other: 0 },
      ticketCommission: { enabled: true, percent: 5 }, lineup: 'full', strings: { full: 60000, compact: 40000 }, soundEngineer: 15000, evgeny: 50000, ivan: 50000,
      admin: { enabled: true, percent: 5 }, agent: { percent: 20, enabledExternal: true, enabledSelf: false }, taxPercent: 6,
      projectExtras: { rehearsals: 0, visuals: 0, specialists: 0, insurance: 0, other: 0 }, targetProfit: 50000 };
    const sc = { format: 'verification-live-economics', schemaVersion: 2, name: 'Старый 2.0', mode: 'external', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', inputs };
    localStorage.setItem('ve2.scenarios', JSON.stringify([Object.assign({ id: 'old1' }, sc)]));
    localStorage.setItem('ve2.autosave', JSON.stringify({ current: { id: 'old1', name: 'Старый 2.0' }, scenario: sc }));
  });
  await p4.reload();
  ok('Автосохранение 2.0 перенесено (гонорар 350 000)', (await p4.inputValue('#f_fee')) === '350 000');
  ok('Библиотека 2.0 перенесена', (await p4.$$eval('#scnList option', (o) => o.map((x) => x.textContent).join())).includes('Старый 2.0'));
  await ctx3.close();

  ok('Нет JS-ошибок на странице', errors.length === 0, errors.join('; '));

  // WebKit (движок Safari), если установлен
  console.log('\n## WebKit (движок Safari)');
  try {
    const wk = await webkit.launch();
    const p3 = await wk.newPage({ viewport: { width: 390, height: 844 } });
    const e3 = []; p3.on('pageerror', (e) => e3.push(e.message));
    await p3.goto(URL);
    ok('WebKit: расчёт отображается', (await p3.textContent('#kpis')).replace(/ /g, ' ').includes('32 000 ₽'));
    ok('WebKit: нет JS-ошибок', e3.length === 0, e3.join('; '));
    await wk.close();
  } catch (e) { console.log('  – WebKit недоступен в окружении: ' + e.message.split('\n')[0]); }

  await browser.close();
  srv.close();
  console.log('\nИтого: ' + pass + ' пройдено, ' + fail + ' не пройдено');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
