# `@buddygeo/sdk`

Zero-dependency TypeScript & JavaScript SDK for **BuddyGeo** — OpenStreetMap geocoding, Cascade AI messy-address repair, Natural Language Spatial Q&A, Valhalla routing/isochrones/matrices, PostGIS nearby places, and async batch jobs.

- **Zero runtime dependencies** (uses standard Fetch API, Node.js 18+ and edge runtimes)
- **Dual ESM + CommonJS + full TypeScript types**
- **Agent-safe & predictable:** 2,500 free monthly credits + 250 AI actions with a hard cap by default (0 credits on unmatched rows)

## Install

```bash
npm install @buddygeo/sdk
```

## Quick Start

```ts
import { BuddyGeoClient } from '@buddygeo/sdk';

const buddygeo = new BuddyGeoClient({
  apiKey: process.env.BUDDYGEO_API_KEY!,
});

// 1. Clean a messy delivery address & verify exact OSM coordinates
const cleaned = await buddygeo.cleanGeocode({
  q: 'Attn: Sarah, Unit 4B behind blue gate, 290 bremnr blvd tornto ON M5V3L9, ring #12',
  country: 'ca',
});

// 2. Ask a plain-English spatial question backed by Valhalla drive-time zones
const qa = await buddygeo.ask({
  question: 'Which stores are within a 15-minute drive of 290 Bremner Blvd, Toronto?',
  points: [
    { id: 's1', label: 'Waterfront', address: '40 Bay St, Toronto' },
    { id: 's2', label: 'City Hall', address: '100 Queen St W, Toronto' },
  ],
});

// 3. Forward & reverse geocode
const geo = await buddygeo.search({ q: '100 Queen St W, Toronto', limit: 3 });
const addr = await buddygeo.reverse({ lat: 43.6426, lon: -79.3871 });

// 4. Inspect credit headers from the last request
console.log(buddygeo.lastMeta);
```

## Links

- **Docs & API Reference:** https://www.buddygeo.com/docs/reference
- **MCP Server (`@buddygeo/mcp-server`):** https://www.buddygeo.com/mcp
- **Create Free API Key:** https://www.buddygeo.com/dashboard/keys
- **License:** MIT
