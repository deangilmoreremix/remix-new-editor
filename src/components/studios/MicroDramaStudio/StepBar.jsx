'use client';

// Adapter for aid-studio's CreateFlowStepStrip (aid/, MIT). Without a saved project only Settings is open.
import React from 'react';
import { CreateFlowStepStrip } from './aid/components/create/create-flow-shell/CreateFlowStepStrip';
import AidRoot from './aidViews/AidRoot.jsx';

// The keys their strip uses to show a spinner, per gateway action.
const KEYS = { Assets: 'scene-character', Storyboard: 'storyboard-script', Video: 'storyboard-video', Voice: 'dubbing' };

export default function StepBar({ steps, step, done, action, locked, onStep }) {
  return (
    <AidRoot>
      <div className="create-page"> {/* their sheets style the strip's slider under this class */}
      <CreateFlowStepStrip
        displaySteps={steps.map((name) => ({ key: KEYS[name] || name, title: name, description: name }))}
        flowStepIndex={steps.indexOf(step)}
        stepStatus={steps.map((name) => (done[name] ? 'completed' : 'pending'))}
        unlockedStepIndex={locked ? 0 : steps.length - 1}
        stepRealIndex={(key) => steps.findIndex((name) => (KEYS[name] || name) === key)}
        isConnectorTrailDone={() => false}
        isPillDisabled={(i) => locked && i > 0}
        sceneCharacterGenerating={action === 'assets' || action === 'images'}
        storyboardScriptGenerating={action === 'storyboard' || action === 'frames'}
        storyboardVideoGenerating={action === 'videos'}
        dubbingGenerating={action === 'voices' || action === 'lipsync'}
        onPillClick={(i) => onStep(steps[i])}
        onPillIntent={() => {}}
      />
      </div>
    </AidRoot>
  );
}
