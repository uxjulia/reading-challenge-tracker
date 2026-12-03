const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fetchBookMetadata, normalizeIsbn } = require("./bookMetadata");

test("ISBN-10 and ISBN-13 normalize to the same edition", () => {
  assert.equal(normalizeIsbn("1-63557-563-x"), "9781635575637");
  assert.equal(normalizeIsbn("978-1-63557-563-7"), "9781635575637");
  assert.equal(normalizeIsbn("9781635575638"), null);
  assert.equal(normalizeIsbn("1635575639"), null);
});

test("title and author lookup keeps matching editions and genre labels", async (t) => {
  const first = {
    id: "9780316229302",
    title: "The Fifth Season",
    author: "N. K. Jemisin",
    page_count: 473,
    genres: ["Fantasy"],
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(new URL(url).searchParams.get("author"), "Jemisin, N.K.");
    return Response.json({
      books: [
        first,
        {
          ...first,
          id: "9780316229296",
          page_count: 512,
          genres: ["fantasy", "Dystopian"],
        },
        {
          ...first,
          id: "different-book",
          title: "The Fifth Season Companion",
          page_count: 47,
        },
        {
          ...first,
          id: "different-author",
          author: "Another Author",
          page_count: 218,
        },
      ],
    });
  });

  const details = await fetchBookMetadata({
    title: "The Fifth Season",
    author: "Jemisin, N.K.",
  });
  assert.deepEqual(details.genres, ["Fantasy", "Dystopian"]);
  assert.deepEqual(
    details.editions.map((item) => item.page_count),
    [473, 512]
  );
});

test("ISBN lookup uses the requested edition, with a genre-only fallback", async (t) => {
  const isbn = "9781635575637";
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url === `https://api.metadata.dev/books/${isbn}`) {
      return Response.json({
        id: isbn,
        isbn,
        title: "Piranesi",
        author: "Susanna Clarke",
        page_count: null,
      });
    }
    assert.equal(new URL(url).hostname, "openlibrary.org");
    assert.equal(new URL(url).searchParams.get("title"), "Piranesi");
    return Response.json({
      docs: [
        {
          title: "Piranesi",
          author_name: ["Susanna Clarke"],
          subject: ["Fantasy"],
          number_of_pages_median: 272,
        },
      ],
    });
  });

  const details = await fetchBookMetadata({
    isbn,
    title: "Other Title",
    author: "Other Author",
  });
  assert.deepEqual(details.genres, ["Fantasy"]);
  assert.equal(details.editions[0].isbn, isbn);
  assert.equal(details.editions[0].page_count, null);
});

test("a provider error leaves title-based genre suggestions available", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (new URL(url).hostname === "api.metadata.dev")
      return new Response(null, { status: 429 });
    return Response.json({
      docs: [
        {
          title: "Dune",
          author_name: ["Frank Herbert"],
          subject: ["Science Fiction"],
        },
      ],
    });
  });

  assert.deepEqual(
    await fetchBookMetadata({ title: "Dune", author: "Frank Herbert" }),
    {
      genres: ["Science Fiction"],
      editions: [],
    }
  );
});

test("ISBN lookup ignores records returned for a different ISBN", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      id: "9780441172719",
      isbn: "9780441172719",
      title: "Dune",
      author: "Frank Herbert",
      page_count: 608,
    })
  );
  assert.deepEqual(await fetchBookMetadata({ isbn: "9780441013593" }), {
    genres: [],
    editions: [],
  });
});
