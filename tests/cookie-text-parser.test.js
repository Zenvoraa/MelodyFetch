'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateYoutubeCookieText } = require('../src/cookie-utils');

const header = '# Netscape HTTP Cookie File';
const tabRow = '.youtube.com\\tTRUE\\t/\\tTRUE\\t1820247081\\tPREF\\tf6=40000000';
const spacedRow = '.youtube.com TRUE / TRUE 1820247081 PREF f6=40000000';

test('accepts standard tab-separated Netscape cookies', () => {
  assert.match(validateYoutubeCookieText(header + '\\n' + tabRow), /PREF/);
});

test('accepts cookies whose tabs were converted to spaces by clipboard', () => {
  assert.match(validateYoutubeCookieText(header + '\\n' + spacedRow), /PREF/);
});

test('accepts HttpOnly rows and UTF-8 BOM', () => {
  const value = '\\uFEFF' + header + '\\n#HttpOnly_.youtube.com TRUE / TRUE 1820247081 SID abc123';
  assert.match(validateYoutubeCookieText(value), /SID/);
});

test('rejects missing header and unrelated domains', () => {
  assert.throws(() => validateYoutubeCookieText('.youtube.com TRUE / TRUE 1 PREF x'));
  assert.throws(() => validateYoutubeCookieText(header + '\\n.example.com TRUE / TRUE 1 SID x'));
});
