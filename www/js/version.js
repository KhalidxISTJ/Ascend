// The feature log shown by the version badge ("What's new").
// To add an update: copy the top entry, paste it ABOVE it, and change the text.
// Keep the newest entry first. A section's `title` is optional (leave it out for a plain list).
const ASCEND_VERSION = {
  version: "1.0.0",
  stage: "Alpha",

  updates: [
    {
      version: "1.15.1 Alpha",
      date: "2026-12-29",
      summary: "The Roadmap works on the phone again.",
      sections: [
        {
          items: [
            "Fixed: the Roadmap box was squashed to nothing on narrow screens.",
            "Skills that don't fit next to each other go on the next row instead of off the screen.",
          ],
        },
      ],
    },
    {
      version: "1.15.0 Alpha",
      date: "2026-12-28",
      summary: "Alarms show your why.",
      sections: [
        {
          items: [
            "Must do quests have a \"Why am I doing this?\" box. The alarm shows it in big text.",
            "Write one reason per line to see a different one each day.",
          ],
        },
      ],
    },
    {
      version: "1.14.1 Alpha",
      date: "2026-12-27",
      summary: "Rename and move skills on the Roadmap.",
      sections: [
        {
          items: [
            "Rename a skill with a button on its page.",
            "Move to... puts a skill under another one, with all its steps and sub-skills.",
          ],
        },
      ],
    },
    {
      version: "1.14.0 Alpha",
      date: "2026-12-27",
      summary: "New sidebar, easier Library on the phone, and a real app icon.",
      sections: [
        {
          items: [
            "New sidebar: your picture, level and XP, with links to XP & rewards, Weekly review, Phone time and Settings.",
            "Library on the phone: the folders fill the screen, and a page opens on its own with a back button.",
            "Home shows when a journal entry is ready to look back on.",
            "The app icon has the Ascend logo on a dark blue background instead of the green grid.",
          ],
        },
      ],
    },
    {
      version: "1.13.0 Alpha",
      date: "2026-12-27",
      summary: "App blocker for YouTube and Instagram.",
      sections: [
        {
          items: [
            "App blocker in Phone time: pick how long you get for YouTube and Instagram together. When it is used up, they are blocked until midnight.",
            "You get a message when 5 minutes are left, and one \"5 more minutes\" a day.",
            "Turning it off or adding time only counts from the next day, except on the first day.",
            "Fixed: Phone time missed the first minutes after a restart.",
          ],
        },
      ],
    },
    {
      version: "1.12.0 Alpha",
      date: "2026-12-27",
      summary: "XP log, your own rewards, and every missed repeating quest costs XP.",
      sections: [
        {
          items: [
            "XP & rewards in Misc: your net XP for every day and where it came from.",
            "Set your own rewards for a level. Once earned, a reward stays earned even if your level drops.",
            "Every repeating quest you miss now costs its XP, not only Must do. This starts the day after you update.",
            "3 free cancels a week. After that, cancelling costs the same XP as missing it. Change the number in Settings.",
          ],
        },
      ],
    },
    {
      version: "1.11.0 Alpha",
      date: "2026-12-27",
      summary: "Codex undo, search and reverse, and a streak warning.",
      sections: [
        {
          items: [
            "Undo in a Codex review takes back your last grade, as many times as you need.",
            "Search all your cards at the top of Codex.",
            "Reverse: choose to see the back first, or a mix, before a review starts.",
            "Home warns you after 7 PM if a streak of 3 or more ends tonight.",
            "Fixed: cards with code like && or List<String> now flip and show correctly.",
          ],
        },
      ],
    },
    {
      version: "1.10.0 Alpha",
      date: "2026-12-27",
      summary: "Phone time against your goal.",
      sections: [
        {
          items: [
            "Phone time in Misc: your screen time against 6 hours a day. The phone app tracks it by itself once you allow it, or you type it in.",
            "It shows your last 14 days, this week's average, and if you are doing better than last week.",
            "The weekly review shows your average.",
          ],
        },
      ],
    },
    {
      version: "1.9.0 Alpha",
      date: "2026-12-27",
      summary: "Themes, and missed Must do quests cost XP.",
      sections: [
        {
          items: [
            "Themes in Settings: Blueprint, Black, Forest, Crimson, Violet and Gold.",
            "Use your own picture as the background.",
            "A Must do quest you miss costs the XP it would have given. Home shows it the next day. You can turn it off in Settings.",
          ],
        },
      ],
    },
    {
      version: "1.8.0 Alpha",
      date: "2026-12-27",
      summary: "Library hours, and Codex cards due on Home.",
      sections: [
        {
          items: [
            "Library hours in Misc: tap when you arrive and when you leave. It counts toward 8 hours a week from January 25.",
            "Forgot to tap? Say when you left, or add the visit later.",
            "On Sunday at 2 PM your phone tells you how many hours are left.",
            "The weekly review shows your library hours.",
            "Home shows how many Codex cards are due.",
          ],
        },
      ],
    },
    {
      version: "1.7.0 Alpha",
      date: "2026-12-26",
      summary: "A weekly review, ready for 2027.",
      sections: [
        {
          items: [
            "Weekly review in Misc: how much you finished, what you missed most, practice days, focus time and what is due.",
            "Pick one thing to fix. Home shows it all next week, and the next review asks if you did it.",
            "Write your goals for the year and see them every week.",
            "Home reminds you on Sunday, and on Monday if you forgot.",
          ],
        },
      ],
    },
    {
      version: "1.6.0 Alpha",
      date: "2026-12-26",
      summary: "A password for your private habits.",
      sections: [
        {
          items: [
            "Quit tracker: mark a habit as private and its name, log and notes need a password.",
            "It locks again by itself when you leave the page or the app.",
            "Home: the time left today shows seconds.",
          ],
        },
      ],
    },
    {
      version: "1.5.0 Alpha",
      date: "2026-12-26",
      summary: "A new Calendar that works for any day.",
      sections: [
        {
          items: [
            "Calendar: see any day or week, with due dates, prayers and a line for the time now.",
            "Quests at the same time sit next to each other, and clashes are listed so you can fix them.",
            "Tap a quest in the Calendar to edit it.",
            "Home: other quests happening right now show under Current Quest.",
          ],
        },
      ],
    },
    {
      version: "1.4.0 Alpha",
      date: "2026-12-26",
      summary: "Due dates for school and a much shorter Home page.",
      sections: [
        {
          title: "New",
          items: [
            "Due dates in Misc: add homework and exams, or paste a whole syllabus. The phone reminds you 3 days before and the day before at 5 PM.",
            "Home shows what is due in the next two weeks.",
            "Copy my data in the death counter: every death as text, ready to paste.",
            "Focus timer: tap 15, 30, 45 or 60.",
          ],
        },
        {
          title: "Cleaner Home",
          items: [
            "Choose file, the name box and Save are gone. Tap the pencil to change your name or picture.",
            "All the number boxes are now a few short lines.",
            "Current Quest is first. Empty cards are hidden. Cancel and Notes are behind the three dots.",
          ],
        },
      ],
    },
    {
      version: "1.3.0 Alpha",
      date: "2026-12-26",
      summary: "A Fortnite death counter and a morning alarm that tries longer.",
      sections: [
        {
          items: [
            "Death counter in Misc: tap how you died. After 10 deaths it shows what to fix next.",
            "Your own reasons in the death counter: tap Something else.",
            "Fixed the version badge showing on top of pop-ups.",
            "Fixed the bottom bar stealing a tap right after typing.",
            "Morning alarm keeps coming back for 45 minutes instead of 15 if nobody answers it.",
          ],
        },
      ],
    },
    {
      version: "1.2.0 Alpha",
      date: "2026-12-25",
      summary: "Quests no longer reset by themselves, a stricter morning alarm, habits and a quit tracker.",
      sections: [
        {
          title: "Fixed",
          items: [
            "A laptop tab left open overnight can no longer undo quests you completed on your phone.",
            "Two open devices no longer make each other reload over and over.",
            "Quests sync one by one: ticking different quests on two devices at the same time keeps both.",
            "Editing a quest while a sync comes in no longer loses the edit.",
            "Your profile picture is stored smaller, so syncing is lighter.",
            "Weekly quests now keep their streak on the days they do not run.",
          ],
        },
        {
          title: "New",
          items: [
            "Morning alarm: the get-out-of-bed alert can only be ended by scanning your code. Tapping Scan gives you 3 quiet minutes to walk to it.",
            "Habits: set a goal of days in a row (66 by default) in step 4 of the quest maker.",
            "Skills: up and down buttons to set their order (behind the three dots).",
            "Phone menu: one bar at the bottom instead of three rows at the top. Roadmap, Calendar and Misc are under More.",
            "Calmer quest cards: Edit, Hide, Cancel and Delete moved into the arrow at the bottom of the card.",
            "Quit tracker in Misc. Private, stays on this device.",
          ],
        },
      ],
    },
    {
      version: "1.1.0 Alpha",
      date: "2026-11-24",
      summary: "Quests page overhaul, reminders you can control, and new Codex review settings.",
      sections: [
        {
          title: "Quests",
          items: [
            "Sort by Adaptive (next review soonest). Category, Difficulty and Date Created sorting now really work.",
            "Hold a section tab, then drag it left or right to reorder.",
            "Manage sections (gear button): add, rename, reorder and delete. Quests are never deleted with a section.",
            "Deleting a quest now asks you to confirm.",
            "One tap adds all the Juz Amma review quests (Manage sections > Tools).",
            "New Must do option: add a small first action and a time window to a quest. Alerts for it are coming soon.",
          ],
        },
        {
          title: "Ongoing",
          items: [
            "Tap Ongoing on the Current Quest card when you start. That quest sends no reminders today.",
            "A green Ongoing badge shows on the quest while it is on.",
          ],
        },
        {
          title: "Notifications",
          items: [
            "Anytime quest summary at 12 PM, 5 PM and 9 PM (times are editable in Settings). Quiet hours still apply.",
          ],
        },
        {
          title: "Codex",
          items: [
            "New review settings screen before each review: order (shuffled or as created) and session size (15, 20, 30 or all cards).",
            "Optional timer: for the whole session, or per card. When the per-card time runs out, the answer shows and the card counts as Again.",
            "Review more reuses your saved settings.",
          ],
        },
        {
          title: "Fixed",
          items: ["Section tabs now refresh when your sections sync from another device."],
        },
      ],
    },
    {
      version: "1.0.0 Alpha",
      date: "2026-08-11",
      summary: "AI Roadmap Generator",
      sections: [
        {
          title: "AI roadmaps",
          items: [
            "Added AI-generated learning roadmaps.",
            "Generated roadmaps can be imported directly into the Skill Tree.",
            "Added structured roadmap JSON generation.",
            "Added roadmap persistence through localStorage.",
            "Improved the Skill Inspector and roadmap navigation.",
          ],
        },
        {
          title: "New",
          items: ["All Day bar on Calendar.", "Update panel (this screen)."],
        },
        {
          title: "Fixed",
          items: ["Completed one-time quests lingering forever."],
        },
      ],
    },
  ],
};