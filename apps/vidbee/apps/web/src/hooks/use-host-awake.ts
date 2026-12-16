// [host patch] React side of lib/host-idle.ts: whether this page may reach the server for its own sake right now.
import { useEffect, useState } from "react";
import { pageIdleTracker } from "../lib/host-idle";

export const useHostAwake = (): boolean => {
	const [awake, setAwake] = useState(() => pageIdleTracker().isAwake());
	useEffect(() => {
		const tracker = pageIdleTracker();
		setAwake(tracker.isAwake());
		return tracker.subscribe(setAwake);
	}, []);
	return awake;
};
