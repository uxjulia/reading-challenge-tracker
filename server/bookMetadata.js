const { openLibraryGenres, searchOpenLibrary } = require("./scraper");

const BOOKS_URL = "https://api.metadata.dev/books";

function isbn13CheckDigit(digits) {
  const sum = [...digits].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0
  );
  return (10 - (sum % 10)) % 10;
}

function normalizeIsbn(value) {
  const isbn = value.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{9}[\dX]$/.test(isbn)) {
    const sum = [...isbn].reduce(
      (total, digit, index) =>
        total + (digit === "X" ? 10 : Number(digit)) * (10 - index),
      0
    );
    if (sum % 11 !== 0) return null;
    const digits = `978${isbn.slice(0, 9)}`;
    return `${digits}${isbn13CheckDigit(digits)}`;
  }
  if (
    /^97[89]\d{10}$/.test(isbn) &&
    isbn13CheckDigit(isbn.slice(0, -1)) === Number(isbn[12])
  ) {
    return isbn;
  }
  return null;
}

function compareText(value) {
  return typeof value === "string"
    ? value
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "")
    : "";
}

function authorMatches(name, author) {
  if (typeof name !== "string") return false;
  const reversed = (value) => compareText(value.split(",").reverse().join(" "));
  return (
    compareText(name) === compareText(author) ||
    reversed(name) === compareText(author) ||
    compareText(name) === reversed(author)
  );
}

function editionsFor(records, { isbn, title, author }) {
  return records.filter((book) => {
    if (typeof book?.id !== "string" || typeof book.title !== "string")
      return false;
    if (isbn) return book.isbn === isbn;
    return (
      compareText(book.title) === compareText(title) &&
      authorMatches(book.author, author)
    );
  });
}

function metadataGenres(records) {
  const genres = new Map();
  for (const book of records) {
    if (!Array.isArray(book.genres)) continue;
    for (const value of book.genres) {
      if (typeof value !== "string") continue;
      const genre = value.trim();
      if (genre && genre.length <= 100 && !genres.has(genre.toLowerCase())) {
        genres.set(genre.toLowerCase(), genre);
      }
    }
  }
  return [...genres.values()].slice(0, 5);
}

async function getFallbackGenres(title, author) {
  if (!title || !author) return [];
  try {
    const docs = await searchOpenLibrary(
      title,
      author,
      "title,author_name,subject"
    );
    return openLibraryGenres(
      docs.filter(
        (doc) =>
          compareText(doc.title) === compareText(title) &&
          doc.author_name?.some((name) => authorMatches(name, author))
      )
    );
  } catch {
    return [];
  }
}

async function fetchBookMetadata({ isbn, title, author }) {
  const url = isbn
    ? `${BOOKS_URL}/${isbn}`
    : `${BOOKS_URL}?${new URLSearchParams({ title, author })}`;
  let records = [];
  let lookupError;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (response.ok) {
      const data = await response.json();
      records = editionsFor(isbn ? [data] : data.books, {
        isbn,
        title,
        author,
      });
    } else if (response.status !== 404) {
      throw new Error(`Metadata lookup returned ${response.status}`);
    }
  } catch (error) {
    lookupError = error;
  }

  let genres = metadataGenres(records);
  if (!genres.length) {
    const work = isbn ? records[0] : { title, author };
    if (work) genres = await getFallbackGenres(work.title, work.author);
  }
  if (lookupError && !genres.length) throw lookupError;

  return {
    genres,
    editions: records.map((book) => ({
      id: book.id,
      isbn: book.isbn,
      title: book.title,
      author: book.author,
      publisher: book.publisher,
      published_date: book.published_date,
      page_count:
        Number.isInteger(book.page_count) &&
        book.page_count > 0 &&
        book.page_count <= 99999
          ? book.page_count
          : null,
    })),
  };
}

module.exports = { fetchBookMetadata, normalizeIsbn };
