import React from 'react';
export const Button = ({ children, onClick, disabled, loading, secondary: _secondary, className }: { children?: React.ReactNode; onClick?: () => void; disabled?: boolean; loading?: boolean; secondary?: boolean; className?: string }) => (
  <button type="button" className={className} disabled={disabled || loading} onClick={onClick}>{children}</button>
);
