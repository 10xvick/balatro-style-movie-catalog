import React, { useRef, useEffect } from "react";
import { useFocusable, setFocus } from "@noriginmedia/norigin-spatial-navigation";
import {
  isArrowUp,
  isArrowDown,
  isArrowLeft,
  isArrowRight,
  isEnterKey,
} from "../../utils/tvKeys";
import { nativeBridge } from "../../services/nativeBridge";

export interface FocusableInputProps {
  focusKey: string;
  value: string;
  onChange: (val: string) => void;
  onEnter?: () => void;
  onArrowDown?: () => void;
  onArrowUp?: () => void;
  onArrowLeft?: () => boolean | void;
  onArrowRight?: () => boolean | void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  autoFocus?: boolean;
  type?: string;
  inputMode?: "none" | "text" | "tel" | "url" | "email" | "numeric" | "decimal" | "search";
  pattern?: string;
}

export const FocusableInput: React.FC<FocusableInputProps> = ({
  focusKey,
  value,
  onChange,
  onEnter,
  onArrowDown,
  onArrowUp,
  onArrowLeft,
  onArrowRight,
  placeholder = "",
  className = "",
  inputClassName = "",
  autoFocus = false,
  type = "text",
  inputMode,
  pattern,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const onEnterRef = useRef(onEnter);
  onEnterRef.current = onEnter;

  const onArrowDownRef = useRef(onArrowDown);
  onArrowDownRef.current = onArrowDown;

  const onArrowUpRef = useRef(onArrowUp);
  onArrowUpRef.current = onArrowUp;

  const onArrowLeftRef = useRef(onArrowLeft);
  onArrowLeftRef.current = onArrowLeft;

  const onArrowRightRef = useRef(onArrowRight);
  onArrowRightRef.current = onArrowRight;

  const { ref, focused } = useFocusable({
    focusKey,
    onFocus: () => {
      inputRef.current?.focus();
    },
    onEnterPress: () => {
      inputRef.current?.focus();
      onEnterRef.current?.();
    },
    onArrowPress: (direction) => {
      if (direction === "down" && onArrowDownRef.current) {
        inputRef.current?.blur();
        nativeBridge.hideKeyboard();
        setTimeout(() => {
          onArrowDownRef.current?.();
        }, 0);
        return false;
      }
      if (direction === "up" && onArrowUpRef.current) {
        inputRef.current?.blur();
        nativeBridge.hideKeyboard();
        setTimeout(() => {
          onArrowUpRef.current?.();
        }, 0);
        return false;
      }
      if (direction === "left" && onArrowLeftRef.current) {
        inputRef.current?.blur();
        nativeBridge.hideKeyboard();
        setTimeout(() => {
          onArrowLeftRef.current?.();
        }, 0);
        return false;
      }
      if (direction === "right" && onArrowRightRef.current) {
        inputRef.current?.blur();
        nativeBridge.hideKeyboard();
        setTimeout(() => {
          onArrowRightRef.current?.();
        }, 0);
        return false;
      }
      return true;
    },
  });

  useEffect(() => {
    if (focused) {
      inputRef.current?.focus();
    } else {
      inputRef.current?.blur();
      nativeBridge.hideKeyboard();
    }
  }, [focused]);

  return (
    <div
      ref={ref}
      data-focus-key={focusKey}
      className={`focusable-input-wrapper tv-focus-target ${focused ? "focused" : ""} ${className}`}
      onClick={() => {
        setFocus(focusKey);
        inputRef.current?.focus();
      }}
    >
      <input
        ref={inputRef}
        type={type}
        inputMode={inputMode}
        pattern={pattern}
        data-focus-key={focusKey}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (isArrowDown(e)) {
            if (onArrowDownRef.current) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent?.stopImmediatePropagation?.();
              inputRef.current?.blur();
              nativeBridge.hideKeyboard();
              setTimeout(() => {
                onArrowDownRef.current?.();
              }, 0);
            }
          } else if (isArrowUp(e)) {
            if (onArrowUpRef.current) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent?.stopImmediatePropagation?.();
              inputRef.current?.blur();
              nativeBridge.hideKeyboard();
              setTimeout(() => {
                onArrowUpRef.current?.();
              }, 0);
            }
          } else if (isArrowRight(e)) {
            if (onArrowRightRef.current) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent?.stopImmediatePropagation?.();
              inputRef.current?.blur();
              nativeBridge.hideKeyboard();
              setTimeout(() => {
                onArrowRightRef.current?.();
              }, 0);
            }
          } else if (isArrowLeft(e)) {
            if (onArrowLeftRef.current) {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent?.stopImmediatePropagation?.();
              inputRef.current?.blur();
              nativeBridge.hideKeyboard();
              setTimeout(() => {
                onArrowLeftRef.current?.();
              }, 0);
            }
          } else if (isEnterKey(e)) {
            e.preventDefault();
            e.stopPropagation();
            e.nativeEvent?.stopImmediatePropagation?.();
            onEnterRef.current?.();
          }
        }}
        className={inputClassName}
        autoFocus={autoFocus}
      />
    </div>
  );
};
