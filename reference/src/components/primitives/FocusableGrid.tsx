import React from "react";
import { useFocusable, FocusContext } from "@noriginmedia/norigin-spatial-navigation";

export interface FocusableGridProps {
  id?: string;
  focusKey?: string;
  columns?: number;
  gap?: string;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const FocusableGrid: React.FC<FocusableGridProps> = ({
  id,
  focusKey,
  columns,
  gap,
  children,
  className = "",
  style,
}) => {
  const { ref, focusKey: currentFocusKey } = useFocusable({
    focusKey,
    isFocusBoundary: false,
    autoRestoreFocus: true,
    trackChildren: true,
  });

  const gridStyle: React.CSSProperties = {
    ...(columns ? { "--grid-cols": columns } as any : {}),
    ...(gap ? { "--grid-gap": gap } as any : {}),
    ...style,
  };

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div
        id={id}
        ref={ref}
        style={gridStyle}
        className={`grid-primitive ${className}`}
      >
        {children}
      </div>
    </FocusContext.Provider>
  );
};

