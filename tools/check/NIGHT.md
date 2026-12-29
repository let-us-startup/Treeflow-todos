# Overnight work

Starts only on a night the owner has confirmed ("Start tonight"), with the list confirmed that evening.

1. Only designs the owner has approved, at most 3, in their order. No ideas of your own.
2. Something is unclear: stop that task, write the question in the report, go on with the next one.
3. Each task gets its own branch: `night.sh start <name>`, then `night.sh save "<message>"` in the folder it prints.
4. Each task gets its own test and a full run (`full.sh`). Anything but ALL GOOD is reported as not ready.
5. Never: push to `main` or merge into it, deploy, touch the team's data or the Firebase rules, or delete anything that the night didn't make.
6. The preview is "TreeFlow night build", never the normal one: `preview.sh <file> "TreeFlow night build"`. It shows personal mode only.
7. At the end: `night.sh main`, and the report. Per task: built / not ready / waits for an answer, what changed, the tests. Then whether main is unchanged, the preview link, and what to reply ("Make 1 live", "Change …", "Drop it").

In the morning a task goes live only when the owner says so. Tasks that touch the same part are combined and tested again first.
