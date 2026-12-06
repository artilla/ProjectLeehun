// 최근 글 종이 문: 모든 장면을 진행도 t(초) 하나로 계산한다.
// 넓은 화면 + 동작 허용이면 스크롤에, 그 밖에는 한 번 자동 재생에, 동작 줄이기면 열린 상태에 묶는다.

const T = 3.0;
const DOOR_W = 140;
const HINGE_X = 250;
const NS = 'http://www.w3.org/2000/svg';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => { const u = clamp(x); return u * u * (3 - 2 * u); };

// 닫힌 형태의 감쇠 스프링 계단 응답: t초 뒤 0→1 (ζ<1이면 한 번 넘쳤다 돌아옴)
function springStep(t: number, w: number, z: number) {
	if (t <= 0) return 0;
	const r = Math.sqrt(1 - z * z);
	return 1 - Math.exp(-z * w * t) * (Math.cos(w * r * t) + (z / r) * Math.sin(w * r * t));
}

// 충격이 들어올 때마다 흔들렸다 잦아드는 진자(도)
function sway(t: number, hits: Array<[number, number]>, w: number, z: number) {
	let a = 0;
	for (const [ti, amp] of hits) {
		const d = t - ti;
		if (d > 0) a += amp * Math.exp(-z * w * d) * Math.sin(w * Math.sqrt(1 - z * z) * d);
	}
	return a;
}

// 문 각도(도): 걸쇠에 한 번 걸렸다가 열리고, 110°를 조금 넘었다 돌아와 멈춘다
function doorAngle(t: number) {
	const rattle = t > 0 && t < 0.2 ? 4 * Math.sin(Math.PI * t / 0.2) : 0;
	return rattle + 110 * springStep(t - 0.22, 6.5, 0.62);
}

// 전등: 두어 번 깜빡인 뒤 켜진다
function lamp(t: number, start = 0.34) {
	if (t < start) return 0;
	const u = t - start;
	if (u < 0.05) return 0.75;
	if (u < 0.10) return 0.12;
	if (u < 0.15) return 0.95;
	if (u < 0.21) return 0.35;
	return 0.7 + 0.3 * smooth((u - 0.21) / 0.24);
}

// 로봇: 웅크림 → 뜀(늘어남) → 착지(찌그러짐, 감쇠비 0.45)
function hop(t: number) {
	const c0 = 0.98, c1 = 1.12, land = 1.5, H = 24;
	if (t < c0) return { y: 0, sx: 1, sy: 1 };
	if (t < c1) {
		const u = smooth((t - c0) / (c1 - c0));
		return { y: 0, sx: 1 + 0.12 * u, sy: 1 - 0.14 * u };
	}
	if (t < land) {
		const u = (t - c1) / (land - c1);
		const st = Math.max(0, 1 - u * 2.2);
		return { y: H * 4 * u * (1 - u), sx: 1 - 0.1 * st, sy: 1 + 0.14 * st };
	}
	const d = t - land, z = 0.45, w = 24;
	const amp = 0.16 * Math.exp(-z * w * d) * Math.cos(w * Math.sqrt(1 - z * z) * d);
	return { y: 0, sx: 1 + amp * 0.9, sy: 1 - amp };
}

// 손 흔들기: 착지 후 팔을 들고 세 번 흔든다
function wave(t: number) {
	if (t < 1.62) return 0;
	const up = 80 * smooth((t - 1.62) / 0.2);
	const w = t > 1.82 && t < 2.62 ? 16 * Math.sin((t - 1.82) * Math.PI * 2 * 3.75) : 0;
	return up + w;
}

// 종이 결: 한 번만 그려서 무늬로 깐다
function paintGrain(image: SVGImageElement) {
	const c = document.createElement('canvas');
	c.width = c.height = 160;
	const g = c.getContext('2d');
	if (!g) return;
	let seed = 11;
	const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	for (let i = 0; i < 2400; i++) {
		g.fillStyle = `rgba(120, 96, 66, ${0.03 + rnd() * 0.06})`;
		g.fillRect(rnd() * 160, rnd() * 160, 1, 1);
	}
	g.lineWidth = 0.6;
	for (let i = 0; i < 70; i++) {
		const x = rnd() * 160, y = rnd() * 160, a = rnd() * Math.PI, l = 3 + rnd() * 7;
		g.strokeStyle = `rgba(140, 112, 80, ${0.05 + rnd() * 0.06})`;
		g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
	}
	image.setAttribute('href', c.toDataURL('image/png'));
}

export function connectPaperDoor(root: HTMLElement) {
	const q = <E extends Element>(sel: string) => root.querySelector<E>(sel);
	const scene = q<HTMLElement>('[data-door-scene]');
	const door = q<HTMLElement>('[data-door]');
	const caption = q<HTMLElement>('[data-door-caption]');
	const bunting = q<SVGGElement>('#pd-bunting');
	const grain = q<SVGImageElement>('#pd-grain-img');
	const el = {
		shadeFront: q<HTMLElement>('[data-shade="front"]'),
		shadeBack: q<HTMLElement>('[data-shade="back"]'),
		cast: q<SVGPathElement>('#pd-door-cast'),
		dark: q<SVGElement>('#pd-niche-dark'),
		light: q<SVGElement>('#pd-niche-light'),
		bulb: q<SVGElement>('#pd-bulb'),
		spill: q<SVGElement>('#pd-spill'),
		pageSpill: q<SVGElement>('#pd-page-spill'),
		attic: q<SVGElement>('#pd-attic-light'),
		postGlow: q<SVGElement>('#pd-post-glow'),
		postLamp: q<SVGElement>('#pd-post-lamp'),
		laptop: q<SVGElement>('#pd-laptop-screen'),
		robot: q<SVGElement>('#pd-robot'),
		robotShadow: q<SVGElement>('#pd-robot-shadow'),
		arm: q<SVGElement>('#pd-robot-arm'),
		antenna: q<SVGElement>('#pd-antenna'),
		plaque: q<SVGElement>('#pd-plaque'),
		mailFlag: q<SVGElement>('#pd-mail-flag'),
		pennant: q<SVGElement>('#pd-pennant'),
	};
	if (!scene || !door || !bunting || Object.values(el).some((v) => !v)) return;
	const e = el as { [K in keyof typeof el]: NonNullable<(typeof el)[K]> };
	const stars = Array.from(root.querySelectorAll<SVGElement>('#pd-stars path'));
	const windows = Array.from(root.querySelectorAll<SVGElement>('#pd-town-windows rect'));

	if (grain) paintGrain(grain);

	// 처마 아래 깃발 줄
	const P0 = [204, 86], P1 = [320, 106], P2 = [436, 86];
	const colors = ['#2337ff', '#f2e3c6', '#547366', '#e8a62c', '#60739f'];
	const flags: Array<{ f: SVGPathElement; x: number; y: number; w: number; k: number }> = [];
	for (let i = 0; i < 11; i++) {
		const u = (i + 0.5) / 11;
		const x = (1 - u) ** 2 * P0[0] + 2 * (1 - u) * u * P1[0] + u * u * P2[0];
		const y = (1 - u) ** 2 * P0[1] + 2 * (1 - u) * u * P1[1] + u * u * P2[1];
		const f = document.createElementNS(NS, 'path');
		f.setAttribute('d', 'M-6.5 0H6.5L0 12Z');
		f.setAttribute('fill', colors[i % colors.length]);
		f.setAttribute('stroke', '#fff4e2');
		f.setAttribute('stroke-width', '.9');
		f.setAttribute('stroke-linejoin', 'round');
		bunting.append(f);
		flags.push({ f, x, y, w: 8 + (i % 4) * 0.7, k: 0.8 + ((i * 7) % 5) * 0.1 });
	}

	function renderAt(time: number) {
		const t = clamp(time, 0, T);
		const theta = doorAngle(t);
		const rad = theta * Math.PI / 180;
		const L = lamp(t);
		const open = clamp(theta / 100);

		door!.style.transform = `rotateY(${(-theta).toFixed(3)}deg)`;
		e.shadeFront.style.opacity = (0.5 * clamp(Math.sin(rad))).toFixed(3);
		e.shadeBack.style.opacity = (0.18 * (1 - clamp(-Math.cos(rad) * 1.4))).toFixed(3);

		const s = 0.42 * DOOR_W * clamp(Math.sin(rad));
		e.cast.setAttribute('d', `M${HINGE_X} 112L${HINGE_X - s} ${112 + s * 0.12}L${HINGE_X - s} ${274 + s * 0.05}L${HINGE_X} 272Z`);
		e.cast.setAttribute('opacity', (0.22 * clamp(Math.sin(rad) * 1.6)).toFixed(3));

		e.dark.setAttribute('opacity', (0.5 * (1 - L)).toFixed(3));
		e.light.setAttribute('opacity', L.toFixed(3));
		e.bulb.setAttribute('fill', L > 0.5 ? '#fff3c4' : '#d9cfb8');
		e.spill.setAttribute('opacity', (0.55 * L * open).toFixed(3));
		e.pageSpill.setAttribute('opacity', (0.6 * L * open).toFixed(3));
		e.laptop.setAttribute('opacity', (L > 0.5 ? smooth((t - 0.75) / 0.2) : 0).toFixed(3));

		// 바깥 불빛: 다락 창 → 가로등 → 마을 창 순서로 켜진다
		e.attic.setAttribute('opacity', (0.95 * lamp(t, 0.5)).toFixed(3));
		const post = lamp(t, 0.66);
		e.postGlow.setAttribute('opacity', (0.85 * post).toFixed(3));
		e.postLamp.setAttribute('fill', post > 0.5 ? '#ffe3a0' : '#8e94b4');
		windows.forEach((w, i) => {
			const on = t > 0.86 + ((i * 3) % windows.length) * 0.07;
			w.setAttribute('fill', on ? '#ffd98a' : '#3e4a76');
		});
		stars.forEach((st) => {
			const ph = Number(st.dataset.p);
			st.setAttribute('opacity', (0.6 + 0.4 * Math.sin(t * 4 + ph * 2)).toFixed(3));
		});

		// 흔들림: 걸쇠, 문이 활짝 열릴 때, 로봇 착지 때
		const hits: Array<[number, number]> = [[0.04, 5], [0.5, 8], [1.5, 6]];
		flags.forEach((fl) => {
			const a = sway(t, hits.map(([ti, amp]) => [ti, amp * fl.k] as [number, number]), fl.w, 0.16);
			fl.f.setAttribute('transform', `translate(${fl.x.toFixed(2)} ${fl.y.toFixed(2)}) rotate(${a.toFixed(2)})`);
		});
		e.pennant.setAttribute('transform', `rotate(${sway(t, hits, 7, 0.14).toFixed(2)} 320 6)`);

		// 로봇
		const h = hop(t);
		e.robot.setAttribute('transform', `translate(318 ${(262 - h.y).toFixed(2)}) scale(${(0.42 * h.sx).toFixed(4)} ${(0.42 * h.sy).toFixed(4)})`);
		const k = 1 - h.y / 60;
		e.robotShadow.setAttribute('rx', (19 * k).toFixed(2));
		e.robotShadow.setAttribute('opacity', (0.3 * k).toFixed(3));
		e.arm.setAttribute('transform', `rotate(${wave(t).toFixed(2)} -24 -42)`);
		const blink = (t > 1.52 && t < 1.6) || (t > 1.68 && t < 1.76);
		e.antenna.setAttribute('fill', blink ? '#b9c4ff' : '#2337FF');

		// 글 명판: 창턱 아래로 내려와 흔들리다 멈춘다
		const p = Math.max(0, springStep(t - 1.3, 12, 0.5));
		const swing = sway(t, [[1.42, 4]], 6.5, 0.15);
		e.plaque.setAttribute('transform', `translate(320 287) rotate(${swing.toFixed(2)}) scale(1 ${p.toFixed(4)}) translate(-320 -287)`);
		e.plaque.setAttribute('opacity', p > 0.01 ? '1' : '0');

		// 우체통 깃발
		const flagUp = springStep(t - 1.7, 14, 0.4);
		e.mailFlag.setAttribute('transform', `rotate(${(-90 + 90 * flagUp).toFixed(2)} 517 344)`);
	}

	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
	const roomy = window.matchMedia('(min-width: 820px) and (min-height: 600px)');
	let mode: 'scroll' | 'auto' | 'still' = 'still';
	let rafId = 0;
	let played = false;
	let pending = false;

	const fitPerspective = () => { scene.style.perspective = `${Math.round(scene.clientWidth * 1.7)}px`; };

	function onScroll() {
		pending = false;
		if (mode !== 'scroll') return;
		const r = root.getBoundingClientRect();
		const travel = Math.max(1, r.height - window.innerHeight);
		const p = clamp(-r.top / travel);
		renderAt(T * clamp((p - 0.05) / 0.8));
	}

	function play() {
		cancelAnimationFrame(rafId);
		let start: number | null = null;
		const tick = (now: number) => {
			if (start === null) start = now;
			const t = (now - start) / 1000;
			renderAt(t);
			if (t < T) rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);
	}

	function decide() {
		cancelAnimationFrame(rafId);
		mode = reduced.matches ? 'still' : roomy.matches ? 'scroll' : 'auto';
		root.toggleAttribute('data-door-ready', mode === 'scroll');
		if (caption) {
			caption.textContent = mode === 'scroll' ? '스크롤하면 문이 열립니다 ↓'
				: mode === 'auto' ? '그림을 누르면 문이 다시 열립니다' : '';
			caption.hidden = mode === 'still';
		}
		fitPerspective();
		if (mode === 'still') renderAt(T);
		else if (mode === 'scroll') onScroll();
		else renderAt(played ? T : 0);
	}

	window.addEventListener('scroll', () => {
		if (!pending) { pending = true; requestAnimationFrame(onScroll); }
	}, { passive: true });
	window.addEventListener('resize', () => { fitPerspective(); onScroll(); });
	reduced.addEventListener('change', decide);
	roomy.addEventListener('change', decide);

	// 좁은 화면: 그림이 충분히 보이면 한 번 재생, 누르면 다시
	new IntersectionObserver((entries, observer) => {
		if (entries.some((entry) => entry.isIntersecting) && mode === 'auto' && !played) {
			played = true;
			play();
			observer.disconnect();
		}
	}, { threshold: 0.6 }).observe(scene);
	scene.addEventListener('click', () => {
		if (mode === 'auto') { played = true; play(); }
	});

	decide();
}
