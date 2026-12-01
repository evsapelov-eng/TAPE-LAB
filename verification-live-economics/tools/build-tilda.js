#!/usr/bin/env node
/*
 * Сборка версии калькулятора для вставки в Тильду (блок T123 «HTML-код»).
 *
 *   node tools/build-tilda.js
 *
 * Берёт основной файл приложения и делает из него фрагмент без <html>/<head>/<body>:
 *  - все стили привязываются к контейнеру #ve-app, чтобы не задевать страницу Тильды
 *    и чтобы стили Тильды не ломали калькулятор;
 *  - убирается PWA (manifest, service worker) — на Тильде их не разместить;
 *  - убираются отступы и комментарии (код не переписывается).
 * Результат: tilda/verification-calc-tilda.html (вставить целиком) и tilda/preview.html (проверка).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, fs.readdirSync(ROOT).filter((f) => /^VERIFICATION_Live_Economics_v[\d_]+\.html$/.test(f)).sort().pop());
const OUT_DIR = path.join(ROOT, 'tilda');
const html = fs.readFileSync(SRC, 'utf8');
const SCOPE = '#ve-app';

/* ---------- CSS: привязка селекторов к #ve-app ---------- */
function scopeSelector(sel) {
  sel = sel.trim();
  if (!sel) return sel;
  if (/^(:root|html|body)$/.test(sel)) return SCOPE;
  if (sel === '*') return SCOPE + ', ' + SCOPE + ' *';
  return SCOPE + ' ' + sel;
}
function scopeCss(css) {
  let out = '', i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) { out += css.slice(i); break; }
    const head = css.slice(i, open).trim();
    // найти парную закрывающую скобку
    let depth = 1, j = open + 1;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    const body = css.slice(open + 1, j - 1);
    if (head.startsWith('@media')) out += head + '{' + scopeCss(body) + '}';
    else if (head.startsWith('@')) out += head + '{' + body + '}';
    else out += head.split(',').map(scopeSelector).join(',') + '{' + body + '}';
    i = j;
  }
  return out;
}
function compactCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '').replace(/\s*([{};])\s*/g, '$1');
}

/* ---------- JS: только отступы и комментарии-строки ---------- */
function compactJs(js) {
  const lines = js.split('\n'), out = [];
  let inBlock = false;
  for (let raw of lines) {
    const t = raw.trim();
    if (inBlock) { if (t.includes('*/')) inBlock = false; continue; }
    if (t.startsWith('/*') && !t.includes('CALC-CORE')) { if (!t.includes('*/')) inBlock = true; continue; }
    if (t.startsWith('//') || t === '') continue;
    out.push(t);
  }
  return out.join('\n');
}

/* ---------- разбор исходника ---------- */
const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
const bodyInner = html.match(/<body>([\s\S]*?)<\/body>/)[1];
const markup = bodyInner.slice(0, bodyInner.indexOf('<script>')).trim();
const scripts = [...bodyInner.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (scripts.length !== 2) throw new Error('Ожидалось 2 блока <script>, найдено ' + scripts.length);
let app = scripts[1];
const swStart = app.indexOf("  if ('serviceWorker' in navigator");
if (swStart < 0) throw new Error('Не найдена регистрация service worker');
app = app.slice(0, swStart) + '})();\n';

const version = (html.match(/APP_VERSION = '([\d.]+)'/) || [])[1] || '?';
const extraCss = [
  SCOPE + '{min-height:100vh;padding:16px max(16px,env(safe-area-inset-right)) 24px max(16px,env(safe-area-inset-left));text-align:left;letter-spacing:normal;word-break:normal}',
  SCOPE + ' button,' + SCOPE + ' input,' + SCOPE + ' select{font-family:inherit;letter-spacing:inherit;text-transform:none;box-shadow:none;margin:0}',
  SCOPE + ' h2,' + SCOPE + ' h3{font-family:inherit}',
  SCOPE + ' .sw input{width:1px;height:1px;padding:0;border:0}',
  SCOPE + ' input[type=range]{border:0;padding:0;border-radius:0;font-size:inherit}',
  '@media print{.t-rec:not(:has(' + SCOPE + ')),.t-tildalabel,#tildacopy{display:none!important}}'
].join('');

const fragment =
  '<!-- VERIFICATION / LIVE ECONOMICS ' + version + ' — версия для Тильды. Собрано tools/build-tilda.js из ' + path.basename(SRC) + '. Не редактировать вручную. -->\n' +
  '<style>' + compactCss(scopeCss(css)) + extraCss + '</style>\n' +
  '<div id="ve-app">\n' + markup.split('\n').map((l) => l.trim()).filter(Boolean).join('\n') + '\n</div>\n' +
  '<script>\n' + compactJs(scripts[0]) + '\n</script>\n' +
  '<script>\n' + compactJs(app) + '\n</script>\n';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'verification-calc-tilda.html'), fragment);
// та же вставка как текст: на iPhone/iPad .txt открывается как текст, его легко «Выбрать всё → Скопировать»
fs.writeFileSync(path.join(OUT_DIR, 'verification-calc-tilda.txt'), fragment);

/* Страница-имитация Тильды: «враждебные» общие стили, светлый фон, шапка и подвал вокруг блока */
const preview = '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>Проверка вставки в Тильду</title><style>' +
  'body{margin:0;background:#fff;color:#000;font-family:Georgia,serif;font-size:20px;line-height:2}' +
  'div{line-height:1.9}button{background:#f0f;border:3px solid #0f0;border-radius:0;padding:20px;font-size:22px}' +
  'input{border:4px solid red;font-size:24px;padding:12px;width:300px}h2,h3{font-size:40px;font-family:Times}' +
  '.t-rec{padding:0}.fake-header{padding:20px;background:#eee}</style></head><body>' +
  '<div id="allrecords"><div class="t-rec fake-header">Шапка сайта на Тильде</div>' +
  '<div class="t-rec" id="rec123">' + fragment + '</div>' +
  '<div class="t-rec fake-header">Подвал сайта</div></div></body></html>';
fs.writeFileSync(path.join(OUT_DIR, 'preview.html'), preview);

console.log('Источник: ' + path.basename(SRC) + ' (v' + version + ')');
console.log('tilda/verification-calc-tilda.html — ' + Buffer.byteLength(fragment) + ' байт');
