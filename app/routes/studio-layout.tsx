import { Outlet, redirect, useLoaderData } from "react-router";

import { getViewer } from "../../server/auth";
import { studioFeed } from "../../server/repositories/content";
import { getSettings } from "../../server/repositories/settings";
import { PublishDialog } from "../features/studio/components/PublishDialog";
import { StylePickerDialog } from "../features/studio/components/StylePickerDialog";
import { TopBar } from "../features/studio/components/TopBar";
import {
	SettingsContext,
	useSettingsState,
} from "../features/settings/use-settings";
import { useStudioApi } from "../features/studio/use-studio-api";
import type { Route } from "./+types/studio-layout";

export async function loader({ request, context }: Route.LoaderArgs) {
	const env = context.cloudflare.env;
	const viewer = await getViewer(env, request);
	if (!viewer) throw redirect("/login");
	const [settings, studio] = await Promise.all([
		getSettings(env.DB, viewer.user.id),
		studioFeed(env.DB, viewer.workspaceId),
	]);
	return { user: viewer.user, settings, studio };
}

const NOTICE_TONE = {
	ok: "border-emerald-500/40 text-emerald-200",
	err: "border-danger/50 text-danger-ink",
	warn: "border-amber-400/50 text-amber-200",
} as const;

export default function StudioLayout() {
	const { user, settings: initial, studio: initialFeed } = useLoaderData<typeof loader>();
	const studio = useStudioApi(initialFeed);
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
				Ide, naskah, storyboard, voice over ElevenLabs, video MP4, dan publish lewat
				Tebar sudah aktif.
			</p>
			<main className="flex min-h-0 flex-1 flex-col">
				<SettingsContext.Provider value={settings}>
					<Outlet context={studio} />
				</SettingsContext.Provider>
			</main>
			{studio.publishDialog && studio.publishDialogItems.length > 0 && (
				<PublishDialog
					key={studio.publishDialog.ids.join(",")}
					items={studio.publishDialogItems}
					initialMode={studio.publishDialog.mode}
					initialScheduledAt={studio.publishDialog.scheduledAt}
					onClose={studio.onClosePublish}
					onSubmit={studio.onSubmitPublish}
				/>
			)}
			{studio.previewRequest && (
				<StylePickerDialog
					request={studio.previewRequest}
					onClose={studio.onClosePreview}
					voices={studio.elevenLabsVoices}
					voicesFromAccount={studio.voicesFromAccount}
				/>
			)}
			{studio.notice && (
				<div
					role="status"
					aria-live="polite"
					className={`fixed bottom-4 left-1/2 z-50 flex max-w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 rounded-lg border bg-surface px-4 py-2.5 text-sm shadow-lg ${NOTICE_TONE[studio.notice.tone]}`}
				>
					<span className="flex-1">{studio.notice.msg}</span>
					<button
						type="button"
						onClick={studio.onDismissNotice}
						aria-label="Tutup pemberitahuan"
						className="cursor-pointer text-ink-muted hover:text-ink"
					>
						×
					</button>
				</div>
			)}
		</div>
	);
}
