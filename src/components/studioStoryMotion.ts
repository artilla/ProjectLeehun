const clamp = (value: number) => Math.max(0, Math.min(value, 1));

export function connectStudioStory(story: HTMLElement) {
	const hero = story.querySelector<SVGSVGElement>('#studio-hero');
	const outlet = hero?.querySelector<SVGCircleElement>('#studio-cable-outlet');
	const guide = story.querySelector<SVGSVGElement>('[data-story-cable]');
	const track = guide?.querySelector<SVGPathElement>('.cable-track');
	const ink = guide?.querySelector<SVGPathElement>('.cable-ink');
	const stops = Array.from(story.querySelectorAll<HTMLElement>('[data-cable-stop]'));
	const ribbon = story.querySelector<HTMLElement>('[data-cable-end]');
	const rule = story.querySelector<HTMLElement>('[data-rule]');
	const trial = story.querySelector<HTMLElement>('[data-trial]');
	const stage = trial?.querySelector<HTMLElement>('[data-trial-stage]');
	const board = stage?.querySelector<HTMLElement>('[data-board="sequence"]');
	const tabletop = Array.from(board?.querySelectorAll<SVGPathElement>('.board-plane') ?? []);
	const approach = board?.querySelector<SVGPathElement>('.approach');
	const turn = board?.querySelector<SVGPathElement>('.turn');
	const walker = board?.querySelector<SVGGElement>('.walker');
	const sign = board?.querySelector<SVGGElement>('.way-sign');
	const pause = board?.querySelector<SVGGElement>('.hesitation');

	if (!hero || !outlet || !guide || !track || !ink || !stops.length || !ribbon || !rule ||
		!trial || !stage || !board || !approach || !turn || !walker || !sign || !pause) return;

	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
	const desktop = window.matchMedia('(min-width: 820px) and (min-height: 600px)');
	const sampleCount = 144;
	let length = 0;
	let samples: number[] = [];
	let stopPositions: number[] = [];
	let storyTop = 0;
	let ruleStart = 0;
	let scrollLimit = 0;
	let trialStart = 0;
	let trialTravel = 1;
	let approachLength = 0;
	let turnLength = 0;
	let needsLayout = true;
	let frame = 0;

	const layout = () => {
		const box = story.getBoundingClientRect();
		const outletMatrix = outlet.getScreenCTM();
		if (!outletMatrix || !box.width || !box.height) return;

		story.toggleAttribute('data-story-ready', desktop.matches && !reduced.matches);
		const bounds = story.getBoundingClientRect();
		const x = (value: number) => value - bounds.left;
		const y = (value: number) => value - bounds.top;
		const origin = new DOMPoint(outlet.cx.baseVal.value, outlet.cy.baseVal.value).matrixTransform(outletMatrix);
		const start = { x: x(origin.x), y: y(origin.y) };
		const points = stops.map(stop => {
			const rect = stop.getBoundingClientRect();
			return { x: x(rect.left + rect.width / 2), y: y(rect.top + rect.height / 2) };
		});
		const rail = points[0].x;
		const bend = Math.min(14, bounds.width * .024);
		const bookBottom = y(hero.getBoundingClientRect().bottom);
		const leadY = Math.min(bookBottom + 30, (bookBottom + points[0].y) / 2);
		let path = `M${start.x} ${start.y}
			C${start.x + 20} ${start.y + 4} ${start.x + 12} ${bookBottom - 4} ${start.x + 34} ${leadY}
			C${start.x + 57} ${leadY + 36} ${rail} ${leadY + 24} ${rail} ${points[0].y}`;

		for (let index = 1; index < points.length; index++) {
			const previous = points[index - 1];
			const next = points[index];
			const gap = next.y - previous.y;
			const sway = index % 2 ? -bend : bend / 2;
			path += ` C${rail + sway} ${previous.y + gap * .33} ${rail + sway} ${next.y - gap * .33} ${next.x} ${next.y}`;
		}

		const ribbonBox = ribbon.getBoundingClientRect();
		const end = { x: x(ribbonBox.left + ribbonBox.width / 2), y: y(ribbonBox.bottom - 3) };
		path += ` C${rail} ${end.y + 4} ${end.x + 27} ${end.y + 9} ${end.x} ${end.y}`;

		guide.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
		track.setAttribute('d', path);
		ink.setAttribute('d', path);
		length = track.getTotalLength();
		samples = Array.from({ length: sampleCount + 1 }, (_, index) =>
			track.getPointAtLength(index / sampleCount * length).y);
		stopPositions = points.map(point => point.y);
		ink.setAttribute('stroke-dasharray', `${length} ${length}`);
		story.setAttribute('data-guide-ready', '');
		storyTop = bounds.top + window.scrollY;
		scrollLimit = document.documentElement.scrollHeight - window.innerHeight;
		ruleStart = y(rule.getBoundingClientRect().top);

		if (story.hasAttribute('data-story-ready')) {
			const padding = getComputedStyle(trial);
			const top = parseFloat(padding.paddingTop);
			const bottom = parseFloat(padding.paddingBottom);
			trialStart = trial.getBoundingClientRect().top + top - parseFloat(getComputedStyle(stage).top) + window.scrollY;
			trialTravel = Math.max(1, trial.clientHeight - top - bottom - stage.offsetHeight);
			approachLength = approach.getTotalLength();
			turnLength = turn.getTotalLength();
		}
	};

	const update = () => {
		if (!length) return;
		const scroll = window.scrollY;
		if (scroll > storyTop + 70 && !story.hasAttribute('data-guide-scrolled')) {
			story.setAttribute('data-guide-scrolled', '');
		}
		const target = reduced.matches || scroll >= scrollLimit - 2
			? Infinity : scroll - storyTop + window.innerHeight * .78;
		const index = samples.findIndex(position => position >= target);
		let revealed = length;

		if (index === 0) revealed = 0;
		if (index > 0) {
			const span = samples[index] - samples[index - 1];
			const fraction = span > 0 ? clamp((target - samples[index - 1]) / span) : 0;
			revealed = (index - 1 + fraction) / sampleCount * length;
		}

		ink.setAttribute('stroke-dashoffset', String(length - revealed));
		stops.forEach((stop, index) => stop.toggleAttribute('data-reached', target >= stopPositions[index]));
		rule.style.setProperty('--rule-ink', String(1 - clamp((target - ruleStart) / 170)));

		if (!story.hasAttribute('data-story-ready')) return;

		const progress = clamp((scroll - trialStart) / trialTravel);
		const moveSign = clamp((progress - .47) / .17);
		const replay = progress >= .59;
		const walkToFork = replay ? clamp((progress - .64) / .09) : clamp(progress / .31);
		const takeTurn = clamp((progress - .73) / .16);
		const position = takeTurn > 0
			? turn.getPointAtLength(turnLength * takeTurn)
			: approach.getPointAtLength(approachLength * walkToFork);

		approach.style.strokeDashoffset = String(1 - walkToFork);
		turn.style.strokeDashoffset = String(1 - takeTurn);
		sign.setAttribute('transform', `translate(${410 - 98 * moveSign} ${103 + 67 * moveSign})`);
		walker.setAttribute('transform', `translate(${position.x} ${position.y})`);
		walker.style.opacity = String(replay ? clamp((progress - .59) / .05) : 1 - clamp((progress - .52) / .07));
		pause.style.opacity = String(clamp((progress - .28) / .06) * (1 - moveSign));

		const overhead = clamp((progress - .88) / .12);
		const inset = (1 - overhead) * 18;
		const surface = `M${12 + inset} 37 ${548 - inset} 37 548 294 12 ${294 + inset / 3} 12 ${294 - inset / 4}Z`;
		tabletop.forEach(plane => plane.setAttribute('d', surface));
		board.style.setProperty('--board-depth', String(1 - overhead));
	};

	function render() {
		frame = 0;
		if (needsLayout) {
			needsLayout = false;
			layout();
		}
		update();
	}

	function queueRender() {
		if (!frame) frame = window.requestAnimationFrame(render);
	}

	function queueLayout() {
		needsLayout = true;
		queueRender();
	}

	window.addEventListener('scroll', queueRender, { passive: true });
	window.addEventListener('resize', queueLayout);
	reduced.addEventListener('change', queueLayout);
	desktop.addEventListener('change', queueLayout);
	new ResizeObserver(queueLayout).observe(story);
	render();
}
