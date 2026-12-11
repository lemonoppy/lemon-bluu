import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { adjustedZr, saveToTsv } from './utils';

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

test('writes TSV rows in pbe_defense column order', async () => {
  const filename = path.join(os.tmpdir(), `pbe-defense-${process.pid}.tsv`);

  await saveToTsv(
    [
      {
        name: 'Test, Player',
        url: 'http://example.com/player_1.html',
        careerFieldingStats: [
          {
            'Year/Team/League': '2081 Brew City - R',
            POS: 'SS',
            G: '54',
            GS: '50',
            PO: '40',
            A: '120',
            DP: '9',
            TC: '164',
            E: '4',
            PCT: '.976',
            INN: '491.1',
            RNG: '2.95',
            ZR: '+1.0',
            EFF: '.973',
            PB: '',
            RSTA: '',
            RTO: '',
            'RTO%': '',
          },
        ],
      },
    ],
    filename,
  );

  const [header, row] = (await fs.readFile(filename, 'utf8')).split('\n');
  await fs.rm(filename);

  assert.deepEqual(header.split('\t'), [
    'player',
    'url',
    'position',
    'games',
    'games_started',
    'put_outs',
    'assists',
    'double_plays',
    'total_chances',
    'errors',
    'fielding_pct',
    'innings',
    'range',
    'zone_rating',
    'efficiency',
    'adjusted_zone_rating',
    'season',
    'team',
  ]);
  assert.deepEqual(row.split('\t'), [
    'Test, Player',
    'http://example.com/player_1.html',
    'SS',
    '54',
    '50',
    '40',
    '120',
    '9',
    '164',
    '4',
    '.976',
    '491.1',
    '2.95',
    '1.0',
    '.973',
    '3.5',
    '2081',
    'Brew City',
  ]);
});
