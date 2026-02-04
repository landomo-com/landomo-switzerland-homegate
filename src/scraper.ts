import { chromium, Browser, BrowserContext, Page } from 'rebrowser-playwright';
import { Property, ScraperConfig, ScraperResult } from '@shared/types';
import {
import { createLogger } from '@shared/logger';
  extractInitialState,
  parseListingsFromState,
  getPaginationInfo,
  HomegateInitialState,
} from './parser';

export interface HomegateScraperOptions {
  transactionTypes?: ('sale' | 'rent')[];
  locations?: string[];  // e.g., 'zuerich', 'bern', 'geneve'
  maxPages?: number;
  rateLimit?: number;    // ms between requests
  headless?: boolean;
  verbose?: boolean;
}

const DEFAULT_OPTIONS: Required<HomegateScraperOptions> = {
  transactionTypes: ['rent'],
  locations: ['zuerich'],
  maxPages: 5,
  rateLimit: 5000,  // Homegate has anti-bot protection, be conservative
  headless: true,
  verbose: false,
};

export class HomegateScraper {
  private logger = createLogger(this.constructor.name);
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private options: Required<HomegateScraperOptions>;

  private readonly baseUrl = 'https://www.homegate.ch';

  constructor(options: HomegateScraperOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  private log(message: string): void {
    if (this.options.verbose) {
      this.logger.info(`[HomegateScraper] ${message}`);
    }
  }

  /**
   * Initialize browser with anti-detection settings
   * Uses rebrowser-playwright which has built-in anti-detection
   */
  async init(): Promise<void> {
    this.log('Initializing browser...');

    this.browser = await chromium.launch({
      headless: this.options.headless,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-features=IsolateOrigins,site-per-process',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
      ],
    });

    this.context = await this.browser.newContext({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      viewport: { width: 1440, height: 900 },
      locale: 'de-CH',
      timezoneId: 'Europe/Zurich',
      geolocation: { latitude: 47.3769, longitude: 8.5417 }, // Zurich
      permissions: ['geolocation'],
      extraHTTPHeaders: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language': 'de-CH,de;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'max-age=0',
        'Sec-Ch-Ua': '"Chromium";v="122", "Not(A:Brand";v="24", "Google Chrome";v="122"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"macOS"',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1',
      },
    });

    this.log('Browser initialized');
  }

  /**
   * Wait for any CAPTCHA challenge to complete
   */
  private async waitForChallenge(page: Page): Promise<boolean> {
    // Check if we're on a CAPTCHA page
    const html = await page.content();

    if (html.includes('captcha-delivery.com') || html.includes('DataDome')) {
      this.log('CAPTCHA detected, waiting for resolution...');

      // Wait up to 30 seconds for the challenge to resolve
      for (let i = 0; i < 30; i++) {
        await this.sleep(1000);

        const currentHtml = await page.content();
        if (!currentHtml.includes('captcha-delivery.com') && !currentHtml.includes('DataDome')) {
          this.log('CAPTCHA resolved');
          return true;
        }

        // Check for actual content appearing
        if (currentHtml.includes('__INITIAL_STATE__') || currentHtml.includes('HgListingCard')) {
          this.log('Content loaded after challenge');
          return true;
        }
      }

      this.log('CAPTCHA did not resolve within timeout');
      return false;
    }

    return true;
  }

  /**
   * Close browser
   */
  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
    }
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
    this.log('Browser closed');
  }

  /**
   * Sleep for rate limiting
   */
  private async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Build listing URL for Homegate
   * Pattern: https://www.homegate.ch/{mieten|kaufen}/immobilien/ort-{location}/trefferliste?ep={page}
   */
  private buildListingUrl(transactionType: 'sale' | 'rent', location: string, page?: number): string {
    const txType = transactionType === 'sale' ? 'kaufen' : 'mieten';
    let url = `${this.baseUrl}/${txType}/immobilien/ort-${location}/trefferliste`;

    if (page && page > 1) {
      url += `?ep=${page}`;
    }

    return url;
  }

  /**
   * Perform human-like mouse movements
   */
  private async humanizeInteraction(page: Page): Promise<void> {
    try {
      // Random mouse movement
      await page.mouse.move(
        Math.floor(Math.random() * 800) + 100,
        Math.floor(Math.random() * 400) + 100
      );
      await this.sleep(100 + Math.random() * 200);

      // Slight scroll using page.evaluate with proper typing
      const scrollAmount = Math.floor(Math.random() * 100);
      await page.evaluate((amount: number) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (globalThis as any).scrollBy(0, amount);
      }, scrollAmount);
      await this.sleep(200 + Math.random() * 300);
    } catch {
      // Ignore interaction errors
    }
  }

  /**
   * Fetch and parse a single listing page
   */
  async scrapePage(
    url: string,
    transactionType: 'sale' | 'rent'
  ): Promise<{ properties: Property[]; pageCount: number; totalCount: number }> {
    if (!this.context) {
      throw new Error('Browser not initialized. Call init() first.');
    }

    this.log(`Scraping: ${url}`);

    const page = await this.context.newPage();

    try {
      // Navigate with realistic behavior
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: 60000
      });

      // Wait for potential JS rendering
      await this.sleep(3000);

      // Check and wait for any CAPTCHA challenge
      const challengeResolved = await this.waitForChallenge(page);
      if (!challengeResolved) {
        this.log('Could not resolve CAPTCHA challenge');
        return { properties: [], pageCount: 0, totalCount: 0 };
      }

      // Human-like interaction
      await this.humanizeInteraction(page);

      // Try to wait for listings to appear
      try {
        await page.waitForSelector('[data-test="result-list"], .HgListingCard, [class*="ResultList"], [class*="listing"]', {
          timeout: 20000
        });
      } catch {
        this.log('Could not find listing selector, continuing...');
      }

      // Get page content
      const html = await page.content();

      // Extract __INITIAL_STATE__
      const initialState = extractInitialState(html);

      if (!initialState) {
        this.log('Could not extract __INITIAL_STATE__ from page');

        // Check if blocked
        if (html.includes('captcha') || html.includes('blocked') || html.includes('DataDome')) {
          this.log('Page appears to be blocked by anti-bot protection');
        }

        // Debug: Save HTML for inspection
        if (this.options.verbose) {
          const fs = await import('fs');
          const debugPath = `/tmp/homegate_debug_${Date.now()}.html`;
          fs.writeFileSync(debugPath, html);
          this.log(`Debug HTML saved to: ${debugPath}`);
        }

        return { properties: [], pageCount: 0, totalCount: 0 };
      }

      // Parse listings
      const properties = parseListingsFromState(initialState, transactionType);
      const paginationInfo = getPaginationInfo(initialState);

      this.log(`Parsed ${properties.length} properties (total: ${paginationInfo.totalCount}, pages: ${paginationInfo.pageCount})`);

      return {
        properties,
        pageCount: paginationInfo.pageCount,
        totalCount: paginationInfo.totalCount,
      };

    } catch (error) {
      this.log(`Error scraping ${url}: ${error}`);
      throw error;
    } finally {
      await page.close();
    }
  }

  /**
   * Scrape a single location with pagination
   */
  async scrapeLocation(
    transactionType: 'sale' | 'rent',
    location: string
  ): Promise<{ properties: Property[]; pagesScraped: number; errors: string[] }> {
    const properties: Property[] = [];
    const seenIds = new Set<string>();
    const errors: string[] = [];
    let pagesScraped = 0;

    try {
      // First page to get pagination info
      const firstPageUrl = this.buildListingUrl(transactionType, location, 1);
      const firstResult = await this.scrapePage(firstPageUrl, transactionType);

      for (const property of firstResult.properties) {
        if (!seenIds.has(property.id)) {
          seenIds.add(property.id);
          properties.push(property);
        }
      }
      pagesScraped++;

      const totalPages = Math.min(firstResult.pageCount, this.options.maxPages);
      this.log(`Total pages available: ${firstResult.pageCount}, will scrape: ${totalPages}`);

      // Scrape remaining pages
      for (let page = 2; page <= totalPages; page++) {
        try {
          await this.sleep(this.options.rateLimit);

          const pageUrl = this.buildListingUrl(transactionType, location, page);
          const result = await this.scrapePage(pageUrl, transactionType);

          for (const property of result.properties) {
            if (!seenIds.has(property.id)) {
              seenIds.add(property.id);
              properties.push(property);
            }
          }
          pagesScraped++;

          // If no properties found, likely hit end
          if (result.properties.length === 0) {
            this.log(`No properties on page ${page}, stopping pagination`);
            break;
          }

        } catch (error) {
          const errorMsg = `Error on page ${page}: ${error}`;
          errors.push(errorMsg);
          this.log(errorMsg);
          // Continue to next page on error
        }
      }

    } catch (error) {
      const errorMsg = `Error scraping location ${location}: ${error}`;
      errors.push(errorMsg);
      this.log(errorMsg);
    }

    return { properties, pagesScraped, errors };
  }

  /**
   * Main scrape method
   */
  async scrape(): Promise<ScraperResult> {
    const result: ScraperResult = {
      properties: [],
      totalFound: 0,
      pagesScraped: 0,
      errors: [],
    };

    try {
      await this.init();

      const seenIds = new Set<string>();

      for (const transactionType of this.options.transactionTypes) {
        for (const location of this.options.locations) {
          this.log(`Scraping ${transactionType} in ${location}...`);

          const locationResult = await this.scrapeLocation(transactionType, location);

          for (const property of locationResult.properties) {
            if (!seenIds.has(property.id)) {
              seenIds.add(property.id);
              result.properties.push(property);
              result.totalFound++;
            }
          }

          result.pagesScraped += locationResult.pagesScraped;
          result.errors.push(...locationResult.errors);

          // Rate limit between locations
          if (this.options.locations.indexOf(location) < this.options.locations.length - 1) {
            await this.sleep(this.options.rateLimit);
          }
        }
      }

    } catch (error) {
      result.errors.push(`Fatal error: ${error}`);
      this.logger.error('Fatal scraper error:', error);
    } finally {
      await this.close();
    }

    return result;
  }

  /**
   * Scrape a specific search configuration (convenience method)
   */
  async scrapeSearch(
    transactionType: 'sale' | 'rent',
    location: string,
    maxPages: number = 5
  ): Promise<Property[]> {
    const originalMaxPages = this.options.maxPages;
    this.options.maxPages = maxPages;

    try {
      await this.init();
      const result = await this.scrapeLocation(transactionType, location);
      return result.properties;
    } finally {
      this.options.maxPages = originalMaxPages;
      await this.close();
    }
  }
}

/**
 * Get scraper configuration
 */
export function getConfig(): ScraperConfig {
  return {
    portal: 'homegate',
    baseUrl: 'https://www.homegate.ch',
    transactionTypes: ['sale', 'rent'],
    rateLimit: 3000,
    maxRetries: 3,
  };
}
