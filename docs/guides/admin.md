# Admin guide

Your menu also holds the secretariat's screens (Events, Competitors, Teams, Coaches, Athletes, Entry requests, Account links, Team and coach changes, Late entries, Schedule, Heats, Program). You can do the secretariat's work from your own account; see [the secretariat guide](secretariat.md).

## Set up once (online)
1. **Fees and payment details**: check the **Registration fees** the secretariat charges from an entry form (first entry, each extra entry, ranking and inter-collegiate events, athlete and coach membership, Coaches Summit). They start as the organizer's 2026 entry form. The late entry fee is the flat solo and couple fee below it. Add where teams send money (GCash, Maya, bank).
1. **Competitions**: set **Entries close** and **Fees due** if the organizer has deadlines; the secretariat is warned about later entries. Tick **Hold the results until the awarding** to keep every final private until you press **Reveal results** on **Results** at the awarding (guests, standings and the compere see nothing before then).
2. **Staff accounts**: one for each person, with a photo. A temporary password is shown once; give it to them in person.
3. **Adjudicators and panels**: create adjudicators with a photo and a letter (you can do this before the first competition exists), make PINs for the competition, choose each event's panel.
4. **Points table**: check the points for each place.
5. **Competitions**: create the competition.

## Checking payments
**Payments**: a record of what each team owes and has paid. Open one to see what it covers and who recorded it. Press **Confirm payment** on an unpaid one once the money has arrived. The secretariat can also confirm payments, but only the admin has this record.

## Teams
**Teams**: add, edit or delete the teams on the entry forms. Deleting a team or coach with history keeps past results and payments as they were; the name can be used again. A deleted team's dancers stay, and cannot be entered again until moved to another team. A team can make its own account and ask to be linked to its record; the secretariat approves the link and enters the dancers, or approves the entries the team sends online.

## Before a competition
Check the server's clock, make sure `ADJUDICATOR_PIN_DAYS` suits the event, and take a backup (deploy/README.md). An adjudicator's PIN works only one day either side of the competition date.

**PIN cards.** On Adjudicators and panels, generate the PINs, then choose Print PIN cards. Each card has the six-digit PIN and a QR code that signs the phone in. Hand them out privately. A new PIN, or Sign out everywhere (the arrow icon on a row), signs an adjudicator's phone out at once. Sign out everywhere also works for staff, for a lost phone or a shared password.

**Two-step sign-in.** Open Security in the sidebar to turn it on with an authenticator app: you then enter a code after your password. Save the recovery codes it shows once. If someone loses their phone and their codes, reset it for them on Staff accounts.

## Publishing results

Only the admin publishes. The scrutineer runs and approves the rounds, then you publish them on **Results**.

1. **The final:** choose it and press **Publish results**. The public sees the final's marks, and the listing and ranking with every couple.
2. **Earlier rounds:** their adjudicators' marks stay private unless you publish that round, which shows them to everyone. A published round shows on the website at once, even before the final.
3. **Scores asked for by one team:** choose the round, press **Print scores**, and give them the copy. Nothing becomes public.
4. **Results held until the awarding:** publishing keeps them private. Press **Reveal results** at the awarding. It cannot be undone.

Publishing cannot be undone, so check the round in the list before you confirm.
