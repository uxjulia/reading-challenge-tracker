import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../utils/apiFetch";
import { GenreAutocomplete } from "../UI/GenreAutocomplete";

function editionLabel(edition) {
  return [
    edition.publisher,
    edition.published_date,
    edition.isbn ? `ISBN ${edition.isbn}` : null,
    edition.page_count
      ? `${edition.page_count} pages`
      : "Page count unavailable",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function BookMetadataFields({
  title,
  author,
  genres,
  selectedGenres,
  onGenresChange,
  pageCount,
  onPageCountChange,
}) {
  const [isbn, setIsbn] = useState("");
  const [lookup, setLookup] = useState(null);
  const [editionId, setEditionId] = useState("");
  const request = useRef(null);
  const isbnQuery = isbn.trim();
  const titleQuery = title.trim();
  const authorQuery = author.trim();
  const params = isbnQuery
    ? { isbn: isbnQuery }
    : { title: titleQuery, author: authorQuery };
  const query = new URLSearchParams(params).toString();
  const currentLookup = lookup?.query === query ? lookup : null;
  const editions = currentLookup?.data?.editions || [];
  const edition =
    editions.length === 1
      ? editions[0]
      : editions.find((item) => item.id === editionId);

  useEffect(() => {
    setLookup(null);
    return () => request.current?.abort();
  }, [query]);

  async function findBookDetails() {
    if (!isbnQuery && (!titleQuery || !authorQuery)) {
      setLookup({ query, message: "Enter an ISBN, or a title and author." });
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLookup({ query, loading: true });
    setEditionId("");
    try {
      const data = await apiFetch(`/api/book-metadata?${query}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const message = data.editions.length
        ? ""
        : data.genres.length
          ? "Genre suggestions found. No matching edition was found."
          : "No matching book details found.";
      setLookup({ query, data, message });
    } catch (error) {
      if (!controller.signal.aborted)
        setLookup({ query, message: error.message });
    }
  }

  return (
    <>
      <div className="form-group">
        <label htmlFor="f-isbn">ISBN (optional)</label>
        <div className="metadata-lookup-row">
          <input
            type="text"
            id="f-isbn"
            aria-describedby="isbn-hint"
            value={isbn}
            autoComplete="off"
            maxLength={32}
            onChange={(event) => setIsbn(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (!currentLookup?.loading) findBookDetails();
              }
            }}
          />
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={findBookDetails}
            disabled={currentLookup?.loading}
          >
            {currentLookup?.loading ? "Finding details…" : "Find Book Details"}
          </button>
        </div>
        <span className="metadata-note" id="isbn-hint">
          Leave blank to search by title and author.
        </span>
        {currentLookup?.message && (
          <span className="metadata-note" role="status">
            {currentLookup.message}
          </span>
        )}
      </div>

      <GenreAutocomplete
        genres={genres}
        selected={selectedGenres}
        suggested={currentLookup?.data?.genres || []}
        onChange={onGenresChange}
      />

      {editions.length > 1 && (
        <div className="form-group">
          <label htmlFor="f-edition">Edition</label>
          <select
            id="f-edition"
            value={editionId}
            onChange={(event) => setEditionId(event.target.value)}
          >
            <option value="">Choose an edition</option>
            {editions.map((item) => (
              <option key={item.id} value={item.id}>
                {editionLabel(item)}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="f-page-count">Page Count</label>
        {edition && (
          <div className="metadata-note">
            {isbnQuery && (
              <div>
                {[edition.title, edition.author].filter(Boolean).join(" by ")}
              </div>
            )}
            <div>{editionLabel(edition)}</div>
          </div>
        )}
        <div className="metadata-lookup-row">
          <input
            type="number"
            inputMode="numeric"
            id="f-page-count"
            min="1"
            max="99999"
            value={pageCount}
            onChange={(event) => onPageCountChange(event.target.value)}
          />
          {edition?.page_count && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onPageCountChange(edition.page_count)}
            >
              Use {edition.page_count} pages
            </button>
          )}
        </div>
      </div>
    </>
  );
}
