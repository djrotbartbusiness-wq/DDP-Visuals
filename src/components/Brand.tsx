import type { CSSProperties } from 'react';

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ '--mark-size': `${size}px` } as CSSProperties}>
      <i />
      <b>DD</b>
    </span>
  );
}

export function Brand({ href = '#/' }: { href?: string }) {
  return (
    <a className="brand" href={href} aria-label="DD PROD VISUALS home">
      <BrandMark />
      <span className="brand__type">
        <strong>DD PROD</strong>
        <span>VISUALS</span>
      </span>
    </a>
  );
}

export function DevWatermark({ className = '', secret = false }: { className?: string; secret?: boolean }) {
  if (secret) {
    return (
      <button
        type="button"
        className={`dev-watermark dev-watermark--secret ${className}`}
        onClick={() => { window.location.hash = '#/admin'; }}
        title=" "
      >
        <i />
        developed by DJ ROTBART
      </button>
    );
  }
  return (
    <span className={`dev-watermark ${className}`}>
      <i />
      developed by DJ ROTBART
    </span>
  );
}
