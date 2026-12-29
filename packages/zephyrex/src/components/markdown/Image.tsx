// SPDX-License-Identifier: AGPL-3.0-or-later
import NextImage from 'next/image.js';
import type { ReactNode } from 'react';

export interface ImageProps {
  src?: string;
  alt?: string;
  className?: string;
  /** Show a remote image as a link to it instead of loading it (MarkdownBlock's `ownMediaOnly`). */
  ownOnly?: boolean;
}

/** A base no real address shares, to resolve a source against without a window (on the server too). */
const OWN = 'https://own.invalid';

/**
 * Whether `src` is a path on this app's own origin, read as a browser reads it. A string test isn't
 * enough: `/\host/x` and `//host/x` both start with '/' and name another host.
 */
const isOwn = (src: string): boolean => {
  if (!src.startsWith('/')) {
    return false;
  }
  try {
    return new URL(src, OWN).origin === OWN;
  } catch {
    return false;
  }
};

export default function MarkdownImage({ src, alt, className, ownOnly = false, ...props }: ImageProps): ReactNode {
  if (src === undefined || src === '') {
    return null;
  }

  // Only this app's own files (the API is served on its origin) go through Next's optimiser;
  // anything remote is shown as-is rather than proxied, so it needs no remotePatterns, and with no
  // Referer, so a host that blocks hotlinking (a fandom or wiki image) still serves it.
  const sameOrigin = isOwn(src);
  if (ownOnly && !sameOrigin) {
    return (
      <a href={src} className='underline hover:no-underline' target='_blank' rel='noopener noreferrer'>
        {alt === undefined || alt === '' ? 'An image' : alt} (image on another site, not loaded)
      </a>
    );
  }

  return (
    <div className={`relative w-full h-80 ${className ?? ''}`} {...props}>
      <NextImage
        src={src}
        alt={alt ?? ''}
        fill
        className='object-contain object-left-center'
        unoptimized={!sameOrigin}
        referrerPolicy='no-referrer'
      />
    </div>
  );
}
