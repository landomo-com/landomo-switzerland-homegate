import { Property } from '@shared/types';

/**
 * Homegate.ch Initial State JSON structure
 * Data is embedded in window.__INITIAL_STATE__ within the HTML
 */

// Location data in Homegate listing
interface HomegateLocation {
  address?: {
    locality?: string;
    region?: string;
    postalCode?: string;
    street?: string;
    country?: string;
  };
  geo?: {
    latitude?: number;
    longitude?: number;
  };
}

// Listing characteristics
interface HomegateCharacteristics {
  numberOfRooms?: number;
  livingSpace?: number;
  floor?: number;
  yearBuilt?: number;
  hasBalcony?: boolean;
  hasGarage?: boolean;
  hasParking?: boolean;
  hasElevator?: boolean;
  hasGarden?: boolean;
  isWheelchairAccessible?: boolean;
  hasCableTv?: boolean;
  isChildFriendly?: boolean;
  petAllowed?: boolean;
}

// Price information
interface HomegatePrice {
  buy?: number;
  rent?: {
    gross?: number;
    net?: number;
    extra?: number;
  };
  currency?: string;
}

// Listing data from Homegate
interface HomegateListing {
  id: string;
  accountId?: number;
  externalId?: string;
  remoteViewing?: boolean;
  lister?: {
    phone?: string;
    logoUrl?: string;
  };
  listing?: {
    address?: HomegateLocation['address'];
    categories?: string[];
    characteristics?: HomegateCharacteristics;
    localization?: {
      de?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
      en?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
      fr?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
      it?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
      primary?: string;
    };
    offerType?: string; // RENT, BUY
    prices?: HomegatePrice;
  };
  listingType?: {
    type?: string; // APARTMENT, HOUSE, etc.
  };
  meta?: {
    createdAt?: string;
  };
  pictures?: Array<{
    url?: string;
    description?: string;
  }>;
}

// The full initial state structure
interface HomegateInitialState {
  resultList?: {
    search?: {
      fullSearch?: {
        result?: {
          listings?: HomegateListing[];
          pageCount?: number;
          totalCount?: number;
          start?: number;
        };
      };
    };
  };
}

/**
 * Extract __INITIAL_STATE__ JSON from HTML
 */
export function extractInitialState(html: string): HomegateInitialState | null {
  // Pattern to find window.__INITIAL_STATE__ assignment
  const patterns = [
    /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\});?\s*(?:<\/script>|window\.|$)/,
    /window\["__INITIAL_STATE__"\]\s*=\s*(\{[\s\S]*?\});?\s*(?:<\/script>|window\.|$)/,
    /__INITIAL_STATE__['"]\s*:\s*(\{[\s\S]*?\})\s*,?\s*['"]/,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match && match[1]) {
      try {
        // Clean up the JSON string
        let jsonStr = match[1].trim();

        // Remove trailing semicolons or invalid characters
        jsonStr = jsonStr.replace(/;+$/, '');

        const parsed = JSON.parse(jsonStr);
        return parsed as HomegateInitialState;
      } catch (e) {
        // Try to extract JSON more carefully
        const startIndex = html.indexOf('window.__INITIAL_STATE__');
        if (startIndex !== -1) {
          const jsonStart = html.indexOf('{', startIndex);
          if (jsonStart !== -1) {
            let depth = 0;
            let jsonEnd = jsonStart;

            for (let i = jsonStart; i < html.length; i++) {
              if (html[i] === '{') depth++;
              else if (html[i] === '}') {
                depth--;
                if (depth === 0) {
                  jsonEnd = i + 1;
                  break;
                }
              }
            }

            if (jsonEnd > jsonStart) {
              try {
                const jsonStr = html.substring(jsonStart, jsonEnd);
                return JSON.parse(jsonStr) as HomegateInitialState;
              } catch {
                continue;
              }
            }
          }
        }
      }
    }
  }

  return null;
}

/**
 * Get listings from initial state
 */
export function getListingsFromState(state: HomegateInitialState): HomegateListing[] {
  return state.resultList?.search?.fullSearch?.result?.listings || [];
}

/**
 * Get pagination info from initial state
 */
export function getPaginationInfo(state: HomegateInitialState): { pageCount: number; totalCount: number; start: number } {
  const result = state.resultList?.search?.fullSearch?.result;
  return {
    pageCount: result?.pageCount || 0,
    totalCount: result?.totalCount || 0,
    start: result?.start || 0,
  };
}

/**
 * Map Homegate property type to standardized type
 */
function mapPropertyType(listingType?: string, categories?: string[]): string {
  const type = (listingType || '').toUpperCase();
  const cats = (categories || []).map(c => c.toLowerCase());

  if (type.includes('APARTMENT') || cats.includes('apartment')) return 'apartment';
  if (type.includes('HOUSE') || cats.includes('house')) return 'house';
  if (type.includes('VILLA') || cats.includes('villa')) return 'villa';
  if (type.includes('PENTHOUSE') || cats.includes('penthouse')) return 'penthouse';
  if (type.includes('STUDIO') || cats.includes('studio')) return 'studio';
  if (type.includes('LOFT') || cats.includes('loft')) return 'loft';
  if (type.includes('CHALET') || cats.includes('chalet')) return 'chalet';
  if (type.includes('FARM') || cats.includes('farmhouse')) return 'farmhouse';
  if (type.includes('LAND') || type.includes('PLOT') || cats.includes('plot')) return 'land';
  if (type.includes('PARKING') || type.includes('GARAGE')) return 'parking';
  if (type.includes('COMMERCIAL') || type.includes('OFFICE')) return 'commercial';

  return 'property';
}

/**
 * Extract features from characteristics
 */
function extractFeatures(characteristics?: HomegateCharacteristics): string[] {
  const features: string[] = [];

  if (!characteristics) return features;

  if (characteristics.hasBalcony) features.push('balcony');
  if (characteristics.hasGarage) features.push('garage');
  if (characteristics.hasParking) features.push('parking');
  if (characteristics.hasElevator) features.push('elevator');
  if (characteristics.hasGarden) features.push('garden');
  if (characteristics.isWheelchairAccessible) features.push('wheelchair accessible');
  if (characteristics.hasCableTv) features.push('cable tv');
  if (characteristics.isChildFriendly) features.push('child friendly');
  if (characteristics.petAllowed) features.push('pets allowed');
  // Note: yearBuilt is now extracted as a dedicated property field

  return features;
}

// Localization content type
interface LocalizationContent {
  de?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
  en?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
  fr?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
  it?: { text?: string; title?: string; urls?: { type: string; url: string }[] };
  primary?: string;
}

/**
 * Get localized content (prefer English, fallback to German)
 */
function getLocalizedContent(
  localization?: LocalizationContent
): { title: string; description: string } {
  if (!localization) return { title: '', description: '' };

  const primary = localization.primary || 'de';
  const content = localization.en || localization[primary as keyof typeof localization] || localization.de;

  if (typeof content === 'object' && content !== null) {
    return {
      title: (content as { title?: string }).title || '',
      description: (content as { text?: string }).text || '',
    };
  }

  return { title: '', description: '' };
}

/**
 * Parse a single Homegate listing into Property
 */
export function parseHomegatelisting(listing: HomegateListing, transactionType: 'sale' | 'rent'): Property {
  const address = listing.listing?.address;
  const characteristics = listing.listing?.characteristics;
  const prices = listing.listing?.prices;
  const offerType = listing.listing?.offerType;
  const localizedContent = getLocalizedContent(listing.listing?.localization);

  // Determine price based on transaction type
  let price = 0;
  let currency = 'CHF';

  if (offerType === 'BUY' || transactionType === 'sale') {
    price = prices?.buy || 0;
  } else {
    // For rent, prefer gross, fallback to net
    price = prices?.rent?.gross || prices?.rent?.net || 0;
  }

  if (prices?.currency) {
    currency = prices.currency;
  }

  // Build listing URL
  const listingUrl = `https://www.homegate.ch/${offerType === 'BUY' ? 'kaufen' : 'mieten'}/${listing.id}`;

  // Extract images
  const images = (listing.pictures || [])
    .filter(p => p.url)
    .map(p => p.url as string);

  // Build title if not available
  let title = localizedContent.title;
  if (!title) {
    const type = mapPropertyType(listing.listingType?.type, listing.listing?.categories);
    const rooms = characteristics?.numberOfRooms ? `${characteristics.numberOfRooms} rooms` : '';
    const locality = address?.locality || '';
    title = [type.charAt(0).toUpperCase() + type.slice(1), rooms, locality].filter(Boolean).join(' - ');
  }

  // Extract features including remote viewing if available
  const features = extractFeatures(characteristics);
  if (listing.remoteViewing) {
    features.push('remote viewing available');
  }

  // Build agent info with logo if available
  const agent = listing.lister?.phone || listing.lister?.logoUrl ? {
    name: 'Homegate Lister',
    phone: listing.lister?.phone,
    agency: listing.lister?.logoUrl ? `Logo: ${listing.lister.logoUrl}` : undefined,
  } : undefined;

  // Build enhanced description with utility costs info if available
  let description = localizedContent.description;
  if (prices?.rent?.extra && offerType !== 'BUY') {
    const utilityCostInfo = `\n\nUtility costs (Nebenkosten): ${currency} ${prices.rent.extra}/month`;
    description = description ? description + utilityCostInfo : utilityCostInfo.trim();
  }

  return {
    id: `homegate-${listing.id}`,
    source: 'homegate',
    url: listingUrl,
    title,
    price,
    currency,
    propertyType: mapPropertyType(listing.listingType?.type, listing.listing?.categories),
    transactionType: offerType === 'BUY' ? 'sale' : 'rent',
    location: {
      address: [address?.street, address?.postalCode, address?.locality].filter(Boolean).join(', ') || undefined,
      city: address?.locality || 'Unknown',
      region: address?.region || undefined,
      country: 'Switzerland',
      coordinates: listing.listing?.address ? undefined : undefined, // Geo data location varies
    },
    details: {
      rooms: characteristics?.numberOfRooms,
      sqm: characteristics?.livingSpace,
      floor: characteristics?.floor,
    },
    features,
    images,
    description: description || undefined,
    agent,
    yearBuilt: characteristics?.yearBuilt,
    scrapedAt: new Date().toISOString(),
  };
}

/**
 * Parse all listings from initial state
 */
export function parseListingsFromState(
  state: HomegateInitialState,
  transactionType: 'sale' | 'rent'
): Property[] {
  const listings = getListingsFromState(state);
  return listings.map(listing => parseHomegatelisting(listing, transactionType));
}

// Export types for external use
export type { HomegateInitialState, HomegateListing };
