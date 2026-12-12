# What each role can do

Every role in BIS, the screens it has, and everything it can do on them. Written from the server's permission list (`backend/src/registry.ts`) and the screens, so a role can do exactly what is listed here and nothing else. How a competition runs from start to finish is in [FLOW.md](FLOW.md); who the roles are is in [ROLES_README.md](ROLES_README.md); how their accounts are made is in [../operations/ROLE_ACCOUNTS.md](../operations/ROLE_ACCOUNTS.md); a short how-to for each is in [../guides/](../guides/).

## At a glance

| | Public | Athlete | Coach | Team | Adjudicator | Compere | Scrutineer | Chairperson | Secretariat | Admin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Signs in with | nothing | email | email | email | PIN | email | email | email | email | email |
| Device | phone | phone or laptop | phone or laptop | phone or laptop | phone | laptop or projector | laptop | laptop | laptop | laptop |
| Starts at | `/` | `/athlete` | `/coach` | `/team` | `/adjudicator` | `/compere` | `/scrutineer` | `/scrutineer` | `/secretariat` | `/admin` |
| Sees published results and rankings | yes | yes | yes | yes | no | yes | yes | yes | yes | yes |
| Sends an entry online | no | own name | no | own dancers | no | no | no | no | no | no |
| Enters dancers into events | no | no | no | no | no | no | no | no | yes | yes (same screens) |
| Marks | no | no | no | no | yes | no | no | no | no | no |
| Runs rounds | no | no | no | no | no | no | yes | yes | no | no |
| Approves rounds and the recall list | no | no | no | no | no | no | sends it over | yes | no | no |
| Confirms ties | no | no | no | no | no | no | proposes | confirms | no | no |
| Gets pop-up notifications | no | yes | yes | yes | no | no | yes | yes | yes | yes |

Everyone who signs in with an email can change their own password. Staff can also turn on two-step sign-in. Athletes, coaches and teams can sign themselves out everywhere.

---

## Public (no account)

**Device:** phone. Nothing needs a sign-in.

| Page | Path | What you can do |
| --- | --- | --- |
| Home | `/` | See the hero, **Upcoming events** (a photo card per competition with its date and countdown, opening that competition), **Latest competitions** (opens the ranking of that competition), and **How to join** |
| Competitions | `/competitions` | Browse all competitions, search them and filter by year; see which are live, soon or done |
| A competition | `/competitions/:id` | See its events with search and filters, open an event, open the program |
| Program | `/competitions/:id/program` | See what is on the floor now and what is next, the whole running order with each round's adjudicators, filter by back number to follow one competitor, and **Print** or save a PDF (numbered by sequence) |
| Event results | `/competitions/:id/events/:eventId` | Read the published results of an event |
| Athletes | `/athletes` | Search the directory of competitors and teams |
| A competitor | `/competitors/:id` | See a couple or solo dancer's points, results and history |
| Rankings | `/rankings` | Rankings by age group, class and discipline |
| Privacy notice | `/privacy` | Read how entry-form details are kept |
| Sign in | menu → **Sign in** | Choose Athlete, Coach or Team and continue to the sign-in page, or create an account |

Only **published** results are public, and only the admin publishes. Each round's adjudicator marks show once that round is published. The listing and ranking, with every couple, show once the final is published, whether or not the earlier rounds are.

---

## Athlete

**Account:** makes their own, with a name, a **photo (required)**, an email and a password (at least 8 characters), at `/login?as=athlete`. **Sees:** only their own data, and only what the secretariat has linked to their name.

| Page | Path | What you can do |
| --- | --- | --- |
| Account | `/athlete` | See your details, picture, team and coach, membership status, and **Account information** (date of birth, contact number, province, address; only the secretariat sees these) |
| Edit account | `/athlete/edit` | Change your details and picture (a picture can be replaced but never removed). Changing your **team or coach** is a request the secretariat approves; your current ones stay until then |
| Membership | `/athlete/membership` | See the year's fee and where to pay, then send a payment (how you paid and the reference number). It shows **Waiting for the secretariat**, and if turned down you see why and can send it again |
| Payments | `/athlete/payments` | Your payment history |
| Results | `/athlete/results` | Your results, by competition |
| Rankings | `/athlete/rankings` | Your points and where you stand |
| Entries | `/athlete/entries` | The events you are entered in, by competition |
| Notifications | `/athlete/notifications` | Read what the secretariat decided; unread ones also arrive as a pop-up with a sound. Press one to open the page it is about |
| Password | `/athlete/password` | Change your password; **Sign out everywhere** |

**Limits:** cannot enter anyone but themselves, cannot see other athletes' details, and nothing they send is entered until the secretariat approves it. A request cannot cover an event that is already waiting or already entered.

---

## Coach

**Account:** makes their own at `/login?as=coach`, with a name, a photo (required), an email and a password. After signing up the account is **not linked** to anything and shows a notice on every page that needs the link.

| Page | Path | What you can do |
| --- | --- | --- |
| Account | `/coach` | See your details, picture and what you are linked to |
| Link your coach | `/coach/link` | Pick your coach record and send a request; **take it back** while it waits. The secretariat approves or turns it down |
| Edit account | `/coach/edit` | Change your name, contact details and picture |
| Notifications | `/coach/notifications` | Read what the secretariat decided; pop-ups arrive live |
| Dancers | `/coach/dancers` | The athletes coached by you (needs the link) |
| Results | `/coach/results` | Their results |
| Rankings | `/coach/rankings` | Where they stand |
| Entries | `/coach/entries` | The events they are entered in |
| Password | `/coach/password` | Change your password; **Sign out everywhere** |

**Limits:** a coach can look but not enter. A coach has no entry or payment pages.

---

## Team

**Account:** makes their own at `/login?as=team`, with the team name, a picture (required), an email and a password, then links it to the team record.

| Page | Path | What you can do |
| --- | --- | --- |
| Account | `/team` | See your details, picture and what you are linked to |
| Link your team | `/team/link` | Pick your team and send a request; take it back while it waits |
| Edit account | `/team/edit` | Change the team's contact details and picture |
| Notifications | `/team/notifications` | What the secretariat decided; pop-ups arrive live |
| Dancers | `/team/dancers` | Your team's dancers and couples (needs the link) |
| Results | `/team/results` | Their results |
| Rankings | `/team/rankings` | Where they stand |
| Entries | `/team/entries` | The events they are entered in |
| Payments | `/team/payments` | What has been paid and how |
| Enter events | `/team/register` | Pick one of your dancers, the competition and events; see the fee and warnings; pay and attach a screenshot; **Send entry** |
| My requests | `/team/requests` | Waiting, Approved or Not approved (with the reason); **take back** a waiting one |
| Password | `/team/password` | Change your password; **Sign out everywhere** |

**Limits:** can enter only dancers on its own team. Nothing is entered until the secretariat approves it.

---

## Adjudicator

**Device:** a phone, one hand, large touch targets. **Account:** none. The admin adds the adjudicator and prints a six-digit PIN (with a QR code) for each competition. The PIN works one day either side of the competition date, on one phone at a time.

| Screen | Path | What you can do |
| --- | --- | --- |
| Sign in | `/adjudicator` | Type the PIN or scan the QR code |
| Waiting | `/adjudicator/waiting` | Wait; the next round appears by itself when the scrutineer starts it |
| Mark | `/adjudicator/mark` | Early rounds: mark an X for **exactly** the number of couples shown. Finals: place every finalist, first to last, in each dance. The counter shows how many are marked. **Submit**, check the summary, **sign with your finger** (**Clear** to sign again), **Confirm** |
| Submitted | `/adjudicator/submitted` | See that your marks are in |

**Safety:** your marks are saved on the phone first. A dropped connection loses nothing: they send themselves when it is back, and the scrutineer can see the phone holds marks. A refreshed page or closed browser brings your marks back. Marks **cannot be changed** after Confirm; tell the scrutineer before they approve. No pop-ups, no other screens.

---

## Compere

**Device:** a laptop or projector. **Account:** email and password, made by the admin.

| Screen | Path | What you can do |
| --- | --- | --- |
| Announcer | `/compere` | Read the announcements in very large type: who goes through once a round is **approved**, and a final's places, last place first, once it is **published**. **Next announcement** and **Previous announcement** move through them; the program is shown too. Key **6**, **Live**, shows a card for every round on the floor with how many adjudicators have submitted (never their marks); when a round is published while Live is up, its Results slide comes up by itself |
| Account | `/account` | Change your name and password; turn on two-step sign-in. The scrutineer and the chairperson see their **signature** here and can change it (draw it or upload a picture). It prints on the final results and the certificates. They must add it on their first sign-in, and an account made before signatures existed is asked for it the next time it signs in |

Recall slides appear when a round is approved and final slides when the admin publishes it; the Live view only shows progress. The compere changes nothing about the competition and gets no pop-ups.

---

## Scrutineer

**Device:** a laptop, kept open all day. **Account:** email and password, made by the admin.

| Screen | Path | What you can do |
| --- | --- | --- |
| Rounds | `/scrutineer` | See where the competition is and every round still to run. **Plan rounds** (once) so every event with entries gets its rounds. **Start round** (put it on the floor and on the phones; refused while entries are unpaid). **Take off the floor** a wrong round, until a phone has submitted. Open a round's Live board, Heats, Recall or Results |
| Heats | `/scrutineer/heats` | **Split evenly** into heats, move any competitor to another heat, **save** the heats. **Redance a heat** (any round, the final included, while it is being marked): give a reason and pick the heat. The final is one heat: those who had placed it place every finalist again. The marks of that heat are cleared for adjudicators who had already sent theirs, kept in the audit log, and each marks that heat again on their phone with the same number of X per dance as before; heats cannot change until they have. The compere hears it as "Redance, heat N" |
| Live board | `/scrutineer/live` | Watch each adjudicator's phone go from waiting to marking to submitted. A phone silent for 20 seconds, or "marks on the phone, not sent", is flagged. A waiting redance shows as a line with how many have marked the heat again. **Review the recall** (or **results**) when all are in |
| Recall | `/scrutineer/recall` | See the X marks per competitor and the cut-off for the next round. For a tie at the cut-off: choose how to settle it and **Propose decision** |
| Results | `/scrutineer/results` | See each adjudicator's marks and the skating table. For a tie in a final: propose keeping the shared place or a tie-break order. The scrutineer sends the round to the chairperson with **Send to chairperson**; only the chairperson can **Approve results** (saves the result, adds ranking points for a ranking event, takes a backup). The admin then publishes it. Competitors cut before the final are ranked by X count, and those with the same count share a range such as 7th-8th. **Print summary**, and **Print certificates** (one per placed finalist) once the final is approved |
| Paper marks | `/scrutineer/paper-marks` | When an adjudicator's phone could not send their marks, choose the round and the adjudicator who handed in a sheet (only those who have not submitted are listed), type in exactly what is on it (X marks, or placings in a final) and press **Enter marks**. They count the same as marks sent from the phone and the adjudicator shows as submitted on the Live board. For an adjudicator who owes a redance, only that heat is typed in. Only while a round is being marked or reviewed; not after it is approved |
| Printouts | `/print` | Heat list, qualified list, scores sheet, final results and blank mark sheets for any event or round |
| Security | `/scrutineer/security` | Turn on two-step sign-in, change your password |
| Backups | top of the screen | A warning appears if a backup folder fails |

**Limits:** cannot confirm their own tie proposal (the chairperson does). Cannot enter or edit entries.
**Paper marks** (above) is the page for typing in a paper sheet. The chairperson has it too.

---

## Chairperson

**Device:** a laptop. **Account:** email and password, made by the admin.

| Screen | Path | What you can do |
| --- | --- | --- |
| Schedule, Program, Live board, Paper marks, Recall, Results | `/scrutineer/...` | Everything the scrutineer can do, including starting rounds, entering paper marks and calling a redance. Only the chairperson approves a round: once every adjudicator has submitted, on **Recall** they can **Take out** a recalled couple (for example one with two votes only) or **Add** a couple who was not recalled (for example the next highest, when fewer than the recall number go through), each with a reason shown beside the couple and kept in the audit log; the marks never change. At least the recall number must go through before **Approve results** works. On the **Live board** the chairperson and the scrutineer also see the numbers each adjudicator has picked so far (marked as not sent until they submit). The chairperson can **Excuse** a number from an event (on Recall, Heats or the final's Results page), with a reason, for example one that cannot come: it is not called, marked or counted in the recall, and **Revoke** puts it back until the round is approved. Afterwards a couple who did not dance is reported on Incidents instead. **Rounds** and **Heats** are not in the chairperson's menu |
| Recall | `/scrutineer/recall` | **Confirm tie decision** on a tie at the recall cut-off |
| Results | `/scrutineer/results` | **Confirm tie decision** on a tie in a final; look at the places and skating tables before the admin publishes them |
| Athletes | `/secretariat/athletes` | See the athletes list |
| Printouts, Security | `/print`, `/scrutineer/security` | As the scrutineer |

**Also:** only the chairperson can confirm a tie decision. Every decision is stored with their name and the time.

---

## Secretariat

**Device:** a laptop. **Account:** email and password, made by the admin. Turn on two-step sign-in: this role can record payments and reset accounts.

| Screen | Path | What you can do |
| --- | --- | --- |
| Events | `/secretariat` | **Add**, edit and delete events (age group, class, discipline, dances, solo or couple, kind: Beginners, Ranking, Inter-school, or Closed to a province). Each event has a **Ranking event** checkbox (on by default): off means its results earn no ranking points. Search and filter by age group. Open an event to see its entries |
| An event | `/secretariat/events/:id` | See its entries; **Scratch** a dancer who withdraws and **Restore** before the event starts; add a **Late entry**; print the Heat list and Recall list |
| Entries (on Athletes) | `/secretariat/athletes` | **Add athlete** (the dancer and partner, team, province, coach, dates of birth, contact, membership year) makes the athlete and their entry together. **Import CSV** (entry-form columns). With a competition chosen, **Assign back numbers** or **Set back number** (numbers belong to that competition). **Edit entry** and **Delete entry** in the athlete's side panel (an athlete in more than one entry is asked which). Filter by competition, event and team. **Enter in events** on a row: pick the competition and events, see the fee and red warnings, choose how it was paid (cash, GCash, Maya, bank or **Not paid yet**), optionally add the coach's membership and Coaches Summit, and press **Enter** |
| Teams | `/secretariat/teams` | Add, edit and delete teams. A team with history is kept in past results; its dancers must be moved before they can be entered again |
| Coaches | `/secretariat/coaches` | Add, edit and delete coaches, with the year their membership and the Coaches Summit were paid |
| Athletes | `/secretariat/athletes` | Every athlete in one list, paid or not: athletes with an account, athletes the secretariat added, and dancers who are only on an entry form, with a count of how many have paid. Filter by **Paid**, **Not paid**, **Waiting for you** or **Not signed up yet**. **Confirm** a membership payment once the money arrives, or **turn it down** with a reason. **Reset password**, **delete** |
| Entry requests | `/secretariat/entry-requests` | Newest first. Open the payment screenshot, then **Approve** (enters the dancer and records the payment) or **Turn down** with a reason. The sender is told. A pop-up announces each new one |
| Account links | `/secretariat/account-links` | **Link** a coach or team account to its record, or turn it down |
| Team and coach changes | `/secretariat/profile-changes` | **Approve** or turn down (with a reason) an athlete's request to change their team or coach |
| Late entries | `/secretariat/late-entries` | **Add**, edit or delete a late entry (cash at the venue or not yet paid; an unpaid late entry cannot dance). On **Cash payments**, **mark** a team's unpaid or rejected payment as paid at the venue |
| Schedule | `/secretariat/schedule` | Put the events in running order |
| Advancement | `/scrutineer/advancement` | Set, for each number of entries, which rounds an event dances and how many couples each recalls (for example 15 to 16 entries recall 9 to the semi-final, then 6 to the final; 17 to 24 recall 12, then 6; up to 7 dance one final). Only the scrutineer edits it. It decides the rounds an event gets when they are planned and is the suggestion (**Use the table**) in an event's Rounds dialog; events that already have rounds keep them |
| Medal tally | `/secretariat/medals` (also `/scrutineer/medals`) | Gold, silver and bronze per team with a total row, from approved finals (open a team for its events), and how many medals to order, worked out from the entries, filtered to all, solo or couples; each dancer counts one medal. Staff only |
| Program | `/secretariat/program` | Set the start time, **generate** the running order (rounds, breaks, the awarding) with minutes from the WDSF rules, **add breaks**, edit, move or remove a line, **post** it when it is final (a new program is not public until then), **unpost** it again (nothing lost), **remove the whole program**, and print the program. Once the competition's day has passed, the program is public and can only be read and printed. Each round shows its adjudicators (**Adjudicators**) as a set: Set A, Set B and so on, one name for each different group, in the order they first appear: when only some of the event's panel mark a round (a pool of 7 where 5 mark each round), use the **adjudicators** icon on a round to choose its set, or **Rotate adjudicators** to give every round not yet started a set of a chosen size that shifts who sits out from round to round. Only a round's set can mark it, and a round that has started keeps its set. The printed program has a sequence number column |
| Printouts | `/print` | The same sheets as the scrutineer, plus the program |
| Security | `/secretariat/security` | Turn on two-step sign-in, change your password |

**Limits:** cannot create competitions or staff, change fees, or run rounds. Can read the fee settings but not save them.

---

## Admin

**Device:** a laptop. **Account:** made once by whoever sets up the server (see [../operations/ROLE_ACCOUNTS.md](../operations/ROLE_ACCOUNTS.md)); make a second admin.

| Screen | Path | What you can do |
| --- | --- | --- |
| Competitions | `/admin/competitions` | **Create**, edit and delete competitions: name, date, venue, organizer, **Entries close**, **Fees due**, and the **card photo** (required). Search and filter by year. A competition with events cannot be deleted |
| Adjudicators and panels | `/admin/adjudicators` | **Add**, edit and delete adjudicators with a letter A to J and a photo (required). Adjudicators can be added before any competition exists. **Set or make a new PIN** for a competition, select adjudicators and **Print PIN cards** (PIN plus QR code), **Sign out everywhere** for a phone. Choose each event's **panel** in a grid of events by adjudicator; **All** puts every adjudicator on an event, a letter puts that adjudicator on every event, and **Set all events** gives every event one list (replace or add). The secretariat and the scrutineer have the same **Panels** grid. An event that has started keeps its panel |
| Points table | `/admin/points` | Edit the ranking points for each place |
| Payments | `/admin/payments` | See what each team owes and has paid, search and filter by status, open one to see what it covers and who recorded it. A read-only ledger |
| Fees and payment details | `/admin/fees` | **Event fees**, per competition: add, edit and remove fees, each with a name and a price, an optional price for extra entries and an optional late-entry price, and choose the events it applies to (also set on the event itself). An event without a fee cannot be entered. **Memberships**: athlete, coach and Coaches Summit (0 charges nothing). **Accounts**: the **payment accounts** (GCash, Maya, bank) people are shown when they pay |
| Staff accounts | `/admin/staff` | **Create** staff (secretariat, scrutineer, chairperson, compere, admin) with a photo (required) and a temporary password shown once; edit, delete, **reset password**, **sign out everywhere**, **reset two-step sign-in**, and read each account's **activity** log |
| Security | `/admin/security` | Turn on two-step sign-in with an authenticator app (and save the recovery codes), change your password |
| Backups | top of every screen | A warning appears if a backup folder fails |

**Publishing:** only the admin can **Publish results** and **Reveal results**, on **Results**. **Print scores** gives a private copy of an earlier round's marks. **Limits:** cannot start or approve a round or confirm a tie (the scrutineer and chairperson do). The admin's menu also holds every screen the secretariat has (Events, Teams, Coaches, Athletes, Entry requests, Account links, Team and coach changes, Late entries, Schedule, Program), under **Entries** and **The day**, so the admin can do all of the secretariat's work without a second account. The admin hears the same pop-ups as the secretariat.

---

## What every signed-in person has

- **A photo.** Every athlete, coach, team, staff account and adjudicator has one: it is asked for when the account is made, and can be replaced but not removed.
- **Required fields** have a red asterisk after their label. A button that saves is switched off while the save is under way, so a double tap saves once.

- **Pop-up notifications** with a short sound, live: staff see alerts that are not kept (a new entry request, a new account link); athletes, coaches and teams see what is saved in their **Notifications**. On a laptop they appear bottom right and slide out to the right; on a phone or tablet they come across the top and slide up. Adjudicators and the compere get none.
- **Account page** for staff at `/account`: change your name and password and set up two-step sign-in. The scrutineer and the chairperson also have a signature, required on their first sign-in and printed automatically on the final results and the certificates.
- **Phone and tablet layout:** the same pages with a black header and a right-hand menu; the athlete, coach and team links become a strip under the navbar.
- **The server decides.** Every action is checked on the server against the role, so a hidden screen is not the only thing stopping someone: a role that is not on a function's list gets "Your account cannot do this."

## Deleting never changes past competitions

- A kind, class or age group that is in use is only removed from the choices for new events.
- An event or competition that has been danced, or whose day has passed, cannot be deleted. Neither can a finished competition's fees.
- Dancers, athletes, teams, coaches and adjudicators with past records are kept in those records.
- A staff account that approved results cannot be deleted; disable it instead.
