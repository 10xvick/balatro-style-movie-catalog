import { useRef } from "react";
import { useFocusable } from "@noriginmedia/norigin-spatial-navigation";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
}

export interface FocusableSelectProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: SelectOption[];
  focusKey?: string;
  onArrowPress?: (direction: any) => boolean;
  className?: string;
  id?: string;
}

export const FocusableSelect = ({
  label,
  value,
  onChange,
  options,
  focusKey,
  onArrowPress,
  className = "",
  id,
}: FocusableSelectProps) => {
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const onArrowPressRef = useRef(onArrowPress);
  onArrowPressRef.current = onArrowPress;

  const { ref, focused, focusSelf } = useFocusable({
    focusKey,
    onEnterPress: () => {
      if (selectRef.current) {
        selectRef.current.focus();
        try {
          if (typeof selectRef.current.showPicker === "function") {
            selectRef.current.showPicker();
          } else {
            selectRef.current.click();
          }
        } catch {}
      }
    },
    onFocus: () => {
      // Do not force native focus if already focused, to avoid conflicting focus events
      if (document.activeElement !== selectRef.current) {
        selectRef.current?.focus();
      }
    },
    onArrowPress: (direction) => {
      if (onArrowPressRef.current) {
        return onArrowPressRef.current(direction);
      }
      return true;
    },
  });

  const selectId = id || (focusKey ? `select-${focusKey.toLowerCase()}` : undefined);

  return (
    <div
      ref={ref}
      data-focus-key={focusKey}
      onClick={() => {
        focusSelf();
        selectRef.current?.focus();
        try {
          selectRef.current?.showPicker?.();
        } catch {}
      }}
      className={`focusable-select-container tv-focus-target ${focused ? "focused" : ""} ${className}`}
    >
      <label htmlFor={selectId} className="focusable-select-label">
        {label}
      </label>
      <div className="focusable-select-inner">
        <select
          ref={selectRef}
          id={selectId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="focusable-select-native"
          tabIndex={-1}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="focusable-select-chevron" />
      </div>
    </div>
  );
};
