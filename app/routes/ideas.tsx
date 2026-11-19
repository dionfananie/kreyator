import { useNavigate } from "react-router";

import { IdeaBatchGenerator } from "../features/studio/components/IdeaBatchGenerator";
import type { Route } from "./+types/ideas";
import { useStudio } from "../features/studio/use-studio";

export function meta(_args: Route.MetaArgs) {
	return [
		{ title: "Idea Generator | Kreyator" },
		{
			name: "description",
			content:
				"Generate a batch of short-video ideas for a topic and add the best ones to the production queue.",
		},
	];
}

export default function Ideas() {
	const studio = useStudio();
	const navigate = useNavigate();

	return (
		<IdeaBatchGenerator
			topic={studio.topic}
			platform={studio.platform}
			goal={studio.goal}
			contextInstruction={studio.contextInstruction}
			selectedStyleId={studio.selectedStyleId}
			selectedVoStyleId={studio.selectedVoStyleId}
			ideaBatchCount={studio.ideaBatchCount}
			ideas={studio.ideas}
			isGeneratingIdeas={studio.isGeneratingIdeas}
			ideasError={studio.ideasError}
			onTopicChange={studio.onTopicChange}
			onPlatformChange={studio.onPlatformChange}
			onGoalChange={studio.onGoalChange}
			onContextInstructionChange={studio.onContextInstructionChange}
			onStyleSelect={studio.onStyleSelect}
			onVoStyleSelect={studio.onVoStyleSelect}
			onIdeaBatchCountChange={studio.onIdeaBatchCountChange}
			onGenerateIdeas={studio.onGenerateIdeas}
			onQueueSelectedIdeas={(selected) => {
				studio.onQueueSelectedIdeas(selected);
				navigate("/");
			}}
			onOpenPreview={studio.onOpenPreview}
		/>
	);
}
