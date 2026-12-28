import { describe, expect, it } from 'vitest';
import { parseAtlantaFedHtml } from './atlanta.js';
import { fetchAtlantaFedPage } from './fetch.js';

const HTML = `<!doctype html>
<html><body>
<p class="data-value">0.8%%</p>
<p><strong>Fourth-Quarter GDPNow Estimate for 2026:Q4</strong></p>
<p><strong>Updated:</strong> December 23, 2026</p>
<p><strong>Next update:</strong> January 04, 2027</p>
<script>
var forecastDates = ["12/17/2026","12/23/2026","10/28/2026"];
var forecastQuarters = ["12/31/2026","12/31/2026","9/30/2026"];
var pce = [1.68,1.24,2.10];
var bfi = [1.81,1.86,1.10];
var resid = [-0.48,-0.44,0.05];
var invent = [0.46,0.13,0.20];
var net_exp = [-2.39,-2.38,-0.40];
var govt = [0.38,0.37,0.22];
var gdpForecast = [1.47,0.78,3.27];
var dataReleases = ["Housing starts, Import and export prices","GDP (Q3 3rd estimate), Personal income and outlays","First BEA GDP Estimate"];
</script>
</body></html>`;

describe('Atlanta Fed GDPNow parser', () => {
  it('reads the current quarter path, contributions, and next update', () => {
    const parsed = parseAtlantaFedHtml(HTML);
    expect(parsed.arraysParsed).toBe(true);
    expect(parsed.headlinePct).toBe(0.8);
    expect(parsed.updatedAt).toBe('2026-12-23');
    expect(parsed.nextUpdate).toBe('2027-01-04');
    expect(parsed.quarter.label).toBe('Q4 2026');
    expect(parsed.evolution).toHaveLength(2);
    expect(parsed.latest.gdpNow).toBe(0.78);
    expect(parsed.previous.gdpNow).toBe(1.47);
    expect(parsed.contributions.parts.map((p) => p.id)).toEqual([
      'pce', 'investment', 'government', 'netExports', 'inventories',
    ]);
    expect(parsed.contributions.parts.find((p) => p.id === 'pce').value).toBe(1.24);
    expect(parsed.contributions.parts.find((p) => p.id === 'investment').value).toBeCloseTo(1.42, 4);
    expect(parsed.contributions.parts.find((p) => p.id === 'inventories').value).toBe(0.13);
    expect(parsed.blueChip.available).toBe(false);
    expect(parsed.blueChip.note).not.toMatch(/\u2014/);
  });

  it('rejects a blocked or empty page', () => {
    expect(() => parseAtlantaFedHtml('')).toThrow(/empty/);
    expect(() => parseAtlantaFedHtml('<html><body>Access denied. Please complete the captcha.</body></html>')).toThrow(/blocked|parseable/);
  });

  it('falls through to the legacy URL when the current page fails', async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      if (String(url).includes('/research-and-data/data/gdpnow')) {
        return { ok: false, status: 503, text: async () => 'nope' };
      }
      return { ok: true, status: 200, text: async () => HTML };
    };
    const parsed = await fetchAtlantaFedPage({ fetchImpl });
    expect(parsed.nextUpdate).toBe('2027-01-04');
    expect(calls.some((url) => String(url).includes('/cqer/research/gdpnow'))).toBe(true);
  });
});
