// Contact 문의 폼 검증 규칙 테스트: 필수·선택 항목(2026.11.11: 출시일·Message 선택), 이메일·웹 주소, 수량(5,000 이상 정수),
// 희망 출시일 자유 문자열, 브리프 첨부 제한, 폼 하단 오류 안내, 저장 형식 변환(toInquiryFields, formVersion 2),
// 유입 경로 선택지(referralSource 영문 문구 그대로)·Other 상세(referralSourceDetail, 최대 100자).
import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";

register("../esm-alias-loader.mjs", import.meta.url);
const v = await import("../../src/components/contact/inquiry-validation.ts");

test("required fields: everything except Website, How did you hear about us?, Desired launch date and Message", () => {
  const optional = ["website", "referralSource", "referralSourceDetail", "launchDate", "message"];
  for (const field of v.INQUIRY_FIELDS) {
    const expected = optional.includes(field) ? null : v.INQUIRY_MESSAGES.required;
    assert.equal(v.validateInquiryField(field, "   "), expected, field);
  }
});

test("email and optional website format", () => {
  assert.equal(v.validateInquiryField("email", "  name@company.com "), null);
  // Same rule as Log In · Sign Up (HTML spec): a dot in the domain is not required.
  assert.equal(v.validateInquiryField("email", "name@company"), null);
  for (const bad of ["name@", "name company@x.com", "@company.com"]) {
    assert.equal(v.validateInquiryField("email", bad), v.INQUIRY_MESSAGES.invalidEmail, bad);
  }
  assert.equal(v.INQUIRY_MESSAGES.invalidEmail, "Enter a valid email address.");
  assert.equal(v.INQUIRY_MESSAGES.required, "This field is required.");
  for (const ok of ["https://brand.com", "brand.com", "instagram.com/brand", "http://www.brand.co.uk/shop"]) {
    assert.equal(v.validateInquiryField("website", ok), null, ok);
  }
  for (const bad of ["brand", "https://", "ftp://brand.com", "brand .com"]) {
    assert.equal(v.validateInquiryField("website", bad), v.INQUIRY_MESSAGES.invalidWebsite, bad);
  }
});

test("quantity: whole number of 5,000 or more, commas allowed", () => {
  assert.equal(v.validateInquiryField("quantity", "5000"), null);
  assert.equal(v.validateInquiryField("quantity", "12,000"), null);
  assert.equal(v.validateInquiryField("quantity", "4999"), v.INQUIRY_MESSAGES.minQuantity);
  for (const bad of ["12.5", "-6000", "abc", "5,000 units"]) {
    assert.equal(v.validateInquiryField("quantity", bad), v.INQUIRY_MESSAGES.wholeNumber, bad);
  }
  assert.equal(v.formatQuantity("12000"), "12,000");
  assert.equal(v.formatQuantity("12.5"), "12.5");
});

test("launch date and message: optional free text with no format rule", () => {
  for (const ok of ["", "TBD", "Q1 2027", "March 2027", "03 / 2027", "2025-01", "sometime next year"]) {
    assert.equal(v.validateInquiryField("launchDate", ok), null, ok);
  }
  assert.equal(v.validateInquiryField("message", ""), null);
  assert.equal(v.validateInquiryField("message", "A 50ml serum."), null);
});

test("a form with only the required fields filled has no errors", () => {
  const values = {
    fullName: "Test", email: "name@company.com", company: "Brand", country: "US", website: "",
    productCategory: "Serum", quantity: "5,000", targetMarkets: "US", launchDate: "", message: "",
    referralSource: "", referralSourceDetail: "",
  };
  assert.deepEqual(v.validateInquiry(values), {});
  assert.deepEqual(Object.keys(v.validateInquiry({ ...values, fullName: "" })), ["fullName"]);
});

test("brief files: allowed types, 50 MiB each, max 3, no duplicates", () => {
  const file = (name: string, size = 1000, lastModified = 1) => ({ name, size, lastModified });
  const four = ["a.pdf", "b.DOCX", "c.xlsx", "d.png"].map((n) => file(n));
  let r = v.addBriefFiles([], four);
  assert.deepEqual(r.files.map((f) => f.name), ["a.pdf", "b.DOCX", "c.xlsx"]);
  assert.equal(r.error, v.BRIEF_FILE_MESSAGES.count);

  r = v.addBriefFiles([], [file("x.exe"), file("y.jpeg")]);
  assert.deepEqual(r.files.map((f) => f.name), ["y.jpeg"]);
  assert.equal(r.error, v.BRIEF_FILE_MESSAGES.type);

  r = v.addBriefFiles([], [file("big.pptx", 50 * 1024 * 1024 + 1), file("ok.pptx", 50 * 1024 * 1024)]);
  assert.deepEqual(r.files.map((f) => f.name), ["ok.pptx"]);
  assert.equal(r.error, v.BRIEF_FILE_MESSAGES.size);

  const one = file("brief.pdf");
  r = v.addBriefFiles([one], [file("brief.pdf")]);
  assert.equal(r.files.length, 1);
  assert.equal(r.error, v.BRIEF_FILE_MESSAGES.duplicate);

  // Rules require size > 0.
  r = v.addBriefFiles([], [file("empty.pdf", 0), file("ok.pdf")]);
  assert.deepEqual(r.files.map((f) => f.name), ["ok.pdf"]);
  assert.equal(r.error, v.BRIEF_FILE_MESSAGES.empty);
});

test("brief file declaration: content type from the extension, rules-sized name", () => {
  const types: Record<string, string> = {
    "a.pdf": "application/pdf",
    "b.DOCX": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "c.xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "d.pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "e.JPG": "image/jpeg",
    "f.jpeg": "image/jpeg",
    "g.png": "image/png",
  };
  for (const [name, contentType] of Object.entries(types)) {
    assert.deepEqual(v.toBriefFileMeta({ name, size: 10 }), { name, size: 10, contentType }, name);
  }
  // Names over 200 characters are cut but keep their extension.
  const long = v.toBriefFileMeta({ name: `${"가".repeat(300)}.pptx`, size: 1 });
  assert.equal(long.name.length, 200);
  assert.ok(long.name.endsWith(".pptx"));
});

test("form notice follows the current field errors", () => {
  const m = v.INQUIRY_MESSAGES;
  assert.equal(v.inquiryErrorSummary({}), null);
  assert.equal(v.inquiryErrorSummary({ fullName: m.required, email: m.invalidEmail }), m.formError);
  assert.equal(v.inquiryErrorSummary({ email: m.invalidEmail, website: m.invalidWebsite }), m.formInvalid);
  assert.equal(v.inquiryErrorSummary({ quantity: undefined }), null);
  assert.equal(m.formError, "Please fill in the required fields and try again.");
  assert.equal(m.formInvalid, "Please correct the highlighted fields and try again.");
});

const filled = {
  fullName: "  Jane  Doe ",
  email: " name@company.com ",
  company: " Acme  Beauty ",
  country: " United States ",
  website: "",
  productCategory: " serum ",
  quantity: " 12,000 ",
  targetMarkets: " Germany, France ",
  launchDate: "   ",
  message: "",
  referralSource: "",
  referralSourceDetail: "",
};

test("toInquiryFields: trims ends only, renames keys, whole-number quantity, omits empty optional fields", () => {
  assert.deepEqual(v.toInquiryFields(filled), {
    fullName: "Jane  Doe",
    email: "name@company.com",
    companyName: "Acme  Beauty",
    country: "United States",
    productCategory: "serum",
    quantityPerSku: 12000,
    targetMarkets: "Germany, France",
  });
});

test("toInquiryFields: keeps filled optional fields (message line breaks intact) and promoInterest only when given", () => {
  const out = v.toInquiryFields(
    { ...filled, website: " acme.com ", launchDate: " Q1 2027 ", message: "\n Line 1\nLine 2 \n" },
    false,
  );
  assert.equal(out.website, "acme.com");
  assert.equal(out.launchDate, "Q1 2027");
  assert.equal(out.message, "Line 1\nLine 2");
  assert.equal(out.promoInterest, false);
  assert.equal(v.toInquiryFields(filled, true).promoInterest, true);
  assert.ok(!("promoInterest" in v.toInquiryFields(filled)));
});

test("toInquiryFields: refuses an unvalidated quantity", () => {
  assert.throws(() => v.toInquiryFields({ ...filled, quantity: "about 5k" }));
});

test("referral source: the 10 confirmed options, in order, saved as their English text", () => {
  assert.deepEqual(v.REFERRAL_SOURCES, [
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
  ]);
  assert.equal(v.REFERRAL_DETAIL_MAX, 100);
  for (const option of v.REFERRAL_SOURCES) {
    const out = v.toInquiryFields({ ...filled, referralSource: option });
    assert.equal(out.referralSource, option);
    assert.ok(!("referralSourceDetail" in out), option);
  }
});

test("referral source: not chosen or unknown value → both fields omitted", () => {
  for (const value of ["", "google", "Search", " Instagram"]) {
    const out = v.toInquiryFields({ ...filled, referralSource: value, referralSourceDetail: "x" });
    assert.ok(!("referralSource" in out), value);
    assert.ok(!("referralSourceDetail" in out), value);
  }
});

test("referral source Other: detail trimmed, kept only when filled, cut to 100 characters", () => {
  assert.deepEqual(
    pick(v.toInquiryFields({ ...filled, referralSource: "Other", referralSourceDetail: "  A podcast  " })),
    { referralSource: "Other", referralSourceDetail: "A podcast" },
  );
  assert.deepEqual(pick(v.toInquiryFields({ ...filled, referralSource: "Other", referralSourceDetail: "   " })), {
    referralSource: "Other",
  });
  const long = v.toInquiryFields({ ...filled, referralSource: "Other", referralSourceDetail: "a".repeat(150) });
  assert.equal(long.referralSourceDetail?.length, 100);
  // A detail left over from Other is never saved with another option.
  assert.deepEqual(
    pick(v.toInquiryFields({ ...filled, referralSource: "Instagram", referralSourceDetail: "stale" })),
    { referralSource: "Instagram" },
  );
});

function pick(out: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(out).filter(([k]) => k.startsWith("referralSource")));
}
