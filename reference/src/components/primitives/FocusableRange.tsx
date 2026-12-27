import React, { useRef } from "react";
import { useFocusable } from "@noriginmedia/norigin-spatial-navigation";

export interface FocusableRangeProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
  formatValue?: (val: number) => string;
  focusKey?: string;
  onArrowPress?: (direction: any) => boolean;
  className?: string;
  ariaLabel?: string;
  id?: string;
}

export const FocusableRange: React.FC<FocusableRangeProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  formatValue,
  focusKey,
  onArrowPress,
  className = "",
  ariaLabel,
  id,
}) => {
  const rangeRef = useRef<HTMLInputElement | null>(null);
  const onArrowPressRef = useRef(onArrowPress);
  onArrowPressRef.current = onArrowPress;

  const { ref, focused, focusSelf } = useFocusable({
    focusKey,
    onFocus: () => {
      if (document.activeElement !== rangeRef.current) {
        rangeRef.current?.focus();
      }
    },
    onArrowPress: (direction) => {
      if (direction === "left") {
        if (value > min) {
          const next = Math.max(min, value - step);
          onChange(next);
          return false;
        }
        // At minimum boundary: allow onArrowPress to exit to sidebar
        if (onArrowPressRef.current) {
          const handled = onArrowPressRef.current(direction);
          if (handled === false) return false;
        }
        return false;
      }
      if (direction === "right") {
        const next = Math.min(max, value + step);
        onChange(next);
        return false;
      }
      if (onArrowPressRef.current) {
        const handled = onArrowPressRef.current(direction);
        if (handled === false) return false;
      }
      return true;
    },
  });

  const rangeId = id || (focusKey ? `range-${focusKey.toLowerCase()}` : undefined);

  return (
    <div
      ref={ref}
      data-focus-key={focusKey}
      onClick={() => {
        focusSelf();
        rangeRef.current?.focus();
      }}
      className={`focusable-range-container tv-focus-target ${focused ? "focused" : ""} ${className}`}
      tabIndex={0}
      role="slider"
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-label={ariaLabel || label}
    >
      <input
        ref={rangeRef}
        id={rangeId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const val = Number(e.target.value);
          if (!isNaN(val)) onChange(val);
        }}
        className="focusable-range-native"
        tabIndex={-1}
        aria-label={ariaLabel || label}
      />
      <div className="focusable-range-badge">
        {formatValue ? formatValue(value) : value}
      </div>
    </div>
  );
};
