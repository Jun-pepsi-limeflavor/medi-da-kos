/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { NOTICE_SERVER_LEAD, buildNotes, formatKst } = require("../channeltalk/notes");

const receivedAt = "2026-10-01T07:32:11.000Z"; // 16:32 KST
const profileResult = { applied: ["email", "brandCompanyName"], skipped: { name: "no_field", moq: "not_exact_number", referralSource: "empty" }, truncated: [] };

const contact = {
  companyName: "Acme Beauty",
  email: "buyer@example.com",
  message: "We'd like to develop a vegan sunscreen.\nSecond line.",
  businessType: "Existing Beauty Brand",
  referralSource: "Social Media",
  utmSource: "google",
  utmMedium: "cpc",
  pageUrl: "https://medidakos.com/contact",
  gaClientId: "123.456",
  userAgent: "Mozilla/5.0",
  isTest: false,
  status: "submitted",
  createdAt: receivedAt,
};

const brief = {
  currentStep: 6,
  step1: { selection: "skincare" },
  step2: { selections: [{ group: "Bottle", items: ["Airless pump", "Dropper"] }] },
  step3: { logoFileName: "logo.png", logoDataUrl: "data:image/png;base64,AAAA" },
  step4: { volume: "50", unit: "ml", orderQuantity: "5000", orderQuantityTbd: false, sampleRequestDate: "2026-10-20", targetLaunchDate: "2026-12-01" },
  step5: { fragranceNotes: "citrus", unscented: false, fragranceFree: false, colorHex: "#7dd3fc", viscosity: "Light", textureNotes: "Silky", finishNotes: "Matte" },
  step6: { productName: "TEST Serum", vegan: true, functionalClaims: ["Brightening", "Hydrating"], conceptIngredients: "Niacinamide", restrictedIngredients: "", internationalCertifications: ["Vegan"] },
  shippingAddress: { recipientName: "Jane Doe", addressLine1: "1 Main St", addressLine2: "Apt 2", city: "Austin", stateOrProvince: "TX", postalCode: "78701", country: "United States", phone: "+15550100000" },
};

function lines(note) {
  return note.split("\n");
}

test("한국 시간 표기", () => {
  assert.equal(formatKst(receivedAt), "2026-10-01 16:32");
  assert.equal(formatKst("bad"), "-");
});

test("Contact: 첫 줄·접수 시각·섹션 순서·기록 줄", () => {
  const [note] = buildNotes({ kind: "contact", docId: "c1", data: contact, label: null, identitySource: "browser", receivedAt, profileResult });
  const l = lines(note);
  assert.equal(l[0], "[Contact 문의] Acme Beauty");
  assert.equal(l[1], "접수: 2026-10-01 16:32 KST");
  const order = ["■ 문의 내용", "■ 고객 정보", "■ 프로필 반영", "■ 기술 정보"].map((title) => note.indexOf(title));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(order.every((index) => index > 0));
  assert.ok(note.includes("We'd like to develop a vegan sunscreen.\nSecond line."));
  assert.ok(note.includes("회원 여부: 비회원"));
  assert.ok(note.includes("UTM: source=google / medium=cpc / campaign=- / content=- / term=-"));
  assert.ok(note.includes("반영: 이메일, 회사명 / 미반영: 이름(폼에 항목 없음), MOQ(정확한 숫자 아님)"));
  assert.ok(!note.includes("referralSource(")); // 입력 없음은 미반영 목록에 넣지 않는다
  assert.ok(!note.includes("■ 기타 항목"));
  assert.equal(l[l.length - 2], "기록: contact/c1");
  assert.equal(l[l.length - 1], "이메일: buyer@example.com");
  assert.equal(note.split("buyer@example.com").length - 1, 1); // 이메일은 마지막 줄에만
  assert.ok(!note.includes("[연동 참고]"));
});

// 2026-11-19: Channel Desk 자동 번역이 이메일 링크 뒤 내용을 빠뜨린다(T1~T3 실측). 이메일은 기록 줄 다음 맨 끝에만 둔다.
test("Contact: 이메일은 첫 줄·고객 정보에 없고 기록 줄 다음 마지막 줄에 원문 그대로 한 번만", () => {
  const email = "Zach.R+test@Example.co.uk";
  for (const data of [{ ...contact, email }, { ...contactV2, email }, { ...contactV2, email, uid: "uid-1" }]) {
    const [note] = buildNotes({ kind: "contact", docId: "e1", data, receivedAt, profileResult });
    const l = lines(note);
    assert.ok(!l[0].includes("@"), l[0]);
    assert.deepEqual(l.slice(-2), ["기록: contact/e1", `이메일: ${email}`]);
    assert.equal(note.split(email).length - 1, 1);
    assert.equal(l.filter((line) => line.startsWith("이메일:")).length, 1);
  }
});

test("Contact: 이메일이 없으면 '-'로 표시하고 가짜 주소를 만들지 않는다", () => {
  const { email, ...noEmail } = contact;
  void email;
  const [note] = buildNotes({ kind: "contact", docId: "e2", data: noEmail, receivedAt, profileResult });
  assert.equal(lines(note).at(-1), "이메일: -");
  assert.ok(!note.includes("@"));
});

test("[TEST]·[내부] 표시는 첫 줄 앞에 붙는다", () => {
  const [test1] = buildNotes({ kind: "contact", docId: "c1", data: contact, label: "[TEST]", receivedAt, profileResult });
  assert.ok(test1.startsWith("[TEST] [Contact 문의] "));
  const [internal] = buildNotes({ kind: "contact", docId: "c1", data: contact, label: "[내부]", receivedAt, profileResult });
  assert.ok(internal.startsWith("[내부] [Contact 문의] "));
});

test("server_lead일 때만 3번째 줄에 연동 참고 안내", () => {
  const [note] = buildNotes({ kind: "contact", docId: "c1", data: contact, label: null, identitySource: "server_lead", receivedAt, profileResult });
  assert.equal(lines(note)[2], NOTICE_SERVER_LEAD);
  for (const source of ["browser", "email_mapping", "member"]) {
    const [other] = buildNotes({ kind: "contact", docId: "c1", data: contact, identitySource: source, receivedAt, profileResult });
    assert.ok(!other.includes(NOTICE_SERVER_LEAD), source);
  }
});

test("Landing korea: 국가 항목 없음, 담당자가 회사명과 같으면 -, 예상 물량 라벨과 코드", () => {
  const [note] = buildNotes({
    kind: "landingRequests",
    docId: "l1",
    data: { landingVariant: "korea", companyName: "Acme Beauty", contactName: "Acme Beauty", email: "buyer@example.com", country: "Global", expectedVolume: "5k-10k", businessType: "Agency", referralSource: "Events", positioningArm: "arm-a", message: "" },
    receivedAt,
    profileResult,
  });
  assert.equal(lines(note)[0], "[Landing 문의 · korea] Acme Beauty · buyer@example.com");
  assert.ok(note.includes("담당자: -"));
  assert.ok(note.includes("국가: - (이 폼에는 국가 항목이 없음)"));
  assert.ok(note.includes("예상 물량: 5,000 – 10,000 units (5k-10k)"));
  assert.ok(note.includes("포지셔닝: arm-a"));
  assert.ok(note.includes("■ 메시지\n-"));
  assert.ok(note.endsWith("기록: landingRequests/l1"));
});

test("Landing catalog: 국가·수량 원문과 선택 제품 목록", () => {
  const [note] = buildNotes({
    kind: "landingRequests",
    docId: "l2",
    data: { landingVariant: "catalog", companyName: "Acme", contactName: "Jane Doe", email: "buyer@example.com", country: "United States", expectedVolume: "3,000~5,000", catalogItems: [{ id: "s1", name: "Pink Serum", category: "serum" }, { id: "t1", name: "Rose Toner", category: "toner" }] },
    receivedAt,
    profileResult,
  });
  assert.equal(lines(note)[0], "[Landing 문의 · catalog] Acme · Jane Doe");
  assert.ok(note.includes("국가(원문): United States"));
  assert.ok(note.includes("예상 수량(원문): 3,000~5,000"));
  assert.ok(note.includes("■ 선택 제품 (2)\n1. Pink Serum (serum) [s1]\n2. Rose Toner (toner) [t1]"));
});

test("Landing dashboard: 브리프 섹션과 마지막 단계", () => {
  const [note] = buildNotes({
    kind: "landingRequests",
    docId: "l3",
    data: { landingVariant: "dashboard", companyName: "Acme", contactName: "Jane", email: "buyer@example.com", country: "USA", expectedVolume: "5000", dashboardBrief: { ...brief, currentStep: 4 } },
    receivedAt,
    profileResult,
  });
  assert.ok(note.includes("■ 브리프 (비로그인 작성, 마지막 단계: 4)"));
  assert.ok(note.includes("1 카테고리: Skin Care (skincare)"));
  assert.ok(!note.includes("data:image")); // 로고 데이터는 남기지 않는다
});

test("Order: 첫 줄·참조·고객 정보·브리프 전체·배송지·시스템 요약", () => {
  const [note] = buildNotes({
    kind: "orders",
    docId: "order-1",
    orderId: "order-1",
    data: { uid: "uid-1", type: "custom", status: "submitted", title: "Custom ODM — Skin Care", summary: "Order quantity: 5,000", referenceId: "custom-uid-1-1", briefSnapshot: brief, createdAt: receivedAt },
    user: { displayName: "Jane Doe", email: "jane@example.com", phone: "5550100000", companyName: "Acme Beauty", country: "United States" },
    identitySource: "member",
    receivedAt,
    profileResult: { applied: ["product", "moq", "orderCount", "briefStatus"], skipped: { marketCountry: "already_set" }, truncated: [] },
    orderIndex: 1,
  });
  const l = lines(note);
  assert.equal(l[0], "[Brief 제출 · 주문 order-1] Custom ODM — Skin Care · Jane Doe (Acme Beauty)");
  assert.equal(l[1], "접수: 2026-10-01 16:32 KST · 참조: custom-uid-1-1");
  assert.ok(!note.includes("[연동 참고]"));
  for (const expected of [
    "이름: Jane Doe · 이메일: jane@example.com · 전화: 5550100000",
    "회사: Acme Beauty · 가입 국가(원문): United States",
    "2 패키징: Bottle — Airless pump, Dropper",
    "3 로고: 파일 logo.png · 미리보기 그룹 -",
    "4 용량: 50 ml · 주문 수량: 5000",
    "5 포뮬러: 향=citrus · 무향=아니오 · 향료 무첨가=아니오",
    "6 컴플라이언스: 제품명=TEST Serum · 비건=예",
    "   기능: Brightening, Hydrating",
    "   콘셉트 성분: Niacinamide · 제한 성분: -",
    "■ 배송지 (샘플 수령지)\nJane Doe · 1 Main St, Apt 2 · Austin, TX 78701 · United States · +15550100000",
    "■ 시스템 요약\nOrder quantity: 5,000",
    "반영: product, MOQ / 미반영: marketCountry(이미 값 있음) / 자동 갱신: 주문 수, briefStatus",
  ]) {
    assert.ok(note.includes(expected), expected);
  }
  assert.ok(!note.includes("■ 기술 정보"));
  assert.ok(!note.includes("data:image"));
  assert.ok(note.endsWith("기록: orders/order-1"));
});

test("Order: 두 번째 주문부터 3번째 줄에 안내", () => {
  const [note] = buildNotes({
    kind: "orders", docId: "o2", orderId: "o2", data: { title: "T", briefSnapshot: brief }, user: {}, receivedAt, profileResult, orderIndex: 2,
  });
  assert.equal(lines(note)[2], "[연동 참고] 이 고객의 2번째 주문입니다. 프로필 값은 자동으로 바뀌지 않으니 필요하면 확인 후 수정하세요.");
});

test("Order: 수량 미정 표시", () => {
  const [note] = buildNotes({
    kind: "orders", docId: "o3", orderId: "o3", data: { briefSnapshot: { ...brief, step4: { ...brief.step4, orderQuantityTbd: true } } }, user: {}, receivedAt, profileResult,
  });
  assert.ok(note.includes("주문 수량: 미정(TBD)"));
});

test("템플릿에 없는 필드는 기타 항목에 남기고 연동 내부 상태값은 뺀다", () => {
  const [note] = buildNotes({ kind: "contact", docId: "c1", data: { ...contact, phoneExtra: "+1 555", nested: { a: 1 } }, receivedAt, profileResult });
  assert.ok(note.includes("■ 기타 항목\nnested: {\"a\":1}\nphoneExtra: +1 555"));
  assert.ok(!note.includes("isTest:"));
  assert.ok(!note.includes("serverCreatedAt:"));
});

test("브리프에 모르는 단계 필드가 있으면 그 단계 기타로 남긴다", () => {
  const [note] = buildNotes({
    kind: "orders", docId: "o4", orderId: "o4", data: { briefSnapshot: { ...brief, step5: { ...brief.step5, sparkle: "gold" }, extraTop: "x" } }, user: {}, receivedAt, profileResult,
  });
  assert.ok(note.includes("step5 기타: sparkle=gold"));
  assert.ok(note.includes("브리프 기타: extraTop=x"));
});

test("한도를 넘으면 섹션 경계에서 나누고 (n/m)과 부분별 기록 줄을 단다. 내용은 빠지지 않는다", () => {
  const long = { ...contact, message: Array.from({ length: 40 }, (_, i) => `line ${i} ${"m".repeat(40)}`).join("\n") };
  const notes = buildNotes({ kind: "contact", docId: "c9", data: long, label: "[TEST]", identitySource: "server_lead", receivedAt, profileResult }, { maxLength: 800 });
  assert.ok(notes.length >= 2);
  notes.forEach((note, index) => {
    assert.ok(note.length <= 800, `part ${index + 1} length ${note.length}`);
    const l = lines(note);
    assert.equal(l[0], `[TEST] [Contact 문의] Acme Beauty (${index + 1}/${notes.length})`);
    assert.equal(l[1], "접수: 2026-10-01 16:32 KST");
    const last = index === notes.length - 1;
    // 이메일 줄은 마지막 부분의 기록 줄 다음에만 붙는다.
    assert.equal(l[l.length - (last ? 2 : 1)], "기록: contact/c9");
    if (last) assert.equal(l[l.length - 1], "이메일: buyer@example.com");
  });
  assert.equal(notes.join("\n").split("buyer@example.com").length - 1, 1);
  assert.equal(lines(notes[0])[2], NOTICE_SERVER_LEAD);
  const joined = notes.join("\n");
  // 긴 본문은 글자 단위로도 나뉠 수 있다. 각 부분의 "■ 문의 내용" 조각을 이어 붙이면 원문과 같아야 한다.
  const bodyChunks = notes.map((note) => {
    const block = note.split("\n\n").find((b) => b.startsWith("■ 문의 내용"));
    return block ? block.slice(block.indexOf("\n") + 1) : "";
  });
  assert.equal(bodyChunks.join(""), long.message);
  assert.ok(joined.includes("■ 기술 정보"));
});

test("한 줄이 한도보다 길어도 잘라서 모두 남긴다", () => {
  const huge = "Ж".repeat(3000);
  const notes = buildNotes({ kind: "contact", docId: "c10", data: { ...contact, message: huge }, receivedAt, profileResult }, { maxLength: 800 });
  assert.ok(notes.every((note) => note.length <= 800));
  const count = notes.join("").split("").filter((ch) => ch === "Ж").length;
  assert.equal(count, 3000);
});

test("한도 안이면 메시지는 하나다", () => {
  assert.equal(buildNotes({ kind: "contact", docId: "c1", data: contact, receivedAt, profileResult }).length, 1);
});

const contactV2 = {
  formVersion: 2,
  fullName: "Jane Doe",
  email: "buyer@example.com",
  companyName: "Acme Beauty",
  country: "United States",
  website: "https://acme.example",
  productCategory: "serum, sunscreen",
  quantityPerSku: 12000,
  targetMarkets: "Germany, France",
  launchDate: "Q1 2027",
  message: "Vegan sunscreen.",
  promoInterest: true,
  utmSource: "google",
  pageUrl: "https://medidakos.com/contact",
  userAgent: "Mozilla/5.0",
  isTest: true,
  status: "submitted",
  createdAt: receivedAt,
};

test("Contact v2: 새 항목을 읽기 쉽게 표시하고 기타 항목이 생기지 않는다", () => {
  const [note] = buildNotes({ kind: "contact", docId: "c2", data: contactV2, label: "[TEST]", identitySource: "browser", receivedAt, profileResult });
  const l = lines(note);
  assert.equal(l[0], "[TEST] [Contact 문의] Acme Beauty");
  const order = ["■ 문의 내용", "■ 프로젝트", "■ 고객 정보", "■ 프로필 반영", "■ 기술 정보"].map((title) => note.indexOf(title));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.ok(order.every((index) => index > 0));
  for (const line of [
    "이름: Jane Doe", "국가(고객 소재지): United States", "웹사이트·SNS: https://acme.example", "회원 여부: 비회원",
    "제품 카테고리: serum, sunscreen", "SKU당 예상 수량: 12,000개", "판매 대상 시장: Germany, France",
    "희망 출시 시점: Q1 2027", "프로모션 관심: 예",
  ]) assert.ok(l.includes(line), line);
  assert.ok(!note.includes("비즈니스 유형"));
  assert.ok(!note.includes("유입 경로(고객 선택)"));
  assert.ok(!note.includes("■ 기타 항목"));
  assert.deepEqual(l.slice(-2), ["기록: contact/c2", "이메일: buyer@example.com"]);
});

test("Contact v2 유입 경로: 고객 정보에 선택지를, Other는 상세를 덧붙여 표시하고 기타 항목은 생기지 않는다", () => {
  const note = (extra) => buildNotes({ kind: "contact", docId: "c4", data: { ...contactV2, ...extra }, receivedAt, profileResult })[0];
  assert.ok(lines(note({ referralSource: "Instagram" })).includes("유입 경로(고객 선택): Instagram"));
  assert.ok(lines(note({ referralSource: "Other" })).includes("유입 경로(고객 선택): Other"));
  const other = note({ referralSource: "Other", referralSourceDetail: "A podcast" });
  assert.ok(lines(other).includes("유입 경로(고객 선택): Other — A podcast"));
  assert.ok(other.indexOf("유입 경로(고객 선택)") > other.indexOf("■ 고객 정보"));
  assert.ok(!other.includes("■ 기타 항목"));
});

test("Contact v2: 선택 항목이 없으면 '-', 프로모션 미표시 기간에는 관심 줄이 없다", () => {
  const { website, launchDate, message, promoInterest, ...required } = contactV2;
  void website; void launchDate; void message; void promoInterest;
  const [note] = buildNotes({ kind: "contact", docId: "c3", data: { ...required, uid: "uid-9" }, receivedAt, profileResult });
  const l = lines(note);
  assert.equal(l[l.indexOf("■ 문의 내용") + 1], "-");
  assert.ok(l.includes("희망 출시 시점: -"));
  assert.ok(l.includes("웹사이트·SNS: -"));
  assert.ok(l.includes("회원 여부: 회원 (uid-9)"));
  assert.ok(!note.includes("프로모션 관심"));
});

test("기존 운영 Contact(formVersion 없음)는 예전 메모 그대로", () => {
  const [note] = buildNotes({ kind: "contact", docId: "c1", data: contact, receivedAt, profileResult });
  assert.ok(!note.includes("■ 프로젝트"));
  assert.ok(note.includes("비즈니스 유형: Existing Beauty Brand"));
  assert.ok(note.includes("유입 경로(고객 선택): Social Media"));
  assert.ok(!note.includes("이름:"));
});

// ── Contact v2 브리프 첨부(2026-11): ■ 브리프 = 관리자 메일과 같은 개수·파일명·Drive 폴더 링크 ──
const briefFiles = [
  { name: "brief.pdf", size: 1200, contentType: "application/pdf" },
  { name: "packaging.png", size: 3400, contentType: "image/png" },
];
const FOLDER = "https://drive.google.com/drive/folders/folder-123";

test("Contact v2 브리프: 개수·파일명과 Drive 폴더 링크를 프로젝트 다음에 보여 주고 기타 항목에 원본 JSON을 남기지 않는다", () => {
  const data = { ...contactV2, briefFiles, briefArchive: { status: "pending", folderUrl: FOLDER } };
  const [note] = buildNotes({ kind: "contact", docId: "b1", data, receivedAt, profileResult, briefFolderUrl: FOLDER });
  const l = lines(note);
  const at = l.indexOf("■ 브리프");
  assert.ok(at > l.indexOf("■ 프로젝트") && at < l.indexOf("■ 고객 정보"));
  assert.equal(l[at + 1], "브리프: 2개 (brief.pdf, packaging.png)");
  assert.equal(l[at + 2], `Drive 폴더: ${FOLDER}`);
  assert.ok(!note.includes("■ 기타 항목"));
  assert.ok(!note.includes("contentType"));
  assert.deepEqual(l.slice(-2), ["기록: contact/b1", "이메일: buyer@example.com"]);
});

test("Contact v2 브리프: 1개·3개 모두 표시", () => {
  const three = [...briefFiles, { name: "spec.xlsx", size: 10, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }];
  const one = buildNotes({ kind: "contact", docId: "b2", data: { ...contactV2, briefFiles: briefFiles.slice(0, 1) }, receivedAt, profileResult, briefFolderUrl: FOLDER })[0];
  const all = buildNotes({ kind: "contact", docId: "b3", data: { ...contactV2, briefFiles: three }, receivedAt, profileResult, briefFolderUrl: FOLDER })[0];
  assert.ok(lines(one).includes("브리프: 1개 (brief.pdf)"));
  assert.ok(lines(all).includes("브리프: 3개 (brief.pdf, packaging.png, spec.xlsx)"));
});

test("Contact v2 브리프: 폴더 링크가 없거나 Drive 주소가 아니면 링크 대신 확인 안내", () => {
  for (const url of [null, undefined, "", "https://evil.example/drive.google.com/x", "http://drive.google.com/x", "https://drive.google.com/x y"]) {
    const [note] = buildNotes({ kind: "contact", docId: "b4", data: { ...contactV2, briefFiles }, receivedAt, profileResult, briefFolderUrl: url });
    assert.ok(lines(note).includes("Drive 폴더: 폴더를 아직 만들지 못했습니다(Firestore contact 문서의 briefArchive 확인)"), String(url));
  }
});

test("Contact v2 브리프: 파일명의 줄바꿈·제어 문자는 공백으로 바꿔 한 줄에 둔다", () => {
  const data = { ...contactV2, briefFiles: [{ name: "a\nb\r\tc.pdf", size: 1, contentType: "application/pdf" }, { size: 1 }] };
  const [note] = buildNotes({ kind: "contact", docId: "b5", data, receivedAt, profileResult, briefFolderUrl: FOLDER });
  assert.ok(lines(note).includes("브리프: 2개 (a b c.pdf, -)"));
});

test("Contact v2 브리프: 첨부가 없으면 브리프 섹션이 없다(링크를 넘겨도)", () => {
  for (const data of [contactV2, { ...contactV2, briefFiles: [] }]) {
    const [note] = buildNotes({ kind: "contact", docId: "b6", data, receivedAt, profileResult, briefFolderUrl: FOLDER });
    assert.ok(!note.includes("■ 브리프"));
    assert.ok(!note.includes("Drive 폴더"));
  }
});
