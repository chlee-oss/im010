// im010-admin 응답 타입 (backend/im010-admin 의 record 와 같은 모양)

export type Action = 'VIEW' | 'EDIT' | 'DELETE' | 'REVIEW' | 'APPROVE' | 'DOWNLOAD' | 'PRIVACY'
export type UrlType = 'POSTPAID' | 'PREPAID' | 'MONTHLY'
export type Stage = 'OTP_SETUP' | 'OTP' | 'PASSWORD_CHANGE' | 'DONE' | null

export interface MenuItem {
  id: string
  name: string
  path: string
  actions: Action[]
}

export interface Me {
  loginId: string
  name: string
  groupName: string
  superAdmin: boolean
  menus: { group: string; items: MenuItem[] }[]
  badges: { reviewPending: number; approvalRequested: number; scheduledToday: number }
}

export interface ItemValues {
  name: string | null
  dataText: string | null
  dataGb: number | null
  qosText: string | null
  voiceText: string | null
  smsText: string | null
  network: string | null
  generation: string | null
  price: number | null
  discountMonths: number | null
  priceAfterDiscount: number | null
}

export interface Item {
  id: number
  partnerCode: string
  partnerName: string
  urlType: UrlType
  changeType: 'NEW' | 'CHANGED' | 'UNCHANGED' | 'ENDED'
  status: 'RECORDED' | 'REVIEW_PENDING' | 'APPROVAL_REQUESTED' | 'APPROVED' | 'EXCLUDED' | 'SUPERSEDED' | 'AUTO_APPLIED'
  planId: number | null
  partnerPlanCode: string | null
  values: ItemValues
  detailUrl: string | null
  sourceUrl: string | null
  siteOrder: number | null
  changedFields: string[]
  warnings: string[]
  editedFields: string[]
  reviewer: string | null
  reviewedAt: string | null
  approver: string | null
  approvedAt: string | null
  reason: string | null
  memo: string | null
  collectedOn: string
}

export interface ItemPage {
  collectedOn: string
  summary: Record<string, number>
  total: number
  page: number
  items: Item[]
}

export interface Version {
  id: number
  versionNo: number
  state: 'PUBLISHED' | 'SCHEDULED' | 'DRAFT' | 'DISCARDED'
  name: string
  dataText: string
  dataGb: number | null
  qosText: string | null
  voiceText: string | null
  smsText: string | null
  network: string
  generation: string
  monthlyPrice: number | null
  chargePrice: number | null
  validDays: number | null
  discountMonths: number | null
  priceAfterDiscount: number | null
  tags: string[]
  supplementedFields: string[]
  changedFields: string[]
  collectedOn: string | null
  publishAt: string | null
  publishedAt: string | null
  publishedBy: string | null
  reviewer: string | null
  approver: string | null
  approvedAt: string | null
  crawlItemId: number | null
}

export interface PlanRow {
  id: number
  partnerCode: string
  partnerName: string
  planType: 'POSTPAID' | 'PREPAID'
  partnerPlanCode: string | null
  status: string
  activationUrl: string | null
  publishedVersionId: number | null
  draftVersionId: number | null
  name: string
  price: number | null
  network: string
  publishedAt: string | null
  publishAt: string | null
  lastCollectedOn: string | null
  endedOn: string | null
  /** 메인 "제휴사별 요금제" 노출 순서 (1 · 2), 없으면 null */
  mainPick: 1 | 2 | null
  /** 할인 기간(개월, 후불) — 이름 · 요금과 같이 고객에게 보이는 값 (게시 전 요금제만 대기 값) */
  discountMonths: number | null
  /** 할인 기간이 끝난 뒤 월 요금 */
  priceAfterDiscount: number | null
}

/** 상태 = 고객 노출 기준 (고객 화면과 같은 기준) */
export type PlanState = 'PUBLISHED' | 'UNPUBLISHED' | 'HIDDEN' | 'ENDED'

/** 게시하지 않은 변경 (상태와 따로 표시) */
export type PlanChange = 'DRAFT' | 'SCHEDULED' | null

export interface PlanDetail {
  plan: PlanRow
  state: PlanState
  change: PlanChange
  published: Version | null
  draft: Version | null
  versions: Version[]
  missing: string[]
  canRollback: boolean
}

export interface BulkResult {
  done: number[]
  skipped: { id: number; reason: string }[]
}

export interface Partner {
  code: string
  name: string
  chipBg: string
  chipFg: string
  homepageUrl: string | null
  /** 로고 이미지 주소 (/uploads/partners/...), 없으면 null */
  logoUrl: string | null
  exposed: boolean
  sortOrder: number
  postpaidUrls: number
  prepaidUrls: number
  monthlyUrls: number
  newTabs: number
  scheduleEnabled: boolean | null
  scheduleDays: string | null
  scheduleTime: string | null
  lastRunAt: string | null
  lastRunResult: 'SUCCESS' | 'FAILED' | 'ABNORMAL' | null
  jobWaiting: boolean
}

export interface CollectUrl {
  id: number
  partnerCode: string
  urlType: UrlType
  url: string
  label: string | null
  sortOrder: number
}

export interface PartnerTab {
  id: number
  partnerCode: string
  url: string
  label: string | null
  status: 'NEW' | 'IGNORED'
}

export interface Run {
  id: number
  jobId: number
  trigger: 'SCHEDULE' | 'MANUAL' | 'RETRY' | 'ACCEPT'
  attempt: number
  partnerCode: string
  partnerName: string
  urlType: UrlType
  runOn: string
  result: 'SUCCESS' | 'FAILED' | 'ABNORMAL'
  urlCount: number
  collectedCount: number
  newCount: number
  changedCount: number
  endedCount: number
  message: string | null
  startedAt: string
  finishedAt: string
  /** 건수 감소로 '이상'인 가장 최근 실행 — [확인 후 반영] 가능 */
  acceptable: boolean
  acceptedBy: string | null
}

// ---------- 3-2: 환경설정 · 접수 · 인터넷 ----------

export interface Program {
  id: string
  menuGroup: string
  name: string
  path: string
  sortOrder: number
  enabled: boolean
  actions: Action[]
}

export interface AdminUser {
  id: number
  loginId: string
  name: string
  dept: string | null
  phone: string | null
  groupId: number
  groupName: string
  groupSystem: boolean
  status: 'ACTIVE' | 'RETIRED'
  otpEnabled: boolean
  mustChangePassword: boolean
  lockedUntil: string | null
  lastLoginAt: string | null
  createdAt: string
}

export interface AdminResult {
  admin: AdminUser
  tempPassword: string | null
}

export interface IpSetting {
  enabled: boolean
  allowlist: string
  yourIp: string
}

export interface Group {
  id: number
  code: string
  name: string
  system: boolean
  adminCount: number
}

export interface GroupDetail {
  group: Group
  permissions: { programId: string; programName: string; menuGroup: string; enabled: boolean; allowed: Action[]; granted: Action[] }[]
}

export interface AuditRow {
  id: number
  adminId: number | null
  loginId: string | null
  kind: 'LOGIN' | 'ACCESS' | 'ACTION'
  programId: string | null
  action: string
  target: string | null
  detail: string | null
  ip: string | null
  createdAt: string
}

export type TermsType = 'SERVICE' | 'PRIVACY' | 'COLLECT' | 'THIRD_PARTY' | 'MARKETING'

export interface TermsRow {
  id: number
  termsType: TermsType
  version: string
  body: string
  effectiveOn: string
  status: 'DRAFT' | 'PUBLISHED'
  createdBy: string | null
  createdAt: string
  publishedBy: string | null
  publishedAt: string | null
}

export interface FooterRow {
  id: number
  companyName: string
  ceo: string
  businessNo: string
  mailOrderNo: string | null
  address: string
  csPhone: string
  csHours: string | null
  email: string | null
  notice: string | null
  createdBy: string | null
  createdAt: string
}

export interface FaqRow {
  id: number
  category: string
  question: string
  answer: string
  sortOrder: number
  exposed: boolean
  updatedBy: string | null
  updatedAt: string
}

export interface Receipt {
  id: number
  createdAt: string
  kind: 'PLAN' | 'INTERNET'
  targetId: number
  partnerRef: string | null
  partnerName: string | null
  targetName: string | null
  versionNo: number | null
  category: string | null
  carrier: string | null
  targetUrl: string | null
  fromPage: string | null
  result: 'FORWARDED' | 'ENDED' | 'NO_URL' | 'HIDDEN'
}

export interface ReceiptPage {
  today: number
  periodTotal: number
  byPartner: { key: string | null; label: string; count: number }[]
  /** 통신사별 (인터넷만) */
  byCarrier: { key: string | null; label: string; count: number }[]
  /** 요금제 · 상품별 상위 10 */
  byTarget: { key: string | null; label: string; count: number }[]
  /** 유입 화면별 */
  byFromPage: { key: string | null; label: string; count: number }[]
  total: number
  page: number
  items: Receipt[]
}

export interface InternetPartner {
  id: number
  name: string
  carrier: string
  applyUrl: string | null
  status: 'ACTIVE' | 'ENDED'
  businessNo: string | null
  contactName: string | null
  contactPhone: string | null
  contractStart: string | null
  contractEnd: string | null
  memo: string | null
  productCount: number
}

export interface InternetProduct {
  id: number
  carrier: string
  productType: 'SINGLE' | 'BUNDLE'
  name: string
  monthlyPrice: number
  benefits: string
  internetPartnerId: number | null
  partnerName: string | null
  partnerStatus: string | null
  applyUrl: string | null
  partnerApplyUrl: string | null
  sortOrder: number
  exposed: boolean
}

export interface CalendarRow {
  versionId: number
  planId: number
  versionNo: number
  partnerName: string
  planType: 'POSTPAID' | 'PREPAID'
  name: string
  publishAt: string | null
  publishedAt: string | null
  publishedBy: string | null
}

// ---------- 알림 ----------

export interface AlertTypeInfo {
  code: string
  label: string
  messengerDefault: boolean
}

export interface NotifyChannel {
  id: number
  name: string
  kind: 'SLACK' | 'TEAMS' | 'JANDI' | 'WEBHOOK' | 'KAKAOWORK'
  /** 가린 값 — 카카오워크는 봇 App Key 앞 4자리 */
  webhookUrl: string
  alertTypes: string[]
  enabled: boolean
  updatedBy: string | null
  updatedAt: string
  /** 카카오워크: 채팅방 멤버 이메일 */
  recipients: string[]
  /** 카카오워크: 봇이 만든 채팅방이 연결돼 있는지 */
  hasRoom: boolean
}

export interface NotificationRow {
  id: number
  alertType: string
  level: 'INFO' | 'WARN' | 'URGENT'
  title: string
  body: string | null
  status: 'PENDING' | 'SENT' | 'PARTIAL' | 'FAILED' | 'NO_TARGET'
  createdAt: string
  sentAt: string | null
  deliveries: string | null
}

export interface MyNotify {
  email: string | null
  mailAlerts: string[]
  types: AlertTypeInfo[]
}

// 알뜰AI (CT-01 · CT-02)
export type AiState = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'HIDDEN'

export interface AiCategory {
  code: string
  name: string
  slug: string
  bgColor: string
  accentColor: string
  sortOrder: number
  exposed: boolean
  postCount: number
}

export interface AiPostListRow {
  id: number
  categoryCode: string
  categoryName: string
  categorySlug: string
  bgColor: string
  accentColor: string
  title: string
  slug: string
  cardSummary: string | null
  thumbnailUrl: string | null
  tags: string | null
  sponsored: boolean
  pinned: boolean
  readMinutes: number
  status: string
  publishAt: string | null
  viewCount: number
  updatedBy: string | null
  updatedAt: string
}

export interface AiPostRow {
  id: number
  categoryCode: string
  title: string
  slug: string
  cardSummary: string | null
  thumbnailUrl: string | null
  bodyMd: string
  bodyHtml: string
  sponsored: boolean
  pinned: boolean
  seoTitle: string | null
  seoDescription: string | null
  readMinutes: number
  authorName: string
  status: string
  publishAt: string | null
  contentUpdatedAt: string | null
  viewCount: number
  createdBy: string | null
  updatedBy: string | null
  createdAt: string
  updatedAt: string
}

export interface AiSource {
  name: string | null
  title: string | null
  date: string | null
  url: string | null
}

export interface AiRelatedOption {
  id: number
  kind: 'PLAN' | 'INTERNET'
  label: string
  partner: string | null
  price: number | null
}

export interface AiPostDetail {
  post: AiPostRow
  state: AiState
  aiSummary: string[]
  tags: string[]
  sources: AiSource[]
  relatedPlanIds: number[]
  relatedInternetIds: number[]
  related: AiRelatedOption[]
}

export interface AiPostPage {
  total: number
  page: number
  items: { post: AiPostListRow; state: AiState }[]
}

// ---------- 대시보드 (DS-01 요약 · DS-02 관심사 · DS-03 콘텐츠 효과) ----------

export interface DashSettings {
  enabled: boolean
  aggregatedAt: string | null
}

export interface DashRange {
  from: string
  to: string
  device: 'ALL' | 'PC' | 'MO'
}

export interface DashTotals {
  visitors: number
  newVisitors: number
  sessions: number
  pageViews: number
  planViews: number
  planClicks: number
  outbounds: number
}

export interface DashVisit {
  key: string
  visitors: number
  newVisitors: number
  sessions: number
  pageViews: number
}

export interface DashDaily {
  day: string
  visitors: number
  pageViews: number
  planViews: number
  outbounds: number
  /** 검색 유입 세션 */
  searchSessions: number
}

/** 핵심 지표 (검색 유입 · 제휴사 이동 · 선불 비중) */
export interface DashKeyMetrics {
  searchSessions: number
  planViews: number
  prepaidViews: number
  planOutbounds: number
  prepaidOutbounds: number
  /** 인터넷 상담 신청 이동 */
  internetOutbounds: number
}

export interface DashKeyView {
  current: DashKeyMetrics
  previous: DashKeyMetrics
  searchEngines: DashInterestRow[]
  searchLandings: DashInterestRow[]
  partners: { partnerCode: string; partnerName: string; views: number; clicks: number; outbounds: number }[]
  planTypes: { planType: string; views: number; outbounds: number }[]
}

export interface DashPage {
  pageType: string
  views: number
  visitors: number
  engageMs: number
  engageCount: number
}

export interface DashPlan {
  planId: number
  name: string
  partnerCode: string | null
  partnerName: string | null
  planType: string | null
  network: string | null
  generation: string | null
  price: number | null
  views: number
  visitors: number
  clicks: number
  outbounds: number
}

export interface DashPost {
  postId: number
  title: string
  categoryName: string | null
  views: number
  visitors: number
  completes: number
  engageMs: number
  engageCount: number
  planClicks: number
}

export interface DashInterestRow {
  dim: string
  value: string
  cnt: number
}

export interface DashSummary {
  range: DashRange
  settings: DashSettings
  current: DashTotals
  previous: DashTotals
  daily: DashDaily[]
  byRef: DashVisit[]
  byDevice: DashVisit[]
  pages: DashPage[]
  topPlans: DashPlan[]
  topPosts: DashPost[]
  key: DashKeyView
}

export interface DashInterest {
  range: DashRange
  settings: DashSettings
  dims: Record<string, DashInterestRow[]>
  plans: DashPlan[]
  partners: { partnerCode: string; partnerName: string; views: number; clicks: number; outbounds: number }[]
}

export interface DashContent {
  range: DashRange
  settings: DashSettings
  posts: DashPost[]
  categories: { categoryName: string; posts: number; views: number; completes: number; planClicks: number }[]
  internet: Record<string, DashInterestRow[]>
}

// ---------- 환경설정 > 검색엔진설정 (ST-08) ----------

/** 페이지별 제목 · 설명 (빈 문자열 = 자동 문구) */
export interface SeoPage {
  key: string
  path: string
  name: string
  title: string
  description: string
  defaultTitle: string
  /** {개수} · {제휴사수} 는 미리 렌더링 때 게시 중인 수로 바뀐다 */
  defaultDescription: string
}

export interface SeoPages {
  pages: SeoPage[]
  limits: { titleMax: number; descriptionMax: number }
  updatedBy: string | null
  updatedAt: string | null
}

export interface SeoSettings {
  title: string
  description: string
  /** 빈 문자열 = 사이트 제목 사용 */
  ogTitle: string
  /** 빈 문자열 = 사이트 설명 사용 */
  ogDescription: string
  defaultTitle: string
  defaultDescription: string
  limits: { titleMax: number; descriptionMax: number }
  updatedBy: string | null
  updatedAt: string | null
}

// ---------- 콘텐츠관리 > SNS 콘텐츠관리 (CT-03) ----------

export type SnsKind = 'WEEKLY' | 'CHANGES' | 'PREPAID' | 'SEASON'
/** 시즌 테마 (SEASON 만) */
export type SnsTheme = 'XMAS_SANTA' | 'XMAS_TREE'
/** 시즌 콘텐츠에 쓰는 금주의 요금 탭 */
export type SnsSeasonTab = 'VIDEO' | 'LONG' | 'PREPAID'
export type SnsStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export type SnsChannel = 'FACEBOOK' | 'INSTAGRAM' | 'YOUTUBE'

export interface SnsContent {
  id: number
  kind: SnsKind
  sourceKey: string
  title: string
  subtitle: string | null
  /** 가격 기준일 (YYYY-MM-DD) */
  basisDate: string
  moreCount: number
  caption: string
  linkPath: string
  campaign: string
  status: SnsStatus
  rejectReason: string | null
  videoUrl: string | null
  /** 시즌 테마 (시즌 콘텐츠만) */
  theme: SnsTheme | null
  createdBy: string
  updatedBy: string | null
  approvedBy: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

/** 요금제 카드 한 장 (서버가 데이터로 만든 문구) */
export interface SnsSlide {
  planId: number
  partnerName: string
  planName: string
  spec: string
  line: string
  priceMain: string
  priceNote: string | null
  badge: string | null
}

export interface SnsPlanCheck {
  planId: number
  label: string
  cardPrice: string
  currentPrice: string | null
  state: 'SAME' | 'CHANGED' | 'ENDED'
}

export interface SnsDetail {
  content: SnsContent
  slides: SnsSlide[]
  excluded: { planId: number; label: string; reason: string }[]
  hashtags: string[]
  cardUrls: string[]
  postedChannels: SnsChannel[]
  checks: SnsPlanCheck[]
  prepaidChargeText: string
}

export interface SnsPage {
  total: number
  page: number
  pending: number
  items: { content: SnsContent; slideCount: number; postedChannels: SnsChannel[] }[]
}

export interface SnsGenerateResult {
  kind: SnsKind
  id: number | null
  message: string | null
}
