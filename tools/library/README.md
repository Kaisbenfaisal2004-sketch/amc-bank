# Reading app (library/) tools

The reading app lives in `/library/` beside the question bank app: same Firebase project and account,
its own icon, offline copy (`library/sw.js`, scope `/amc-bank/library/`) and settings.
No book text or pictures are ever stored in this public repository — they live in Firestore under `library/...`.

## Add a novel
1. Convert the scanned PDF into `book.json` (chapters → blocks `{k:'p'|'d'|'img'}`, glossary words linked as
   `<b class="gl" data-g="gN">`) plus `cover.jpg` and the pictures, all in one folder.
2. `python3 make_import.py FOLDER "Title - import.json" --order N --added YYYY-MM-DD --blurb "..."`
3. In the app: sign in → «إضافة رواية أو تحديثها» → choose the import file. Re-importing the same id updates the book.

## Firestore rules
`../firestore.rules` covers both apps (`users/{uid}/reading/state` and `library/**` were added for this app).

## Speaking practice questions
The questions are private too: they live in Firestore at `library/_speaking/parts/{p1,p2,p3}` (no header
document, so they never appear on the shelf). Load or update them with an import file of type
`kais-library-speaking` (Part 2 groups may carry an `ar` label) through the same «إضافة رواية أو أسئلة» button. Speaking progress stays on the device.

## Writing practice topics
365 essay topics (IELTS Task 2 style) live in Firestore at `library/_writing/parts/all`, added with an import
file of type `kais-library-writing`. Drafts, finished days and timer use stay on the device.

## Grammar lessons
The Arabic grammar teaching book (an introduction and 25 parts) lives in Firestore at
`library/_grammar/parts/{00..25}`, one document per part, laid out in the app like the lessons app
(parts grouped by family, a ring and beads per part, a "finished" toggle per section).
1. `python3 -I make_grammar.py "قواعد اللغة الإنجليزية.md" "Grammar - import.json"` (keep the JSON outside this repo).
2. In the app: sign in → «إضافة رواية أو أسئلة أو مواضيع أو دروس» → choose the file. Re-importing replaces all parts.
Finished sections and the reading place sync through `library/_progress/parts/grammar`.
