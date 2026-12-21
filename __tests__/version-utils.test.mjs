import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNewerVersion, normalizeVersion } from '../src/utils/version-utils.ts';

test('normalizeVersion strips leading v and pre-release/build suffixes', () => {
    assert.equal(normalizeVersion('v4.0.0'), '4.0.0');
    assert.equal(normalizeVersion('V4.1.2-beta.1'), '4.1.2');
    assert.equal(normalizeVersion(' 5.0.0+12 '), '5.0.0');
});

test('isNewerVersion detects strictly newer semver releases only', () => {
    assert.equal(isNewerVersion('4.0.0', 'v4.0.1'), true);
    assert.equal(isNewerVersion('4.0.0', 'v4.1.0'), true);
    assert.equal(isNewerVersion('4.0.0', 'v5.0.0'), true);
    assert.equal(isNewerVersion('4.0.0', 'v4.0.0'), false);
    assert.equal(isNewerVersion('4.0.0', 'v3.9.9'), false);
    assert.equal(isNewerVersion('4.0.0', 'v4.0'), false);
    assert.equal(isNewerVersion('4.0.0', 'invalid-tag'), false);
});
