import { useOutletContext } from "react-router";

import type { StudioDemo } from "./use-studio-demo";

export function useStudio() {
	return useOutletContext<StudioDemo>();
}
