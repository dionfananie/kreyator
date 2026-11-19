import { Outlet, redirect, useLoaderData } from "react-router";

import { getViewer } from "../../server/auth";
import { getSettings } from "../../server/repositories/settings";
import { StylePickerDialog } from "../features/studio/components/StylePickerDialog";
import { TopBar } from "../features/studio/components/TopBar";
import {
	SettingsContext,
	useSettingsState,
} from "../features/settings/use-settings";
import { useStudioDemo } from "../features/studio/use-studio-demo";
import type { Route } from "./+types/studio-layout";

export async function loader({ request, context }: Route.LoaderArgs) {
	const env = context.cloudflare.env;
	const viewer = await getViewer(env, request);
	if (!viewer) throw redirect("/login");
	return {
		user: viewer.user,
		settings: await getSettings(env.DB, viewer.user.id),
	};
}

export default function StudioLayout() {
	const { user, settings: initial } = useLoaderData<typeof loader>();
	const studio = useStudioDemo();
	const settings = useSettingsState(user, initial, (d) =>
		studio.onApplyDefaults(d.tpl, d.voStyleId, d.plats),
	);

	return (
		<div className="flex h-dvh flex-col">
			<TopBar />
			<p
				role="status"
				className="shrink-0 border-b border-line bg-surface px-4 py-2 text-center text-xs text-ink-muted sm:px-5"
			>
				Dashboard, Ideas, and Content Review still use sample data. Settings
				are saved to your account.
			</p>
			<main className="flex min-h-0 flex-1 flex-col">
				<SettingsContext.Provider value={settings}>
					<Outlet context={studio} />
				</SettingsContext.Provider>
			</main>
			{studio.previewRequest && (
				<StylePickerDialog
					request={studio.previewRequest}
					onClose={studio.onClosePreview}
				/>
			)}
		</div>
	);
}
