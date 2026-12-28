'use client';

// The root the copied aid-studio views render under. Their stylesheets are scoped to `.aid-studio`
// (see scripts/build-microdrama-aid-css.mjs) and antd popups are kept inside it, so nothing leaks.
import React, { useCallback, useRef } from 'react';
import { ConfigProvider, theme } from 'antd';
import { StudioContext } from '../shim/BillingQuoteConfirm.jsx';
import '../aid.scoped.css';
import './aid-host.css';

export default function AidRoot({ studio = null, children }) {
  const root = useRef(null);
  const container = useCallback(() => root.current || document.body, []);
  return (
    <StudioContext.Provider value={studio}>
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }} getPopupContainer={container}>
        <div ref={root} className="aid-studio app-shell-create" data-aid-ui="v10" data-v10-theme="graphite" data-theme="dark">{children}</div>
      </ConfigProvider>
    </StudioContext.Provider>
  );
}
