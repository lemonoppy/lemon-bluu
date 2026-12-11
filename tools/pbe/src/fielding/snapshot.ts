import path from 'path';

import { dataDirectory } from '../shared/paths';

import { extractPlayerLinks } from './scraper';
import { PlayerData, PlayerLink } from './types';
import {
  delay,
  extractCareerFieldingStats,
  fetchPage,
  saveToTsv,
} from './utils';

const BASE_URL = 'http://www.pbesim.com';
const CURRENT_SEASON = 2080; // Last season in the complete store
// Players can be promoted or demoted mid-season, so read both current rosters.
const LEAGUE_IDS = [100, 101];
// Fielding tables label the PBE "MLB" and the MiLPBE "R".
const MAJOR_LEAGUE_SUFFIX = ' - MLB';
const MINOR_LEAGUE_SUFFIX = ' - R';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

function getSeason(): number {
  const seasonArgument = process.argv[2];

  if (seasonArgument) {
    if (!/^\d+$/.test(seasonArgument)) {
      console.error('Usage: yarn pbe:snapshot [season]');
      console.error('Example: yarn pbe:snapshot 2080');
      process.exit(1);
    }

    return Number.parseInt(seasonArgument, 10);
  }

  return CURRENT_SEASON + 1;
}

function getStatSeason(
  row: PlayerData['careerFieldingStats'][number],
): number | null {
  const match = (row['Year/Team/League'] ?? '').match(/(\d{4})/);
  return match ? Number.parseInt(match[1], 10) : null;
}

async function scrapeSeasonSnapshot(season: number): Promise<{
  major: PlayerData[];
  minor: PlayerData[];
}> {
  const major: PlayerData[] = [];
  const minor: PlayerData[] = [];
  let scannedCount = 0;

  for (const letter of LETTERS) {
    console.log(`\n=== Processing letter: ${letter.toUpperCase()} ===`);

    const playerLinks = new Map<string, PlayerLink>();

    for (const leagueId of LEAGUE_IDS) {
      const letterUrl = `${BASE_URL}/leagues/league_${leagueId}_players_${letter}.html`;
      const letterHtml = await fetchPage(letterUrl);

      if (!letterHtml) {
        console.log(`Skipping ${letterUrl} - failed to fetch page`);
        await delay(1000);
        continue;
      }

      for (const player of extractPlayerLinks(letterHtml)) {
        playerLinks.set(player.url, player);
      }
    }

    console.log(
      `Found ${playerLinks.size} players starting with ${letter.toUpperCase()}`,
    );

    for (const player of playerLinks.values()) {
      scannedCount++;
      console.log(`  ${player.name}`);

      const playerHtml = await fetchPage(player.url);
      if (!playerHtml) {
        console.log(`    Failed to fetch player page`);
        await delay(1000);
        continue;
      }

      const seasonStats = extractCareerFieldingStats(
        playerHtml,
        player.name,
      ).filter((stat) => getStatSeason(stat) === season);
      const majorStats = seasonStats.filter((stat) =>
        (stat['Year/Team/League'] ?? '').endsWith(MAJOR_LEAGUE_SUFFIX),
      );
      const minorStats = seasonStats.filter((stat) =>
        (stat['Year/Team/League'] ?? '').endsWith(MINOR_LEAGUE_SUFFIX),
      );

      if (majorStats.length > 0 || minorStats.length > 0) {
        const playerData = {
          name: player.name,
          url: player.url,
          lastActiveSeason: season,
          scrapedDate: new Date().toISOString(),
        };

        if (majorStats.length > 0) {
          major.push({ ...playerData, careerFieldingStats: majorStats });
        }
        if (minorStats.length > 0) {
          minor.push({ ...playerData, careerFieldingStats: minorStats });
        }

        console.log(
          `    → ${majorStats.length} MLB / ${minorStats.length} MiLPBE row(s) in ${season}`,
        );
      }

      await delay(1000);
    }

    await delay(2000);
  }

  console.log(`\n=== Snapshot Summary ===`);
  console.log(`Season: ${season}`);
  console.log(`Players scanned: ${scannedCount}`);
  console.log(`Players with MLB rows: ${major.length}`);
  console.log(`Players with MiLPBE rows: ${minor.length}`);
  console.log(
    `MLB fielding rows: ${major.reduce((sum, p) => sum + p.careerFieldingStats.length, 0)}`,
  );
  console.log(
    `MiLPBE fielding rows: ${minor.reduce((sum, p) => sum + p.careerFieldingStats.length, 0)}`,
  );

  return { major, minor };
}

async function main() {
  const season = getSeason();

  console.log('Starting PBE current-season fielding snapshot...');
  console.log(`Season: ${season}`);
  console.log(
    `Source: ${LEAGUE_IDS.map((id) => `${BASE_URL}/leagues/league_${id}_players_*.html`).join(', ')}\n`,
  );

  const startTime = Date.now();
  const outputDirectory = dataDirectory('fielding');

  try {
    const { major, minor } = await scrapeSeasonSnapshot(season);
    await saveToTsv(
      major,
      path.join(outputDirectory, `current_season_fielding_${season}.tsv`),
    );
    await saveToTsv(
      minor,
      path.join(outputDirectory, `current_season_fielding_${season}_minor.tsv`),
    );

    const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(2);
    console.log(`\nCompleted in ${elapsed} minutes`);
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
