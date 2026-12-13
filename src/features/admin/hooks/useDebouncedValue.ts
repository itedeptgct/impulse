import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delayMs = 250): T {
	const [debouncedValue, setDebouncedValue] = useState(value);
	const isCleared = typeof value === "string" && value === "";

	useEffect(() => {
		const timer = setTimeout(
			() => {
				setDebouncedValue(value);
			},
			isCleared ? 0 : delayMs,
		);
		return () => clearTimeout(timer);
	}, [value, delayMs, isCleared]);

	return isCleared ? value : debouncedValue;
}
