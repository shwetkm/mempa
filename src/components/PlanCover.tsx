import type { Book } from '../types/mempa';

export const PlanCover = ({ book }: { book: Book }) => (
  <span className={`plan-cover cover-${book.coverTone}`} aria-hidden="true">
    {book.coverImage && <img src={book.coverImage} alt="" />}
  </span>
);
