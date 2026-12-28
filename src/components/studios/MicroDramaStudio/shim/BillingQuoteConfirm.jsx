'use client';

// Stands in for aid-studio's components/common/BillingQuoteConfirm: every paid button in the copied
// views is wrapped in this. The first click only asks our gateway for the cost; Confirm runs it.
import React, { createContext, useContext, useState } from 'react';
import { Button, Modal, Space } from 'antd';
import { price } from '../parts.jsx';

export const StudioContext = createContext(null);

/** `resolveRequest` returns `{ action, ids, warning }` (our adapters build it); `onConfirm` runs it. */
export function BillingQuoteConfirm({ children, resolveRequest, onConfirm, disabled }) {
  const studio = useContext(StudioContext);
  const [quote, setQuote] = useState(null);
  const [asking, setAsking] = useState(false);
  // A quote is only good for the project it was made for.
  const shown = quote && quote.project === studio.project ? quote : null;

  async function ask(e) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || studio.running || asking) return;
    setAsking(true);
    const request = await resolveRequest();
    try {
      setQuote(await studio.estimate(request.action, request.ids));
    } catch (error) {
      setQuote({ total: null, items: request.ids?.length, failed: error.message, project: studio.project });
    } finally {
      setAsking(false);
    }
  }

  return (
    <>
      <span style={{ display: 'contents' }} data-help-text="Shows the cost first. Nothing is charged until you confirm." onClickCapture={ask}>{children}</span>
      {shown && (
        // Kept out of the wrapped button's layout: the views place these buttons in tight footers.
        <Modal open title="Cost" footer={null} width={360} centered getContainer={false} onCancel={() => setQuote(null)}
          rootClassName="md-cost" styles={{ wrapper: { zIndex: 210 }, mask: { zIndex: 210 } }}>
          <p>{shown.failed ? `Cost unknown: ${shown.failed}` : shown.items === 0 ? 'Nothing left to do' : price(shown)}</p>
          <Space>
            {shown.items !== 0 && (
              <Button type="primary" size="small" disabled={studio.running} data-help-text="Runs it now on your MuAPI key."
                onClick={() => { setQuote(null); onConfirm(); }}>Confirm</Button>
            )}
            <Button size="small" data-help-text="Closes without running anything." onClick={() => setQuote(null)}>Cancel</Button>
          </Space>
        </Modal>
      )}
    </>
  );
}
