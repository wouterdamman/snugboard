// Unit test of the same pure helper with Vitest.
import { describe, expect, it } from 'vitest';
import { formatTemperature } from '../../src/format.js';

describe('formatTemperature', () => {
  it('formats a number with one decimal and the degree sign', () => {
    expect(formatTemperature(20.5)).toBe('20.5°');
  });

  it('shows a placeholder when there is no temperature', () => {
    expect(formatTemperature(null)).toBe('--');
    expect(formatTemperature(undefined)).toBe('--');
    expect(formatTemperature(Number.NaN)).toBe('--');
  });
});
