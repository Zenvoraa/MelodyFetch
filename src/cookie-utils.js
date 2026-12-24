'use strict';

const MAX_COOKIE_TEXT_BYTES = 1024 * 1024;
const COOKIE_HEADERS = new Set(['# Netscape HTTP Cookie File', '# HTTP Cookie File']);

function validateYoutubeCookieText(rawText) {
  const content = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r/g, '').trim();
  if (!content || content.includes(String.fromCharCode(0))) {
    throw new Error('متن خالی است یا کاراکتر غیرمجاز دارد.');
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_COOKIE_TEXT_BYTES) {
    throw new Error('حجم متن بیشتر از ۱ مگابایت است.');
  }

  const normalized = content.replace(/\n+$/, '') + '\n';
  const firstLine = (normalized.split('\n', 1)[0] || '').replace(/^\uFEFF/, '').trim();
  if (!COOKIE_HEADERS.has(firstLine)) {
    throw new Error('هدر Netscape در خط اول پیدا نشد.');
  }

  const rows = normalized.split('\n').filter(line => {
    const row = line.trim().replace(/^#HttpOnly_/i, '');
    if (!row || row.startsWith('#')) return false;
    // Some mobile/desktop clipboard paths convert Netscape TAB separators to spaces.
    const fields = row.split(/[\t ]+/);
    const domain = (fields[0] || '').replace(/^\./, '').toLowerCase();
    return fields.length >= 7 &&
      (domain === 'youtube.com' || domain.endsWith('.youtube.com') ||
       domain === 'google.com' || domain.endsWith('.google.com'));
  });

  if (rows.length === 0) {
    throw new Error('هیچ ردیف معتبر مربوط به youtube.com یا google.com پیدا نشد.');
  }
  return normalized;
}


function validateInstagramCookieText(rawText) {
  const content = String(rawText || '').replace(/^\\uFEFF/, '').replace(/\\r/g, '').trim();
  if (!content || content.includes(String.fromCharCode(0))) {
    throw new Error('متن خالی است یا کاراکتر غیرمجاز دارد.');
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_COOKIE_TEXT_BYTES) {
    throw new Error('حجم متن بیشتر از ۱ مگابایت است.');
  }

  const normalized = content.replace(/\\n+$/, '') + '\\n';
  const firstLine = (normalized.split('\\n', 1)[0] || '').replace(/^\\uFEFF/, '').trim();
  if (!COOKIE_HEADERS.has(firstLine)) {
    throw new Error('هدر Netscape در خط اول پیدا نشد.');
  }

  const rows = normalized.split('\\n').filter(line => {
    const row = line.trim().replace(/^#HttpOnly_/i, '');
    if (!row || row.startsWith('#')) return false;
    const fields = row.split(/[\\t ]+/);
    const domain = (fields[0] || '').replace(/^\\./, '').toLowerCase();
    return fields.length >= 7 &&
      (domain === 'instagram.com' || domain.endsWith('.instagram.com'));
  });

  if (rows.length === 0) {
    throw new Error('هیچ ردیف معتبر مربوط به instagram.com پیدا نشد.');
  }
  return normalized;
}

module.exports = { validateYoutubeCookieText, validateInstagramCookieText, MAX_COOKIE_TEXT_BYTES };
