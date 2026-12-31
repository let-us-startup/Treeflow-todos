# TreeFlow

A hierarchical task planner in a single HTML file. No build step and no server: open `public/index.html` in a browser. Data is saved in the browser's `localStorage` (key `treeflow_state_v1`).

## Features
- Deep task trees with drill-down, breadcrumbs, expand/collapse
- **Plan / Execute / Recent** views; Execute has Timeline, By Time, Deadlines and saved views
- Priority lane with "Do it now", press-and-hold reorder (Priority lane and Plan)
- A priority task with a later date waits under "Coming up" until its start date (or its due date when it has no start); "Do it now" starts it today
- Goals wait for their day in the same way: a goal with a later date is under "Coming up" at the end of the Goals box, unless there is work for today inside it; one that repeats shows on its days, one without a date always shows
- The Goals box is always there in Execute (Filters & Grouping turns it off for a view). It suggests big tasks (3 or more subtasks) as goals to the people who work on them, or reminds you to pick one
- A task from a start to a due date splits its time left equally over the days left ("1h a day"); the Timeline groups count only their days
- Sort one group its own way (⋯ on the group › Sort this group)
- Hide a task for a few hours or a time of your own, up to 3 days (tap its circle, or ★), in a team with a notification when it is back if you want (`state.snoozeBell`, sent by `remind` in worker/push.js): it leaves Execute and Priority and comes back by itself; "hidden for now · Show" at the end of each group brings it up. In a team only for the person who hid it (`state.snoozed`)
- Start and due dates, time estimates with roll-ups ("5 pending · 4h left · Total 5h")
- Copy link (team mode): 🔗 on a task, ⋯ on a group, or the ⋯ menu for a view. It opens only for signed-in people of the team (`?open=<task>`, `?view=<view>&group=<group>`)
- A new task with a recording or files is only seen by whoever made it ("🔒 Only you") until everything is uploaded; then the team sees it by itself and is told. "Share now" doesn't wait. The maker is reminded after 10 minutes and a day later. (`task.uploading`; `veil` in public/team.js leaves it out for the others. The app hides it, firestore.rules don't.)
- Notifications on phones and computers, also when TreeFlow is closed (⋯ › Notifications): the day's tasks and planned time every morning at 8, a task for today given to you (not for other days or undated ones; kept and sent later when there is no internet; while a recording or files added to it are still uploading it waits for them, 10 minutes at most: `arrived` in worker/push.js), a comment on a task you made or were given or one that tags you (`@name` or `@all`), a new status on a task you made or were given (unless you unfollowed it), and team updates: a teammate finished their first task of the day, 50% or 100% of today's tasks (`MILESTONES` in worker/push.js; each at most once a day, with a button to mute them); quiet from 9 pm to 8 am
- Swipe left to delete, right to copy (with undo); deleted tasks stay in Trash (⋯ menu) for 3 days
- Short tips the first time someone meets a feature without words on it (⋯ › Tips turns them off, or shows them again). Every new feature gets one: add a line to `TIPS` in `firstTips` (public/index.html)
- Search and filters, tag groups
- Export/import JSON backups, ClickUp CSV import; an automatic copy a day is kept on the device for 7 days
- Mobile-first bottom-sheet editor, built-in inspector for change requests

## Install as an app (PWA)
On the deployed site: **iPhone/iPad** Safari → Share → *Add to Home Screen*; **Android/desktop Chrome** → *Install app* (menu or address bar). It opens full-screen and works offline. `public/sw.js` loads the page fresh when online and falls back to the cached copy offline; bump `CACHE` in it if you add files to its list.

## Deploy (Cloudflare Workers)
`wrangler.jsonc` serves the `public/` folder as a static site. With Workers Builds connected to this repo, every push to `main` deploys automatically (deploy command: `npx wrangler deploy`). To deploy by hand: `npx wrangler deploy`.

`worker/` is the only server code. `preview.js` looks up the title and picture of a link in a task (`/api/preview/<link>`), for the preview on the row. Only the site's own pages can use it. Where it isn't there (a local file, the emulator tests), a preview shows just the site's name.

`ask.js` keeps questions that belong to no task (Activity › Comments, team mode): only the people in a conversation can read it. The app asks for new ones while it is open. They are not in the owner's backup.

`video.js` is for videos on tasks (team mode): a member adds a screen recording, Google's Gemini lists the steps said in it, and the checked steps become subtasks. The app takes the sound out of the video and sends that first, so the steps are there while the video itself is still uploading; Gemini gets a few pictures of the screen only for steps that aren't clear from the words. An upload is kept on the device until it is finished, so it goes on after closing the app (on Android `public/sw.js` even finishes it while closed). The app shows it only when all of this is set up:
1. Cloudflare → R2: turn it on and create a bucket named `treeflow-videos` (private).
2. Cloudflare → the `treeflow-todos` Worker → Settings → Variables and Secrets: add a **Secret** named `GEMINI_KEY` with a key from Google AI Studio. With billing on, Google doesn't use the recordings to improve its products.
3. Deploy with the `r2_buckets` and `workflows` lines in `wrangler.jsonc`.

`files.js` is for attachments (team mode): photos and files on a task, up to 25 MB each and 20 per task. It needs only the bucket (steps 1 and 3), not the key.

In the Add Task box the sound is sent (and the steps are written) as soon as a recording is added; the video itself only when the task is created. The AI writes a title too; when it finds one step only, that step is the title.

A task made from a recording stays on the list "To review" (on the device that made it) until Save is tapped in the Review box, where its title, description and steps are together. "Write the steps again" changes nothing by itself: the Review box asks to add the new text or to replace the old. Every file and recording has a fingerprint of its content (`fp`): the same file in a new task shows which task has it already, and the AI of such a recording waits until the task is created.

`claude.js` is for tasks the owner gives to Claude (team mode, owner only): 🤖 on a task or in a group's ⋯. The owner's app sends a copy of only those tasks; Claude reads it with a private key (⋯ › Tasks with Claude) and reports how far it is, but can't change a task. When a teammate changes a given task before Claude starts, Claude waits until the owner gives it again.

`worker/cost.js` adds up what the AI and the storage cost, for the owner (Team settings → Running cost). The prices and the rupee rate are at its top.

A video of more than 12 MB a minute is first made smaller on the device (`public/shrink.js`, built from `tools/shrink`), to about 10 MB a minute.

Videos and files are kept in that bucket until they, or their task, are deleted. `GEMINI_MODEL` (optional variable) picks another model.

## Team mode (Firebase)

On the hosted site, TreeFlow is a shared team space: sign in with Google, invite-only.

- **One shared tree.** Tasks are stored in Firestore as a flat list (`teams/main/tasks/{id}`), and subtasks point to their parent with `parentId`. Changes show up live for everyone.
- **Owner:**
  - invites people by email, sets each person's weekly capacity, and removes people;
  - controls **Team settings**: preferences, each with an optional 🔒 lock for everyone, and member permissions (delete own/any tasks, change priorities, save views, edit tags).
- **🔒 = only you see it.** Everything only the owner sees or can change carries it (`ownerMark`, `lockTag`), also the Claude label on a task. Not on ☆ (its menu has it) and not on “Save for team” buttons, which share with everyone.
- **When done, move to** (task box → More): the status a task has to go to when it's finished (`doneTo` on the task). Everyone in the team can set and change it. Only whoever does the task can't choose another Done status (`doneToStops`); everyone else, also whoever made it, is free and sees for whom they are blocked (`doneToBlocked`). Whoever does it can be asked to call someone: whoever made the task, or a person picked (`doneToPerson`); that person gets the notification and may close it. The owner saves one Microsoft Teams meeting link for the team (`settings.meetLink`). The app guides them; `firestore.rules` doesn't enforce it.
- **Views:** the owner saves views for 👥 Team or 🔒 Only me. Members' views are always their own.
- **Assigning:** tap the 👤 chip on a row, or Assign in the task sheet. Subtasks without their own person follow their parent.
  - The picker shows each person's hours due in the next 7 days against their weekly hours.
  - Only the owner assigns to anyone. Members can take an unassigned task or hand back their own, unless the owner turns on "Members can assign tasks to anyone".
- **Workload** (⋯ → Workload): for each person, hours due in the next 7 days against their capacity, hours left in total, open and overdue tasks, and tasks with no estimate.
- **Person filter** (the 👥 chip next to the task count): Everyone, Mine, a teammate, or Nobody's. The Priority lane is numbered for the person you pick.
- **Week plan** (⋯ → Week plan): pick each person's tasks for this week or next, and see planned hours against their capacity.
  - The owner plans for anyone; members plan their own week.
  - Planned tasks show 📅 This week on the row, and "Show" lists just those.
- **Reports** (⋯ → Reports): for today, yesterday, this week, last week or the last 4 weeks, per person:
  - tasks done, and planned vs done;
  - estimated hours against timer time (how good the estimates are);
  - overdue tasks;
  - tasks done per week over the last 6 weeks.
  Finishing a task records who finished it and when.
- **Comments** in the task sheet, as text or as a voice message (🎤, then "Send voice"; "✨ Write as text" lets AI write it), plus who created and last edited the task. A 💬 count shows on the row.
- **Plan starts with everyone:** tapping Plan always shows everyone's tasks. Your own people filter is back in Execute.
- **Activity:** what each person finished, added, changed and commented, day by day, with the day's completed work. Changes are recorded in `teams/main/activity`. A task's comments page shows them between the comments.
- **Collapsed folders** follow you across your devices (each person has their own).
- **Backup** (owner, ⋯ → Download team backup): a JSON file with tasks, comments, views, tags and members.
- **Per person, per device:** theme, which folders are collapsed, search, unlocked preferences.
- **Rules:** `firestore.rules` enforces the permissions on the server, not only in the app.
- **Personal mode:** opening `index.html` as a file, or adding `?demo=1` to the address, uses the original version that stores everything on this device.

Setup, once:

1. Set the owner's Google email in `public/team.js` (`OWNER_EMAIL`) and in `firestore.rules` (`ownerEmail()`).
2. Firebase console → Authentication → Sign-in method → enable **Google**. Under Settings → Authorized domains, add the site's domain.
3. Firestore Database → Create database (production mode) → Rules → paste `firestore.rules` → Publish.

Test with the emulators: `tests/team/run.sh` (needs Java). After changing `firestore.rules`, paste it into the Firebase console again and Publish.

## Tests
Headless browser tests using [Playwright](https://playwright.dev), emulating an iPhone 13.

```sh
npm install playwright
npx playwright install chromium
# t66 (PWA/offline) needs a local server: python3 -m http.server 8765 --directory public &
for t in tests/*.js; do echo "== $t"; node "$t"; done
```

`tools/check/full.sh` runs all of them (personal and team), `tools/check/some.sh <tests>` a few side by side, `tools/check/preview.sh <file>` makes the one-file preview. Overnight work: `tools/check/NIGHT.md`.

Each test prints its checks and ends with `errors: none` when the page threw no errors. Screenshots go to `screenshots/`.
