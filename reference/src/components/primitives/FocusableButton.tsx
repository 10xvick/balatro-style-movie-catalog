import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useFocusable, setFocus } from "@noriginmedia/norigin-spatial-navigation";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tab"
  | "ghost"
  | "server"
  | "danger"
  | "option"
  | "pill";

export interface FocusableButtonProps {
  onPress?: () => void;
  onFocus?: () => void;
  onArrowPress?: (direction: any) => boolean;
  children?: ReactNode;
  label?: ReactNode;
  icon?: ReactNode;
  badge?: ReactNode;
  active?: boolean;
  className?: string;
  style?: React.CSSProperties;
  variant?: ButtonVariant;
  focusKey?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  focusableWhenDisabled?: boolean;
  type?: "button" | "submit" | "reset";
  "aria-label"?: string;
  title?: string;
}

export const FocusableButton = ({
  onPress,
  onFocus,
  onArrowPress,
  children,
  label,
  icon,
  badge,
  active = false,
  className = "",
  style,
  variant = "primary",
  focusKey,
  autoFocus = false,
  disabled = false,
  focusableWhenDisabled = false,
  type = "button",
  "aria-label": ariaLabel,
  title,
}: FocusableButtonProps) => {
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;

  const onArrowPressRef = useRef(onArrowPress);
  onArrowPressRef.current = onArrowPress;

  const { ref, focused, focusKey: currentKey } = useFocusable({
    focusKey,
    focusable: focusableWhenDisabled || !disabled,
    onEnterPress: () => {
      if (!disabled && onPressRef.current) onPressRef.current();
    },
    onFocus: () => {
      if (onFocusRef.current) onFocusRef.current();
    },
    onArrowPress: (direction: any) => {
      if (onArrowPressRef.current) {
        return onArrowPressRef.current(direction);
      }
      return true;
    },
  });

  useEffect(() => {
    if (autoFocus && currentKey) {
      setFocus(currentKey);
    }
  }, [autoFocus, currentKey]);

  return (
    <button
      ref={ref}
      type={type}
      title={title}
      aria-label={ariaLabel || title}
      data-focus-key={focusKey || currentKey}
      disabled={focusableWhenDisabled ? undefined : (disabled || undefined)}
      aria-disabled={disabled ? "true" : undefined}
      style={style}
      onClick={() => {
        if (!disabled && onPressRef.current) onPressRef.current();
      }}
      className={`btn btn-${variant} tv-focus-target ${focused ? "focused" : ""} ${active ? "active" : ""} ${className}`.trim()}
    >
      {icon && <span className="btn-icon">{icon}</span>}
      {label}
      {children}
      {badge && <span className="btn-badge">{badge}</span>}
    </button>
  );
};
