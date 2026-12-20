import type { RefObject } from "react";

interface ThreadSearchBarProps {
  readonly query: string;
  readonly matchCount: number;
  readonly activeIndex: number;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onSearch: (query: string) => void;
  readonly onNext: () => void;
  readonly onPrev: () => void;
  readonly onClose: () => void;
}

export function ThreadSearchBar({
  query,
  matchCount,
  activeIndex,
  inputRef,
  onSearch,
  onNext,
  onPrev,
  onClose,
}: ThreadSearchBarProps) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-1.5 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-1.5" data-testid="thread-search-bar">
      <input
        ref={inputRef}
        className="flex-1 border border-[var(--line)] rounded-md bg-[var(--main)] px-2 py-1 text-[13px] text-[var(--text)] outline-none focus:border-[var(--accent)]"
        type="text"
        placeholder="Search thread..."
        value={query}
        onChange={(e) => onSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (e.shiftKey) {
              onPrev();
            } else {
              onNext();
            }
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <span className="min-w-[72px] text-center text-xs text-[var(--muted)]">
        {query ? (matchCount > 0 ? `${activeIndex + 1} / ${matchCount}` : "0 results") : ""}
      </span>
      <div className="flex gap-0.5">
        <button
          aria-label="Previous match"
          className="icon-button"
          type="button"
          disabled={matchCount === 0}
          onClick={onPrev}
        >
          &#x25B2;
        </button>
        <button
          aria-label="Next match"
          className="icon-button"
          type="button"
          disabled={matchCount === 0}
          onClick={onNext}
        >
          &#x25BC;
        </button>
        <button
          aria-label="Close search"
          className="icon-button"
          type="button"
          onClick={onClose}
        >
          &#x2715;
        </button>
      </div>
    </div>
  );
}
