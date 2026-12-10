// The panel: the airport page, the departure and arrival boards, car parks, sources, and the page of the
// aircraft picked on the map.
import { TRAFFIC } from './config.ts'
import type { Plane } from './aircraft.ts'
import { airlineOf } from './airlines.ts'
import type { MapData } from './map-data.ts'
import type { AircraftResponse, Flight, FlightsResponse, ParkingResponse } from './types.ts'

export type View = 'airport' | 'departures' | 'arrivals' | 'parking' | 'about' | 'plane'

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T

const hhmm = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const clock = (ms: number | null | undefined) => (ms ? hhmm.format(ms) : '–')
const num = (n: number) => n.toLocaleString('ko-KR')

function ago(ms: number | null | undefined, now: number) {
	if (!ms) return ''
	const s = Math.max(0, Math.round((now - ms) / 1000))
	if (s < 60) return `${s}초 전`
	const m = Math.round(s / 60)
	if (m < 60) return `${m}분 전`
	return `${Math.round(m / 60)}시간 전`
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const TERMINAL_NAMES: Record<string, string> = { T1: '제1터미널', CA: '탑승동', T2: '제2터미널', CARGO: '화물터미널' }

function statusClass(remark: string | null) {
	if (!remark) return ''
	if (/결항|회항/.test(remark)) return 'status-bad'
	if (/지연/.test(remark)) return 'status-late'
	if (/탑승|체크인|게이트/.test(remark)) return 'status-good'
	return ''
}

function dl(rows: [string, string | null | undefined][]) {
	return rows
		.filter(([, v]) => v != null && v !== '')
		.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`)
		.join('')
}

export interface HudEvents {
	selectFlight(f: Flight): void
	back(): void
	follow(on: boolean): void
	search(q: string): void
	viewChanged(v: View): void
}

export class Hud {
	view: View = 'airport'
	private hud = $('#hud')
	private boardsAt = 0

	private map: MapData
	private on: HudEvents

	constructor(map: MapData, on: HudEvents) {
		this.map = map
		this.on = on
		for (const b of document.querySelectorAll<HTMLButtonElement>('[data-open]')) b.addEventListener('click', () => this.show(b.dataset.open as View))
		for (const b of document.querySelectorAll<HTMLButtonElement>('.back')) b.addEventListener('click', () => (this.view === 'plane' ? on.back() : this.show('airport')))

		const follow = $<HTMLButtonElement>('#follow')
		follow.addEventListener('click', () => on.follow(follow.getAttribute('aria-pressed') !== 'true'))

		const toggle = $<HTMLButtonElement>('#search-toggle')
		const input = $<HTMLInputElement>('#search')
		const title = $('#airport-title')
		toggle.addEventListener('click', () => {
			const open = toggle.getAttribute('aria-expanded') !== 'true'
			toggle.setAttribute('aria-expanded', String(open))
			input.hidden = !open
			title.hidden = open
			$('#search-miss').hidden = true
			if (open) input.focus()
			else input.value = ''
		})
		input.addEventListener('keydown', (e) => {
			if (e.key === 'Enter' && input.value.trim()) on.search(input.value.trim())
			if (e.key === 'Escape') toggle.click()
		})

		for (const id of ['#dep-list', '#arr-list'])
			$(id).addEventListener('click', (e) => {
				const li = (e.target as HTMLElement).closest('li')
				const f = li && (li as any).flight
				if (f) on.selectFlight(f)
			})

		const panel = $<HTMLButtonElement>('#panel-toggle')
		panel.addEventListener('click', () => {
			const open = panel.getAttribute('aria-expanded') !== 'true'
			panel.setAttribute('aria-expanded', String(open))
			panel.setAttribute('aria-label', open ? '메뉴 접기' : '메뉴 펼치기')
			this.hud.dataset.collapsed = String(!open)
		})

		this.renderRunways()
	}

	show(view: View) {
		this.view = view
		this.hud.dataset.view = view
		for (const page of document.querySelectorAll<HTMLElement>('.page')) page.inert = page.id !== `page-${view}`
		this.boardsAt = 0
		this.on.viewChanged(view)
	}

	searchMiss(q: string, f: Flight | null) {
		const p = $('#search-miss')
		p.hidden = false
		if (f) {
			const when = f.direction === 'dep' ? `${clock(f.estimated)} 출발` : `${clock(f.estimated)} 도착`
			p.innerHTML = `<b>${esc(f.flight)}</b> ${esc(f.airport)} · ${when}${f.remark ? ` · ${esc(f.remark)}` : ''}<br>지금 지도에는 없어요.`
		} else p.innerHTML = `<b>${esc(q.toUpperCase())}</b>: 찾지 못했어요.`
	}

	private renderRunways() {
		const rows = this.map.features
			.filter((f) => f.k === 'runway' && (f.len ?? 0) > 1000)
			.sort((a, b) => (a.ref ?? '').localeCompare(b.ref ?? ''))
			.map((f) => `<div><b>${esc(f.ref ?? '')}</b><span>${num(f.len ?? 0)} m</span></div>`)
		$('#runways').innerHTML = rows.join('')
	}

	// ─── Airport page ───────────────────────────────────────────────────────────────────────────────────────

	renderStatus(aircraft: AircraftResponse | null, flights: FlightsResponse | null, parking: ParkingResponse | null, planes: Plane[], now: number) {
		const flying = planes.filter((p) => !p.ground && p.alpha > 0.5).length
		const liveGround = planes.filter((p) => p.ground && p.live && p.alpha > 0.5).length
		const parked = planes.filter((p) => p.scheduled && p.alpha > 0.5).length
		$('#counts').textContent = `하늘 ${flying}대 · 지상 ${liveGround + parked}대${parked ? ` (운항 정보로 세운 ${parked}대 포함)` : ''}`

		const line = (name: string, cls: string, text: string) => `<div><span>${name}</span><span class="${cls}">${text}</span></div>`
		const rows: string[] = []
		for (const [name, s] of Object.entries(aircraft?.feeds ?? {})) {
			// adsb.lol is asked only while adsb.fi fails (its calls a day are few).
			if (s.standby) rows.push(line(`ADS-B ${name}`, 'off', '예비 · 대기 중'))
			else rows.push(line(`ADS-B ${name}`, s.ok ? '' : 'bad', s.ok ? `${s.count ?? 0}대 · ${ago(s.at, now)}` : s.error ? '응답 없음' : '확인 중'))
		}
		if (!aircraft) rows.push(line('ADS-B', 'off', '확인 중'))
		rows.push(line('운항 정보', !flights ? 'off' : !flights.configured ? 'off' : flights.error ? 'bad' : '', !flights ? '확인 중' : !flights.configured ? '인증키 필요' : flights.error ? esc(flights.error) : ago(flights.updatedAt, now)))
		rows.push(line('주차 정보', !parking ? 'off' : !parking.configured ? 'off' : parking.error ? 'bad' : '', !parking ? '확인 중' : !parking.configured ? '인증키 필요' : parking.error ? esc(parking.error) : ago(parking.updatedAt, now)))
		$('#feeds').innerHTML = rows.join('')
	}

	// ─── Boards ─────────────────────────────────────────────────────────────────────────────────────────────

	/** Rebuilds the open board (and the counts on the airport page); cheap enough to do every few seconds. */
	renderBoards(flights: FlightsResponse | null, locate: (f: Flight) => Plane | null, now: number, force = false) {
		const upcoming = (list: Flight[]) => list.filter((f) => (f.estimated ?? 0) >= now - 30 * 60_000)
		const deps = flights ? upcoming(flights.departures) : []
		const arrs = flights ? upcoming(flights.arrivals) : []
		const nextHour = (list: Flight[]) => list.filter((f) => (f.estimated ?? 0) >= now && (f.estimated ?? 0) < now + 3600_000).length
		$('#dep-count').textContent = flights?.configured ? `1시간 내 ${nextHour(deps)}편` : ''
		$('#arr-count').textContent = flights?.configured ? `1시간 내 ${nextHour(arrs)}편` : ''

		if (!force && now - this.boardsAt < 5000) return
		if (this.view !== 'departures' && this.view !== 'arrivals') return
		this.boardsAt = now
		const dep = this.view === 'departures'
		const list = $(dep ? '#dep-list' : '#arr-list')
		const empty = $(dep ? '#dep-empty' : '#arr-empty')
		$(dep ? '#dep-updated' : '#arr-updated').textContent = flights?.updatedAt ? `${clock(flights.updatedAt)} 기준` : ''

		if (!flights || !flights.configured) {
			list.replaceChildren()
			empty.hidden = false
			empty.innerHTML = !flights ? '불러오는 중…' : '운항 정보를 보려면 서버에 공공데이터포털 인증키(<code>DATA_GO_KR_KEY</code>)를 설정하세요.'
			return
		}
		const rows = (dep ? deps : arrs).slice(0, 300)
		empty.hidden = rows.length > 0
		empty.textContent = flights.error ? `운항 정보를 받지 못했어요: ${flights.error}` : '남은 항공편이 없어요.'

		const scrollTop = list.parentElement!.parentElement!.scrollTop
		const items = rows.map((f) => {
			const li = document.createElement('li')
			;(li as any).flight = f
			const plane = locate(f)
			const changed = f.estimated && f.scheduled && Math.abs(f.estimated - f.scheduled) >= 60_000
			const past = (f.estimated ?? 0) < now && /출발|도착/.test(f.remark ?? '')
			if (plane) {
				li.classList.add('located')
				li.tabIndex = 0
				li.title = '지도에서 보기'
			}
			if (past) li.classList.add('past')
			const airline = f.airline || airlineOf(f.flight)?.name || ''
			const where = dep ? f.gate : f.carousel ? `${f.carousel}` : f.gate
			li.innerHTML = `
				<time>${clock(f.scheduled)}${changed ? `<small>${clock(f.estimated)}</small>` : ''}</time>
				<div class="where"><b>${esc(f.flight)}</b><span>${esc(f.airport)}</span>${f.cargo ? '<span class="tag">화물</span>' : ''}${plane ? '<i class="located-dot" aria-label="지도에 있음"></i>' : ''}
					<small>${esc(airline)}${f.remark ? ` · <span class="${statusClass(f.remark)}">${esc(f.remark)}</span>` : ''}${f.codeshares.length ? ` · +${f.codeshares.length} 공동운항` : ''}</small></div>
				<div class="gate">${esc(where ?? '–')}<small>${dep ? '탑승구' : f.carousel ? '수취대' : '게이트'}</small></div>`
			return li
		})
		list.replaceChildren(...items)
		list.parentElement!.parentElement!.scrollTop = scrollTop
	}

	// ─── Parking ────────────────────────────────────────────────────────────────────────────────────────────

	renderParking(res: ParkingResponse | null) {
		const t1 = res?.lots.filter((l) => /^T1/.test(l.name)) ?? []
		const t2 = res?.lots.filter((l) => /^T2/.test(l.name)) ?? []
		const pct = (ls: typeof t1) => {
			const total = ls.reduce((a, l) => a + l.total, 0)
			return total ? Math.round((ls.reduce((a, l) => a + Math.min(l.parked, l.total), 0) / total) * 100) : null
		}
		const p1 = pct(t1), p2 = pct(t2)
		$('#park-summary').textContent = p1 != null || p2 != null ? [p1 != null ? `T1 ${p1}%` : '', p2 != null ? `T2 ${p2}%` : ''].filter(Boolean).join(' · ') : ''

		const list = $('#park-list')
		const empty = $('#park-empty')
		$('#park-updated').textContent = res?.lots[0]?.updatedAt ? `${clock(res.lots[0].updatedAt)} 기준` : ''
		if (!res || !res.configured || !res.lots.length) {
			list.replaceChildren()
			empty.hidden = false
			empty.innerHTML = !res ? '불러오는 중…' : !res.configured ? '주차 현황을 보려면 서버에 공공데이터포털 인증키(<code>DATA_GO_KR_KEY</code>)를 설정하세요.' : res.error ? `주차 정보를 받지 못했어요: ${esc(res.error)}` : '주차 정보가 없어요.'
			return
		}
		empty.hidden = true
		const groups: [string, typeof t1][] = [['제1여객터미널', t1], ['제2여객터미널', t2], ['기타', res.lots.filter((l) => !/^T[12]/.test(l.name))]]
		list.innerHTML = groups
			.filter(([, ls]) => ls.length)
			.map(
				([name, ls]) =>
					`<li><h4>${name}</h4></li>` +
					ls
						.map((l) => {
							const r = l.total ? l.parked / l.total : 0
							const p = Math.round(r * 100)
							const free = Math.max(0, l.total - l.parked)
							return `<li class="lot"><div class="lot-top"><span>${esc(l.name.replace(/^T[12]\s*/, '').replace(/주차장(?=지[하상])/, '주차장 '))}</span><b>${p}%</b></div><div class="bar"><i class="${r >= 0.95 ? 'full' : r >= 0.8 ? 'busy' : ''}" style="width:${Math.min(100, p)}%"></i></div><small>${num(free)}면 남음 · ${num(l.parked)} / ${num(l.total)}</small></li>`
						})
						.join(''),
			)
			.join('')
	}

	// ─── An aircraft ────────────────────────────────────────────────────────────────────────────────────────

	setFollow(on: boolean) {
		$('#follow').setAttribute('aria-pressed', String(on))
	}

	renderPlane(p: Plane, now: number) {
		const f = p.flight
		const a = p.live
		$('#plane-title').textContent = p.label

		const route = $('#plane-route')
		if (f) {
			const icn = ['ICN', '인천']
			const other = [f.airportCode, f.airport]
			const [from, to] = f.direction === 'dep' ? [icn, other] : [other, icn]
			route.hidden = false
			route.innerHTML = `<div>${esc(from[0])}<div class="airport-name">${esc(from[1])}</div></div><span>→</span><div>${esc(to[0])}<div class="airport-name">${esc(to[1])}</div></div>`
		} else route.hidden = true

		const fl = $('#plane-flight')
		fl.hidden = !f
		if (f) {
			$('#plane-flight-title').textContent = f.direction === 'dep' ? '출발편' : '도착편'
			const changed = f.estimated && f.scheduled && Math.abs(f.estimated - f.scheduled) >= 60_000
			fl.querySelector('dl')!.innerHTML = dl([
				['항공사', esc(f.airline || airlineOf(f.flight)?.name || '')],
				['편명', esc([f.flight, ...f.codeshares].join(', '))],
				[f.direction === 'dep' ? '출발 예정' : '도착 예정', clock(f.scheduled)],
				['변경', changed ? `<span class="status-late">${clock(f.estimated)}</span>` : null],
				['상태', f.remark ? `<span class="${statusClass(f.remark)}">${esc(f.remark)}</span>` : null],
				['터미널', f.terminal ? TERMINAL_NAMES[f.terminal] : null],
				[f.direction === 'dep' ? '탑승구' : '게이트', f.gate ? esc(f.gate) : null],
				['주기장', f.stand ? esc(f.stand) : null],
				// A range of counters ("L13-L36"), or whole islands ("A B C D").
				['체크인', f.checkin ? esc(f.checkin.trim().split(/\s+/).join(', ')) : null],
				['수하물 수취대', f.carousel ? esc(f.carousel) : null],
				['출구', f.exit ? esc(f.exit) : null],
			])
		}

		const nx = $('#plane-next')
		nx.hidden = !p.next
		if (p.next) {
			const n = p.next
			nx.querySelector('dl')!.innerHTML = dl([
				['편명', esc(n.flight)],
				['목적지', `${esc(n.airport)} (${esc(n.airportCode)})`],
				['출발', clock(n.estimated)],
				['상태', n.remark ? `<span class="${statusClass(n.remark)}">${esc(n.remark)}</span>` : null],
				['탑승구', n.gate ? esc(n.gate) : null],
			])
		}

		const year = a?.year
		const thisYear = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(now))
		$('#plane-aircraft dl').innerHTML = dl([
			['기종', esc(a?.desc ? titleCase(a.desc) : p.model.name)],
			['등록번호', esc(a?.reg ?? f?.reg ?? '') || null],
			['기령', year ? `${thisYear - year}년 (${year}년 제작)` : null],
			['운용사', a?.operator ? esc(titleCase(a.operator)) : null],
			['콜사인', a?.callsign && a.callsign !== p.label ? esc(a.callsign) : null],
			['모드 S', a ? a.hex.toUpperCase() : null],
		])

		$('#plane-status-text').innerHTML = statusText(p, now)
		// What is drawn runs TRAFFIC.delaySec behind; this says how lately the feeds heard it.
		$('#plane-fresh').textContent = a ? `ADS-B · ${ago(p.heard, now)} 수신 · ${TRAFFIC.delaySec}초 늦게 표시` : '운항 정보 기준 위치'
		$('#plane-source').textContent = a ? a.source : ''
	}
}

function titleCase(s: string) {
	return s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase())
}

function statusText(p: Plane, now: number): string {
	const a = p.live
	const f = p.flight
	const lost = a && p.stale ? `<small>신호가 ${ago(p.heard, now)} 끊겼어요. 마지막으로 받은 위치에 두었어요.</small>` : ''
	if (a && lost) {
		if (a.ground) return `${p.stand ? `${esc(p.stand)}번 주기장 근처` : '지상'}에 있었어요.${lost}`
		return `${num(Math.round(p.alt / 25) * 25)} ft에서 신호가 끊겼어요.${lost}`
	}
	if (!a) {
		const at = p.stand ? `${esc(p.stand)}번 주기장에 서 있어요.` : '주기장에 서 있어요.'
		const when = f ? (f.direction === 'dep' ? ` ${clock(f.estimated)} 출발 예정이에요.` : ` ${clock(f.estimated)}에 도착했어요.`) : ''
		return `${at}${when}<small>운항 정보의 주기장 번호로 세운 위치예요. ADS-B 신호는 잡히지 않고 있어요.</small>`
	}
	if (a.ground) {
		const gs = Math.round(a.gs ?? 0)
		if (gs >= 3) return `지상 이동 중 · ${gs} kt`
		if (p.stand) return `${esc(p.stand)}번 주기장에 서 있어요.`
		return '지상에 멈춰 있어요.'
	}
	const rate = a.rate ?? 0
	const trend = rate > 400 ? '상승 중' : rate < -400 ? '하강 중' : '수평 비행'
	const dist = Math.hypot(p.x, p.y) / 1000
	const where = dist < 6 ? '공항 위' : `인천공항에서 ${dist.toFixed(dist < 20 ? 1 : 0)} km`
	const alt = Math.round(p.alt / 25) * 25
	const ctx = f?.direction === 'arr' && rate < 0 ? ' · 인천 도착 접근 중' : f?.direction === 'dep' ? ' · 인천에서 출발' : ''
	return `${num(alt)} ft · ${Math.round(a.gs ?? 0)} kt · ${trend}<small>${where}${ctx}</small>`
}
