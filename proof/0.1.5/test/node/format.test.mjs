// Unit test of the pure helper with the Node built-in runner: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTemperature } from '../../src/format.js';

test('formats a number with one decimal and the degree sign', () => {
  assert.equal(formatTemperature(20.5), '20.5°');
});

test('missing temperature shows a placeholder', () => {
  assert.equal(formatTemperature(null), '--');
  assert.equal(formatTemperature(undefined), '--');
  assert.equal(formatTemperature(Number.NaN), '--');
});
