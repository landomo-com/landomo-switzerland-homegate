import { createLogger } from '@shared/logger';
/**
 * Test script for the Homegate parser
 *
 * This tests the parser with sample data that matches the expected
 * window.__INITIAL_STATE__ structure from Homegate.ch
 */

import {

const logger = createLogger('module');
  extractInitialState,
  parseListingsFromState,
  getPaginationInfo,
} from './parser';

// Sample __INITIAL_STATE__ structure (simplified based on Homegate format)
const sampleInitialStateJson = {
  resultList: {
    search: {
      fullSearch: {
        result: {
          listings: [
            {
              id: '4001234567',
              accountId: 12345,
              lister: {
                phone: '+41 44 123 45 67',
              },
              listing: {
                address: {
                  locality: 'Zürich',
                  region: 'ZH',
                  postalCode: '8001',
                  street: 'Bahnhofstrasse 1',
                  country: 'CH',
                },
                categories: ['APARTMENT'],
                characteristics: {
                  numberOfRooms: 3.5,
                  livingSpace: 85,
                  floor: 2,
                  yearBuilt: 2015,
                  hasBalcony: true,
                  hasElevator: true,
                },
                localization: {
                  de: {
                    title: 'Schöne 3.5-Zimmer-Wohnung in Zürich',
                    text: 'Moderne Wohnung mit Balkon und Blick auf die Stadt.',
                  },
                  primary: 'de',
                },
                offerType: 'RENT',
                prices: {
                  rent: {
                    gross: 2850,
                    net: 2500,
                    extra: 350,
                  },
                  currency: 'CHF',
                },
              },
              listingType: {
                type: 'APARTMENT',
              },
              pictures: [
                { url: 'https://images.homegate.ch/1.jpg', description: 'Living room' },
                { url: 'https://images.homegate.ch/2.jpg', description: 'Kitchen' },
              ],
            },
            {
              id: '4001234568',
              lister: {
                phone: '+41 44 987 65 43',
              },
              listing: {
                address: {
                  locality: 'Winterthur',
                  region: 'ZH',
                  postalCode: '8400',
                  street: 'Marktgasse 10',
                },
                characteristics: {
                  numberOfRooms: 4,
                  livingSpace: 120,
                  hasGarage: true,
                  hasGarden: true,
                },
                localization: {
                  de: {
                    title: 'Geräumiges Einfamilienhaus',
                    text: 'Familienfreundliches Haus mit Garten.',
                  },
                  primary: 'de',
                },
                offerType: 'BUY',
                prices: {
                  buy: 950000,
                  currency: 'CHF',
                },
              },
              listingType: {
                type: 'HOUSE',
              },
              pictures: [
                { url: 'https://images.homegate.ch/3.jpg', description: 'Exterior' },
              ],
            },
          ],
          pageCount: 42,
          totalCount: 835,
          start: 0,
        },
      },
    },
  },
};

// Create sample HTML with embedded initial state
const sampleHtml = `
<!DOCTYPE html>
<html>
<head><title>Homegate Test</title></head>
<body>
<script>
window.__INITIAL_STATE__ = ${JSON.stringify(sampleInitialStateJson)};
</script>
<div id="app"></div>
</body>
</html>
`;

logger.info('Homegate Parser Test');
logger.info('====================\n');

// Test extractInitialState
logger.info('1. Testing extractInitialState...');
const initialState = extractInitialState(sampleHtml);

if (initialState) {
  logger.info('   [PASS] Successfully extracted initial state');
  logger.info(`   Found ${initialState.resultList?.search?.fullSearch?.result?.listings?.length || 0} listings`);
} else {
  logger.info('   [FAIL] Could not extract initial state');
  process.exit(1);
}

// Test getPaginationInfo
logger.info('\n2. Testing getPaginationInfo...');
const pagination = getPaginationInfo(initialState);
logger.info(`   Page count: ${pagination.pageCount}`);
logger.info(`   Total count: ${pagination.totalCount}`);
logger.info(`   Start: ${pagination.start}`);

if (pagination.pageCount === 42 && pagination.totalCount === 835) {
  logger.info('   [PASS] Pagination info matches expected values');
} else {
  logger.info('   [FAIL] Pagination info does not match');
}

// Test parseListingsFromState
logger.info('\n3. Testing parseListingsFromState...');
const properties = parseListingsFromState(initialState, 'rent');

logger.info(`   Parsed ${properties.length} properties`);

if (properties.length === 2) {
  logger.info('   [PASS] Correct number of properties parsed');
} else {
  logger.info('   [FAIL] Expected 2 properties');
}

// Verify first property (rent)
logger.info('\n4. Verifying first property (rental)...');
const rental = properties.find(p => p.id === 'homegate-4001234567');

if (rental) {
  logger.info(`   ID: ${rental.id}`);
  logger.info(`   Title: ${rental.title}`);
  logger.info(`   Price: ${rental.currency} ${rental.price}`);
  logger.info(`   Type: ${rental.propertyType}`);
  logger.info(`   Transaction: ${rental.transactionType}`);
  logger.info(`   City: ${rental.location.city}`);
  logger.info(`   Rooms: ${rental.details.rooms}`);
  logger.info(`   SQM: ${rental.details.sqm}`);
  logger.info(`   Features: ${rental.features.join(', ')}`);
  logger.info(`   Images: ${rental.images.length}`);
  logger.info(`   Year Built: ${rental.yearBuilt}`);
  logger.info(`   Description includes utility costs: ${rental.description?.includes('Utility costs')}`);

  const checks = [
    rental.price === 2850,
    rental.currency === 'CHF',
    rental.propertyType === 'apartment',
    rental.transactionType === 'rent',
    rental.location.city === 'Zürich',
    rental.details.rooms === 3.5,
    rental.details.sqm === 85,
    rental.features.includes('balcony'),
    rental.features.includes('elevator'),
    rental.images.length === 2,
    rental.yearBuilt === 2015, // NEW: yearBuilt as dedicated field
    rental.description?.includes('Utility costs') === true, // NEW: utility costs in description
    rental.description?.includes('350') === true, // NEW: utility cost amount
  ];

  if (checks.every(c => c)) {
    logger.info('   [PASS] All rental property checks passed');
  } else {
    logger.info('   [FAIL] Some rental property checks failed');
    checks.forEach((c, i) => {
      if (!c) logger.info(`   Check ${i} failed`);
    });
  }
} else {
  logger.info('   [FAIL] Could not find rental property');
}

// Verify second property (sale)
logger.info('\n5. Verifying second property (sale)...');
const sale = properties.find(p => p.id === 'homegate-4001234568');

if (sale) {
  logger.info(`   ID: ${sale.id}`);
  logger.info(`   Title: ${sale.title}`);
  logger.info(`   Price: ${sale.currency} ${sale.price}`);
  logger.info(`   Type: ${sale.propertyType}`);
  logger.info(`   Transaction: ${sale.transactionType}`);
  logger.info(`   City: ${sale.location.city}`);

  const checks = [
    sale.price === 950000,
    sale.propertyType === 'house',
    sale.transactionType === 'sale',
    sale.location.city === 'Winterthur',
    sale.features.includes('garage'),
    sale.features.includes('garden'),
  ];

  if (checks.every(c => c)) {
    logger.info('   [PASS] All sale property checks passed');
  } else {
    logger.info('   [FAIL] Some sale property checks failed');
  }
} else {
  logger.info('   [FAIL] Could not find sale property');
}

logger.info('\n====================');
logger.info('Parser tests completed!');
logger.info("\nNote: The scraper may be blocked by Homegate\'s DataDome CAPTCHA protection.");
logger.info('See README for alternative approaches.');
