import assert from 'node:assert/strict';
import test from 'node:test';

import { adjustedZr } from './utils';

test('adjusts ZR by the positional adjustment prorated over games played', () => {
  // Full 108-game season at shortstop: +5.
  assert.equal(adjustedZr({ POS: 'SS', G: '108', ZR: '2.0' }), '7.0');
  // Half a season at shortstop: +2.5.
  assert.equal(adjustedZr({ POS: 'SS', G: '54', ZR: '1.5' }), '4.0');
  // A leading plus from the scraped table is tolerated.
  assert.equal(adjustedZr({ POS: '1B', G: '108', ZR: '+3.5' }), '-4.8');
  // DH uses the 108-game value from the adjustment table.
  assert.equal(adjustedZr({ POS: 'DH', G: '108', ZR: '2.0' }), '-9.7');
  // Pitchers get no adjustment.
  assert.equal(adjustedZr({ POS: 'P', G: '27', ZR: '0.6' }), '0.6');
  // Missing ZR yields an empty cell rather than NaN.
  assert.equal(adjustedZr({ POS: 'C', G: '108', ZR: '' }), '');
});
