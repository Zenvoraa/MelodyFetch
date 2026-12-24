'use strict';

const MAX_COOKIE_TEXT_BYTES = 1024 * 1024;
const COOKIE_HEADERS = new Set(['# Netscape HTTP Cookie File', '# HTTP Cookie File']);

function normalizeNetscapeRows(content) {
  return content.split('\n').map(line => {
    if (!line.trim()) return '';
    if (line.trimStart().startsWith('#') && !/^\s*#HttpOnly_/i.test(line)) return line;

    const leading = line.match(/^\s*/)?.[0] || '';
    let row = line.slice(leading.length);
    let httpOnlyPrefix = '';
    if (/^#HttpOnly_/i.test(row)) {
      httpOnlyPrefix = row.slice(0, '#HttpOnly_'.length);
      row = row.slice('#HttpOnly_'.length);
    }

    let fields = row.includes('\t') ? row.split('\t') : row.trim().split(/[ \t]+/);
    // Telegram and some clipboard paths replace TABs with spaces. Rebuild the
    // seven Netscape columns with real TAB separators before saving the file.
    if (fields.length < 7) return line;
    if (fields.length > 7) fields = [...fields.slice(0, 6), fields.slice(6).join(' ')];
    return leading + httpOnlyPrefix + fields.slice(0, 6).join('\t') + '\t' + fields[6];
  }).join('\n');
}

function validateCookieText(rawText, platform) {
  const content = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r/g, '').trim();
  if (!content || content.includes(String.fromCharCode(0))) {
    throw new Error('متن خالی است یا کاراکتر غیرمجاز دارد.');
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_COOKIE_TEXT_BYTES) {
    throw new Error('حجم متن بیشتر از ۱ مگابایت است.');
  }

  const firstLine = (content.split('\n', 1)[0] || '').replace(/^\uFEFF/, '').trim();
  if (!COOKIE_HEADERS.has(firstLine)) {
    throw new Error('هدر Netscape در خط اول پیدا نشد.');
  }

  const normalized = normalizeNetscapeRows(content).replace(/\n+$/, '') + '\n';
  const rows = normalized.split('\n').filter(line => {
    let row = line.trim();
    if (!row || (row.startsWith('#') && !/^#HttpOnly_/i.test(row))) return false;
    row = row.replace(/^#HttpOnly_/i, '');
    const fields = row.includes('\t') ? row.split('\t') : row.trim().split(/[ \t]+/);
    const domain = (fields[0] || '').replace(/^\./, '').toLowerCase();
    return fields.length >= 7 && (
      domain === platform || domain.endsWith('.' + platform) ||
      (platform === 'youtube.com' && (domain === 'google.com' || domain.endsWith('.google.com')))
    );
  });

  if (rows.length === 0) {
    throw new Error('هیچ ردیف معتبر مربوط به ' + platform + ' پیدا نشد.');
  }
  return normalized;
}

function validateYoutubeCookieText(rawText) {
  return validateCookieText(rawText, 'youtube.com');
}

function validateInstagramCookieText(rawText) {
  return validateCookieText(rawText, 'instagram.com');
}

module.exports = { validateYoutubeCookieText, validateInstagramCookieText, MAX_COOKIE_TEXT_BYTES };
