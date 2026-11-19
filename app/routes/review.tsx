import { useNavigate } from "react-router";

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

	return (
		<ContentReview
			items={studio.items}
			busy={Boolean(studio.runningBatch) || Boolean(studio.automatingItemId)}
			onUpdatePublishKit={studio.onUpdatePublishKit}
			onToggleApprove={studio.onToggleApprove}
			onPublishItem={studio.onPublishItem}
			onPublishItems={studio.onPublishItems}
			onSchedulePublish={studio.onSchedulePublish}
			onSchedulePublishItems={studio.onSchedulePublishItems}
			onRequestChanges={studio.onStartItemAutomation}
			onGoToDashboard={() => navigate("/")}
		/>
	);
}
