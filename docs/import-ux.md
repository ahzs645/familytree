# Import UX Notes

## GEDCOM fixtures

The focused import tests use copied GeneWeb `ged2gwb` cram fixtures under
`fixtures/geneweb/ged2gwb-cram/`.

Covered cases:

- `SIMPLE.GED`: baseline GEDCOM 5.5 family import shape.
- `ALLGED.GED`: broad GEDCOM tag/continuation conformance review.
- `LTER*.GED`: CR, LF, CRLF, and LFCR line-ending tokenization.
- `ANSEL.GED`: legacy ANSEL decoding through the `CHAR` tag.
- `ULHCL.GED`, `ULHBOMCL.GED`, `UHLBOMCL.GED`: UTF-16LE explicit decode and UTF-16 BOM decode paths.

## Where a file goes

A file is read completely before anything is written (`src/lib/treeImport.js`),
so a bad file changes nothing. Then the person chooses: a new tree beside the
others, merge into the open tree, or replace it. The open tree is saved first.

## Character encoding

GEDCOM files say how they are encoded, and are not always right. When a file
could be read in more than one way, `GedcomEncodingSheet` shows a sample of it
in each and passes the choice on for that import only. The default is in
Settings.
