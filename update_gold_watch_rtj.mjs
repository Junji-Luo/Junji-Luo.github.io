import { rename, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const officialPage = 'https://ii.jzj9999.com/web/quotation/JZJ_au_PS';
const codes = ['JZJ_au_PS', 'JZJ_au_PB'];
const dateInShanghai = timestamp => new Date(timestamp + 8 * 3600000).toISOString().slice(0, 10);
const snapshotFile = 'gold-watch-rtj-history.json';

const browser = await chromium.launch(process.env.GOLD_WATCH_CHROME
  ? { executablePath: process.env.GOLD_WATCH_CHROME }
  : {});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(officialPage, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(entry =>
    new URL(entry.name).origin === location.origin &&
    /^\/web\/static\/js\/DINfont-[a-f0-9]+\.js$/.test(new URL(entry.name).pathname)
  ));
  const series = await Promise.race([
    page.evaluate(async symbols => {
      const moduleEntry = performance.getEntriesByType('resource').find(entry =>
        new URL(entry.name).origin === location.origin &&
        /^\/web\/static\/js\/DINfont-[a-f0-9]+\.js$/.test(new URL(entry.name).pathname)
      );
      const { z: getDailyHistory } = await import(moduleEntry.name);
      const responses = await Promise.all(symbols.map(symbol => getDailyHistory(symbol, 500, 'DAY1')));
      return responses.map(([response]) => response?.quotation ?? []);
    }, codes),
    new Promise((_, reject) => {
      const timeout = setTimeout(() => reject(new Error('Official Rongtongjin request timed out')), 20000);
      timeout.unref();
    })
  ]);
  const [sale, buyback] = series.map((quotes, index) => {
    const byDate = new Map();
    for (const { code, freq, quoteTime, freqTime, open, high, low, close } of quotes) {
      if (code !== codes[index] || freq !== 10 ||
          ![quoteTime, freqTime, open, high, low, close].every(value => Number.isFinite(value) && value > 0) ||
          high < Math.max(open, close) || low > Math.min(open, close)) continue;
      const date = dateInShanghai(freqTime * 1000);
      const row = { date, open, high, low, close, quoteTime };
      if (!byDate.has(date) || byDate.get(date).quoteTime < quoteTime) byDate.set(date, row);
    }
    const rows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (rows.length < 60) throw new Error(`Only ${rows.length} valid daily bars for ${codes[index]}`);
    return rows;
  });
  if (sale.at(-1).date !== buyback.at(-1).date) throw new Error('Latest dates do not match');
  const now = new Date();
  const payload = {
    source: '深圳融通金官方行情',
    capturedAt: now.toISOString(),
    quoteTime: new Date(Math.max(sale.at(-1).quoteTime, buyback.at(-1).quoteTime)).toISOString(),
    saleQuoteTime: new Date(sale.at(-1).quoteTime).toISOString(),
    buybackQuoteTime: new Date(buyback.at(-1).quoteTime).toISOString(),
    sale: sale.at(-1).close,
    buyback: buyback.at(-1).close,
    rows: sale.map(({ quoteTime, ...row }) => row),
  };
  await writeFile(`${snapshotFile}.tmp`, JSON.stringify(payload) + '\n', 'utf8');
  await rename(`${snapshotFile}.tmp`, snapshotFile);
  console.log(`Rongtongjin: ${sale.length} sales bars, ${buyback.length} buyback bars, latest ${sale.at(-1).date}`);
} finally {
  await browser.close();
}
