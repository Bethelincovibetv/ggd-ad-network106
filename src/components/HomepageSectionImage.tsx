import React, { useEffect, useState } from 'react';

interface HomepageSectionImageProps {
  src: string;
  fallbackSrc: string;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  width?: number;
  height?: number;
}

/**
 * Renders a homepage image with automatic error fallback to the built-in default asset
 * so broken external/storage URLs never leave blank slots on the live homepage.
 */
export const HomepageSectionImage: React.FC<HomepageSectionImageProps> = ({
  src,
  fallbackSrc,
  alt,
  className = '',
  loading = 'lazy',
  width,
  height,
}) => {
  const [resolvedSrc, setResolvedSrc] = useState(src || fallbackSrc);

  useEffect(() => {
    setResolvedSrc(src || fallbackSrc);
  }, [src, fallbackSrc]);

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      loading={loading}
      decoding={loading === 'eager' ? 'sync' : 'async'}
      width={width}
      height={height}
      onError={() => {
        if (resolvedSrc !== fallbackSrc) {
          setResolvedSrc(fallbackSrc);
        }
      }}
    />
  );
};
