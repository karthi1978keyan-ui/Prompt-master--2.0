import React from 'react';
import { StudioComingSoonView } from '../components/layout/StudioComingSoonView';
import type { InspectorTab, MobileSection } from '../types/prompt';
import type { StudioId } from '../types/studio';
import { ChatStudio } from './chat/ChatStudio';
import { CodingStudio } from './coding/CodingStudio';
import { LearningStudio } from './learning/LearningStudio';
import {
  PromptLabStudio,
  type PromptLabControllerProps,
} from './prompt-lab/PromptLabStudio';
import { getStudioById } from './registry';
import { WritingStudio } from './writing/WritingStudio';

function createComingSoonWorkspace(
  studioId: Exclude<StudioId, 'prompt-lab' | 'chat' | 'writing' | 'coding' | 'learning'>
): React.FC {
  const studio = getStudioById(studioId);
  const ComingSoonWorkspace: React.FC = () => (
    <StudioComingSoonView studio={studio} />
  );
  ComingSoonWorkspace.displayName = `${studio.shortName}ComingSoonWorkspace`;
  return ComingSoonWorkspace;
}

export const DocumentsStudioWorkspace = createComingSoonWorkspace('documents');
export const CreativeStudioWorkspace = createComingSoonWorkspace('creative');
export const WorkflowStudioWorkspace = createComingSoonWorkspace('workflow');

export interface RenderStudioWorkspaceProps {
  studioId: StudioId;
  promptLabProps: PromptLabControllerProps;
}

const PLANNED_STUDIO_COMPONENTS: Record<
  Exclude<StudioId, 'prompt-lab' | 'chat' | 'writing' | 'coding' | 'learning'>,
  React.FC
> = {
  documents: DocumentsStudioWorkspace,
  creative: CreativeStudioWorkspace,
  workflow: WorkflowStudioWorkspace,
};

export const StudioWorkspaceView: React.FC<RenderStudioWorkspaceProps> = ({
  studioId,
  promptLabProps,
}) => {
  if (studioId === 'prompt-lab') {
    return <PromptLabStudio {...promptLabProps} />;
  }
  if (studioId === 'chat') {
    return <ChatStudio />;
  }
  if (studioId === 'writing') {
    return <WritingStudio />;
  }
  if (studioId === 'coding') {
    return <CodingStudio />;
  }
  if (studioId === 'learning') {
    return <LearningStudio />;
  }

  const PlannedWorkspace = PLANNED_STUDIO_COMPONENTS[studioId];
  return <PlannedWorkspace />;
};

export type { InspectorTab, MobileSection };
