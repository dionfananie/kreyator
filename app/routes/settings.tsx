import { SettingsPage } from "../features/settings/components/SettingsPage";
import { useStudio } from "../features/studio/use-studio";
import type { Route } from "./+types/settings";

export function meta(_args: Route.MetaArgs) {
	return [
		{ title: "Settings | Kreyator" },
		{
			name: "description",
			content:
				"Connect LLMs, voice and social accounts, and set defaults for new projects.",
		},
	];
}

export default function Settings() {
	const studio = useStudio();
	return <SettingsPage projectCount={studio.items.length} />;
}
