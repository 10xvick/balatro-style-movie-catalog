import React from "react";

interface SafeZoneProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Ensures content stays inside TV overscan boundaries (5-10% margins)
 * and adjusts cleanly for tiny mobile phones with safe-area insets.
 */
export const SafeZone: React.FC<SafeZoneProps> = ({ children, className = "" }) => {
  return (
    <div className={`safe-zone ${className}`}>
      {children}
    </div>
  );
};
