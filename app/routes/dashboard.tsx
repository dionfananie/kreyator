import { useNavigate } from "react-router";

import { WorkflowOverview } from "../features/studio/components/WorkflowOverview";
import type { Route } from "./+types/dashboard";
import { useStudio } from "../features/studio/use-studio";

export function meta(_args: Route.MetaArgs) {
	return [
		{ title: "Workflow Overview | Kreyator" },
		{
			name: "description",
			content:
				"Track every short video from idea to published, and run each stage across the whole queue.",
		},
	];
}

export default function Dashboard() {
	const studio = useStudio();
	const navigate = useNavigate();

	return (
		<WorkflowOverview
			items={studio.items}
			runningBatch={studio.runningBatch}
			defaultVoStyleId={studio.defaultVoStyleId}
			elevenLabsVoices={studio.elevenLabsVoices}
			onDefaultVoStyleChange={studio.onDefaultVoStyleChange}
			onToggleApprove={studio.onToggleApprove}
			onRemoveItem={studio.onRemoveItem}
			onChangeItemStyle={studio.onChangeItemStyle}
			onChangeItemVoStyle={studio.onChangeItemVoStyle}
			onApplyBulkStyles={studio.onApplyBulkStyles}
			onUpdatePublishSettings={studio.onUpdatePublishSettings}
			onApplyBulkPublishSettings={studio.onApplyBulkPublishSettings}
			onStartItemAutomation={studio.onStartItemAutomation}
			onStartBulkAutomation={studio.onStartBulkAutomation}
			onGoToIdeaGenerator={() => navigate("/ideas")}
			onOpenItem={(id) => navigate(`/review?item=${encodeURIComponent(id)}`)}
			onStopItem={studio.onStopItem}
			onApproveScripts={studio.onApproveScripts}
			onRewriteScript={studio.onRewriteScript}
			onOpenPreview={studio.onOpenPreview}
		/>
	);
}
