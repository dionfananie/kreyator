import { useOutletContext } from "react-router";

import type { Studio } from "./use-studio-api";

export function useStudio() {
	return useOutletContext<Studio>();
}
