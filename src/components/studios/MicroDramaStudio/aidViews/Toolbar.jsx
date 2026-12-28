'use client';

// The toolbar above each list. aid-studio's own is part of its store-bound screens, so this is ours,
// using their class names and antd buttons.
import React from 'react';
import { Button, Segmented } from 'antd';
import { BillingQuoteConfirm } from '../shim/BillingQuoteConfirm.jsx';

export function Paid({ studio, label, action, ids }) {
  return (
    <BillingQuoteConfirm resolveRequest={() => ({ action, ids })} onConfirm={() => studio.run(action, { ids })}>
      <Button size="small" className="storyboard-action-btn" disabled={studio.running}>{label}</Button>
    </BillingQuoteConfirm>
  );
}

export default function Toolbar({ mode, onMode, progress, children }) {
  return (
    <div className="storyboard-toolbar">
      <div className="storyboard-toolbar-left">
        {onMode && <Segmented data-help-text="Shows the shots as a list or as cards." className="storyboard-view-toggle" value={mode} onChange={onMode} options={[{ value: 'list', label: 'List' }, { value: 'card', label: 'Cards' }]} />}
        <div className="storyboard-progress"><span>{progress}</span></div>
      </div>
      <div className="storyboard-toolbar-right">{children}</div>
    </div>
  );
}
