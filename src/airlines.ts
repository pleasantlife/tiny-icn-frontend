// Airlines seen at Incheon: their IATA and ICAO codes (the flight board speaks IATA, ADS-B callsigns ICAO), Korean
// names, and the colours their aircraft wear, simplified to what reads from above: the fuselage top, the tail fin
// and a mark on the fin.

export interface Livery {
	/** The fuselage's top. */
	body: string
	/** Its sides and belly. */
	belly?: string
	tail: string
	/** A mark on the fin: a logo's dominant colour. */
	mark?: string
	engine?: string
	/** Artwork painted over these colours, by name (livery-art.ts): a belly line, a wordmark, emblems. */
	art?: string
}

export interface Airline {
	iata: string
	icao: string
	name: string
	livery: Livery
}

const W = '#f3f3f0'
const a = (iata: string, icao: string, name: string, tail: string, mark?: string, body = W, belly?: string, engine?: string): Airline => ({ iata, icao, name, livery: { body, tail, mark, belly, engine } })

export const AIRLINES: Airline[] = [
	// Korea
	// The 2025 livery: light blue down to a white belly that sweeps up at the tail, KOREAN along the front, the
	// emblem on the fin and on each engine (livery-art.ts).
	{ iata: 'KE', icao: 'KAL', name: '대한항공', livery: { body: '#8fc8ec', belly: '#eef1f3', tail: '#8fc8ec', engine: '#eff1f3', art: 'korean' } },
	a('OZ', 'AAR', '아시아나항공', '#8c8f94', '#c8323a', '#f1f0ec', '#d9d6cf'),
	// White over a red-orange belly band, JEJUair across the front, the fin orange with dots (livery-art.ts).
	{ iata: '7C', icao: 'JJA', name: '제주항공', livery: { body: '#f4f4f1', belly: '#ea4b1b', tail: '#fb6a1a', art: 'jejuair' } },
	// White over a lime belly that sweeps up behind the wing over the tail, jinair.com along the front, the
	// butterfly on the fin and each engine (livery-art.ts).
	{ iata: 'LJ', icao: 'JNA', name: '진에어', livery: { body: '#f1f2ef', belly: '#c4d600', tail: '#c4d600', engine: '#c4d600', art: 'jinair' } },
	a('TW', 'TWB', '티웨이항공', '#e31b23', '#ffffff'),
	a('BX', 'ABL', '에어부산', '#1059a8', '#5fc1ec'),
	a('RS', 'ASV', '에어서울', '#18b5a7', '#ffffff'),
	a('ZE', 'ESR', '이스타항공', '#d9262c', '#ffffff'),
	a('YP', 'APZ', '에어프레미아', '#1c2f5c', '#7fb3e0'),
	a('RF', 'EOK', '에어로케이', '#00a4e4', '#ffffff'),
	a('4V', 'FGW', '플라이강원', '#0094d8', '#ffffff'),
	a('KJ', 'AIH', '에어인천', '#0b4fa3', '#ffffff'),
	a('WE', 'PTA', '파라타항공', '#4b2a86', '#ffffff'),
	// China, Hong Kong, Macau, Taiwan
	a('CA', 'CCA', '중국국제항공', '#e60012', '#ffffff'),
	a('MU', 'CES', '중국동방항공', '#f4f4f2', '#c8102e', W, '#2b4c9b'),
	a('CZ', 'CSN', '중국남방항공', '#0c62a6', '#e60012'),
	a('SC', 'CDG', '산둥항공', '#1f5aa8', '#e7262b'),
	a('9C', 'CQH', '춘추항공', '#47b648', '#ffffff'),
	a('HO', 'DKH', '준야오항공', '#7d2248', '#f0c419'),
	a('ZH', 'CSZ', '선전항공', '#c8102e', '#f6c700'),
	a('3U', 'CSC', '쓰촨항공', '#c8102e', '#f6c700'),
	a('MF', 'CXA', '샤먼항공', '#ffffff', '#2a6ebb'),
	a('HU', 'CHH', '하이난항공', '#c8102e', '#f6c700'),
	// White all over, CATHAY PACIFIC in jade up front, the brushwing on the nose and in white over the jade fin
	// (livery-art.ts).
	{ iata: 'CX', icao: 'CPA', name: '캐세이퍼시픽', livery: { body: '#f4f6f4', tail: '#006a70', art: 'cathay' } },
	a('UO', 'HKE', '홍콩익스프레스', '#6b2d8b', '#ffffff'),
	a('HX', 'CRK', '홍콩항공', '#b6252a', '#f0c419'),
	a('NX', 'AMU', '에어마카오', '#c8102e', '#1b4e9b'),
	a('CI', 'CAL', '중화항공', '#1c3f94', '#f3a0c0'),
	a('BR', 'EVA', '에바항공', '#00703c', '#f7941d', '#e8ece8'),
	a('JX', 'SJX', '스타럭스항공', '#3b3a36', '#c7a96b', '#f1eee8'),
	a('IT', 'TTW', '타이거에어타이완', '#f7a800', '#1a1a1a'),
	a('LD', 'AHK', '에어홍콩', '#00857c', '#ffffff'),
	// Japan
	a('JL', 'JAL', '일본항공', '#ffffff', '#cc0000'),
	a('NH', 'ANA', '전일본공수', '#0a3c8c', '#00a0e9'),
	a('MM', 'APJ', '피치항공', '#d7006a', '#ffffff'),
	a('GK', 'JJP', '젯스타재팬', '#f26722', '#1a1a1a'),
	a('ZG', 'TZP', '집에어', '#1d1d1b', '#b8d200'),
	a('7G', 'SFJ', '스타플라이어', '#1a1a1a', '#ffffff', '#2a2a2a', '#1a1a1a'),
	a('BC', 'SKY', '스카이마크', '#1b4f9c', '#f0c419'),
	// Southeast and South Asia
	a('SQ', 'SIA', '싱가포르항공', '#1d2a6b', '#f0ab00'),
	a('TR', 'TGW', '스쿠트', '#ffd200', '#1a1a1a'),
	a('TG', 'THA', '타이항공', '#5c2d91', '#d4a017'),
	a('VZ', 'TVJ', '타이비엣젯', '#e31837', '#f6c700'),
	a('XJ', 'TAX', '타이에어아시아엑스', '#e31837', '#ffffff'),
	a('VN', 'HVN', '베트남항공', '#0d3b66', '#d4a017'),
	a('VJ', 'VJC', '비엣젯항공', '#e02826', '#f6c700'),
	a('QH', 'BAV', '뱀부항공', '#1e7b4b', '#ffffff'),
	a('PR', 'PAL', '필리핀항공', '#003da5', '#c8102e'),
	a('5J', 'CEB', '세부퍼시픽', '#fcd100', '#1f7bc1'),
	a('Z2', 'APG', '필리핀에어아시아', '#e31837', '#ffffff'),
	a('MH', 'MAS', '말레이시아항공', '#0a3a7a', '#d71920'),
	a('D7', 'XAX', '에어아시아엑스', '#e31837', '#ffffff'),
	a('GA', 'GIA', '가루다인도네시아', '#0d6e83', '#7ac143'),
	a('AI', 'AIC', '에어인디아', '#c8102e', '#f0a500'),
	a('OD', 'MXD', '바틱에어말레이시아', '#c8102e', '#ffffff'),
	// Central Asia and Mongolia
	a('OM', 'MGL', '미아트몽골항공', '#00529b', '#e31837'),
	a('HY', 'UZB', '우즈베키스탄항공', '#1b75bc', '#ffffff'),
	a('KC', 'KZR', '에어아스타나', '#8c7b5b', '#ffffff'),
	// Middle East, Europe, Africa
	a('EK', 'UAE', '에미레이트항공', '#d71921', '#00732f'),
	a('QR', 'QTR', '카타르항공', '#5c0632', '#ffffff', '#e6e6e6'),
	a('EY', 'ETD', '에티하드항공', '#bd8b13', '#ffffff', '#ece6d8'),
	a('TK', 'THY', '터키항공', '#c70a0c', '#ffffff'),
	a('AF', 'AFR', '에어프랑스', '#ffffff', '#002157'),
	a('KL', 'KLM', 'KLM네덜란드항공', '#00a1de', '#ffffff', '#00a1de', '#f3f3f0'),
	a('LH', 'DLH', '루프트한자', '#05164d', '#f9b000'),
	a('BA', 'BAW', '영국항공', '#ffffff', '#075aaa'),
	a('AY', 'FIN', '핀에어', '#ffffff', '#0b1560'),
	a('LO', 'LOT', 'LOT폴란드항공', '#ffffff', '#11397e'),
	a('ET', 'ETH', '에티오피아항공', '#078930', '#fcdd09'),
	// The Americas and Oceania
	a('UA', 'UAL', '유나이티드항공', '#002244', '#1a63c6', '#f2f2f2', '#9aa3ab'),
	a('DL', 'DAL', '델타항공', '#003366', '#c01933'),
	a('AA', 'AAL', '아메리칸항공', '#c9ccd0', '#e4002b', '#c9ccd0'),
	a('AC', 'ACA', '에어캐나다', '#1a1a1a', '#d22630'),
	a('HA', 'HAL', '하와이안항공', '#4c2a85', '#d6297c'),
	a('QF', 'QAN', '콴타스항공', '#e0001b', '#ffffff'),
	a('NZ', 'ANZ', '에어뉴질랜드', '#1a1a1a', '#ffffff'),
	// Cargo
	a('FX', 'FDX', '페덱스', '#4d148c', '#ff6600'),
	a('5X', 'UPS', 'UPS항공', '#351c15', '#ffb500', '#351c15'),
	a('5Y', 'GTI', '아틀라스항공', '#0a2d6e', '#ffffff'),
	a('CV', 'CLX', '카고룩스', '#1b3e8f', '#c8102e'),
	a('PO', 'PAC', '폴라에어카고', '#0c2340', '#ffffff'),
	a('K4', 'CKS', '칼리타항공', '#7a1f2b', '#ffffff'),
	a('CK', 'CKK', '중국화물항공', '#2b4c9b', '#c8102e'),
	a('O3', 'CSS', 'SF항공', '#1a1a1a', '#e60012'),
	a('YG', 'HYT', 'YTO카고항공', '#5b2c86', '#ffffff'),
	a('QY', 'BCS', 'DHL', '#ffcc00', '#d40511', '#ffcc00'),
	a('KZ', 'NCA', '일본화물항공', '#ffffff', '#1b3e8f'),
]

const byIata = new Map(AIRLINES.map((x) => [x.iata, x]))
const byIcao = new Map(AIRLINES.map((x) => [x.icao, x]))

export const airlineByIata = (code: string) => byIata.get(code.toUpperCase())
export const airlineByIcao = (code: string) => byIcao.get(code.toUpperCase())

export const PLAIN: Livery = { body: '#f3f3f0', tail: '#c9ced3' }

/** The airline flying a callsign such as KAL017, or of a flight number such as KE017. */
export function airlineOf(callsignOrFlight: string | null | undefined): Airline | undefined {
	if (!callsignOrFlight) return undefined
	const c = callsignOrFlight.toUpperCase()
	return (/^[A-Z]{3}\d/.test(c) && airlineByIcao(c.slice(0, 3))) || airlineByIata(c.slice(0, 2))
}

/**
 * One key for a flight whichever way it is written: the ICAO prefix and the number without leading zeros, so
 * KE017, KE17 and KAL17 all become KAL17.
 */
export function flightKey(code: string | null | undefined): string | null {
	if (!code) return null
	const c = code.toUpperCase().replace(/\s+/g, '')
	let m = /^([A-Z]{3})0*(\d{1,4}[A-Z]?)$/.exec(c)
	if (m) return m[1] + m[2]
	m = /^([A-Z0-9]{2})0*(\d{1,4}[A-Z]?)$/.exec(c)
	if (m) {
		const al = airlineByIata(m[1])
		return (al ? al.icao : m[1]) + m[2]
	}
	return null
}

export const regKey = (reg: string | null | undefined) => (reg ? reg.toUpperCase().replace(/[^A-Z0-9]/g, '') : null)
