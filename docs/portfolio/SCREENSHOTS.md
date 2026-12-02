# Screenshots

Pictures for the portfolio page are in two folders: [images/](images/) (`01` to `add-50`) and [more-images/](more-images/) (`add-51` and up). Every screen has two files, one per device:

| Device | Size | Viewport |
| --- | --- | --- |
| MacBook 12" | 1920 x 1200 | 1280 x 800 at 1.5x |
| iPhone 15 | 1179 x 2556 | 393 x 852 at 3x |

They are raw screenshots with no device frame. The portfolio adds the frames.

## File names

`NN-name-macbook.png` and `NN-name-iphone.png`.

- `01` to `23` are the first set, one per feature.
- `add-24` and up were added later; from `add-51` they are in `more-images/`. The `add-` prefix marks them as new. `add-28`, `add-57` to `add-59` and `add-80` are unused.
- Files with the same number and name are a pair.

## What is covered (75 pairs)

| Group | Numbers | Screens |
| --- | --- | --- |
| Public | 01-05 | Home, program, live board, final results, standings |
| Team | 06-07 | Enter events and fee, my requests |
| Staff | 08-13 | Competitions, adjudicators and PINs, athletes, entry requests, program builder, offline day |
| Scrutineer | 14-17 | Rounds, live control, recall, results |
| Chairperson | 18 | Recall |
| Adjudicator | 19-21 | PIN sign-in, X-mark grid, final placing |
| Venue | 22-23 | Compere, barker |
| Accounts and linking | add-24 to add-34 | Sign in, sign up, team sign-up, link your coach, account links, profile changes, teams, coaches, team dancers, coach dancers |
| Certificates and QR | add-35 to add-38 | PIN cards with QR, certificate layout, certificate, signed results sheet |
| Chairperson, more | add-39 to add-42 | Live board, results, program, signature |
| Scrutineer, more | add-43 to add-49 | Heats, panels, advancement, paper marks, program, blank mark sheets, publish results |
| Coach | add-50 | Entries |
| Incidents | add-51 to add-53 | Incidents list, the report form, the chairperson confirming the removal |
| Athlete account | add-54 to add-56, add-60 | Account, edit account, membership, my entries |
| Team and coach accounts | add-61 to add-75 | Team and coach sign-in, coach sign-up, link your team, link request waiting, team account, edit, notifications, entries, payments, membership, payment proof, coach account, not linked, link request waiting |
| Signatures | add-76 to add-78 | Scrutineer signature, adjudicator signs, adjudicator signs the final |
| Home | add-79 | Latest competitions and how to join |

The full table with every file name is in [SHOT_LIST.md](SHOT_LIST.md). The page text (description, stack, one-line descriptions) is in [BIS_PROJECT.md](BIS_PROJECT.md).

## How they were taken

- Source: the repo's capture script `rehearsal/role-shots.mjs` (Playwright with Chrome), which writes to `screenshots/<role>/<device>/`. That folder is git-ignored, so the chosen files were copied here.
- Data: a throwaway database with the scenario competition "Bicol Grand Prix 2026" (`pnpm db:seed`, `db:clean-slate`, `db:scenario`). All names are fictional sample data.
- Retaken on mock data: public final results (04) and standings (05), with results revealed so they are not empty.
- Retaken for this pack:
  - Home (01): the title reads "Scrutineering".
  - Account links (add-29) and profile changes (add-30), opened as admin.
  - PIN cards (add-35), certificate (add-37), signed results sheet (add-38) and chairperson signature (add-42), with sample signatures saved on the scrutineer and chairperson accounts.

## Things to know

- The PIN-card address text was replaced with `bis.bicoloragon.ph` in the picture only. The QR codes still point to the local server, so do not scan them.
- The iPhone PIN-card shot (add-35) uses a wider phone-shaped screen, because the print sheet is two columns.
- The chairperson has no tie-confirm shot, because no tie is pending in the data.
- Print pages (certificate, results sheet, PIN cards, blank sheets) are cut at the screen edge, as they would look in a browser.
- To retake a shot, run the capture script against a seeded server (`BASE=http://localhost:4062 node rehearsal/role-shots.mjs <role>`), then copy the file here with the right name.
