/**
 * 메인 시즌 문구 — 한국 날짜에 따라 저절로 바뀐다 (철 지난 문구가 남지 않게).
 *   새해(~ 2027-01-31) → 설날(2027-02-01 ~ 02-09, 설 당일 2/7) → 평상시
 * 쓰는 곳: components/MasterBanner(배너 5장) · components/HomeR2(통신비 점검 띠 · 두 친구 소개)
 * 다음 시즌은 SeasonKey 와 문구를 더하고 seasonOf 에 기간을 넣는다. 그림은 assets/mascot.
 */
export type SeasonKey = 'newyear' | 'seollal' | 'regular'

type Lines = [string, string]

interface SeasonCopy {
  /** 첫 배너: 작은 표시 · 제목 두 줄 · 설명 */
  chip: string
  title: Lines
  lead: string
  /** 새 요금제 배너: 0개일 때 제목 · 새 요금제가 있을 때 앞에 붙는 말 */
  changeNone: Lines
  changeSome: string
  /** 선불폰 · 인터넷 · 알뜰AI 배너 제목 (선불폰 · 인터넷의 둘째 줄은 최저가) */
  preTitle: string
  inetTitle: string
  newsTitle: Lines
  /** 통신비 점검 띠 제목 */
  checkTitle: Lines
  /** 양공이 소개 */
  yang: string
}

const REGULAR: SeasonCopy = {
  chip: '금주의 요금',
  title: ['알뜰한 통신생활은', 'im010과 함께'],
  lead: '제휴사마다 하나씩 골라 둔 금주의 요금을 공일이와 양공이가 소개해 드려요.',
  changeNone: ['새 요금제가 나오면', '여기서 알려 드려요'],
  changeSome: '이번 주',
  preTitle: '약정 없는 선불폰,',
  inetTitle: '인터넷도 같은 기준으로,',
  newsTitle: ['통신비,', '어디부터 줄일까요?'],
  checkTitle: ['통신비,', '세 가지만 점검해요'],
  yang: '공일이의 친구, 붉은 양이에요. im010 소식을 함께 소개해요.',
}

const COPY: Record<SeasonKey, SeasonCopy> = {
  newyear: {
    chip: '2027 붉은 양의 해',
    title: ['새해 새로운 통신은', 'im010과 함께'],
    lead: '공일이와 양공이가 새해 인사 드려요. 제휴사마다 하나씩 골라 둔 금주의 요금부터 만나 보세요.',
    changeNone: ['새해 첫 새 요금제,', '나오면 여기서 알려 드려요'],
    changeSome: '새해 첫',
    preTitle: '새 학기 첫 폰은 선불폰,',
    inetTitle: '새해엔 인터넷도 새롭게,',
    newsTitle: ['새해 통신비,', '어디부터 줄일까요?'],
    checkTitle: ['2027년 통신비,', '세 가지만 점검하고 시작해요'],
    yang: '공일이의 친구, 2027년 붉은 양이에요. 새해 소식을 함께 소개해요.',
  },
  seollal: {
    ...REGULAR,
    chip: '2027 설날 인사',
    title: ['새해 복 많이 받으세요,', '새 통신은 im010과 함께'],
    lead: '공일이와 양공이가 설날 인사 드려요. 온 가족 요금제를 금주의 요금에서 만나 보세요.',
    preTitle: '부모님 세컨드 폰엔 선불폰,',
    newsTitle: ['설 연휴에 읽기 좋은', '알뜰AI 통신 소식'],
    checkTitle: ['온 가족 통신비,', '세 가지만 점검해요'],
    yang: '공일이의 친구, 2027년 붉은 양이에요. 새해 소식을 함께 소개해요.',
  },
  regular: REGULAR,
}

/** 한국 날짜 YYYY-MM-DD */
const kstDay = (now: Date) => now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })

export function seasonOf(now: Date): SeasonKey {
  const day = kstDay(now)
  if (day <= '2027-01-31') return 'newyear'
  if (day <= '2027-02-09') return 'seollal'
  return 'regular'
}

export function seasonCopy(now: Date): SeasonCopy {
  const copy = COPY[seasonOf(now)]
  // "새해 첫 새 요금제"는 첫 주까지만 맞는 말이라, 1/8 부터는 평상시 문구를 쓴다
  if (kstDay(now) < '2027-01-08') return copy
  return { ...copy, changeNone: REGULAR.changeNone, changeSome: REGULAR.changeSome }
}
