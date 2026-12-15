# Publishing `vaneform-bulk-traffic-checker` to Apify Store

This guide covers building, deploying, configuring secrets, and enabling Pay-Per-Event (PPE) monetization for the **Bulk Website Traffic & Domain Analytics** Actor (`vaneform-bulk-traffic-checker`).

---

## 1. Prerequisites

- An Apify account (with Creator / Store publishing enabled).
- A Vaneform account with Bulk Traffic API enabled (`vf_live_...` API key from [https://vaneform.com/bulk-api](https://vaneform.com/bulk-api)).
- Node.js 20+ installed locally.

---

## 2. Local Build & Smoke Check

From inside `integrations/apify-traffic-checker/`:

```bash
npm install
npm run build
```

---

## 3. Authenticate with Apify CLI & Push Actor

Log in to your Apify account using `apify-cli`:

```bash
npx apify-cli login
```

*(You can either complete the browser login prompt or pass `--token <YOUR_APIFY_API_TOKEN>`.)*

Push the Actor from `integrations/apify-traffic-checker/`:

```bash
npx apify-cli push
```

`apify-cli push` uploads `.actor/actor.json`, `.actor/input_schema.json`, `.actor/output_schema.json`, `.actor/dataset_schema.json`, `Dockerfile`, and `src/`, then builds the production Docker image on Apify Cloud.

---

## 4. Configure `VANEFORM_BULK_API_KEY` Secret

To let Apify Store users run the Actor under Pay-Per-Event monetization without providing their own Vaneform API key:

1. Open your Actor in the **Apify Console**.
2. Go to **Source** -> **Environment variables** (or **Settings** -> **Environment variables**).
3. Add a new environment variable:
   - **Name:** `VANEFORM_BULK_API_KEY`
   - **Value:** `vf_live_your_bulk_api_key`
   - **Secret:** **Enabled / Checked** (ensures the key is encrypted at rest and masked in run logs).
4. Save and rebuild/restart if prompted.

> **BYOK Support:** If a user supplies `vaneformApiKey` in the Actor input, that key takes precedence for that run; otherwise, the Actor reads `process.env.VANEFORM_BULK_API_KEY`. If neither is present, the Actor fails fast at startup.

---

## 5. Enable Pay-Per-Event (PPE) Pricing in Apify Store

The `.actor/pay_per_event.json` file serves as the repository blueprint for PPE events. To activate billing on Apify Store:

1. Open your Actor in the **Apify Console** and navigate to **Publication** -> **Monetization**.
2. Select **Pay per event** as the pricing model.
3. Add the custom event matching `src/main.ts`:
   - **Event name:** `domain-checked`
   - **Event title:** `Domain checked`
   - **Event description:** `Charged once per non-error domain billed by the Vaneform Bulk Traffic API. Failed lookups and deduplicated repeats are not charged.`
   - **Price per event:** **`$0.002` to `$0.0025` USD** (**$2.00–$2.50 per 1,000 domains**).
4. Set `domain-checked` as the **Primary event**.
5. Do **not** attach an automatic `apify-default-dataset-item` charge—the Actor explicitly calls `Actor.charge({ eventName: 'domain-checked', count })` only for rows where `status !== 'error' && credits_charged > 0`.

---

## 6. Store Listing Checklist

Before submitting for Apify Store review:

- **Title:** `Bulk Website Traffic & Domain Analytics`
- **Name:** `vaneform-bulk-traffic-checker`
- **Category:** `SEO & Marketing` / `Business` / `Analytics`
- **Compliance check:** Confirm zero mention of third-party trademarks in the title, description, tags, README, schemas, or code.
- **Test run:** Execute a test run on Apify Console with 3–5 domains (e.g. `example.com`, `github.com`, `openai.com`), verify the Dataset overview table and CSV export, and confirm `domain-checked` event charges match `credits_charged`.
