# Digital Library Management

The free e-books, comics and children's stories of SampConnect, run from MADP → **Digital library**. SampConnect keeps
the books, the files and the reader, and checks every value (its `docs/learning-hub.md`). MADP is the screen for it: it
calls `v1/panel-network/admin/library/*` with the key of SampConnect → Settings, so nothing has to be set up on a server.

## Files

They are read in the admin's browser (`apps/admin/src/lib/library-files.ts`):

- EPUB and HTML are sent as they are, in pieces of at most 900 KB, and put together and checked by SampConnect.
- A PDF or a comic becomes one picture per page (at most 600 pages); the words of a PDF page go along for the search.
- A cover is a JPG, PNG or WebP picture and is made smaller when needed.

No request is larger than 1 MB, so no gateway needs another limit. A new file takes the place of the old one only once it
is complete; readers keep their place, bookmarks, highlights and notes.

## Steps and rights

| Step | Route | Right in Users |
| --- | --- | --- |
| Add, upload, send for approval | `POST /library/books`, `/bulk`, `/submit`, files | Library → create (or edit) |
| Change details, cover, file | `PATCH /library/books/:id` | Library → edit |
| Publish, schedule, unpublish | `POST /library/publish` | Library → manage |
| Archive, remove | `POST /library/remove` | Library → delete |
| Genres, collections, age groups | `/library/genres`, `/collections`, `/ages` | Genres & collections |
| Languages | `/library/languages` | Languages |
| Which fields are mandatory | `PUT /library/template` | Upload template → edit |
| Reports | `/library/reports` | Reported books |
| History | `GET /library/history` | Library history |

Super Admins hold all of them, brand admins may look, and the other ready-made roles see nothing until someone ticks it.

## Key points of a chapter

`PUT /library/books/:id/parts/:n/aid` (right: library, edit). An admin opens a chapter under "Look inside" and writes up
to 8 key points, up to 8 words with their meaning and one question. Readers see them below the chapter in SampConnect's
reader; a chapter without them shows nothing. The book's own text can't be changed there, nothing is written by a
machine, and a replaced file keeps them with the chapter of the same name. Saving an empty form takes them away.

## Pictures of a chapter

Books → a book → Look inside → a chapter. SampConnect sends the chapter with its pictures in their places: the book's own old
drawings, photographs and paintings of what a paragraph names, and what the team put in. "To check" means that readers don't
see it until somebody presses Show; the reason is written beside it.

With `library:edit` a picture can be hidden, shown, replaced, moved to another paragraph and given other words, and a picture
or diagram can be added after any paragraph. Whoever adds one names its maker and the right to use it. Only the team's own
pictures can be removed; the others are hidden, so they can come back. The text itself can't be changed.

"Cards with the book's own words" (a line printed large, names and dates of a chapter) is one switch per book.
Every change is audited (`library.book.picture.*`, `library.book.cards`).

## Licences

Public domain, open and Creative Commons licences, own content, and the rights holder's permission. A licence that
forbids commercial use is offered as a link to the book's own site only. The permission note is for admins; members see
the licence, the credit and the source on the book's page. Members never see who uploaded a book or an admin's role.
