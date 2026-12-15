# Bulk Website Traffic Checker & Domain Analytics API

Check **monthly website traffic estimates**, **global visits**, **site categories**, **top traffic countries**, and **3-month historical visit trends** for **up to 50,000 domains in a single run**—powered by the [Vaneform Bulk Traffic API](https://vaneform.com/bulk-api).

Built as a fast, no-browser **website traffic checker API** for SEO teams, lead enrichment pipelines, domain investors, M&A screening, and AI agent workflows that need clean, spreadsheet-ready domain traffic data at **$1.50 per 1,000 domains** without brittle scraping.

---

## Use Cases

- **SEO & Competitor Traffic Research:** Benchmark competitor monthly visits, seasonal momentum, and top geo markets at scale.
- **Lead Enrichment & Outbound Qualification:** Score thousands of B2B/SaaS prospect domains by estimated monthly traffic before routing to sales.
- **Domain Valuation & M&A Screening:** Filter expiring domains, marketplace listings, or acquisition targets by traffic scale and primary category.
- **Automation & AI Agent Workflows:** Pipe clean CSV/JSON traffic metrics into n8n, Make, Zapier, Google Sheets, BigQuery, or [Vaneform's hosted MCP server](https://vaneform.com/mcp).

---

## Features

- **High-throughput batching:** Normalizes and deduplicates up to 50,000 domains/URLs per run and processes them in batches of up to 100 via `POST https://vaneform.com/api/v1/traffic/bulk`.
- **Automatic URL normalization:** Trims whitespace, lowercases hostnames, strips `http://` / `https://`, paths, query strings, fragments, and leading `www.`, and preserves first-seen order.
- **Zero double-billing protection:** Sends deterministic `Idempotency-Key` headers (`apify-<runId>-chunk-<idx>-r<round>`) so network retries and `409`/`429`/`5xx` backoffs replay safely without extra charges.
- **Automatic tail retries:** When a batch reaches the 45-second server deadline (`deadline_reached: true`) or hits transient upstream errors (`deadline_exceeded`, `upstream_timeout`, `upstream_unavailable`), unfinished items are retried automatically for up to 2 rounds using fresh idempotency keys.
- **Rate-limit aware:** Respects `maxConcurrency` (1–4) and honors `Retry-After` headers on HTTP `429` responses.
- **Pay-Per-Event (PPE) safe:** Only charges the `domain-checked` event for non-error billed domains (`status !== "error" && credits_charged > 0`), and halts cleanly if `eventChargeLimitReached` is reached.
- **Spreadsheet-ready Dataset:** Outputs flat JSON and CSV columns ready for Google Sheets, Excel, BigQuery, or downstream automations.

---

## Input Parameters

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `domains` | `string[]` | *(required)* | Up to 50,000 domains or URLs (e.g. `example.com`, `https://www.github.com/features`). |
| `maxConcurrency` | `integer` | `2` | Concurrent batch requests (`1`–`4`). Match your Vaneform Bulk API tier concurrency limit. |
| `retryFailedTail` | `boolean` | `true` | Retry unfinished tail items (`deadline_exceeded`, `upstream_timeout`, `upstream_unavailable`) up to 2 rounds. |
| `vaneformApiKey` | `string` *(secret)* | — | Optional Vaneform API key (`vf_live_...`). If omitted, uses the Actor's `VANEFORM_BULK_API_KEY` environment secret. |

---

## Output Format

Each domain produces one flattened item in the default Apify Dataset.

### Sample JSON Output

```json
[
  {
    "requested_domain": "https://www.Example.com/pricing",
    "normalized_domain": "example.com",
    "status": "ok",
    "status_reason": null,
    "as_of_month": "2026-11",
    "global_visits": 7560000,
    "is_small": false,
    "category": "Computers_Electronics_and_Technology/Computers_Electronics_and_Technology",
    "top_country_1": "United States",
    "top_country_1_share_pct": 38.45,
    "top_countries": [
      { "country_code": 840, "country": "United States", "share_pct": 38.45 },
      { "country_code": 276, "country": "Germany", "share_pct": 7.81 },
      { "country_code": 643, "country": "Russia", "share_pct": 4.12 }
    ],
    "recent_months": {
      "2026-09": 6810000,
      "2026-10": 7120000,
      "2026-11": 7560000
    },
    "credits_charged": 1,
    "error_reason": null
  },
  {
    "requested_domain": "small-niche-site.example.com",
    "normalized_domain": "small-niche-site.example.com",
    "status": "no_data",
    "status_reason": "below_threshold",
    "as_of_month": "2026-11",
    "global_visits": null,
    "is_small": true,
    "category": "Business_and_Consumer_Services/Business_Services",
    "top_country_1": null,
    "top_country_1_share_pct": null,
    "top_countries": [],
    "recent_months": {
      "2026-09": 0,
      "2026-10": 0,
      "2026-11": 0
    },
    "credits_charged": 1,
    "error_reason": null
  }
]
```

### Sample CSV Output

```csv
requested_domain,normalized_domain,status,status_reason,as_of_month,global_visits,is_small,category,top_country_1,top_country_1_share_pct,credits_charged,error_reason
https://www.Example.com/pricing,example.com,ok,,2026-11,7560000,false,Computers_Electronics_and_Technology/Computers_Electronics_and_Technology,United States,38.45,1,
small-niche-site.example.com,small-niche-site.example.com,no_data,below_threshold,2026-11,,true,Business_and_Consumer_Services/Business_Services,,,1,
```

> **Note on `below_threshold`:** When a site's monthly traffic is below the measurable reporting threshold, `global_visits` is explicitly `null` (never `0`) so analytics pipelines do not confuse small sites with zero-traffic domains.

---

## Pricing & Direct Bulk API Access

### Apify Store Pay-Per-Event (PPE)

- **Apify Store price:** **$1.50 per 1,000 domains** (`$0.0015` per `domain-checked` event) — less than half the typical cost of legacy SEO traffic scrapers.
- Only non-error domains billed by the upstream batch (`status !== "error" && credits_charged > 0`) trigger a `domain-checked` charge. Same-month deduplicated repeats and failed lookups cost `0` events.

### Calling Vaneform Directly (From $0.35 / 1k Domains)

Running high-volume enrichment pipelines or want direct REST / MCP access with non-expiring credits? Get dedicated Bulk Traffic API packs directly at **[https://vaneform.com/bulk-api](https://vaneform.com/bulk-api)** starting at **$0.35 / 1k domains**:

| Pack | Domains | Price | Cost / 1k Domains | Concurrency |
| --- | --- | --- | --- | --- |
| Starter (`bulk-8k`) | 8,000 | $10 | $1.25 | 2 |
| Standard (`bulk-30k`) | 30,000 | $30 | $1.00 | 3 |
| Growth (`bulk-150k`) | 150,000 | $90 | $0.60 | 4 |
| Scale (`bulk-1m`) | 1,000,000 | $350 | $0.35 | 6 |

---

## Frequently Asked Questions

**How many domains can I check per run?**
Up to **50,000 domains** per run. Domains are automatically normalized (stripping `http://`, `https://`, paths, and leading `www.`), deduplicated, and processed in batches of 100.

**What happens if I check the same domain twice in the same month?**
Same-month repeats are automatically deduplicated (`deduplicated: true`, `credits_charged: 0`), so you are not billed twice for the same domain in the same UTC calendar month.

**Why is `global_visits` sometimes `null` with `below_threshold`?**
Domains whose monthly traffic falls below the measurable threshold return `status: "no_data"`, `status_reason: "below_threshold"`, and `global_visits: null` rather than fabricating a guess or conflating small sites with zero traffic.

**Can I connect Vaneform directly to AI agents, n8n, or my backend?**
Yes. Use the [Vaneform REST API & OpenAPI docs](https://vaneform.com/docs/api), [Bulk Traffic API packs](https://vaneform.com/bulk-api), or the hosted Streamable HTTP MCP endpoint at [`https://vaneform.com/mcp`](https://vaneform.com/mcp).

---

## Support & Official Links

- **Vaneform Homepage:** [https://vaneform.com](https://vaneform.com)
- **Bulk Traffic API Packs (from $0.35/1k):** [https://vaneform.com/bulk-api](https://vaneform.com/bulk-api)
- **API Documentation & OpenAPI:** [https://vaneform.com/docs/api](https://vaneform.com/docs/api)
- **Hosted MCP Server & Agent Skill:** [https://vaneform.com/mcp](https://vaneform.com/mcp) · [https://vaneform.com/skill.md](https://vaneform.com/skill.md)
