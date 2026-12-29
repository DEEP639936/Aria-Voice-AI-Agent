import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextTheme, resolveInitialTheme } from './themeStorage';

describe('themeStorage', () => {
  it('respects explicit saved light preference even when system is dark', () => {
    assert.equal(resolveInitialTheme('light', true), 'light');
  });

  it('respects explicit saved dark preference even when system is light', () => {
    assert.equal(resolveInitialTheme('dark', false), 'dark');
  });

  it('falls back to system preference when nothing valid is saved', () => {
    assert.equal(resolveInitialTheme(null, true), 'dark');
    assert.equal(resolveInitialTheme(null, false), 'light');
    assert.equal(resolveInitialTheme('sepia', true), 'dark');
    assert.equal(resolveInitialTheme('', false), 'light');
  });

  it('toggles between light and dark', () => {
    assert.equal(nextTheme('light'), 'dark');
    assert.equal(nextTheme('dark'), 'light');
  });
});
