#!/usr/bin/env node

import { HomegateScraper, HomegateScraperOptions } from './scraper';
import { Property, ScraperResult } from '@shared/types';
import * as fs from 'fs';
import * as path from 'path';
import { createLogger } from '@shared/logger';

const logger = createLogger('module');

interface CliOptions {
  transactionType?: 'sale' | 'rent' | 'all';
  location?: string;
  maxPages?: number;
  output?: string;
  format?: 'json' | 'csv';
  verbose?: boolean;
  headless?: boolean;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '-t':
      case '--transaction':
        options.transactionType = args[++i] as 'sale' | 'rent' | 'all';
        break;
      case '-l':
      case '--location':
        options.location = args[++i];
        break;
      case '-m':
      case '--max-pages':
        options.maxPages = parseInt(args[++i], 10);
        break;
      case '-o':
      case '--output':
        options.output = args[++i];
        break;
      case '-f':
      case '--format':
        options.format = args[++i] as 'json' | 'csv';
        break;
      case '-v':
      case '--verbose':
        options.verbose = true;
        break;
      case '--no-headless':
        options.headless = false;
        break;
      case '-h':
      case '--help':
        printHelp();
        process.exit(0);
    }
  }

  return options;
}

function printHelp(): void {
  logger.info(`
Homegate.ch Scraper - Switzerland Real Estate
==============================================

Switzerland's largest real estate portal with ~100,000 listings.

Usage: npx ts-node src/index.ts [options]

Options:
  -t, --transaction <type>   Transaction type: sale, rent, or all (default: rent)
  -l, --location <name>      Location/city to search (default: zuerich)
  -m, --max-pages <n>        Maximum pages to scrape (default: 5)
  -o, --output <file>        Output file path (default: stdout)
  -f, --format <format>      Output format: json or csv (default: json)
  -v, --verbose              Enable verbose logging
  --no-headless              Run browser with visible window
  -h, --help                 Show this help message

Examples:
  # Scrape rentals in Zurich (default)
  npx ts-node src/index.ts

  # Scrape apartments for sale in Bern
  npx ts-node src/index.ts -t sale -l bern -m 3

  # Scrape rentals in Geneva and save to file
  npx ts-node src/index.ts -t rent -l geneve -o results.json

  # Scrape with verbose output
  npx ts-node src/index.ts -v -m 2

Common locations:
  zuerich, bern, geneve, basel, lausanne, winterthur, st-gallen,
  luzern, lugano, biel-bienne, thun, fribourg, schaffhausen, chur

IMPORTANT - Anti-Bot Protection:
  Homegate.ch uses DataDome CAPTCHA protection which may block automated access.
  If you encounter CAPTCHA blocks:
  1. Try running with --no-headless to see the browser
  2. Use longer delays between requests (rate limit)
  3. Consider using a residential proxy
  4. Run the parser test to verify your setup: npx ts-node src/test-parser.ts

Technical Notes:
  - Data is extracted from embedded JSON (window.__INITIAL_STATE__)
  - The parser handles both RENT and BUY listing formats
  - Default delay between pages is 5 seconds
  - URL pattern: homegate.ch/{mieten|kaufen}/immobilien/ort-{location}/trefferliste
  - Pagination: ?ep={page_number}
`);
}

function propertiesToCsv(properties: Property[]): string {
  if (properties.length === 0) return '';

  const headers = [
    'id', 'title', 'price', 'currency', 'propertyType', 'transactionType',
    'city', 'region', 'address', 'country',
    'sqm', 'rooms', 'floor',
    'features', 'url', 'scrapedAt'
  ];

  const rows = properties.map(p => [
    p.id,
    `"${(p.title || '').replace(/"/g, '""')}"`,
    p.price,
    p.currency,
    p.propertyType,
    p.transactionType,
    p.location.city,
    p.location.region || '',
    `"${(p.location.address || '').replace(/"/g, '""')}"`,
    p.location.country,
    p.details.sqm || '',
    p.details.rooms || '',
    p.details.floor || '',
    `"${p.features.join('; ')}"`,
    p.url,
    p.scrapedAt
  ].join(','));

  return [headers.join(','), ...rows].join('\n');
}

async function main(): Promise<void> {
  const options = parseArgs();

  logger.info('Homegate.ch Scraper');
  logger.info('===================\n');

  // Build scraper options
  const scraperOptions: HomegateScraperOptions = {
    verbose: options.verbose,
    headless: options.headless !== false,
    maxPages: options.maxPages || 5,
    rateLimit: 3000, // 3 seconds between requests
  };

  // Set transaction types
  if (options.transactionType && options.transactionType !== 'all') {
    scraperOptions.transactionTypes = [options.transactionType];
  } else if (options.transactionType === 'all') {
    scraperOptions.transactionTypes = ['sale', 'rent'];
  } else {
    scraperOptions.transactionTypes = ['rent']; // Default to rent
  }

  // Set locations
  if (options.location) {
    scraperOptions.locations = [options.location.toLowerCase()];
  } else {
    scraperOptions.locations = ['zuerich']; // Default to Zurich
  }

  const scraper = new HomegateScraper(scraperOptions);

  try {
    logger.info('Starting scrape...');
    logger.info(`Transaction types: ${scraperOptions.transactionTypes?.join(', ')}`);
    logger.info(`Locations: ${scraperOptions.locations?.join(', ')}`);
    logger.info(`Max pages: ${scraperOptions.maxPages}`);
    logger.info(`Rate limit: ${scraperOptions.rateLimit}ms`);
    logger.info('');

    const result: ScraperResult = await scraper.scrape();

    logger.info('\nScrape completed!');
    logger.info('=================');

    // Check for CAPTCHA issues
    if (result.totalFound === 0 && result.pagesScraped > 0) {
      logger.info('\nWARNING: No properties found. This may be due to DataDome CAPTCHA protection.');
      logger.info('Try the following:');
      logger.info('  1. Run with --no-headless to see the browser');
      logger.info('  2. Manually solve any CAPTCHA in the browser window');
      logger.info('  3. Use a residential proxy or VPN');
      logger.info('  4. Run the parser test: npx ts-node src/test-parser.ts');
      logger.info('');
    }

    // Calculate stats
    const saleCount = result.properties.filter(p => p.transactionType === 'sale').length;
    const rentCount = result.properties.filter(p => p.transactionType === 'rent').length;

    // Property type breakdown
    const typeBreakdown: Record<string, number> = {};
    for (const p of result.properties) {
      typeBreakdown[p.propertyType] = (typeBreakdown[p.propertyType] || 0) + 1;
    }

    logger.info(`Total properties found: ${result.totalFound}`);
    if (saleCount > 0) logger.info(`  - Sale listings: ${saleCount}`);
    if (rentCount > 0) logger.info(`  - Rent listings: ${rentCount}`);
    logger.info(`Pages scraped: ${result.pagesScraped}`);

    if (Object.keys(typeBreakdown).length > 0) {
      logger.info('Property types:');
      for (const [type, count] of Object.entries(typeBreakdown).sort((a, b) => b[1] - a[1])) {
        logger.info(`  - ${type}: ${count}`);
      }
    }

    if (result.errors.length > 0) {
      logger.info(`\nErrors: ${result.errors.length}`);
      for (const error of result.errors.slice(0, 5)) {
        logger.info(`  - ${error}`);
      }
      if (result.errors.length > 5) {
        logger.info(`  ... and ${result.errors.length - 5} more`);
      }
    }

    // Sample listings
    if (result.properties.length > 0) {
      logger.info('\nSample listings:');
      for (const p of result.properties.slice(0, 3)) {
        logger.info(`  - ${p.title}`);
        logger.info(`    Price: ${p.currency} ${p.price.toLocaleString()}`);
        logger.info(`    Location: ${p.location.city}${p.location.region ? `, ${p.location.region}` : ''}`);
        logger.info(`    URL: ${p.url}`);
        logger.info('');
      }
    }

    // Output results
    const outputFormat = options.format || 'json';
    let output: string;

    if (outputFormat === 'csv') {
      output = propertiesToCsv(result.properties);
    } else {
      output = JSON.stringify(result, null, 2);
    }

    if (options.output) {
      const outputPath = path.resolve(options.output);
      fs.writeFileSync(outputPath, output);
      logger.info(`\nResults saved to: ${outputPath}`);
    } else if (!options.verbose && result.properties.length > 0) {
      // Only output full JSON if not verbose (verbose already shows sample)
      logger.info('\n--- Full Results (JSON) ---\n');
      logger.debug('Variable', output);
    }

  } catch (error) {
    logger.error('Scraper error:', error);
    process.exit(1);
  }
}

// Export for programmatic use
export { HomegateScraper, HomegateScraperOptions };
export * from './parser';
export { getConfig } from './scraper';

// Run if called directly
if (require.main === module) {
  main().catch(err => logger.error('Error', err));
}
