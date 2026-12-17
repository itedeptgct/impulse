interface RgbColor {
	r: number;
	g: number;
	b: number;
}

const DEFAULT_DARK_INK = "#000000";
const DEFAULT_LIGHT_INK = "#f5f5f7";
const DEFAULT_MIN_CONTRAST = 4.5;

function clampChannel(value: number): number {
	return Math.max(0, Math.min(255, Math.round(value)));
}

function parseColor(color: string): RgbColor | null {
	const trimmed = color.trim();
	if (trimmed.startsWith("#")) {
		const hex = trimmed.slice(1);
		if (hex.length === 3 || hex.length === 4) {
			const r = Number.parseInt(hex[0] + hex[0], 16);
			const g = Number.parseInt(hex[1] + hex[1], 16);
			const b = Number.parseInt(hex[2] + hex[2], 16);
			if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
				return null;
			}
			return { r, g, b };
		}
		if (hex.length === 6 || hex.length === 8) {
			const r = Number.parseInt(hex.slice(0, 2), 16);
			const g = Number.parseInt(hex.slice(2, 4), 16);
			const b = Number.parseInt(hex.slice(4, 6), 16);
			if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
				return null;
			}
			return { r, g, b };
		}
		return null;
	}

	const rgbMatch =
		/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i.exec(
			trimmed,
		);
	if (rgbMatch) {
		const r = clampChannel(Number.parseFloat(rgbMatch[1]));
		const g = clampChannel(Number.parseFloat(rgbMatch[2]));
		const b = clampChannel(Number.parseFloat(rgbMatch[3]));
		if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
			return null;
		}
		return { r, g, b };
	}

	return null;
}

function rgbToHex({ r, g, b }: RgbColor): string {
	const toHex = (n: number) => clampChannel(n).toString(16).padStart(2, "0");
	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
	const rn = r / 255;
	const gn = g / 255;
	const bn = b / 255;
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const l = (max + min) / 2;

	if (max === min) {
		return { h: 0, s: 0, l };
	}

	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h = 0;
	if (max === rn) {
		h = (gn - bn) / d + (gn < bn ? 6 : 0);
	} else if (max === gn) {
		h = (bn - rn) / d + 2;
	} else {
		h = (rn - gn) / d + 4;
	}
	h /= 6;

	return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
	if (s === 0) {
		const v = clampChannel(l * 255);
		return { r: v, g: v, b: v };
	}

	const hue2rgb = (p: number, q: number, t: number) => {
		let tt = t;
		if (tt < 0) tt += 1;
		if (tt > 1) tt -= 1;
		if (tt < 1 / 6) return p + (q - p) * 6 * tt;
		if (tt < 1 / 2) return q;
		if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
		return p;
	};

	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;

	return {
		r: clampChannel(hue2rgb(p, q, h + 1 / 3) * 255),
		g: clampChannel(hue2rgb(p, q, h) * 255),
		b: clampChannel(hue2rgb(p, q, h - 1 / 3) * 255),
	};
}

function linearizeChannel(channel255: number): number {
	const c = channel255 / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminanceFromRgb(rgb: RgbColor): number {
	return (
		0.2126 * linearizeChannel(rgb.r) +
		0.7152 * linearizeChannel(rgb.g) +
		0.0722 * linearizeChannel(rgb.b)
	);
}

/** WCAG 2.1 relative luminance in `[0, 1]` (`0` for unparseable colors). */
export function getRelativeLuminance(color: string): number {
	const rgb = parseColor(color);
	if (!rgb) return 0;
	return luminanceFromRgb(rgb);
}

/** WCAG 2.1 contrast ratio in `[1, 21]`. */
export function getContrastRatio(colorA: string, colorB: string): number {
	const lumA = getRelativeLuminance(colorA);
	const lumB = getRelativeLuminance(colorB);
	const lighter = Math.max(lumA, lumB);
	const darker = Math.min(lumA, lumB);
	return (lighter + 0.05) / (darker + 0.05);
}

/** Returns true when dark ink yields at least as much contrast as light ink on `color`. */
export function isLightColor(color: string): boolean {
	return (
		getContrastRatio("#000000", color) >= getContrastRatio("#ffffff", color)
	);
}

/** Returns dark or light ink with higher contrast against `background`. */
export function getContrastInk(
	background: string,
	options?: { darkInk?: string; lightInk?: string },
): string {
	const darkInk = options?.darkInk ?? DEFAULT_DARK_INK;
	const lightInk = options?.lightInk ?? DEFAULT_LIGHT_INK;
	return getContrastRatio(darkInk, background) >=
		getContrastRatio(lightInk, background)
		? darkInk
		: lightInk;
}

/**
 * Preserves `foreground` if it already meets `minContrast` against `background`;
 * otherwise shifts HSL lightness away from `background` (or falls back to high-contrast ink).
 */
export function ensureReadableColor(
	foreground: string,
	background: string,
	options?: {
		minContrast?: number;
		darkInk?: string;
		lightInk?: string;
	},
): string {
	const minContrast = options?.minContrast ?? DEFAULT_MIN_CONTRAST;
	if (getContrastRatio(foreground, background) >= minContrast) {
		return foreground;
	}

	const fgRgb = parseColor(foreground);
	if (!fgRgb) {
		return getContrastInk(background, options);
	}

	const { h, s, l } = rgbToHsl(fgRgb);
	const bgIsLight = isLightColor(background);

	let low = bgIsLight ? 0 : l;
	let high = bgIsLight ? l : 1;
	let bestHex: string | null = null;

	for (let i = 0; i < 16; i++) {
		const mid = (low + high) / 2;
		const candidate = rgbToHex(hslToRgb(h, s, mid));
		const ratio = getContrastRatio(candidate, background);

		if (bgIsLight) {
			if (ratio >= minContrast) {
				bestHex = candidate;
				low = mid;
			} else {
				high = mid;
			}
		} else if (ratio >= minContrast) {
			bestHex = candidate;
			high = mid;
		} else {
			low = mid;
		}
	}

	if (bestHex && getContrastRatio(bestHex, background) >= minContrast) {
		return bestHex;
	}

	return getContrastInk(background, options);
}
