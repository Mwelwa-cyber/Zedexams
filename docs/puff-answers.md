# Puff answers teachers' questions

A teacher types or says a question to Puff, the guide on every teacher page, and gets a short
answer about ZedExams in Puff's own voice. The code is `functions/puffAsk` (the answers),
`src/features/puffGuide` (what a teacher sees) and `src/features/puffAnswers` (the admin page).

## Switching it on

1. Merge and wait for the deploy. Nothing changes for teachers: the switch is off, and only admins see the question box.
2. Try it as an admin in Teacher view. **Admin › Settings › Puff's answers** has "Try Puff as": Free, trial, Pro or Max, and a button to start your own count again.
3. **Admin › Settings › Developer › "Puff answers teachers' questions"** (`featureFlags.puffAnswersForTeachers`) opens it to teachers. "Puff guides teachers" has to be on too.

It uses two secrets that are there already: `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY`. No new one is needed.
The new Firestore and Storage rules come with the same deploy.

## What costs what

| What a teacher does | AI | Voice | Counts today |
| --- | --- | --- | --- |
| Opens a page ("Open lesson plans") | no | no | no |
| Asks what somebody asked before | no | no, it is saved | no |
| Asks something new | one short call | about one ElevenLabs credit a letter, about 250 | yes |
| Asks something that is not about ZedExams, or that Puff is not sure of | one short call | no | no |

- New answers a day: Free 5, trial 20, Pro 20, Max 50. The day starts at midnight in Zambia. The server counts.
- Every AI call goes through the site's own monthly limit. When it is used up, saved answers and pages still work.
- The voice has limits of its own: 5,000 credits a day and 25,000 a month. After that a new answer has words only.
- With the sound off no voice is fetched, so none is made.

All of these numbers stand at the top of `functions/puffAsk/askCore.js`, each once. So do Puff's voice (`VOICE`),
whether saved answers go on at the limit (`SAVED_AT_LIMIT`), and what counts (`COUNTS`).

## When two questions are the same

First by their words, with no AI (`meaningCore.js`): "How do I set a paper?" and "Where can I make a test?" have one
key, "How do I print a paper?" has another. A question with a new key goes to the AI together with the nearest saved
questions, and the AI may say that one of them asks the same. The code checks that again (`canBeSame`): two questions
of which only one prints, deletes or says "not" are never the same.

## What is kept

The plain question, the answer, its page and its recording. Never who asked. An answer that came from a question with
a name, a number or an address in it is shown to that teacher and not saved. `puffUsage/{uid}` has only how many, and
goes when the account does. The microphone is the browser's own: it sends the sound to the browser's maker to be turned
into words, and ZedExams gets only the words, once the teacher presses the arrow. In the Android app, which may not use
the microphone, there is no microphone button, and Puff points to the one on the keyboard.

## What Puff may say

Only what stands in `functions/puffAsk/puffFacts.json`, which `npm run puff:facts` makes from the words of the guide
(`src/features/puffGuide/lib/parts.js`). Change a part there and run it again; `test:puff-pages` fails until then. A saved
answer whose part has changed is marked "Page changed" in the admin list.

An answer is said only when it is short: 6 sentences and 480 letters at most. A right answer that is longer is asked for
once more, shorter. If it is still too long, its first steps are kept and Puff offers to show the rest step by step, but
only when nothing except steps is left out. When Puff is not sure but knows the page, it offers that page first.

## Lines that wait for a recording

Until these are recorded they are only written, never read by another voice. Record them in Puff's voice (`VOICE` in
`askCore.js`), pack them, and add them to `lib/voices/welcome.js`: Puff then says them, with nothing else to change.
ElevenLabs charges about one credit a letter.

### Round a question: 13 lines, about 873 credits

| Line | Letters |
| --- | --- |
| Let me think… | 13 |
| You’re welcome. Ask me anything else about ZedExams. | 52 |
| Hello, I’m Puff. Ask me anything about ZedExams, or tell me which page to open. | 79 |
| That’s my questions for today. See you tomorrow! | 48 |
| I can still open any page for you. | 34 |
| With Pro, you can ask me more every day. | 40 |
| I’m still busy with your last question. Give me a moment. | 57 |
| I only know about ZedExams, so I can’t help with that one. Ask me about your lessons, your papers or your class. | 112 |
| I’m not sure about that one, and I don’t want to tell you something wrong. Try other words, or ask a person in Help & Support. | 126 |
| I can’t find a page by that name. Look through the list, or try another word. | 77 |
| I can’t take new questions just now. I can still open any page, and answer what teachers have asked before. | 107 |
| I couldn’t find the answer just now. Please ask me again in a moment. | 69 |
| You are not on the internet now. Ask me again when you are. | 59 |

### Opening a page: 50 lines, about 1336 credits

| Line | Letters |
| --- | --- |
| Here is Schemes of Work. | 24 |
| Here is Weekly Forecast. | 24 |
| Here is Lesson Plans. | 21 |
| Here is Record of Work. | 23 |
| Here is Class Timetable. | 24 |
| Here is Past Papers. | 20 |
| Here is Exam Timetable. | 23 |
| Here is Template Bank. | 22 |
| Here is Zedphonics. | 19 |
| Here is Slide lessons. | 22 |
| Here is Books & Guides. | 23 |
| Here is Assessments. | 20 |
| Here is My assessment papers. | 29 |
| Here is Question Bank. | 22 |
| Here is Mark Schedule. | 22 |
| Here is School-Based Assessment. | 32 |
| Here is Primary SBA Studio. | 27 |
| Here is Secondary SBA Studio. | 29 |
| Here is SBA Year Planner. | 25 |
| Here is SBA Mark Tracker. | 25 |
| Here is Class List. | 19 |
| Here is Results and analysis. | 29 |
| Here is Class Register. | 23 |
| Here is Syllabi Studio. | 23 |
| Here is Curriculum. | 19 |
| Here is School Calendar. | 24 |
| Here is your Home page. | 23 |
| Here is My Library. | 19 |
| Here is Drafts. | 15 |
| Press the bell at the top to see your notifications. | 52 |
| Here is My profile. | 19 |
| Here is the Subscription page. | 30 |
| Here is Offline Library. | 24 |
| Here is Help & Support. | 23 |
| Here is Settings. | 17 |
| Here is Profile, in Settings. | 29 |
| Here is Security, in Settings. | 30 |
| Here is School, in Settings. | 28 |
| Here is Branding, in Settings. | 30 |
| Here is Resources, in Settings. | 31 |
| Here is Teaching Profile, in Settings. | 38 |
| Here is My Teaching Timetable, in Settings. | 43 |
| Here is AI Preferences, in Settings. | 36 |
| Here is AI Memory, in Settings. | 31 |
| Here is Smart Defaults, in Settings. | 36 |
| Here is Notifications, in Settings. | 35 |
| Here is Appearance, in Settings. | 32 |
| Here is Subscription, in Settings. | 34 |
| Here is Advanced, in Settings. | 30 |
| Here is Puff, your guide, in Settings. | 38 |

### Books & Guides, whose recorded line is out of date: 5 lines, about 371 credits

The recorded one still says that the books are not open yet. Puff's answers already use these instead. The guide's own
words (`parts.js`) change together with the recording.

| Line | Letters |
| --- | --- |
| ZedExams’ own books, workbooks and worksheets are here, to read on your phone or computer. | 90 |
| Press Open the book, or press Open on a workbook. | 49 |
| Then press a unit to read its pages. | 36 |
| On Free you can read the first units of a book and the first pages of a workbook. With Pro or Max you can read all of it. | 121 |
| Yes, on Max. Press Print on a workbook, or Choose sheets on the worksheets. | 75 |
