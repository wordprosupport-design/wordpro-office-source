/* -*- js-indent-level: 8 -*- */
/*
 * Copyright the Collabora Office contributors.
 *
 * SPDX-License-Identifier: MPL-2.0
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/*
 * Notebookbar.ImpressAnimationTab.ts
 * Menampilkan effect_list sebagai kartu efek interaktif + pratinjau animasi
 * khusus pada area tulisan/objek yang sedang dipilih di editor.
 */

interface EffectListItem {
	index: number;
	text: string;
	selected: boolean;
}

type EffectCategoryKey = 'entrance' | 'emphasis' | 'exit' | 'motion';

class AnimationEffectCardController {
	private static readonly STYLE_ID = 'lo-animation-effect-cards-style';
	private static readonly GRID_CLASS = 'lo-effect-cards-wrapper';
	private static readonly HIDDEN_LIST_CLASS = 'lo-effect-list-hidden';
	private static readonly OVERLAY_CLASS = 'lo-effect-preview-layer';
	private static readonly TOAST_CLASS = 'lo-effect-preview-toast';

	private observer: MutationObserver | null = null;
	private rafPending = false;
	private lastSignature = '';
	private activeCleanup: (() => void) | null = null;
	private toastTimer: ReturnType<typeof setTimeout> | null = null;
	private isDispatching = false;
	private autoAddTimer: ReturnType<typeof setTimeout> | null = null;

	public start(): void {
		this.injectStyles();
		this.scheduleSync();

		if (this.observer) return;
		this.observer = new MutationObserver((mutations) => {
			if (this.isDispatching) return;
			for (let i = 0; i < mutations.length; i++) {
				const rawTarget = mutations[i].target;
				const target =
					rawTarget.nodeType === 1
						? (rawTarget as HTMLElement)
						: rawTarget.parentElement;
				if (!target || !target.closest) continue;
				if (
					target.closest('.' + AnimationEffectCardController.GRID_CLASS) ||
					target.closest('.' + AnimationEffectCardController.OVERLAY_CLASS) ||
					target.closest('.' + AnimationEffectCardController.TOAST_CLASS)
				) {
					continue;
				}
				this.scheduleSync();
				break;
			}
		});

		this.observer.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['selected', 'aria-selected', 'disabled', 'class'],
		});
	}

	private scheduleSync(): void {
		if (this.rafPending) return;
		this.rafPending = true;
		requestAnimationFrame(() => {
			this.rafPending = false;
			this.syncEffectCards();
		});
	}

	private injectStyles(): void {
		if (document.getElementById(AnimationEffectCardController.STYLE_ID)) return;
		const style = document.createElement('style');
		style.id = AnimationEffectCardController.STYLE_ID;
		style.textContent = `
			.${AnimationEffectCardController.HIDDEN_LIST_CLASS} {
				display: none !important;
			}
			.${AnimationEffectCardController.GRID_CLASS} {
				width: 100%;
				box-sizing: border-box;
				padding: 4px 2px 6px;
			}
			.lo-effect-cards-grid {
				display: grid;
				grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
				gap: 6px;
				max-height: 185px;
				overflow-y: auto;
				-webkit-overflow-scrolling: touch;
				padding: 2px;
			}
			.lo-effect-card {
				--lo-effect-accent: #16a34a;
				--lo-effect-bg: #f0fdf4;
				appearance: none;
				display: flex;
				flex-direction: column;
				align-items: center;
				justify-content: center;
				gap: 4px;
				min-height: 62px;
				padding: 7px 5px;
				border-radius: 9px;
				border: 1px solid rgba(15, 23, 42, 0.14);
				background: #ffffff;
				color: #1e293b;
				cursor: pointer;
				text-align: center;
				transition: transform 0.12s ease, border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
				user-select: none;
				-webkit-tap-highlight-color: transparent;
			}
			.lo-effect-card:hover {
				border-color: var(--lo-effect-accent);
				background: var(--lo-effect-bg);
			}
			.lo-effect-card:active {
				transform: scale(0.95);
			}
			.lo-effect-card.is-selected {
				border: 2px solid var(--lo-effect-accent);
				background: var(--lo-effect-bg);
				box-shadow: 0 2px 6px rgba(15, 23, 42, 0.12);
			}
			.lo-effect-card[data-cat="entrance"] {
				--lo-effect-accent: #16a34a;
				--lo-effect-bg: #f0fdf4;
			}
			.lo-effect-card[data-cat="emphasis"] {
				--lo-effect-accent: #d97706;
				--lo-effect-bg: #fffbeb;
			}
			.lo-effect-card[data-cat="exit"] {
				--lo-effect-accent: #dc2626;
				--lo-effect-bg: #fef2f2;
			}
			.lo-effect-card[data-cat="motion"] {
				--lo-effect-accent: #2563eb;
				--lo-effect-bg: #eff6ff;
			}
			.lo-effect-card-icon {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 26px;
				height: 26px;
				border-radius: 7px;
				background: var(--lo-effect-bg);
				color: var(--lo-effect-accent);
				border: 1px solid rgba(15, 23, 42, 0.08);
				font-size: 14px;
				font-weight: 700;
				line-height: 1;
			}
			.lo-effect-card.is-selected .lo-effect-card-icon {
				background: var(--lo-effect-accent);
				color: #ffffff;
				border-color: transparent;
			}
			.lo-effect-card-label {
				font-size: 11px;
				font-weight: 500;
				line-height: 1.2;
				max-width: 100%;
				display: -webkit-box;
				-webkit-line-clamp: 2;
				-webkit-box-orient: vertical;
				overflow: hidden;
				word-break: break-word;
			}
			.lo-effect-cards-empty {
				font-size: 11px;
				color: #64748b;
				background: rgba(15, 23, 42, 0.04);
				border: 1px dashed rgba(15, 23, 42, 0.18);
				border-radius: 8px;
				padding: 10px 8px;
				text-align: center;
				line-height: 1.35;
			}
			.${AnimationEffectCardController.OVERLAY_CLASS} {
				position: fixed;
				pointer-events: none;
				z-index: 9500;
				transform-origin: center center;
				will-change: transform, opacity, clip-path;
			}
			.${AnimationEffectCardController.TOAST_CLASS} {
				position: fixed;
				left: 50%;
				bottom: 18px;
				transform: translateX(-50%);
				z-index: 9600;
				pointer-events: none;
				background: rgba(15, 23, 42, 0.88);
				color: #f8fafc;
				font-size: 12px;
				padding: 7px 14px;
				border-radius: 999px;
				box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
				white-space: nowrap;
			}
		`;
		document.head.appendChild(style);
	}

	private getEffectListRoot(): HTMLElement | null {
		return document.getElementById('effect_list');
	}

	private getCategoryText(): string {
		const catRoot = document.getElementById('categorylb');
		if (!catRoot) return '';
		const select =
			catRoot.tagName === 'SELECT'
				? (catRoot as HTMLSelectElement)
				: (catRoot.querySelector('select') as HTMLSelectElement | null);
		if (select && select.selectedIndex >= 0 && select.options[select.selectedIndex]) {
			return select.options[select.selectedIndex].text || '';
		}
		const active = catRoot.querySelector(
			'[aria-selected="true"], .selected, .ui-listbox-entry.selected',
		);
		return active ? (active.textContent || '').trim() : '';
	}

	private detectCategoryKey(categoryText: string): EffectCategoryKey {
		const low = categoryText.toLowerCase();
		if (low.indexOf('emphasis') !== -1 || low.indexOf('penekanan') !== -1) {
			return 'emphasis';
		}
		if (low.indexOf('exit') !== -1 || low.indexOf('keluar') !== -1) {
			return 'exit';
		}
		if (
			low.indexOf('motion') !== -1 ||
			low.indexOf('path') !== -1 ||
			low.indexOf('jalur') !== -1
		) {
			return 'motion';
		}
		return 'entrance';
	}

	private getIconForEffect(name: string, cat: EffectCategoryKey): string {
		const low = name.toLowerCase();
		if (low.indexOf('appear') !== -1 || low.indexOf('muncul') !== -1) return '✦';
		if (low.indexOf('disappear') !== -1 || low.indexOf('hilang') !== -1) return '✕';
		if (low.indexOf('fade') !== -1 || low.indexOf('pudar') !== -1) return '◫';
		if (low.indexOf('fly') !== -1 || low.indexOf('terbang') !== -1) {
			return cat === 'exit' ? '↓' : '↑';
		}
		if (low.indexOf('float') !== -1 || low.indexOf('melayang') !== -1) return '⇑';
		if (low.indexOf('wipe') !== -1 || low.indexOf('usap') !== -1) return '▸';
		if (low.indexOf('split') !== -1 || low.indexOf('pisah') !== -1 || low.indexOf('belah') !== -1) {
			return '↔';
		}
		if (low.indexOf('zoom') !== -1 || low.indexOf('perbesar') !== -1) return '⊕';
		if (low.indexOf('spin') !== -1 || low.indexOf('putar') !== -1 || low.indexOf('swivel') !== -1) {
			return '⟳';
		}
		if (low.indexOf('bounce') !== -1 || low.indexOf('pantul') !== -1) return '⤴';
		if (low.indexOf('pulse') !== -1 || low.indexOf('denyut') !== -1) return '◉';
		if (low.indexOf('teeter') !== -1 || low.indexOf('goyang') !== -1) return '≈';
		if (low.indexOf('wheel') !== -1 || low.indexOf('roda') !== -1 || low.indexOf('circle') !== -1) {
			return '◔';
		}
		if (cat === 'motion') return '⬈';
		if (cat === 'emphasis') return '★';
		if (cat === 'exit') return '◰';
		return '▶';
	}

	private readEffectItems(root: HTMLElement): EffectListItem[] {
		const items: EffectListItem[] = [];
		const select =
			root.tagName === 'SELECT'
				? (root as HTMLSelectElement)
				: (root.querySelector('select') as HTMLSelectElement | null);

		if (select) {
			for (let i = 0; i < select.options.length; i++) {
				const opt = select.options[i];
				const text = (opt.text || '').trim();
				if (!text) continue;
				items.push({
					index: i,
					text: text,
					selected: i === select.selectedIndex || opt.selected,
				});
			}
			return items;
		}

		const candidates = root.querySelectorAll(
			'[role="option"], .ui-listbox-entry, li',
		);
		for (let i = 0; i < candidates.length; i++) {
			const el = candidates[i] as HTMLElement;
			const text = (el.textContent || '').trim();
			if (!text) continue;
			const selected =
				el.getAttribute('aria-selected') === 'true' ||
				el.classList.contains('selected');
			items.push({ index: i, text: text, selected: selected });
		}
		return items;
	}

	private syncEffectCards(): void {
		const listRoot = this.getEffectListRoot();
		if (!listRoot || !listRoot.parentElement) return;

		const parent = listRoot.parentElement;
		let wrapper = parent.querySelector(
			':scope > .' + AnimationEffectCardController.GRID_CLASS,
		) as HTMLElement | null;

		if (!wrapper) {
			wrapper = document.createElement('div');
			wrapper.className = AnimationEffectCardController.GRID_CLASS;
			listRoot.insertAdjacentElement('afterend', wrapper);
		}

		listRoot.classList.add(AnimationEffectCardController.HIDDEN_LIST_CLASS);

		const categoryText = this.getCategoryText();
		const categoryKey = this.detectCategoryKey(categoryText);
		const items = this.readEffectItems(listRoot);

		const sigParts: string[] = [categoryKey, String(items.length)];
		for (let i = 0; i < items.length; i++) {
			sigParts.push(
				items[i].index + ':' + (items[i].selected ? '1' : '0') + ':' + items[i].text,
			);
		}
		const signature = sigParts.join('|');
		if (signature === this.lastSignature && wrapper.childElementCount > 0) {
			return;
		}
		this.lastSignature = signature;

		const prevGrid = wrapper.querySelector('.lo-effect-cards-grid') as HTMLElement | null;
		const prevScrollTop = prevGrid ? prevGrid.scrollTop : 0;

		wrapper.textContent = '';

		if (items.length === 0) {
			const empty = document.createElement('div');
			empty.className = 'lo-effect-cards-empty';
			empty.textContent = _(
				'Pilih tulisan/objek di slide lalu klik Add untuk memuat kartu efek.',
			);
			wrapper.appendChild(empty);
			return;
		}

		const grid = document.createElement('div');
		grid.className = 'lo-effect-cards-grid';
		grid.setAttribute('role', 'listbox');

		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			const card = document.createElement('button');
			card.type = 'button';
			card.className =
				'lo-effect-card' + (item.selected ? ' is-selected' : '');
			card.setAttribute('data-cat', categoryKey);
			card.setAttribute('role', 'option');
			card.setAttribute('aria-selected', item.selected ? 'true' : 'false');
			card.title = item.text;

			const icon = document.createElement('span');
			icon.className = 'lo-effect-card-icon';
			icon.setAttribute('aria-hidden', 'true');
			icon.textContent = this.getIconForEffect(item.text, categoryKey);

			const label = document.createElement('span');
			label.className = 'lo-effect-card-label';
			label.textContent = item.text;

			card.appendChild(icon);
			card.appendChild(label);

			card.addEventListener('click', () => {
				this.onEffectCardClick(item, categoryKey, grid, card);
			});

			grid.appendChild(card);
		}

		wrapper.appendChild(grid);
		grid.scrollTop = prevScrollTop;
	}

	private onEffectCardClick(
		item: EffectListItem,
		categoryKey: EffectCategoryKey,
		grid: HTMLElement,
		clickedCard: HTMLButtonElement,
	): void {
		const cards = grid.querySelectorAll('.lo-effect-card');
		for (let i = 0; i < cards.length; i++) {
			const c = cards[i];
			c.classList.remove('is-selected');
			c.setAttribute('aria-selected', 'false');
		}
		clickedCard.classList.add('is-selected');
		clickedCard.setAttribute('aria-selected', 'true');

		this.applyEffectToCore(item.index);
		this.playSelectedTextPreview(item.text, categoryKey);
	}

	private hasAppliedSelection(): boolean {
		const appliedList = document.getElementById('custom_animation_list');
		if (!appliedList) return true;
		const selected = appliedList.querySelector(
			'[aria-selected="true"], .selected, tr.selected, option:checked',
		);
		return !!selected;
	}

	private dispatchCoreListIndex(index: number): void {
		const listRoot = this.getEffectListRoot();
		if (!listRoot) return;

		this.isDispatching = true;
		try {
			const select =
				listRoot.tagName === 'SELECT'
					? (listRoot as HTMLSelectElement)
					: (listRoot.querySelector('select') as HTMLSelectElement | null);
			if (select && index >= 0 && index < select.options.length) {
				select.selectedIndex = index;
				select.dispatchEvent(new Event('change', { bubbles: true }));
				return;
			}

			const candidates = listRoot.querySelectorAll(
				'[role="option"], .ui-listbox-entry, li',
			);
			const target = candidates[index] as HTMLElement | undefined;
			if (target) {
				target.click();
			}
		} finally {
			setTimeout(() => {
				this.isDispatching = false;
				this.lastSignature = '';
				this.scheduleSync();
			}, 30);
		}
	}

	private applyEffectToCore(index: number): void {
		const listRoot = this.getEffectListRoot();
		if (!listRoot) return;

		const addBtn = document.getElementById('add_effect') as HTMLButtonElement | null;
		const select =
			listRoot.tagName === 'SELECT'
				? (listRoot as HTMLSelectElement)
				: (listRoot.querySelector('select') as HTMLSelectElement | null);
		const isEffectListDisabled =
			(select && select.disabled) ||
			listRoot.getAttribute('aria-disabled') === 'true' ||
			listRoot.classList.contains('disabled');

		if ((!this.hasAppliedSelection() || isEffectListDisabled) && addBtn && !addBtn.disabled) {
			if (this.autoAddTimer) clearTimeout(this.autoAddTimer);
			this.isDispatching = true;
			addBtn.click();
			this.autoAddTimer = setTimeout(() => {
				this.autoAddTimer = null;
				this.dispatchCoreListIndex(index);
			}, 220);
			return;
		}

		this.dispatchCoreListIndex(index);
	}

	private findDocumentCanvas(): HTMLCanvasElement | null {
		const selectors = [
			'canvas#document-canvas',
			'.leaflet-tile-pane canvas',
			'#map canvas',
			'canvas',
		];
		let best: HTMLCanvasElement | null = null;
		let bestArea = 0;

		for (let s = 0; s < selectors.length; s++) {
			const nodes = document.querySelectorAll(selectors[s]);
			for (let i = 0; i < nodes.length; i++) {
				const c = nodes[i] as HTMLCanvasElement;
				if (c.classList.contains(AnimationEffectCardController.OVERLAY_CLASS)) {
					continue;
				}
				const r = c.getBoundingClientRect();
				const area = r.width * r.height;
				if (r.width >= 120 && r.height >= 80 && area > bestArea) {
					bestArea = area;
					best = c;
				}
			}
			if (best) return best;
		}
		return null;
	}

	private getSelectionRectInViewport(canvas: HTMLCanvasElement): DOMRect | null {
		if (typeof ImpressAnimationTab.resolveSelectionRect === 'function') {
			const customRect = ImpressAnimationTab.resolveSelectionRect();
			if (customRect && customRect.width >= 8 && customRect.height >= 8) {
				return customRect;
			}
		}

		const boxSelectors = [
			'.leaflet-overlay-pane svg rect',
			'.leaflet-overlay-pane svg path',
			'.graphic-selection',
			'.leaflet-selection-overlay',
		];
		const canvasRect = canvas.getBoundingClientRect();
		for (let s = 0; s < boxSelectors.length; s++) {
			const els = document.querySelectorAll(boxSelectors[s]);
			for (let i = 0; i < els.length; i++) {
				const r = els[i].getBoundingClientRect();
				const insideCanvas =
					r.right > canvasRect.left &&
					r.left < canvasRect.right &&
					r.bottom > canvasRect.top &&
					r.top < canvasRect.bottom;
				const notWholeCanvas =
					r.width < canvasRect.width * 0.98 || r.height < canvasRect.height * 0.98;
				if (insideCanvas && notWholeCanvas && r.width >= 10 && r.height >= 10) {
					return r;
				}
			}
		}

		return null;
	}

	private median(values: number[]): number {
		if (values.length === 0) return 255;
		const sorted = values.slice().sort((a, b) => a - b);
		return sorted[Math.floor(sorted.length / 2)];
	}

	private extractTextSprite(
		canvas: HTMLCanvasElement,
		rect: DOMRect,
	): { spriteCanvas: HTMLCanvasElement; coverColor: string | null } | null {
		const canvasRect = canvas.getBoundingClientRect();
		if (canvasRect.width <= 0 || canvasRect.height <= 0) return null;

		const left = Math.max(rect.left, canvasRect.left);
		const top = Math.max(rect.top, canvasRect.top);
		const right = Math.min(rect.right, canvasRect.right);
		const bottom = Math.min(rect.bottom, canvasRect.bottom);
		const cssW = right - left;
		const cssH = bottom - top;
		if (cssW < 6 || cssH < 6) return null;

		const scaleX = canvas.width / canvasRect.width;
		const scaleY = canvas.height / canvasRect.height;

		const sx = Math.max(0, Math.floor((left - canvasRect.left) * scaleX));
		const sy = Math.max(0, Math.floor((top - canvasRect.top) * scaleY));
		const sw = Math.min(canvas.width - sx, Math.ceil(cssW * scaleX));
		const sh = Math.min(canvas.height - sy, Math.ceil(cssH * scaleY));
		if (sw < 4 || sh < 4) return null;

		const spriteCanvas = document.createElement('canvas');
		spriteCanvas.width = sw;
		spriteCanvas.height = sh;
		spriteCanvas.className = AnimationEffectCardController.OVERLAY_CLASS;
		spriteCanvas.style.left = left + 'px';
		spriteCanvas.style.top = top + 'px';
		spriteCanvas.style.width = cssW + 'px';
		spriteCanvas.style.height = cssH + 'px';

		const ctx = spriteCanvas.getContext('2d');
		if (!ctx) return null;

		try {
			ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
		} catch (e) {
			return null;
		}

		let coverColor: string | null = null;
		try {
			const img = ctx.getImageData(0, 0, sw, sh);
			const data = img.data;
			const rs: number[] = [];
			const gs: number[] = [];
			const bs: number[] = [];
			const stepX = Math.max(1, Math.floor(sw / 12));
			const stepY = Math.max(1, Math.floor(sh / 12));

			const pushSample = (x: number, y: number) => {
				const idx = (y * sw + x) * 4;
				if (data[idx + 3] > 200) {
					rs.push(data[idx]);
					gs.push(data[idx + 1]);
					bs.push(data[idx + 2]);
				}
			};

			for (let x = 0; x < sw; x += stepX) {
				pushSample(x, 0);
				pushSample(x, sh - 1);
			}
			for (let y = 0; y < sh; y += stepY) {
				pushSample(0, y);
				pushSample(sw - 1, y);
			}

			if (rs.length >= 4) {
				const bgR = this.median(rs);
				const bgG = this.median(gs);
				const bgB = this.median(bs);
				coverColor = 'rgb(' + bgR + ', ' + bgG + ', ' + bgB + ')';

				const inner = 22;
				const outer = 48;
				for (let p = 0; p < data.length; p += 4) {
					const dr = data[p] - bgR;
					const dg = data[p + 1] - bgG;
					const db = data[p + 2] - bgB;
					const dist = Math.sqrt(dr * dr + dg * dg + db * db);
					if (dist <= inner) {
						data[p + 3] = 0;
					} else if (dist < outer) {
						const ratio = (dist - inner) / (outer - inner);
						data[p + 3] = Math.round(data[p + 3] * ratio);
					}
				}
				ctx.putImageData(img, 0, 0);
			}
		} catch (e) {
			coverColor = null;
		}

		return { spriteCanvas: spriteCanvas, coverColor: coverColor };
	}

	private buildKeyframes(
		effectName: string,
		categoryKey: EffectCategoryKey,
	): { keyframes: Keyframe[]; duration: number; easing: string } {
		const low = effectName.toLowerCase();

		if (
			categoryKey === 'exit' ||
			low.indexOf('disappear') !== -1 ||
			low.indexOf('fade out') !== -1 ||
			low.indexOf('hilang') !== -1
		) {
			if (low.indexOf('fly') !== -1 || low.indexOf('terbang') !== -1) {
				return {
					keyframes: [
						{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
						{ transform: 'translate3d(0, 64px, 0)', opacity: 0 },
					],
					duration: 650,
					easing: 'cubic-bezier(0.4, 0, 1, 1)',
				};
			}
			if (low.indexOf('zoom') !== -1 || low.indexOf('perkecil') !== -1) {
				return {
					keyframes: [
						{ transform: 'scale(1)', opacity: 1 },
						{ transform: 'scale(0.15)', opacity: 0 },
					],
					duration: 600,
					easing: 'ease-in',
				};
			}
			if (low.indexOf('disappear') !== -1 || low.indexOf('hilang') !== -1) {
				return {
					keyframes: [
						{ opacity: 1, offset: 0 },
						{ opacity: 1, offset: 0.45 },
						{ opacity: 0, offset: 0.5 },
						{ opacity: 0, offset: 1 },
					],
					duration: 500,
					easing: 'linear',
				};
			}
			return {
				keyframes: [{ opacity: 1 }, { opacity: 0 }],
				duration: 650,
				easing: 'ease-in',
			};
		}

		if (categoryKey === 'emphasis') {
			if (low.indexOf('spin') !== -1 || low.indexOf('putar') !== -1) {
				return {
					keyframes: [
						{ transform: 'rotate(0deg)' },
						{ transform: 'rotate(360deg)' },
					],
					duration: 750,
					easing: 'ease-in-out',
				};
			}
			if (low.indexOf('teeter') !== -1 || low.indexOf('goyang') !== -1) {
				return {
					keyframes: [
						{ transform: 'rotate(0deg)' },
						{ transform: 'rotate(-6deg)' },
						{ transform: 'rotate(6deg)' },
						{ transform: 'rotate(-4deg)' },
						{ transform: 'rotate(3deg)' },
						{ transform: 'rotate(0deg)' },
					],
					duration: 650,
					easing: 'ease-in-out',
				};
			}
			if (low.indexOf('grow') !== -1 || low.indexOf('shrink') !== -1 || low.indexOf('ukuran') !== -1) {
				return {
					keyframes: [
						{ transform: 'scale(1)' },
						{ transform: 'scale(1.24)' },
						{ transform: 'scale(1)' },
					],
					duration: 700,
					easing: 'ease-in-out',
				};
			}
			if (low.indexOf('transpar') !== -1) {
				return {
					keyframes: [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }],
					duration: 700,
					easing: 'ease-in-out',
				};
			}
			return {
				keyframes: [
					{ transform: 'scale(1)' },
					{ transform: 'scale(1.13)' },
					{ transform: 'scale(1)' },
					{ transform: 'scale(1.07)' },
					{ transform: 'scale(1)' },
				],
				duration: 650,
				easing: 'ease-in-out',
			};
		}

		if (categoryKey === 'motion') {
			return {
				keyframes: [
					{ transform: 'translate3d(0, 0, 0)' },
					{ transform: 'translate3d(42px, -18px, 0)', offset: 0.45 },
					{ transform: 'translate3d(64px, 0, 0)', offset: 0.75 },
					{ transform: 'translate3d(0, 0, 0)' },
				],
				duration: 950,
				easing: 'ease-in-out',
			};
		}

		if (low.indexOf('appear') !== -1 || low.indexOf('muncul') !== -1) {
			return {
				keyframes: [
					{ opacity: 0, offset: 0 },
					{ opacity: 0, offset: 0.2 },
					{ opacity: 1, offset: 0.25 },
					{ opacity: 1, offset: 1 },
				],
				duration: 450,
				easing: 'linear',
			};
		}
		if (low.indexOf('fly') !== -1 || low.indexOf('terbang') !== -1) {
			return {
				keyframes: [
					{ transform: 'translate3d(0, 72px, 0)', opacity: 0 },
					{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
				],
				duration: 650,
				easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
			};
		}
		if (low.indexOf('float') !== -1 || low.indexOf('melayang') !== -1 || low.indexOf('rise') !== -1) {
			return {
				keyframes: [
					{ transform: 'translate3d(0, 32px, 0)', opacity: 0 },
					{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
				],
				duration: 850,
				easing: 'ease-out',
			};
		}
		if (low.indexOf('wipe') !== -1 || low.indexOf('usap') !== -1) {
			return {
				keyframes: [
					{ clipPath: 'inset(0 100% 0 0)', opacity: 1 },
					{ clipPath: 'inset(0 0% 0 0)', opacity: 1 },
				],
				duration: 700,
				easing: 'ease-out',
			};
		}
		if (low.indexOf('split') !== -1 || low.indexOf('pisah') !== -1 || low.indexOf('belah') !== -1) {
			return {
				keyframes: [
					{ clipPath: 'inset(0 50% 0 50%)', opacity: 1 },
					{ clipPath: 'inset(0 0% 0 0%)', opacity: 1 },
				],
				duration: 650,
				easing: 'ease-out',
			};
		}
		if (low.indexOf('circle') !== -1 || low.indexOf('wheel') !== -1 || low.indexOf('roda') !== -1) {
			return {
				keyframes: [
					{ clipPath: 'circle(0% at 50% 50%)', opacity: 1 },
					{ clipPath: 'circle(85% at 50% 50%)', opacity: 1 },
				],
				duration: 700,
				easing: 'ease-out',
			};
		}
		if (low.indexOf('grow') !== -1 && low.indexOf('turn') !== -1) {
			return {
				keyframes: [
					{ transform: 'scale(0.2) rotate(-180deg)', opacity: 0 },
					{ transform: 'scale(1) rotate(0deg)', opacity: 1 },
				],
				duration: 700,
				easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
			};
		}
		if (low.indexOf('swivel') !== -1) {
			return {
				keyframes: [
					{ transform: 'perspective(600px) rotateY(90deg)', opacity: 0.2 },
					{ transform: 'perspective(600px) rotateY(0deg)', opacity: 1 },
				],
				duration: 700,
				easing: 'ease-out',
			};
		}
		if (low.indexOf('zoom') !== -1 || low.indexOf('perbesar') !== -1) {
			return {
				keyframes: [
					{ transform: 'scale(0.18)', opacity: 0 },
					{ transform: 'scale(1)', opacity: 1 },
				],
				duration: 600,
				easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
			};
		}
		if (low.indexOf('bounce') !== -1 || low.indexOf('pantul') !== -1) {
			return {
				keyframes: [
					{ transform: 'translate3d(0, -56px, 0)', opacity: 0, offset: 0 },
					{ transform: 'translate3d(0, 0, 0)', opacity: 1, offset: 0.45 },
					{ transform: 'translate3d(0, -22px, 0)', opacity: 1, offset: 0.65 },
					{ transform: 'translate3d(0, 0, 0)', opacity: 1, offset: 0.8 },
					{ transform: 'translate3d(0, -8px, 0)', opacity: 1, offset: 0.9 },
					{ transform: 'translate3d(0, 0, 0)', opacity: 1, offset: 1 },
				],
				duration: 850,
				easing: 'ease-out',
			};
		}
		if (low.indexOf('spin') !== -1 || low.indexOf('putar') !== -1) {
			return {
				keyframes: [
					{ transform: 'rotate(-180deg) scale(0.7)', opacity: 0 },
					{ transform: 'rotate(0deg) scale(1)', opacity: 1 },
				],
				duration: 700,
				easing: 'ease-out',
			};
		}

		return {
			keyframes: [
				{ opacity: 0, transform: 'translate3d(0, 8px, 0)' },
				{ opacity: 1, transform: 'translate3d(0, 0, 0)' },
			],
			duration: 650,
			easing: 'ease-out',
		};
	}

	private showToast(message: string): void {
		const existing = document.querySelector(
			'.' + AnimationEffectCardController.TOAST_CLASS,
		);
		if (existing && existing.parentElement) {
			existing.parentElement.removeChild(existing);
		}
		if (this.toastTimer) clearTimeout(this.toastTimer);

		const toast = document.createElement('div');
		toast.className = AnimationEffectCardController.TOAST_CLASS;
		toast.textContent = message;
		document.body.appendChild(toast);

		this.toastTimer = setTimeout(() => {
			if (toast.parentElement) toast.parentElement.removeChild(toast);
			this.toastTimer = null;
		}, 1800);
	}

	private playSelectedTextPreview(
		effectName: string,
		categoryKey: EffectCategoryKey,
	): void {
		if (this.activeCleanup) {
			this.activeCleanup();
			this.activeCleanup = null;
		}

		const canvas = this.findDocumentCanvas();
		if (!canvas) {
			this.showToast(_('Kanvas slide belum tersedia untuk pratinjau.'));
			return;
		}

		const rect = this.getSelectionRectInViewport(canvas);
		if (!rect) {
			this.showToast(_('Pilih teks/objek pada slide untuk pratinjau efek.'));
			return;
		}

		const extracted = this.extractTextSprite(canvas, rect);
		if (!extracted) return;

		const { spriteCanvas, coverColor } = extracted;
		let coverDiv: HTMLDivElement | null = null;
		if (coverColor) {
			coverDiv = document.createElement('div');
			coverDiv.className = AnimationEffectCardController.OVERLAY_CLASS;
			coverDiv.style.left = spriteCanvas.style.left;
			coverDiv.style.top = spriteCanvas.style.top;
			coverDiv.style.width = spriteCanvas.style.width;
			coverDiv.style.height = spriteCanvas.style.height;
			coverDiv.style.backgroundColor = coverColor;
			document.body.appendChild(coverDiv);
		}

		document.body.appendChild(spriteCanvas);

		const spec = this.buildKeyframes(effectName, categoryKey);
		let anim: Animation | null = null;
		let cleaned = false;

		const cleanup = () => {
			if (cleaned) return;
			cleaned = true;
			if (anim) {
				try {
					anim.cancel();
				} catch (e) {
					// Abaikan jika sudah selesai
				}
			}
			if (spriteCanvas.parentElement) {
				spriteCanvas.parentElement.removeChild(spriteCanvas);
			}
			if (coverDiv && coverDiv.parentElement) {
				coverDiv.parentElement.removeChild(coverDiv);
			}
			if (this.activeCleanup === cleanup) {
				this.activeCleanup = null;
			}
		};

		this.activeCleanup = cleanup;

		if (typeof spriteCanvas.animate === 'function') {
			anim = spriteCanvas.animate(spec.keyframes, {
				duration: spec.duration,
				easing: spec.easing,
				fill: 'forwards',
			});
			anim.onfinish = () => {
				setTimeout(cleanup, 120);
			};
			anim.oncancel = cleanup;
			setTimeout(cleanup, spec.duration + 400);
		} else {
			setTimeout(cleanup, 300);
		}
	}
}

class ImpressAnimationTab implements NotebookbarTab {
	public static resolveSelectionRect: (() => DOMRect | null) | null = null;

	public getName(): string {
		return 'Animation';
	}

	public getEntry(): NotebookbarTabEntry {
		return {
			id: 'Animation-tab-label',
			text: _('Animation'),
			name: this.getName(),
			accessibility: {
				focusBack: false,
				combination: 'Z',
				de: null,
			} as NotebookbarAccessibilityDescriptor,
		} as NotebookbarTabEntry;
	}

	public getContent(): NotebookbarTabContent {
		const content = [
			{
				id: 'animations-group',
				type: 'overflowgroup',
				nofold: true,
				name: _('Applied Animations'),
				children: [
					{
						id: 'custom_animation_list',
						type: 'treelistbox',
						entries: [] as any,
					} as TreeWidgetJSON,
				],
			} as OverflowGroupWidgetJSON,
			{
				id: 'animation-addremove-group',
				type: 'grid',
				rows: 2,
				cols: 2,
				children: [
					{
						id: 'move_up',
						type: 'pushbutton',
						text: _('Move Up'),
						image: 'images/lc_moveup.svg',
						top: '0',
						left: '0',
					} as PushButtonWidget,
					{
						id: 'add_effect',
						type: 'pushbutton',
						text: _('Add'),
						image: 'images/lc_insertsheet.svg',
						top: '0',
						left: '1',
					} as PushButtonWidget,
					{
						id: 'move_down',
						type: 'pushbutton',
						text: _('Move Down'),
						image: 'images/lc_movedown.svg',
						top: '1',
						left: '0',
					} as PushButtonWidget,
					{
						id: 'remove_effect',
						type: 'pushbutton',
						text: _('Remove'),
						image: 'images/lc_delete.svg',
						top: '1',
						left: '1',
					} as PushButtonWidget,
				],
			} as GridWidgetJSON,
			{
				id: 'animations-group',
				type: 'overflowgroup',
				nofold: true,
				name: '',
				children: [
					{
						id: 'animation-new-group',
						type: 'grid',
						rows: 2,
						cols: 2,
						children: [
							{
								id: 'categorylabel',
								type: 'fixedtext',
								text: _('Category'),
								top: '0',
								left: '0',
							} as TextWidget,
							{
								id: 'categorylb',
								type: 'listbox',
								text: '',
								entries: [],
								top: '0',
								left: '1',
							} as ListBoxWidget,
							{
								id: 'start_effect',
								type: 'fixedtext',
								text: _('Start'),
								top: '1',
								left: '0',
							} as TextWidget,
							{
								id: 'start_effect_list',
								type: 'listbox',
								text: '',
								entries: [],
								top: '1',
								left: '1',
							} as ListBoxWidget,
						],
					} as GridWidgetJSON,
				],
			} as OverflowGroupWidgetJSON,
			{
				id: 'animations-group',
				type: 'overflowgroup',
				nofold: true,
				name: _('Effect'),
				children: [
					{
						id: 'effect_list',
						type: 'listbox',
						text: '',
						entries: [],
					} as ListBoxWidget,
				],
			} as OverflowGroupWidgetJSON,
		];

		return content as NotebookbarTabContent;
	}
}

JSDialog.ImpressAnimationTab = new ImpressAnimationTab();

ImpressAnimationTab.resolveSelectionRect = (): DOMRect | null => {
	const appAny: any = typeof app !== 'undefined' ? app : (window as any).app;
	const gs: any =
		(appAny && appAny.definitions && appAny.definitions.graphicSelection) ||
		(window as any).GraphicSelection;
	const rect: any = gs && gs.rectangle;
	if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;

	const layout: any = appAny && appAny.activeDocument && appAny.activeDocument.activeLayout;
	const viewed: any = layout && layout.viewedRectangle;
	const docAnchor: number[] = (layout && layout.documentAnchorPosition) || [0, 0];

	let coreX: number;
	let coreY: number;
	let coreW: number;
	let coreH: number;

	const coolAny: any = typeof cool !== 'undefined' ? cool : (window as any).cool;
	if (
		layout &&
		typeof layout.documentToViewX === 'function' &&
		coolAny &&
		typeof coolAny.SimplePoint === 'function' &&
		viewed
	) {
		const tl = new coolAny.SimplePoint(rect.x1, rect.y1);
		const br = new coolAny.SimplePoint(rect.x2, rect.y2);
		coreX = layout.documentToViewX(tl);
		coreW = layout.documentToViewX(br) - coreX;
		if (typeof layout.documentToViewY === 'function') {
			coreY = layout.documentToViewY(tl);
			coreH = layout.documentToViewY(br) - coreY;
		} else {
			coreY = rect.pY1 - viewed.pY1 + (docAnchor[1] || 0);
			coreH = rect.pHeight;
		}
	} else if (viewed) {
		coreX = rect.pX1 - viewed.pX1 + (docAnchor[0] || 0);
		coreY = rect.pY1 - viewed.pY1 + (docAnchor[1] || 0);
		coreW = rect.pWidth;
		coreH = rect.pHeight;
	} else {
		return null;
	}

	if (!(coreW > 0) || !(coreH > 0)) return null;

	let canvas = document.getElementById('document-canvas') as HTMLCanvasElement | null;
	if (!canvas) {
		const candidates = document.querySelectorAll('#map canvas, canvas');
		let bestArea = 0;
		for (let i = 0; i < candidates.length; i++) {
			const c = candidates[i] as HTMLCanvasElement;
			if (c.classList.contains('lo-effect-preview-layer')) continue;
			const r = c.getBoundingClientRect();
			const area = r.width * r.height;
			if (r.width >= 120 && r.height >= 80 && area > bestArea) {
				bestArea = area;
				canvas = c;
			}
		}
	}
	if (!canvas) return null;

	const canvasRect = canvas.getBoundingClientRect();
	if (!(canvasRect.width > 0) || !(canvasRect.height > 0)) return null;

	const dpiFallback = appAny && appAny.dpiScale ? appAny.dpiScale : 1;
	const scaleX = canvas.width > 0 ? canvasRect.width / canvas.width : 1 / dpiFallback;
	const scaleY = canvas.height > 0 ? canvasRect.height / canvas.height : 1 / dpiFallback;

	return new DOMRect(
		canvasRect.left + coreX * scaleX,
		canvasRect.top + coreY * scaleY,
		coreW * scaleX,
		coreH * scaleY,
	);
};

const effectCardController = new AnimationEffectCardController();
if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', () => effectCardController.start());
} else {
	effectCardController.start();
}
