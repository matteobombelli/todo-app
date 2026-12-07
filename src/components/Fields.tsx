import { useEffect, useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

/**
 * A textarea that grows with what's typed, from `rows` lines, instead of scrolling inside itself
 * or showing a resize handle. (CSS field-sizing does this where it's supported; this covers the rest.)
 */
export function TextArea({ rows = 2, value, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const el = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = el.current;
    if (!t || CSS.supports("field-sizing", "content")) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [value]);
  return <textarea ref={el} rows={rows} value={value} {...props} />;
}

/** An on/off switch: a native checkbox with the switch role, drawn as a track and thumb. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <span className="switch">
      <input
        type="checkbox"
        role="switch"
        className="switch__input"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch__track" aria-hidden="true" />
    </span>
  );
}

/**
 * Why an editor can't save, with the way out: editors save as they close, so closing keeps trying,
 * and Discard leaves without fixing the form. Scrolls into view, as the form is often taller than
 * its sheet and the message would otherwise appear off screen.
 */
export function SaveError({ error, onDiscard }: { error: string; onDiscard: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    el.current?.scrollIntoView({ block: "center" });
  }, [error]);
  return (
    <div ref={el} className="form__error" role="alert">
      <p>{error}</p>
      <button type="button" className="button--plain" onClick={onDiscard}>
        Discard changes
      </button>
    </div>
  );
}
