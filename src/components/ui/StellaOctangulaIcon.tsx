import Svg, { G, Line, Polygon } from "react-native-svg";

interface StellaOctangulaIconProps {
	size?: number;
	color?: string;
	strokeWidth?: number;
	innerOpacity?: number;
}

/**
 * 3D stellated octahedron (Stella Octangula) with faceted shading and distinct
 * foreground Y-ribs so it reads as a 3D polyhedron rather than a flat hexagram.
 */
export function StellaOctangulaIcon({
	size = 28,
	color = "#f5f5f5",
	strokeWidth = 3.0,
	innerOpacity = 0.45,
}: StellaOctangulaIconProps) {
	return (
		<Svg
			width={size}
			height={size}
			viewBox="0 0 100 100"
			fill="none"
			accessibilityLabel="Stella Octangula emblem">
			{/* Subtle 3D polyhedral facet shading */}
			<Polygon
				points="12,28 88,28 50,48"
				fill={color}
				fillOpacity={0.12}
			/>
			<Polygon
				points="12,28 50,48 50,94"
				fill={color}
				fillOpacity={0.06}
			/>
			<Polygon
				points="37,28 63,28 50,48"
				fill={color}
				fillOpacity={0.18}
			/>

			{/* Rear octahedron struts */}
			<G
				stroke={color}
				strokeWidth={Math.max(1.8, strokeWidth * 0.65)}
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity={innerOpacity}>
				<Line x1="50" y1="6" x2="50" y2="48" />
				<Line x1="12" y1="72" x2="50" y2="48" />
				<Line x1="88" y1="72" x2="50" y2="48" />
				<Line x1="37" y1="28" x2="50" y2="48" />
				<Line x1="63" y1="28" x2="50" y2="48" />
			</G>

			{/* Front tetrahedron Y-ribs meeting the central apex */}
			<G
				stroke={color}
				strokeWidth={Math.max(2.2, strokeWidth * 0.92)}
				strokeLinecap="round"
				strokeLinejoin="round"
				opacity={0.95}>
				<Line x1="12" y1="28" x2="50" y2="48" />
				<Line x1="88" y1="28" x2="50" y2="48" />
				<Line x1="50" y1="48" x2="50" y2="94" />
			</G>

			{/* Interpenetrating equilateral tetrahedra silhouettes */}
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
