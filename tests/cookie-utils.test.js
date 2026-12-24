const test = require('node:test');
const assert = require('node:assert/strict');
const { validateYoutubeCookieText, validateInstagramCookieText } = require('../src/cookie-utils');

const header = '# Netscape HTTP Cookie File';

test('YouTube pasted cookie rows with spaces are rewritten with real TAB separators', () => {
  const input = [
    header,
    '.youtube.com  TRUE  /  TRUE  1832193276  SID  sample-session-value',
    '.google.com TRUE / TRUE 1832193276 NID sample-google-value'
  ].join('\n');
  const output = validateYoutubeCookieText(input);
  const row = output.split('\n')[1];
  assert.equal(row.split('\t').length, 7);
  assert.match(row, /^\.youtube\.com\tTRUE\t\/\tTRUE\t1832193276\tSID\tsample-session-value$/);
  assert.equal(output.split('\n')[2].split('\t').length, 7);
});

test('YouTube Netscape rows that already contain TABs remain valid', () => {
  const input = [header, '.youtube.com\tTRUE\t/\tTRUE\t1832193276\tSID\tsample-session-value'].join('\n');
  const output = validateYoutubeCookieText(input);
  assert.equal(output.split('\n')[1].split('\t').length, 7);
});

test('Instagram pasted cookie rows with spaces are rewritten with real TAB separators', () => {
  const input = [header, '.instagram.com  TRUE  /  TRUE  1832193276  sessionid  sample-session-value'].join('\n');
  const output = validateInstagramCookieText(input);
  assert.equal(output.split('\n')[1].split('\t').length, 7);
});

test('HttpOnly cookie rows are normalized without losing their prefix', () => {
  const input = [header, '#HttpOnly_.youtube.com TRUE / TRUE 1832193276 SID sample-session-value'].join('\n');
  const output = validateYoutubeCookieText(input);
  assert.match(output.split('\n')[1], /^#HttpOnly_\.youtube\.com\tTRUE\t\/\tTRUE\t1832193276\tSID\tsample-session-value$/);
});
