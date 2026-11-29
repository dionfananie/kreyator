import { useNavigate, useSearchParams } from "react-router";

import { ContentReview } from "../features/studio/components/ContentReview";
import { useStudio } from "../features/studio/use-studio";
import type { Route } from "./+types/review";

export function meta(_args: Route.MetaArgs) {
	return [
		{ title: "Content Review | Kreyator" },
		{
			name: "description",
			content:
				"Review rendered videos, captions, and covers, then approve and publish them.",
		},
	];
}

export default function Review() {
	const studio = useStudio();
	const navigate = useNavigate();
	const [params] = useSearchParams();

	return (
		<ContentReview
			focusId={params.get("item")}
			items={studio.items}
			busy={Boolean(studio.runningBatch)}
			onUpdatePublishKit={studio.onUpdatePublishKit}
			onToggleApprove={studio.onToggleApprove}
			onPublishItem={studio.onPublishItem}
			onPublishItems={studio.onPublishItems}
			onSchedulePublish={studio.onSchedulePublish}
			onSchedulePublishItems={studio.onSchedulePublishItems}
			onRequestChanges={studio.onStartItemAutomation}
			onGoToDashboard={() => navigate("/")}
			onGenerateCaption={studio.onGenerateCaption}
			onSaveScript={studio.onSaveScript}
			onRewriteScript={studio.onRewriteScript}
			onApproveAndRebuild={(id) => studio.onApproveScripts([id], true)}
			onSetCoverTime={studio.onSetCoverTime}
			onRegenerateVoice={studio.onRegenerateVoice}
			onSelectVoiceTake={studio.onSelectVoiceTake}
			onRerender={studio.onRerender}
			voiceNameOf={(voiceId) => studio.elevenLabsVoices.find((v) => v.voiceId === voiceId)?.name}
			onOpenVoiceStyle={(item) => {
				studio.onReloadVoices();
				studio.onOpenPreview({
					tab: "vo",
					styleId: item.styleId,
					voStyleId: item.voStyleId,
					elevenLabsVoiceId: item.elevenLabsVoiceId,
					targetTitle: `Voice style: ${item.title}`,
					applyButtonLabel: "Pakai voice style ini",
					onApplyStyle: (styleId) => studio.onChangeItemStyle(item.id, styleId),
					onApplyVoStyle: (voStyleId, voiceId, voiceName) =>
						studio.onChangeItemVoStyle(item.id, voStyleId, voiceId, voiceName),
				});
			}}
		/>
	);
}
