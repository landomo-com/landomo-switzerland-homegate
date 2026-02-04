# Homegate.ch (Switzerland)

> Switzerland's largest real estate portal

| | |
|---|---|
| Website | https://www.homegate.ch |
| Listings | ~50,000 |
| Scraper | ✅ Working |
| Approach | HTML + API |

## Quick Start

```bash
# Install dependencies
npm install

# Scrape Zurich apartments
npm run scrape -- -c zurich -t rent --limit 100

# Scrape for sale
npm run scrape -- -c geneva -t sale

# Dry run
npm run scrape -- --dryRun
```

## URL Structure

**Search:**
```
https://www.homegate.ch/rent/real-estate/city-zurich/matching-list
https://www.homegate.ch/buy/real-estate/city-geneva/matching-list
```

**Pagination:**
```
?ep={page}
```

## Data Fields

| Field | Available |
|-------|:---------:|
| ID | ✅ |
| Title | ✅ |
| Price/Rent | ✅ |
| Size (m²) | ✅ |
| Rooms | ✅ |
| Floor | ✅ |
| Location | ✅ |
| Coordinates | ✅ |
| Images | ✅ |
| Description | ✅ |
| Agency | ✅ |

## Notes

- Bilingual (DE/FR/IT/EN)
- Part of Scout24 Group
- Premium listings may require special handling

## Files

```
homegate/
├── src/
│   ├── scraper.ts
│   └── index.ts
└── docs/
```
