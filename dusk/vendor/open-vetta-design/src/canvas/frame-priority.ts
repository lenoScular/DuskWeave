type Box = { x: number; y: number; width: number; height: number };

/** The overscan rectangle is for layout, not admission to the two live iframe slots. */
export function visibleFrames(frames: readonly (Box & { id: string })[], view: Box): string[] {
	const hits: { id: string; area: number }[] = [];
	for (const frame of frames) {
		const width = Math.min(view.x + view.width, frame.x + frame.width) - Math.max(view.x, frame.x);
		const height = Math.min(view.y + view.height, frame.y + frame.height) - Math.max(view.y, frame.y);
		if (width > 0 && height > 0) hits.push({ id: frame.id, area: width * height });
	}
	return hits.sort((a, b) => b.area - a.area).map((hit) => hit.id);
}

export function prioritizeFrames(ids: readonly string[], deferred: readonly string[]): readonly string[] {
	if (!deferred.length) return ids;
	const pending = new Set(ids);
	for (const id of deferred) if (pending.delete(id)) pending.add(id);
	return [...pending];
}
