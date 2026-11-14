# Talanta Sports City

Official ticketing site for **Bayern Munich vs Ajax** at Raila Odinga International Stadium, Nairobi — 5 January 2027.

**Production domain:** [https://talanta-sportscity.co.ke](https://talanta-sportscity.co.ke)

## Pages

| URL | File |
|-----|------|
| `/` | `index.html` — match home / buy tickets |
| `/about` | `about.html` — about the stadium |
| `/events/fc-bayern-munchen-vs-afc-ajax/seats.html` | Seat picker + checkout |
| `/hospitality/gold` | `hospitality/gold.html` |
| `/hospitality/vip` | `hospitality/vip.html` |
| `/hospitality/skybox` | `hospitality/skybox.html` |
| `/faq` | `faq.html` |
| `/help` | `help.html` |
| `/account/tickets` | `account/tickets.html` |
| `/terms` | `terms.html` |
| `/ticketing-terms` | `ticketing-terms.html` |
| `/privacy` | `privacy.html` |
| `/robots.txt` | Crawl rules |
| `/sitemap.xml` | XML sitemap |

## Local development

```bash
cd talanta-sportscity.co.ke
node server.js
# → http://localhost:3000/
```

Copy `worker/.env.example` → `worker/.env` and fill MegaPay + Resend keys. Local `server.js` proxies `/api/*` using that env file.

## Cloudflare Workers deployment

The Worker serves **both** the static site (Workers Assets) and the ticketing API:

```bash
cd worker
npm install
npx wrangler kv namespace create PAYMENTS   # paste id into wrangler.toml
npx wrangler secret put MEGAPAY_API_KEY
npx wrangler secret put MEGAPAY_EMAIL
npx wrangler secret put RESEND_API_KEY
npx wrangler deploy
```

Then in Cloudflare dashboard:

1. Attach custom domains `talanta-sportscity.co.ke` and `www.talanta-sportscity.co.ke` to the Worker.
2. Verify `talanta-sportscity.co.ke` in [Resend](https://resend.com) (SPF/DKIM) so `tickets@talanta-sportscity.co.ke` can send.
3. Point MegaPay webhook to `https://talanta-sportscity.co.ke/api/webhook`.

## After checkout

1. M-Pesa STK push via MegaPay  
2. On success → Resend email with **ticket cards + payment receipt**  
3. Download link → `/api/ticket?ref=TSC-…` (same design, printable)

Ticket prices start at **KSh 2,500**.
