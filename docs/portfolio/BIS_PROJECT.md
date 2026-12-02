# Bicol Oragon Scrutineering System (BIS)

Home > Projects > BIS

**Tag:** Employment *(change if needed)* · **Client:** Bicol Oragon · **Roles:** UI Designer, Full Stack Developer

## Description

An end-to-end scrutineering system for dancesport competitions that replaces paper result sheets and hand-tallied scores. Teams register and pay online, the secretariat approves entries and builds the running order, and adjudicators mark on their phones with a PIN or QR code. The scrutineer follows every round live and settles ties with the chairperson, while a Skating System engine tallies recalls, placings and ranking points automatically. MC and barker screens keep the venue in sync, result sheets and certificates print on demand, and a public site keeps live results, standings and every past competition on record. It runs online, with a rehearsed offline day on a venue laptop so the event never depends on the venue's wifi.

**Short version (project card):** A dancesport competition system with portals for adjudicators, scrutineers, admins and the secretariat. Marks are tallied automatically, venue screens stay in sync, and it can run offline at the venue.

## Stack

React 19 · Vite · TypeScript · Tailwind CSS 4 · TanStack Query · Zustand · Fastify 5 · SQLite (Drizzle) · Socket.IO · Docker · Caddy

## Highlights

- **Skating System engine**: recall rounds, finals, ties and redance, with 50+ tests and WDSF fixtures.
- **Real time**: Socket.IO keeps the live board, scrutineer and MC screens current.
- **Tested**: about 140 test files, a six-minute Chrome rehearsal of a whole competition, and a load test with 10 phones marking and 100 spectators reading.
- **Offline day**: hand a competition to a venue laptop, run it with no internet, load the day back as one file.

## Functionalities

Views: **Public** (01-05) · **Team** (06-07) · **Staff** (08-13) · **Scrutineer** (14-17) · **Chairperson** (18) · **Adjudicator** (19-21) · **Venue** (22-23) · **Accounts and linking** (add-24 to add-34) · **Certificates and QR** (add-35 to add-38) · **Chairperson and scrutineer, more** (add-39 to add-49) · **Coach** (add-50) · **More images, in `more-images/`:** Incidents (add-51 to add-53) · Athlete account (add-54 to add-56, add-60) · Team and coach accounts (add-61 to add-75) · Signatures (add-76 to add-78) · Home (add-79)

Images are in `images/` as `NN-name-macbook.png` and `NN-name-iphone.png`. Newer shots start with `add-`.

### Public
| # | Title | Description |
| --- | --- | --- |
| 01 | Home | Hero and entry points to competitions, live board, athletes and standings. |
| 02 | Program | Running order with "On the floor" and "Up next", a back-number filter, and print. |
| 03 | Live board | Rounds on the floor, updated in real time. |
| 04 | Final results | Published placings for each event, kept on record for every past competition. |
| 05 | Standings | Season ranking points by discipline, age group and class. |

### Team
| # | Title | Description |
| --- | --- | --- |
| 06 | Enter events | Pick dancers and events, see the fee, pay by GCash, Maya or bank, and upload proof. |
| 07 | My requests | Track each entry as waiting, approved or not approved, with the reason. |

### Staff
| # | Title | Description |
| --- | --- | --- |
| 08 | Competitions | Create competitions with a venue, organizer and card photo. |
| 09 | Adjudicators and PINs | Adjudicator letters and a PIN for each competition, with printable cards. |
| 10 | Athletes | One list with membership status, back numbers and entries. CSV import. |
| 11 | Entry requests | Review the payment proof, then approve or turn down. |
| 12 | Program builder | Generate the running order with times, heats, breaks and adjudicator sets. |
| 13 | Offline day | Hand a competition to a venue laptop and load the day file back. |

### Scrutineer
| # | Title | Description |
| --- | --- | --- |
| 14 | Rounds | What is on the floor, submitted marks, heats and recall size. |
| 15 | Live control | Each adjudicator's phone as it submits. |
| 16 | Recall | X marks per couple, the cutoff, and the recalled couples. |
| 17 | Results | Every adjudicator's marks, then approve for publishing. |

### Chairperson
| # | Title | Description |
| --- | --- | --- |
| 18 | Recall and tie decisions | Reviews the recall and confirms the scrutineer's decision on ties. Signs the results. |

### Adjudicator
| # | Title | Description |
| --- | --- | --- |
| 19 | PIN sign-in | A six-digit keypad built for one-handed use. |
| 20 | X-mark grid | Tap couples per heat and dance, with a counter for exactly N. |
| 21 | Final placing | Place every finalist from 1st to last in each dance. |

### Venue
| # | Title | Description |
| --- | --- | --- |
| 22 | Compere | Large-type slides for call-ups, recalls and finalists. |
| 23 | Barker | Couples by heat with a "good to go" toggle. |

### Accounts and linking
| # | Title | Description |
| --- | --- | --- |
| add-24 | Sign in | Athlete, coach and team sign-in with a forgot-password link. |
| add-25 | Sign up | Create an athlete account with a photo and a password checklist. |
| add-26 | Team sign-up | Create a team account with the team name, photo and email. |
| add-27 | Link your coach | A coach account asks to be linked to its record. Teams do the same. |
| add-29 | Account links (admin and secretariat) | Approve or turn down coach, team and athlete link requests. |
| add-30 | Profile changes | Approve changes to an athlete's or coach's name, birth date, team or coach. |
| add-31 | Teams | Manage teams, contact person and competitors. |
| add-32 | Coaches | Manage coaches, membership and summit status. |
| add-33 | Team dancers | A team sees every dancer entered under it. |
| add-34 | Coach dancers | A coach sees the dancers whose entry names them. |

### Certificates and QR
| # | Title | Description |
| --- | --- | --- |
| add-35 | Adjudicator PIN cards with QR | Printable cards with a PIN and a QR code for each adjudicator. |
| add-36 | Certificate layout | Position the name, wording, fonts and signature blocks. |
| add-37 | Certificate | A printed certificate with the placing and signatures. |
| add-38 | Signed results sheet | Final results signed by the scrutineer and the chairperson. |

### Chairperson and scrutineer, more
| # | Title | Description |
| --- | --- | --- |
| add-39 | Chairperson: live board | Follows every adjudicator's submission as it arrives. |
| add-40 | Chairperson: results | Reads every adjudicator's marks for the round. |
| add-41 | Chairperson: program | Sees the running order for the day. |
| add-42 | Chairperson: signature | A saved signature is printed on results and certificates. |
| add-43 | Heats | Split a round into heats and move couples. |
| add-44 | Panels | Choose which adjudicators mark each event. |
| add-45 | Advancement | Set how many couples dance in each round. |
| add-46 | Paper marks | Type in a paper sheet when a phone could not send. |
| add-47 | Program | The running order with times and breaks. |
| add-48 | Blank mark sheets | Printable sheets as a paper backup. |
| add-49 | Publish results | Confirm before results go public. |

### Coach
| # | Title | Description |
| --- | --- | --- |
| add-50 | Entries | Every competition and entry for the coach's dancers. |

### Incidents (in `more-images/`)
| # | Title | Description |
| --- | --- | --- |
| add-51 | Incidents | Couples who did not dance, who asked and who confirmed. |
| add-52 | Report did not dance | The incident form: pick the event, couple and reason, see the marks and place changes, send to the chairperson. |
| add-53 | Chairperson confirms removal | The chairperson reviews the place changes and confirms the removal. |

### Athlete account (in `more-images/`)
| # | Title | Description |
| --- | --- | --- |
| add-54 | Athlete account | Details, membership status and team and coach. |
| add-55 | Edit account | Change name, date of birth, team or coach; the secretariat approves. |
| add-56 | Membership | Yearly membership fee and status. |
| add-60 | My entries | Every competition and event the athlete is entered in. |

### Team and coach accounts (in `more-images/`)
| # | Title | Description |
| --- | --- | --- |
| add-61 | Team sign-in | Sign in to the team page. |
| add-62 | Coach sign-in | Sign in to the coach page. |
| add-63 | Coach sign-up | Create a coach account with a photo and a password checklist. |
| add-64 | Link your team | Pick the team to be linked to. The secretariat confirms it. |
| add-65 | Link request waiting | The request waits for the secretariat, and can be cancelled. |
| add-66 | Team account | Team details, dancer count and linked team. |
| add-67 | Edit team account | Change the team picture and contact details. |
| add-68 | Team notifications | Decisions on payments and entries, as they happen. |
| add-69 | Team entries | Every competition and entry under the team. |
| add-70 | Team payments | What is owed, paid and approved for each competition. |
| add-71 | Team membership | Pay the yearly membership by GCash, Maya or bank transfer. |
| add-72 | Payment proof | Choose a method and upload a screenshot of the payment. |
| add-73 | Coach account | Coach details, dancer count and membership. |
| add-74 | Coach not linked yet | A new coach account before it is linked to a record. |
| add-75 | Coach link request waiting | Waiting for the secretariat to confirm the link. |

### Signatures (in `more-images/`)
| # | Title | Description |
| --- | --- | --- |
| add-76 | Scrutineer signature | Save a signature once. It prints on results and certificates. |
| add-77 | Adjudicator signs | The adjudicator signs the marks on the phone before sending. |
| add-78 | Adjudicator signs the final | Sign the final placing before it is sent. |

### Home (in `more-images/`)
| # | Title | Description |
| --- | --- | --- |
| add-79 | Home: latest competitions | The latest competitions on the home page open their events and results. |
