import { useState } from 'react';
import type { Book } from '../types/mempa';
import { shortTitle } from '../lib/mempaCall';

/** Smaller than this it is a site icon or a tracking dot, not a picture. */
const MIN_WIDTH = 120;

/**
 * The picture for a book or an article. Books are tall, and the pictures articles come with are wide,
 * so each gets its own shape. Without a usable picture it shows a colour and the title or its first letter.
 */
export function BookThumb({ book, showTitle }: { book: Book; showTitle?: boolean }) {
  const [failed, setFailed] = useState('');
  const src = book.coverImage;
  const hasPicture = Boolean(src) && failed !== src;
  const isWide = book.sourceKind === 'web-article';
  const title = shortTitle(book.title);
  return (
    <span className={`book-thumb cover-${book.coverTone}`} data-wide={isWide} data-picture={hasPicture} aria-hidden="true">
      {hasPicture ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          // Some sites refuse a picture when they see which page asked for it.
          referrerPolicy="no-referrer"
          onError={() => setFailed(src!)}
          onLoad={(e) => {
            const { naturalWidth, currentSrc } = e.currentTarget;
            if (naturalWidth > 0 && naturalWidth < MIN_WIDTH && !/\.svg(\?|$)/i.test(currentSrc)) setFailed(src!);
          }}
        />
      ) : (
        <b>{showTitle ? title : [...title.replace(/^[^\p{L}\p{N}]+/u, '')][0]?.toUpperCase()}</b>
      )}
    </span>
  );
}
