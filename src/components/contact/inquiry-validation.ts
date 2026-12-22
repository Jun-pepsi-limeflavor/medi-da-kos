// Contact 문의 폼 입력·첨부 파일 검증 규칙(화면과 분리된 순수 함수 — 테스트 대상).
// - 필수 항목·이메일·웹 주소·수량(5,000 이상 정수, 쉼표 허용) 검증
// - 2026.11.11 확정: 희망 출시일(Desired launch date)·Message는 선택 항목. 출시일은 형식 없는 문자열(예: Q1 2027, March 2027, TBD)
// - 필수·이메일 형식은 Log In·Sign Up과 같은 규칙·문구(lib/auth/validation 재사용)
// - 수량 천 단위 쉼표 표시
// - 유입 경로(2026-12-21): 선택 입력. 확정 선택지 10개의 영문 문구를 그대로 referralSource에 저장(리뉴얼 전 폼과 같은 방식),
//   Other일 때만 Please specify를 referralSourceDetail로 저장(앞뒤 공백 제거, 최대 100자). 선택하지 않으면 둘 다 생략
// - 저장 형식 변환(toInquiryFields, 2026-11): 문자열은 앞뒤 공백만 제거(단어 사이 공백 유지), 수량은 정수, 빈 선택 항목은 생략.
//   키·길이는 firestore.rules validContactV2와 같다(company → companyName, quantity → quantityPerSku)
// - 브리프 첨부: 허용 확장자·파일당 50 MiB(2026-11-17 10 MiB에서 상향)·최대 3개·중복 제외 검증
// - 오류 문구는 모두 확정(2026-11-10 승인). 폼 하단 안내 formError·formInvalid도 사용자 최종 검수로 확정(간결한 한 줄 문구)
// - 폼 하단 안내는 현재 필드 오류에서 계산(inquiryErrorSummary): 필수 누락 → formError, 형식 오류만 → formInvalid, 오류 없음 → 없음

import { AUTH_MESSAGES, validateAuthField } from "@/lib/auth/validation";
import type { InquiryFields } from "@/lib/firebase/firestore-service";

export type InquiryValues = {
  fullName: string;
  email: string;
  company: string;
  country: string;
  website: string;
  productCategory: string;
  quantity: string;
  targetMarkets: string;
  launchDate: string;
  message: string;
  /** "" or one of REFERRAL_SOURCES. */
  referralSource: string;
  /** Only used while referralSource is "Other". */
  referralSourceDetail: string;
};

export type InquiryField = keyof InquiryValues;

/**
 * "How did you hear about us?" (optional, 2026-12-21). Saved as the English text itself, like the pre-renewal
 * referralSource. Same list, same order in firestore.rules validContactV2 — never reword a saved option.
 */
export const REFERRAL_SOURCES = [
  "Search engine (Google, Bing, etc.)",
  "Online advertising (Google Ads, Meta Ads, etc.)",
  "Instagram",
  "TikTok",
  "LinkedIn",
  "Facebook",
  "Email from Medidakos",
  "AI tools (ChatGPT, etc.)",
  "Referral (friend, colleague, partner)",
  "Other",
] as const;

export type ReferralSource = (typeof REFERRAL_SOURCES)[number];

/** The option that shows the "Please specify" field. */
export const REFERRAL_OTHER: ReferralSource = "Other";

/** "Please specify" limit (firestore.rules allows referralSourceDetail only with Other, 1–100 characters). */
export const REFERRAL_DETAIL_MAX = 100;

export function isReferralSource(value: string): value is ReferralSource {
  return (REFERRAL_SOURCES as readonly string[]).includes(value);
}

/** Display order — the first invalid field in this order gets focus on submit. */
export const INQUIRY_FIELDS: readonly InquiryField[] = [
  "fullName",
  "email",
  "company",
  "country",
  "website",
  "referralSource",
  "referralSourceDetail",
  "productCategory",
  "quantity",
  "targetMarkets",
  "launchDate",
  "message",
];

/**
 * Optional fields (no * in Figma): Website or social link; Desired launch date and Message since 2026.11.11;
 * How did you hear about us? and its "Please specify" since 2026-12-21.
 */
export const OPTIONAL_FIELDS: ReadonlySet<InquiryField> = new Set<InquiryField>([
  "website",
  "referralSource",
  "referralSourceDetail",
  "launchDate",
  "message",
]);

/** Figma: required fields are the ones marked *. */
export const REQUIRED_FIELDS: ReadonlySet<InquiryField> = new Set(INQUIRY_FIELDS.filter((f) => !OPTIONAL_FIELDS.has(f)));

export const MIN_QUANTITY = 5000;

export const INQUIRY_MESSAGES = {
  // Shared with Log In · Sign Up (same rule, same copy)
  required: AUTH_MESSAGES.required,
  invalidEmail: AUTH_MESSAGES.email,
  // Figma
  minQuantity: "Please enter a number of 5,000 or more.",
  formError: "Please fill in the required fields and try again.",
  // Confirmed 2026-11-10: every required field is filled but a format error remains
  formInvalid: "Please correct the highlighted fields and try again.",
  // Contact-only (approved 2026-11-10)
  invalidWebsite: "Please enter a valid web address.",
  wholeNumber: "Please enter a whole number.",
} as const;

/** Same email rule as Log In · Sign Up (HTML valid e-mail address). */
export function isValidEmail(value: string): boolean {
  return validateAuthField("email", value) === undefined;
}

/** Optional website/social link: http(s) address with a dotted host. A missing scheme is treated as https. */
export function isValidWebsite(value: string): boolean {
  const trimmed = value.trim();
  if (/\s/.test(trimmed)) return false;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return (url.protocol === "https:" || url.protocol === "http:") && /\.[a-z]{2,}$/i.test(url.hostname);
  } catch {
    return false;
  }
}

/** Positive whole number with optional thousands commas ("12,000" → 12000); otherwise null. */
export function parseQuantity(value: string): number | null {
  const digits = value.trim().replace(/,/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Thousands commas for a valid whole number (shown on blur); other input is left as typed. */
export function formatQuantity(value: string): string {
  const n = parseQuantity(value);
  return n === null ? value : n.toLocaleString("en-US");
}

/** Error message for one field, or null when valid. Launch date and Message are free text with no format rule. */
export function validateInquiryField(field: InquiryField, value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return REQUIRED_FIELDS.has(field) ? INQUIRY_MESSAGES.required : null;
  switch (field) {
    case "email":
      return isValidEmail(trimmed) ? null : INQUIRY_MESSAGES.invalidEmail;
    case "website":
      return isValidWebsite(trimmed) ? null : INQUIRY_MESSAGES.invalidWebsite;
    case "quantity": {
      const n = parseQuantity(trimmed);
      if (n === null) return INQUIRY_MESSAGES.wholeNumber;
      return n < MIN_QUANTITY ? INQUIRY_MESSAGES.minQuantity : null;
    }
    default:
      return null;
  }
}

export function validateInquiry(values: InquiryValues): Partial<Record<InquiryField, string>> {
  const errors: Partial<Record<InquiryField, string>> = {};
  for (const field of INQUIRY_FIELDS) {
    const error = validateInquiryField(field, values[field]);
    if (error) errors[field] = error;
  }
  return errors;
}

/**
 * Form-level notice above Send inquiry, derived from the current field errors (so it never shows a stale result):
 * a required field still empty → formError, only format errors left → formInvalid, no errors → null.
 */
export function inquiryErrorSummary(errors: Partial<Record<InquiryField, string>>): string | null {
  const messages = Object.values(errors).filter(Boolean);
  if (messages.length === 0) return null;
  return messages.includes(INQUIRY_MESSAGES.required) ? INQUIRY_MESSAGES.formError : INQUIRY_MESSAGES.formInvalid;
}

/**
 * Validated form values → the contact document fields (formVersion 2). Trims ends only, keeps inner spaces,
 * stores the quantity as a whole number and omits empty optional fields. Call after validateInquiry passed.
 * promoInterest is only passed while the promotion checkbox is shown.
 */
export function toInquiryFields(values: InquiryValues, promoInterest?: boolean): InquiryFields {
  const quantityPerSku = parseQuantity(values.quantity);
  if (quantityPerSku === null) throw new Error("quantity must be validated before saving");
  const optional = (value: string) => value.trim() || undefined;
  const fields: InquiryFields = {
    fullName: values.fullName.trim(),
    email: values.email.trim(),
    companyName: values.company.trim(),
    country: values.country.trim(),
    productCategory: values.productCategory.trim(),
    quantityPerSku,
    targetMarkets: values.targetMarkets.trim(),
  };
  const website = optional(values.website);
  const launchDate = optional(values.launchDate);
  const message = optional(values.message);
  if (website) fields.website = website;
  if (isReferralSource(values.referralSource)) {
    fields.referralSource = values.referralSource;
    // Detail only with Other: ends trimmed, cut to the limit (the input already stops at 100).
    const detail = values.referralSourceDetail.trim().slice(0, REFERRAL_DETAIL_MAX).trimEnd();
    if (values.referralSource === REFERRAL_OTHER && detail) fields.referralSourceDetail = detail;
  }
  if (launchDate) fields.launchDate = launchDate;
  if (message) fields.message = message;
  if (typeof promoInterest === "boolean") fields.promoInterest = promoInterest;
  return fields;
}

// ---------- Brief attachments ----------

/** Minimal file shape (a browser File satisfies it). */
export type BriefFile = { name: string; size: number; lastModified: number };

export const BRIEF_FILE_RULES = {
  /** Figma screen copy: PDF, DOCX, XLSX, PPTX, JPG, PNG ("JPG" includes .jpeg). */
  extensions: [".pdf", ".docx", ".xlsx", ".pptx", ".jpg", ".jpeg", ".png"],
  maxFiles: 3,
  /** 50 MiB, shown to users as "50 MB" (raised from 10 MB on 2026-11-17; firestore.rules validBriefFile matches). */
  maxBytes: 50 * 1024 * 1024,
} as const;

/** `accept` attribute for the file input (extensions; the browser picker may still allow "All files"). */
export const BRIEF_FILE_ACCEPT = BRIEF_FILE_RULES.extensions.join(",");

/** Approved 2026-11-10 (replaces Figma's outdated ".docx, .xlsx or .pdf" error copy). */
export const BRIEF_FILE_MESSAGES = {
  type: "This file type isn't supported. Upload a PDF, DOCX, XLSX, PPTX, JPG or PNG file.",
  size: "Each file must be 50 MB or smaller.",
  count: "You can upload up to 3 files.",
  duplicate: "This file has already been added.",
  /** 2026-11-17: firestore.rules/storage.rules require size > 0. */
  empty: "This file is empty.",
} as const;

function hasAllowedExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return BRIEF_FILE_RULES.extensions.some((ext) => lower.endsWith(ext));
}

const sameFile = (a: BriefFile, b: BriefFile) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/**
 * Adds `incoming` to `current` in order, skipping invalid, duplicate and over-limit files.
 * Returns the new list and the first problem found (to show under the dropzone), or null.
 */
export function addBriefFiles<T extends BriefFile>(current: readonly T[], incoming: readonly T[]): { files: T[]; error: string | null } {
  const files = [...current];
  let error: string | null = null;
  const note = (message: string) => {
    error ??= message;
  };
  for (const file of incoming) {
    if (!hasAllowedExtension(file.name)) note(BRIEF_FILE_MESSAGES.type);
    else if (file.size === 0) note(BRIEF_FILE_MESSAGES.empty);
    else if (file.size > BRIEF_FILE_RULES.maxBytes) note(BRIEF_FILE_MESSAGES.size);
    else if (files.some((f) => sameFile(f, file))) note(BRIEF_FILE_MESSAGES.duplicate);
    else if (files.length >= BRIEF_FILE_RULES.maxFiles) note(BRIEF_FILE_MESSAGES.count);
    else files.push(file);
  }
  return { files, error };
}

/**
 * Content type per extension — the same 6 types firestore.rules (validBriefFile) allows. Taken from the extension,
 * not the browser's File.type (often empty or OS-specific), so the declared type and the Storage upload always match.
 */
const BRIEF_CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

/** Max file name length in firestore.rules. */
const BRIEF_NAME_MAX = 200;

/**
 * Declaration saved with the inquiry (`briefFiles[i]`). Long names keep their extension.
 * Only call with files that passed addBriefFiles (allowed extension).
 */
export function toBriefFileMeta(file: { name: string; size: number }): { name: string; size: number; contentType: string } {
  const lower = file.name.toLowerCase();
  const ext = BRIEF_FILE_RULES.extensions.find((e) => lower.endsWith(e)) ?? "";
  const name = file.name.length > BRIEF_NAME_MAX ? file.name.slice(0, BRIEF_NAME_MAX - ext.length) + ext : file.name;
  return { name, size: file.size, contentType: BRIEF_CONTENT_TYPES[ext] ?? "" };
}

/** "842 KB", "3.4 MB" (1 KB = 1024 bytes, matching the 50 MiB limit). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
