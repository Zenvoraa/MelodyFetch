const test = require('node:test');
const assert = require('node:assert/strict');

const storage = require('../src/storage');
const names = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));

test('R2 is disabled when any required credential is missing', () => {
  for (const name of names) delete process.env[name];
  assert.equal(storage.isR2Configured(), false);
});

test('R2 is enabled when account, bucket and scoped credentials are present', () => {
  process.env.R2_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';
  process.env.R2_BUCKET = 'melodyfetch-media';
  process.env.R2_ACCESS_KEY_ID = 'example-access-key';
  process.env.R2_SECRET_ACCESS_KEY = 'example-secret-key';
  assert.equal(storage.isR2Configured(), true);
});

test.after(() => {
  for (const name of names) {
    if (previous[name] === undefined) delete process.env[name];
    else process.env[name] = previous[name];
  }
});
