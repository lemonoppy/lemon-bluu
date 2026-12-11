import fs from 'fs/promises';

import axios from 'axios';
import * as cheerio from 'cheerio';

import { FieldingStatRow, PlayerData } from './types';

export const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchPage(url: string): Promise<string | null> {
  try {
    console.log(`Fetching: ${url}`);
    const response = await axios.get<string>(url);
    return response.data;
  } catch (error) {
    console.error(`Error fetching ${url}:`, (error as Error).message);
    return null;
  }
}

/**
 * Extract Career Fielding Stats from a player page, including all positions.
 */
export function extractCareerFieldingStats(
  html: string,
  playerName: string,
): FieldingStatRow[] {
  const $ = cheerio.load(html);
  type CheerioResult = ReturnType<typeof $>;
  const stats: FieldingStatRow[] = [];
  let careerTable: CheerioResult | null = null;

  $('th.boxtitle').each((_i, element) => {
    const title = $(element).text().trim().toUpperCase();
    if (title.includes('CAREER FIELDING')) {
      const parentTable = $(element).closest('table');
      careerTable = parentTable.next('table');
      return false;
    }
  });

  if (!careerTable || (careerTable as CheerioResult).length === 0) {
    $('td.boxtitle').each((_i, element) => {
      const title = $(element).text().trim().toUpperCase();
      if (title.includes('CAREER FIELDING')) {
        const parentTable = $(element).closest('table');
        careerTable = parentTable.next('table');
        return false;
      }
    });
  }

  if (!careerTable || (careerTable as CheerioResult).length === 0) {
    console.log(`No Career Fielding Stats table found for ${playerName}`);
    return stats;
  }

  const headers: string[] = [];
  let headerRowIndex = -1;

  (careerTable as CheerioResult).find('tr').each((i, row) => {
    const thElements = $(row).find('th');
    const cells = $(row).find('th, td');

    if (thElements.length > 0 || cells.first().text().trim() === 'Year') {
      cells.each((_j, cell) => {
        headers.push($(cell).text().trim());
      });
      headerRowIndex = i;
      return false;
    }
  });

  if (headers.length === 0) {
    console.log(`No headers found in Career Fielding Stats for ${playerName}`);
    return stats;
  }

  (careerTable as CheerioResult).find('tr').each((i, row) => {
    if (i <= headerRowIndex) return;

    const cells = $(row).find('td');
    if (cells.length === 0) return;

    const rowData: FieldingStatRow = {};
    cells.each((j, cell) => {
      const header = headers[j] ?? `column_${j}`;
      rowData[header] = $(cell).text().trim();
    });

    const firstValue = Object.values(rowData)[0];
    if (
      firstValue &&
      (firstValue.match(/\d{4}/) || firstValue.match(/Total|Career/i))
    ) {
      stats.push(rowData);
    }
  });

  return stats;
}

export async function saveToJson(
  data: PlayerData[],
  filename: string,
): Promise<void> {
  try {
    await fs.writeFile(filename, JSON.stringify(data, null, 2));
    console.log(`\n✓ Data saved to ${filename}`);
    console.log(`Total players: ${data.length}`);
  } catch (error) {
    console.error('Error saving to JSON:', (error as Error).message);
  }
}

// 162-game positional adjustments scaled to the PBE's 108-game season.
const POSITIONAL_ADJUSTMENT: Record<string, number> = {
  C: 8.3,
  '1B': -8.3,
  '2B': 1.7,
  SS: 5,
  '3B': 1.7,
  LF: -5,
  CF: 1.7,
  RF: -5,
  DH: -11.7,
  P: 0,
};

const SEASON_GAMES = 108;

/** ZR plus the position's adjustment, prorated over games played there. */
export function adjustedZr(stat: FieldingStatRow): string {
  const zr = Number.parseFloat((stat['ZR'] ?? '').replace(/\+/g, ''));
  const games = Number.parseFloat(stat['G'] ?? '');
  const adjustment = POSITIONAL_ADJUSTMENT[stat['POS'] ?? ''] ?? 0;

  if (Number.isNaN(zr) || Number.isNaN(games)) return '';

  return (zr + (adjustment * games) / SEASON_GAMES).toFixed(1);
}

export function getStatSeason(stat: FieldingStatRow): number | null {
  const match = (stat['Year/Team/League'] ?? '').match(/(\d{4})/);
  return match ? Number.parseInt(match[1], 10) : null;
}

function getStatTeam(stat: FieldingStatRow): string {
  return (stat['Year/Team/League'] ?? '')
    .split(' - ')[0]
    .replace(/^\d{4}\s+/, '');
}

/** Player lists show "Last, First"; outputs use "First Last". */
function formatPlayerName(name: string): string {
  const comma = name.indexOf(',');
  return comma === -1
    ? name
    : `${name.slice(comma + 1).trim()} ${name.slice(0, comma).trim()}`;
}

// Mirrors the pbe_defense table (minus its generated id).
const TSV_HEADERS = [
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
];

export async function saveToTsv(
  data: PlayerData[],
  filename: string,
): Promise<void> {
  try {
    const rows: string[] = [TSV_HEADERS.join('\t')];

    for (const player of data) {
      for (const stat of player.careerFieldingStats) {
        const row = [
          formatPlayerName(player.name),
          player.url,
          stat['POS'] ?? '',
          stat['G'] ?? '',
          stat['GS'] ?? '',
          stat['PO'] ?? '',
          stat['A'] ?? '',
          stat['DP'] ?? '',
          stat['TC'] ?? '',
          stat['E'] ?? '',
          stat['PCT'] ?? '',
          stat['INN'] ?? '',
          stat['RNG'] ?? '',
          (stat['ZR'] ?? '').replace(/\+/g, ''),
          stat['EFF'] ?? '',
          adjustedZr(stat),
          getStatSeason(stat) ??
            player.scrapedFromYear ??
            player.lastActiveSeason ??
            '',
          getStatTeam(stat),
        ];
        rows.push(row.join('\t'));
      }
    }

    await fs.writeFile(filename, rows.join('\n'));
    console.log(`✓ Data saved to ${filename} (ready for Google Sheets)`);
  } catch (error) {
    console.error('Error saving to TSV:', (error as Error).message);
  }
}
