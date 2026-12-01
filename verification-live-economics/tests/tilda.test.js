#!/usr/bin/env node
/*
 * Проверка версии для Тильды: пересобирает фрагмент и открывает tilda/preview.html —
 * страницу с «враждебными» общими стилями, как на чужом сайте.
 * Запуск: node tests/tilda.test.js
 */
'use strict';
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(name, cond, info) { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || info === undefined ? '' : '  — ' + info)); cond ? pass++ : fail++; }

(async () => {
  execFileSync('node', [path.join(ROOT, 'tools', 'build-tilda.js')], { stdio: 'inherit' });
  const fs = require('fs');
  const frag = fs.readFileSync(path.join(ROOT, 'tilda', 'verification-calc-tilda.html'), 'utf8');
  ok('Фрагмент без <html>/<head>/<body>', !/<(html|head|body)[\s>]/i.test(frag));
  ok('Нет service worker и manifest', !/serviceWorker|manifest/.test(frag));
  ok('Все стили привязаны к #ve-app (нет голых body/html/:root)', !/(^|[}\s,])(body|html|:root)\s*\{/.test(frag.match(/<style>([\s\S]*?)<\/style>/)[1]));
  ok('Размер меньше 100 КБ', Buffer.byteLength(frag) < 100000, Buffer.byteLength(frag));

  const browser = await chromium.launch();
  for (const w of [320, 390, 768, 1024, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('file://' + path.join(ROOT, 'tilda', 'preview.html'));
    const m = await page.evaluate(() => {
      const de = document.documentElement, clipped = [];
      document.querySelectorAll('#ve-app .money, #ve-app .kpi .n').forEach((e) => { if (e.offsetParent && e.scrollWidth > e.clientWidth + 1) clipped.push(e.textContent); });
      const g = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
      return { sw: de.scrollWidth, cw: de.clientWidth, clipped,
        kpis: document.querySelector('#kpis').textContent.replace(/ /g, ' '),
        appFont: g('#ve-app', 'fontFamily'), siteFont: g('.fake-header', 'fontFamily'),
        inputBorder: g('#f_capacity', 'borderTopColor'), rangeBorder: g('#row_tickets input[type=range]', 'borderTopWidth'),
        btnBg: g('.act-grid button', 'backgroundColor') };
    });
    ok(w + 'px: нет горизонтальной прокрутки', m.sw <= m.cw, m.sw + ' > ' + m.cw);
    ok(w + 'px: суммы не обрезаны', m.clipped.length === 0, m.clipped.join(' | '));
    ok(w + 'px: расчёт работает (остаток 170 530 ₽)', m.kpis.includes('170 530 ₽'));
    ok(w + 'px: стили сайта не проникают в калькулятор', !/Georgia|Times/.test(m.appFont) && m.inputBorder === 'rgb(51, 54, 61)' && m.rangeBorder === '0px' && m.btnBg === 'rgba(0, 0, 0, 0)', JSON.stringify(m).slice(0, 200));
    ok(w + 'px: стили калькулятора не трогают сайт', /Georgia/.test(m.siteFont));
    ok(w + 'px: нет JS-ошибок', errs.length === 0, errs.join('; '));
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto('file://' + path.join(ROOT, 'tilda', 'preview.html'));
  await page.click('[data-deal=share]'); await page.fill('#f_tickets', '150'); await page.click('#c03 .sw');
  ok('Взаимодействие: процент + 150 билетов + без ансамбля → 115 750 ₽', (await page.textContent('#kpis')).replace(/ /g, ' ').includes('115 750 ₽'));
  await page.fill('#f_capacity', '100'); await page.press('#f_capacity', 'Enter');
  ok('Вместимость 100: продажи уменьшены до 100', (await page.evaluate(() => VE_APP.getState().tickets)) === 100);
  await page.emulateMedia({ media: 'print' });
  ok('Печать: шапка и подвал сайта скрыты, калькулятор виден', !(await page.isVisible('.fake-header')) && await page.isVisible('#kpis'));
  await browser.close();
  console.log('\nИтого: ' + pass + ' пройдено, ' + fail + ' не пройдено');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
