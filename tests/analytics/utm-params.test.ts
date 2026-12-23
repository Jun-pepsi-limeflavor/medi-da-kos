// UTM 수집·유지(2026-12-23): 선택 전에는 메모리만, Analytics 동의 뒤 sessionStorage, 거부하면 폐기,
// 새 UTM 링크는 통째로 교체, 랜딩 페이지를 떠난 뒤 동의하면 GA4에 줄 주소(page_location)에 gclid·UTM을 있는 값만 붙인다.
import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, test } from "node:test";

register("../esm-alias-loader.mjs", import.meta.url);

const KEY = "medidakos_utm_params";
const CONSENT_KEY = "mdk:cookie-consent";
const CONSENT_ID = "0b6f2d64-3f1a-4c5e-9d2b-7a1e5c3b9f00";

function storage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  };
}
const local = storage();
const session = storage();
const location = { hostname: "www.medidakos.com", origin: "https://www.medidakos.com", pathname: "/services", search: "" };
const SERVICES = "https://www.medidakos.com/services";
for (const [name, value] of Object.entries({ window: globalThis, localStorage: local, sessionStorage: session, location })) {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}

type Choices = { analytics: boolean; marketing: boolean };
function choose(choices: Choices, confirmed: Choices = choices) {
  local.setItem(CONSENT_KEY, JSON.stringify({
    version: 2, consentId: CONSENT_ID, ...choices, confirmed,
    savedAt: "2026-12-23T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z",
  }));
}
const stored = () => JSON.parse(session.getItem(KEY) ?? "null");

let instance = 0;
/** A fresh module = a new page load (page memory is empty, sessionStorage stays). */
async function openPage(search: string) {
  location.search = search;
  const page = (await import(`../../src/hooks/use-utm-params.ts?case=${++instance}`)) as typeof import("../../src/hooks/use-utm-params.ts");
  page.syncUtm();
  return page;
}

const INSTAGRAM = "?utm_source=instagram&utm_medium=social&utm_campaign=profile";
const instagram = { utmSource: "instagram", utmMedium: "social", utmCampaign: "profile" };

beforeEach(() => {
  local.clear();
  session.clear();
});

test("undecided: kept in page memory only, never stored or returned", async () => {
  const page = await openPage(INSTAGRAM);
  assert.equal(stored(), null);
  assert.deepEqual(page.readUtmParams(), {});
});

test("consent after leaving the landing URL: stored, returned and passed to GA4", async () => {
  const page = await openPage(INSTAGRAM);
  location.search = "";
  choose({ analytics: true, marketing: false }, { analytics: false, marketing: false });
  page.syncUtm();
  assert.equal(stored(), null, "not before the server confirmed the consent");
  choose({ analytics: true, marketing: false });
  page.syncUtm();
  assert.deepEqual(stored(), instagram);
  assert.deepEqual({ ...page.readUtmParams() }, { ...instagram, utmContent: undefined, utmTerm: undefined });
  assert.equal(page.lateConsentPageLocation(), SERVICES + INSTAGRAM);
});

test("consent on the landing URL: GA4 reads the URL itself, no page_location override", async () => {
  const page = await openPage(INSTAGRAM);
  choose({ analytics: true, marketing: true });
  page.syncUtm();
  assert.deepEqual(stored(), instagram);
  assert.equal(page.lateConsentPageLocation(), undefined);
});

test("refused: page memory is dropped, a later consent does not bring it back", async () => {
  const page = await openPage(INSTAGRAM);
  location.search = "";
  choose({ analytics: false, marketing: true });
  page.syncUtm();
  choose({ analytics: true, marketing: true });
  page.syncUtm();
  assert.equal(stored(), null);
  assert.deepEqual(page.readUtmParams(), {});
  assert.equal(page.lateConsentPageLocation(), undefined);
});

test("reload keeps the stored UTM; a new UTM link replaces all five values", async () => {
  choose({ analytics: true, marketing: false });
  await openPage("?utm_source=cold-outreach&utm_medium=email&utm_campaign=v7&utm_content=new-fixed-v4&utm_term=Acme%20Inc");
  const reloaded = await openPage("");
  assert.equal(reloaded.readUtmParams().utmTerm, "Acme Inc");
  assert.equal(reloaded.lateConsentPageLocation(), undefined);
  const next = await openPage(INSTAGRAM);
  assert.deepEqual(stored(), instagram);
  assert.equal(next.readUtmParams().utmContent, undefined);
});

test("blank UTM values do not count as a new link", async () => {
  choose({ analytics: true, marketing: false });
  await openPage(INSTAGRAM);
  await openPage("?utm_source=&utm_medium=%20");
  assert.deepEqual(stored(), instagram);
});

test("missing UTM values: GA4 and inquiries get exactly the ones the landing URL had", async () => {
  const full = { utm_source: "ig", utm_medium: "social", utm_campaign: "profile" };
  for (const missing of ["utm_source", "utm_medium", "utm_campaign"] as const) {
    local.clear();
    session.clear();
    const query = new URLSearchParams(Object.entries(full).filter(([key]) => key !== missing)).toString();
    const page = await openPage(`?${query}`);
    location.search = "";
    choose({ analytics: true, marketing: false });
    page.syncUtm();
    assert.equal(page.lateConsentPageLocation(), `${SERVICES}?${query}`);
    assert.equal(Object.keys(stored()).length, 2);
  }
});

test("no gclid or UTM: GA4 keeps its default address", async () => {
  const page = await openPage("?ref=x");
  location.search = "";
  choose({ analytics: true, marketing: true });
  page.syncUtm();
  assert.equal(page.lateConsentPageLocation(), undefined);
});

test("gclid goes to GA4 only: never stored, never part of an inquiry", async () => {
  const alone = await openPage("?gclid=Click-1");
  location.search = "";
  choose({ analytics: true, marketing: true });
  alone.syncUtm();
  assert.equal(alone.lateConsentPageLocation(), `${SERVICES}?gclid=Click-1`);
  assert.equal(session.getItem(KEY), null);
  assert.deepEqual(alone.readUtmParams(), {});

  local.clear();
  const both = await openPage("?gclid=Click-2&utm_source=google&utm_medium=cpc&gbraid=no&fbclid=no");
  location.search = "";
  choose({ analytics: true, marketing: true });
  both.syncUtm();
  assert.equal(both.lateConsentPageLocation(), `${SERVICES}?gclid=Click-2&utm_source=google&utm_medium=cpc`);
  assert.deepEqual(stored(), { utmSource: "google", utmMedium: "cpc" });
});

test("a new campaign link replaces gclid and UTM together; refusing drops both", async () => {
  const page = await openPage("?gclid=Old&utm_source=google&utm_term=old");
  location.search = INSTAGRAM;
  page.syncUtm();
  location.search = "";
  assert.equal(page.lateConsentPageLocation(), SERVICES + INSTAGRAM);
  location.search = "?gclid=New";
  page.syncUtm();
  location.search = "";
  assert.equal(page.lateConsentPageLocation(), `${SERVICES}?gclid=New`);
  choose({ analytics: false, marketing: true });
  page.syncUtm();
  assert.equal(page.lateConsentPageLocation(), undefined);
});
