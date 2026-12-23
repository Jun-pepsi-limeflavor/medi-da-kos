"use client";

// 랜딩 URL의 UTM을 이 탭에서 문의 제출까지 유지한다(2026-12-23 확정 정책).
// - 선택 전: 이 페이지의 메모리에만 둔다(저장·전송 없음). 내부 이동에는 유지되고 새로고침하면 사라진다
// - Analytics 동의(서버 확인 후): sessionStorage에 저장한다(탭 세션 동안 유지)
// - Analytics 거부·철회: 메모리는 여기서, sessionStorage는 clearCategoryStorage("analytics")가 지운다
// - gclid는 메모리에만 두고 GA4에만 전달한다(문의·저장소·채널톡에는 넣지 않음)
// - 새 UTM 링크로 들어오면 5개 값을 통째로 바꾼다(이전 캠페인 값과 섞지 않음). 최초·최근 유입은 구분하지 않는다
import { useEffect } from "react";
import { hasCookieConsent, readConsent, useCookieConsent } from "@/lib/cookie-consent/consent";

const UTM_STORAGE_KEY = "medidakos_utm_params";

/** Landing parameters GA4 reads from the page address, in the order they are put back. */
const GA_LANDING_KEYS = ["gclid", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

export interface UtmParams {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
}

/** UTM this page was opened with; lives only as long as the page. */
let landingUtm: UtmParams | null = null;
/** gclid and UTM of the same landing URL as a query string, for GA4 only. Replaced and dropped as a whole. */
let landingQuery: string | null = null;

/** The URL's UTM set, or null when it has none (blank values count as missing). */
function utmFromUrl(): UtmParams | null {
  const search = new URLSearchParams(window.location.search);
  const value = (key: string) => search.get(key)?.trim() || undefined;
  const utm: UtmParams = {
    utmSource: value("utm_source"),
    utmMedium: value("utm_medium"),
    utmCampaign: value("utm_campaign"),
    utmContent: value("utm_content"),
    utmTerm: value("utm_term"),
  };
  return Object.values(utm).some(Boolean) ? utm : null;
}

function landingQueryFromUrl(): string | null {
  const search = new URLSearchParams(window.location.search);
  const found = GA_LANDING_KEYS.flatMap((key) => {
    const value = search.get(key)?.trim();
    return value ? [[key, value]] : [];
  });
  return found.length ? new URLSearchParams(found).toString() : null;
}

function readStoredUtm(): UtmParams {
  try {
    return (JSON.parse(sessionStorage.getItem(UTM_STORAGE_KEY) ?? "null") as UtmParams | null) ?? {};
  } catch {
    return {};
  }
}

/** Applies the current choice: forget (refused), remember in memory (undecided) or store (Analytics consent). */
export function syncUtm(): void {
  const consent = readConsent();
  if (consent && !consent.analytics) {
    landingUtm = null;
    landingQuery = null;
    return;
  }
  // One landing at a time: a URL with either gclid or UTM replaces both.
  const query = landingQueryFromUrl();
  if (query) {
    landingQuery = query;
    landingUtm = utmFromUrl();
  }
  if (!landingUtm || !hasCookieConsent("analytics")) return;
  try {
    sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(landingUtm));
  } catch {
    // Storage blocked: the in-memory value still covers this page.
  }
}

/** Mounted once in the root layout (ConsentEnforcer): on page load and on every consent change. */
export function useUtmCapture(): void {
  const consent = useCookieConsent();
  useEffect(() => {
    if (consent !== undefined) syncUtm();
  }, [consent]);
}

/** UTM for an inquiry, read at submit time. Empty without Analytics consent. */
export function readUtmParams(): UtmParams {
  if (typeof window === "undefined" || !hasCookieConsent("analytics")) return {};
  syncUtm();
  return landingUtm ?? readStoredUtm();
}

/**
 * Page address for GA4's first page_view when a visitor gives Analytics consent after leaving the landing URL: the
 * current page plus the landing URL's gclid and UTM, exactly the ones it had. GA4 then reads them as it does on the
 * landing page (auto-tagging first, missing values stay missing). Only the value sent to GA4 — the address bar and
 * links do not change. Undefined when the landing had none or the current URL still has its own (the tag reads it).
 */
export function lateConsentPageLocation(): string | undefined {
  if (typeof window === "undefined" || !landingQuery || landingQueryFromUrl()) return undefined;
  return `${window.location.origin}${window.location.pathname}?${landingQuery}`;
}
