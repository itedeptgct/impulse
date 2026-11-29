/**
 * Faithful port of MazeRenderer from JingMatrix/Vector:
 * https://github.com/JingMatrix/Vector/blob/master/manager-ui/src/main/kotlin/org/matrix/vector/ui/ambience/MazeRenderer.kt
 *
 * Carves a spanning-tree maze via randomized depth-first search, braids ~45%
 * of dead ends open so corridors form real junctions and loops, punches
 * multiple openings on both vertical edges, and guides a single wanderer
 * through it with a fading trail.
 */

export const MAZE_SPEED = 3.4; // Cells per second — slow enough to sit calmly behind copy
export const MAZE_BRAID = 0.45; // Fraction of dead ends opened into loops
export const MAZE_TRAIL_LENGTH = 14;
export const MAZE_TARGET_CELL_SIZE = 44; // Keeps cells nearly square on any screen aspect ratio
export const MAZE_SWIPE_REBUILD_RATIO = 0.12;
export const MAZE_STROKE_WIDTH = 1.6;
export const MAZE_WALL_ALPHA = 0.16;
export const MAZE_HEAD_ALPHA = 0.42;
export const MAZE_TRAIL_MAX_ALPHA = 0.1;

const MIN_COLS = 4;
const MAX_COLS = 40;
const MIN_ROWS = 4;
const MAX_ROWS = 40;
const INITIAL_SEED = 0x4d5a; // "MZ" — matches MazeRenderer.kt

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
];

function createPrng(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

function formatCoord(value: number): string {
	return value.toFixed(1);
}

export interface MazeDot {
	x: number;
	y: number;
	opacity: number;
}

export interface MazeFrameState {
	travelling: boolean;
	headX: number;
	headY: number;
	headOpacity: number;
	headRadius: number;
	trailRadius: number;
	trail: MazeDot[];
}

export class MazeEngine {
	cols = 9;
	rows = 18;
	right: boolean[][] = [];
	down: boolean[][] = [];
	leftDoors = new Set<number>();
	rightDoors = new Set<number>();
	version = 0;

	private random: () => number;
	private sizedWidth = 0;
	private sizedHeight = 0;

	cx = 0;
	cy = 0;
	dx = 1;
	dy = 0;
	step = 0;
	travelling = false;
	restDelay = 0;
	trail: Array<{ x: number; y: number }> = [];

	constructor(seed = INITIAL_SEED) {
		this.random = createPrng(seed);
		this.allocateGrids();
	}

	private nextInt(bound: number): number {
		if (bound <= 1) return 0;
		return Math.floor(this.random() * bound);
	}

	private pickRandom<T>(items: readonly T[]): T | null {
		if (items.length === 0) return null;
		return items[this.nextInt(items.length)] ?? null;
	}

	private shuffle<T>(items: T[]): void {
		for (let i = items.length - 1; i > 0; i--) {
			const j = this.nextInt(i + 1);
			const temp = items[i]!;
			items[i] = items[j]!;
			items[j] = temp;
		}
	}

	private allocateGrids(): void {
		this.right = Array.from({ length: this.cols }, () =>
			Array.from({ length: this.rows }, () => false),
		);
		this.down = Array.from({ length: this.cols }, () =>
			Array.from({ length: this.rows }, () => false),
		);
	}

	/**
	 * Ensures the maze grid matches the container dimensions and has been carved.
	 * Returns true if the maze was newly built or resized.
	 */
	seed(width: number, height: number): boolean {
		if (width <= 0 || height <= 0) return false;

		const nextCols = clamp(
			Math.round(width / MAZE_TARGET_CELL_SIZE),
			MIN_COLS,
			MAX_COLS,
		);
		const nextRows = clamp(
			Math.round(height / MAZE_TARGET_CELL_SIZE),
			MIN_ROWS,
			MAX_ROWS,
		);

		const dimensionsChanged =
			nextCols !== this.cols || nextRows !== this.rows;
		const uninitialized =
			this.sizedWidth <= 0 ||
			(this.leftDoors.size === 0 && this.rightDoors.size === 0);

		this.sizedWidth = width;
		this.sizedHeight = height;

		if (!dimensionsChanged && !uninitialized) {
			return false;
		}

		this.cols = nextCols;
		this.rows = nextRows;
		this.allocateGrids();
		this.build();
		return true;
	}

	/**
	 * Carves a perfect maze via randomized depth-first search, then braids
	 * ~45% of dead ends open and punches doors on the left and right edges.
	 */
	build(): void {
		for (let x = 0; x < this.cols; x++) {
			for (let y = 0; y < this.rows; y++) {
				this.right[x]![y] = x < this.cols - 1;
				this.down[x]![y] = y < this.rows - 1;
			}
		}

		const visited: boolean[][] = Array.from({ length: this.cols }, () =>
			Array.from({ length: this.rows }, () => false),
		);
		const stack: Array<[number, number]> = [];
		let sx = this.nextInt(this.cols);
		let sy = this.nextInt(this.rows);
		visited[sx]![sy] = true;
		stack.push([sx, sy]);

		while (stack.length > 0) {
			const [x, y] = stack[stack.length - 1]!;
			const unvisited: Array<readonly [number, number]> = [];
			for (const dir of DIRECTIONS) {
				const nx = x + dir[0];
				const ny = y + dir[1];
				if (
					nx >= 0 &&
					nx < this.cols &&
					ny >= 0 &&
					ny < this.rows &&
					!visited[nx]![ny]
				) {
					unvisited.push(dir);
				}
			}

			if (unvisited.length === 0) {
				stack.pop();
				continue;
			}

			const picked = this.pickRandom(unvisited)!;
			this.carve(x, y, picked[0], picked[1]);
			sx = x + picked[0];
			sy = y + picked[1];
			visited[sx]![sy] = true;
			stack.push([sx, sy]);
		}

		// Braid dead ends open so the wanderer faces real junctions and loops.
		for (let x = 0; x < this.cols; x++) {
			for (let y = 0; y < this.rows; y++) {
				let exits = 0;
				for (const [ddx, ddy] of DIRECTIONS) {
					if (this.isOpen(x, y, ddx, ddy)) exits++;
				}
				if (exits <= 1 && this.random() < MAZE_BRAID) {
					const closed: Array<readonly [number, number]> = [];
					for (const dir of DIRECTIONS) {
						const nx = x + dir[0];
						const ny = y + dir[1];
						if (
							nx >= 0 &&
							nx < this.cols &&
							ny >= 0 &&
							ny < this.rows &&
							!this.isOpen(x, y, dir[0], dir[1])
						) {
							closed.push(dir);
						}
					}
					const wall = this.pickRandom(closed);
					if (wall) {
						this.carve(x, y, wall[0], wall[1]);
					}
				}
			}
		}

		// Punch openings on both vertical edges so a maze is never sealed.
		this.leftDoors.clear();
		this.rightDoors.clear();
		const candidates = Array.from({ length: this.rows }, (_, i) => i);
		const baseDoors = this.rows > 8 ? 3 : 2;
		const doorCount = Math.min(this.rows, baseDoors + this.nextInt(2));

		this.shuffle(candidates);
		for (let i = 0; i < doorCount; i++) {
			this.leftDoors.add(candidates[i]!);
		}

		this.shuffle(candidates);
		for (let i = 0; i < doorCount; i++) {
			this.rightDoors.add(candidates[i]!);
		}

		this.trail = [];
		this.travelling = false;
		this.restDelay = 0;
		this.step = 0;
		this.version += 1;
	}

	private carve(x: number, y: number, ddx: number, ddy: number): void {
		if (ddx === 1) {
			this.right[x]![y] = false;
		} else if (ddx === -1) {
			this.right[x - 1]![y] = false;
		} else if (ddy === 1) {
			this.down[x]![y] = false;
		} else if (ddy === -1) {
			this.down[x]![y - 1] = false;
		}
	}

	isOpen(x: number, y: number, ddx: number, ddy: number): boolean {
		if (ddx === 1) return x < this.cols - 1 && !this.right[x]![y];
		if (ddx === -1) return x > 0 && !this.right[x - 1]![y];
		if (ddy === 1) return y < this.rows - 1 && !this.down[x]![y];
		return y > 0 && !this.down[x]![y - 1];
	}

	private enter(): void {
		const leftList = Array.from(this.leftDoors);
		const rightList = Array.from(this.rightDoors);
		const fromLeft = this.random() < 0.5 || rightList.length === 0;

		if (fromLeft && leftList.length > 0) {
			this.cx = 0;
			this.cy = this.pickRandom(leftList)!;
			this.dx = 1;
		} else if (rightList.length > 0) {
			this.cx = this.cols - 1;
			this.cy = this.pickRandom(rightList)!;
			this.dx = -1;
		} else {
			this.restDelay = 1000;
			return;
		}

		this.dy = 0;
		this.step = 0;
		this.travelling = true;
		this.trail = [{ x: this.cx, y: this.cy }];
	}

	private turn(): void {
		const options: Array<readonly [number, number]> = [];
		for (const dir of DIRECTIONS) {
			if (
				!(dir[0] === -this.dx && dir[1] === -this.dy) &&
				this.isOpen(this.cx, this.cy, dir[0], dir[1])
			) {
				options.push(dir);
			}
		}

		let pick: readonly [number, number] | null = null;
		if (options.length > 0) {
			pick = this.pickRandom(options);
		} else if (this.isOpen(this.cx, this.cy, -this.dx, -this.dy)) {
			pick = [-this.dx, -this.dy];
		}

		if (!pick) {
			this.travelling = false;
			this.restDelay = 900;
			return;
		}

		this.dx = pick[0];
		this.dy = pick[1];
	}

	/**
	 * Advances the single wanderer by `dt` milliseconds.
	 */
	update(dt: number, width: number, height: number): void {
		if (width <= 0 || height <= 0) return;
		this.seed(width, height);

		if (!this.travelling) {
			this.restDelay -= dt;
			if (this.restDelay <= 0) {
				this.enter();
			}
			return;
		}

		this.step += (MAZE_SPEED * dt) / 1000;
		while (this.step >= 1) {
			this.step -= 1;
			const nx = this.cx + this.dx;
			const ny = this.cy + this.dy;

			// Leaving through a door on either vertical edge ends the run.
			if (nx < 0 || nx >= this.cols) {
				this.travelling = false;
				this.restDelay = 700 + this.random() * 900;
				return;
			}

			this.cx = nx;
			this.cy = ny;
			this.trail.push({ x: this.cx, y: this.cy });
			while (this.trail.length > MAZE_TRAIL_LENGTH) {
				this.trail.shift();
			}

			const leaving =
				(this.cx === 0 &&
					this.dx === -1 &&
					this.leftDoors.has(this.cy)) ||
				(this.cx === this.cols - 1 &&
					this.dx === 1 &&
					this.rightDoors.has(this.cy));
			if (!leaving) {
				this.turn();
			}
		}
	}

	/**
	 * Drops the single wanderer at the tapped cell and faces an open corridor.
	 */
	onTap(x: number, y: number, width: number, height: number): void {
		if (width <= 0 || height <= 0) return;
		this.seed(width, height);

		const w = width / this.cols;
		const h = height / this.rows;
		if (w <= 0 || h <= 0) return;

		this.cx = clamp(Math.floor(x / w), 0, this.cols - 1);
		this.cy = clamp(Math.floor(y / h), 0, this.rows - 1);
		this.step = 0;
		this.trail = [{ x: this.cx, y: this.cy }];
		this.travelling = true;
		this.restDelay = 0;

		const ways = DIRECTIONS.filter(([ddx, ddy]) =>
			this.isOpen(this.cx, this.cy, ddx, ddy),
		);
		const heading = this.pickRandom(ways) ?? [1, 0];
		this.dx = heading[0];
		this.dy = heading[1];
	}

	/**
	 * Builds a single compact SVG path string for all interior walls and the
	 * outer frame (minus the punched edge doors).
	 */
	buildWallsPath(width: number, height: number): string {
		if (width <= 0 || height <= 0) return "";
		const w = width / this.cols;
		const h = height / this.rows;
		const segments: string[] = [];

		for (let x = 0; x < this.cols; x++) {
			for (let y = 0; y < this.rows; y++) {
				if (this.right[x]![y]) {
					const px = formatCoord((x + 1) * w);
					segments.push(
						`M${px} ${formatCoord(y * h)}V${formatCoord((y + 1) * h)}`,
					);
				}
				if (this.down[x]![y]) {
					const py = formatCoord((y + 1) * h);
					segments.push(
						`M${formatCoord(x * w)} ${py}H${formatCoord((x + 1) * w)}`,
					);
				}
			}
		}

		// Outer frame minus doors so the openings remain legible as doors.
		for (let y = 0; y < this.rows; y++) {
			const y0 = formatCoord(y * h);
			const y1 = formatCoord((y + 1) * h);
			if (!this.leftDoors.has(y)) {
				segments.push(`M0 ${y0}V${y1}`);
			}
			if (!this.rightDoors.has(y)) {
				segments.push(`M${formatCoord(width)} ${y0}V${y1}`);
			}
		}

		segments.push(`M0 0H${formatCoord(width)}`);
		segments.push(`M0 ${formatCoord(height)}H${formatCoord(width)}`);

		return segments.join("");
	}

	/**
	 * Returns the current wanderer head and fading trail coordinates in screen space.
	 */
	getFrameState(width: number, height: number): MazeFrameState {
		const w = width / this.cols;
		const h = height / this.rows;
		const minDim = Math.min(w, h);
		const headRadius = minDim * 0.17;
		const trailRadius = minDim * 0.16;

		const trail: MazeDot[] = [];
		const count = this.trail.length;
		for (let i = 0; i < count; i++) {
			const cell = this.trail[i]!;
			const age = (i + 1) / count;
			trail.push({
				x: (cell.x + 0.5) * w,
				y: (cell.y + 0.5) * h,
				opacity: this.travelling ? MAZE_TRAIL_MAX_ALPHA * age * age : 0,
			});
		}

		return {
			travelling: this.travelling,
			headX: (this.cx + 0.5 + this.dx * this.step) * w,
			headY: (this.cy + 0.5 + this.dy * this.step) * h,
			headOpacity: this.travelling ? MAZE_HEAD_ALPHA : 0,
			headRadius,
			trailRadius,
			trail,
		};
	}
}
