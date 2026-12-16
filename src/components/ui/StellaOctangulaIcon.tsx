import Svg, { G, Line, Polygon } from "react-native-svg";

interface StellaOctangulaIconProps {
	size?: number;
	color?: string;
	strokeWidth?: number;
	innerOpacity?: number;
}

/**
 * 2D projection of the Stella Octangula (compound of two tetrahedra),
 * rendered cleanly at both compact navbar sizes (18–24px) and feature marks.
 */
export function StellaOctangulaIcon({
	size = 24,
	color = "#edeaf2",
	strokeWidth = 3.6,
	innerOpacity = 0.55,
}: StellaOctangulaIconProps) {
	return (
		<Svg
			width={size}
			height={size}
			viewBox="0 0 100 100"
			fill="none"
			accessibilityLabel="Stella Octangula emblem">
			{/* Subtle back-facet octahedron geometry */}
			<G
				stroke={color}
				strokeWidth={Math.max(2.2, strokeWidth * 0.72)}
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity={innerOpacity}>
				<Line x1="50" y1="6" x2="50" y2="48" />
				<Line x1="12" y1="72" x2="50" y2="48" />
				<Line x1="88" y1="72" x2="50" y2="48" />
				<Line x1="37" y1="28" x2="50" y2="48" />
				<Line x1="63" y1="28" x2="50" y2="48" />
			</G>

			{/* Front tetrahedron inner ribs meeting the central apex */}
			<G
				stroke={color}
				strokeWidth={Math.max(2.4, strokeWidth * 0.8)}
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity={Math.min(1, innerOpacity + 0.2)}>
				<Line x1="12" y1="28" x2="50" y2="48" />
				<Line x1="88" y1="28" x2="50" y2="48" />
				<Line x1="50" y1="48" x2="50" y2="94" />
			</G>

			{/* Interpenetrating equilateral triangles (hexagram silhouette) */}
			<Polygon
				points="50,6 88,72 12,72"
				stroke={color}
				strokeWidth={strokeWidth}
				strokeLinejoin="round"
				fill="none"
			/>
			<Polygon
				points="50,94 88,28 12,28"
				stroke={color}
				strokeWidth={strokeWidth}
				strokeLinejoin="round"
				fill="none"
			/>
		</Svg>
	);
}
