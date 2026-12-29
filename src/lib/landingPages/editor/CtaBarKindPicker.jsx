import React from 'react';
import { createUsePuck } from '@page-editor/core';
import { CtaKindPicker } from './CtaKindFields.jsx';

const usePuck = createUsePuck();
/** The bottom bar's button type, with an inline error for the link typed in the selected section. Only works inside the editor. */
export default function CtaBarKindPicker({ value, onChange, name }) {
  const url = usePuck((s) => String(s.selectedItem?.props?.url ?? ''));
  return <CtaKindPicker id={name || 'ctabar'} kind={value} url={url} onPick={onChange} />;
}
