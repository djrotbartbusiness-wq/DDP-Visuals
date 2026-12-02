import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ChevronDown, MoveHorizontal } from 'lucide-react';

export function Field({
  label,
  hint,
  children,
  inline,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  inline?: boolean;
}) {
  return (
    <div className={`field ${inline ? 'field--inline' : ''}`}>
      <div className="field__label">
        <span>{label}</span>
        {hint ? <span className="field__hint">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function SquareSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  hint?: string;
}) {
  const formatted = format ? format(value) : Number.isInteger(value) ? `${value}` : value.toFixed(2);
  return (
    <Field label={label} hint={hint ?? formatted}>
      <input
        className="range"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}

export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  suffix,
  scrub = false,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  suffix?: string;
  /** Drag horizontally on the input to scrub the value. */
  scrub?: boolean;
}) {
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startValue: number;
    moved: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  const normalise = (raw: number) => {
    const stepped = Math.round(raw / step) * step;
    const decimals = step < 1 ? Math.min(6, Math.ceil(-Math.log10(step))) : 0;
    let next = Number(stepped.toFixed(decimals));
    if (typeof min === 'number') next = Math.max(min, next);
    if (typeof max === 'number') next = Math.min(max, next);
    return next;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrub || e.button !== 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startValue: Number.isFinite(value) ? value : 0,
      moved: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      setDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or already-released pointers can't be captured; dragging still works.
      }
    }
    e.preventDefault();
    const speed = e.shiftKey ? 0.2 : 1;
    onChange(normalise(drag.startValue + (dx / 2) * step * speed));
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDragging(false);
    if (drag.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <Field label={label}>
      <div
        className={`number-wrap ${scrub ? 'number-wrap--scrub' : ''} ${dragging ? 'is-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        title={scrub ? 'Drag horizontally to adjust · hold Shift for fine control' : undefined}
      >
        {scrub ? <MoveHorizontal size={12} className="number-scrub-grip" aria-hidden /> : null}
        <input
          className={`input ${scrub ? 'input--scrub' : ''}`}
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          readOnly={dragging}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {suffix ? <span className="number-suffix">{suffix}</span> : null}
      </div>
    </Field>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  const input = multiline ? (
    <textarea
      className="input input--area"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      rows={3}
    />
  ) : (
    <input
      className="input"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
  return label ? <Field label={label}>{input}</Field> : input;
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <div className="select-wrap">
        <select className="input select" value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown size={13} className="select-chevron" />
      </div>
    </Field>
  );
}

export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} hint={value.replace('#', '').toUpperCase()}>
      <div className="color-row">
        <label className="color-swatch" style={{ background: value }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        </label>
        <input
          className="input input--hex"
          value={value.toUpperCase()}
          onChange={(e) => {
            const v = e.target.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(v) || /^#[0-9a-fA-F]{3}$/.test(v)) onChange(v);
            else if (/^[0-9a-fA-F]{6}$/.test(v)) onChange(`#${v}`);
          }}
        />
      </div>
    </Field>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      className={`toggle-row ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-row__text">
        <span>{label}</span>
        {hint ? <span className="toggle-row__hint">{hint}</span> : null}
      </span>
      <span className="toggle" aria-hidden="true">
        <span className="toggle__dot" />
      </span>
    </button>
  );
}

export function Divider({ label }: { label?: string }) {
  return (
    <div className="divider">
      {label ? <span>{label}</span> : null}
      <i />
    </div>
  );
}
