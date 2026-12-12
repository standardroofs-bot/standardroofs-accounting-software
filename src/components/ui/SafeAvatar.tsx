"use client";

import React, { useState, useEffect } from "react";

interface SafeAvatarProps {
  src?: string | null;
  alt: string;
  initials: React.ReactNode;
  imgClassName: string;
  fallbackClassName: string;
}

export function SafeAvatar({
  src,
  alt,
  initials,
  imgClassName,
  fallbackClassName,
}: SafeAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <div className={fallbackClassName}>{initials}</div>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={imgClassName}
      onError={() => setFailed(true)}
    />
  );
}
