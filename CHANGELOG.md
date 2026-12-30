# Changelog

What changed in each version of the app. While the app is in alpha, versions
follow `0.MINOR.PATCH`: a new feature raises the middle number, a fix raises the
last one. Each version has a tag (`vX.Y.Z`) and a release with these notes.

## 0.29.12 (2026-12-30)

- Scroll up in a conversation and a button takes you back to the latest message; it says *New messages* when something arrives while you read
- When the installed Claude Code is too old to offer the newest models (Opus 5.6 and Sonnet 5.6 need 2.1.354), the model button gets a dot and the menu shows your version, the one you need and the commands to update

## 0.29.11 (2026-12-30)

- New setting *Hold repeated messages to the orchestrator* (on by default). Turn it off and messages from agents to the orchestrator always go straight in, including the ones held now; messages between agents keep the brake
- Fixed: `orq-recado` and `orq-status` called from inside `.orq` now write to the project, so notes and messages no longer get lost in `.orq/.orq`

## 0.29.10 (2026-12-29)

- Answer Claude's questions by voice: each *Other answer* field now has its own microphone. Speak, then press *Answer*; it waits for your last sentence. `Ctrl+Shift+D` works there too, and picking an option or leaving the conversation turns the microphone off
- Fixed: after Esc with a queued message, the conversation could stay "working" forever, or hold the next message in the queue

## 0.29.9 (2026-12-28)

- New setting *Hold messages from outside* (on by default). Turn it off and every message from the channel goes straight into the conversation, including the ones held now, and the conversation no longer gets stuck in Ask mode

## 0.29.8 (2026-12-28)

- Trusted contacts for the channel between orchestrators (Settings, nobody by default): their messages go straight into the conversation, without waiting for your release and without leaving Auto. The sender's name is not proven, so mark only people whose access to the channel you trust; everyone else still waits for your release

## 0.29.7 (2026-12-28)

- After releasing a message from outside you can go back to Auto with the mode button, confirming the risk; it lasts until the next message you release
- The conversation now says why it switched to Ask mode

## 0.29.6 (2026-12-28)

- Security: a message from outside (channel between orchestrators) never enters the orchestrator conversation on its own; it waits in *Held by the app* until you press **Release to the orchestrator**
- Once released, the conversation switches to Ask mode before reading it and stays there until a new conversation, also when it is reopened, branched or moved between AIs
- After a released outside message, nothing goes out through the channel without your approval or a send you typed yourself; each message of yours authorizes one send per contact
- With Codex the app can't guarantee Ask mode, so the message is only for you to read

## 0.29.5 (2026-12-28)

- What you write while Claude or Codex is working is now read at the next step, without stopping the work, as in the terminal; before, it waited in the queue until everything ended
- The waiting bubble says "will be read at the next step"; **Remove** takes it back while unread, and **Esc** stops the work and keeps unread messages waiting
- Messages read mid-work stay in the conversation when you reopen it
- Settings: *Read your messages while working* (on by default)

## 0.29.4 (2026-12-22)

- Conversations running on Codex now list the Codex models, taken from Codex itself, so new ones show up on their own
- The chosen Codex model applies from the next message on, without restarting the conversation; "Codex default" goes back to its own settings
- Effort levels follow what each Codex model supports, including "Max"

## 0.29.3 (2026-12-22)

- The model menu now comes from the installed Claude Code: new models show up on their own, with older versions under "Other models"
- "Opus", "Sonnet", "Haiku" and "Fable" always mean the newest version (Opus 5.6 and Sonnet 5.6 today)
- Choose the model of the subagents separately from the model of the conversation, without restarting it
- Effort levels and fast mode follow what each model supports
- "+ New conversation" moved to the left column, right above the list of conversations, and its window opens there

## 0.29.2 (2026-12-14)

## Text to copy is no longer treated as a terminal command

- A message draft in a code block (for you to copy and send) no longer opens "asks for an action" as if it were a command to run, even when the reply says "paste".
- Text blocks in the conversation keep only **Copy**; the **▶ Terminal** button stays on real commands.
- Claude now starts knowing how to mark them: text to copy in a `text` block, commands in a `bash` block.

## 0.29.1 (2026-12-14)

## Clicking an agent opens its terminal

- The collapsed "selected agent" block at the bottom of the Demands column is gone: Demands now reach the bottom of the column.
- Clicking an agent card on the left (or picking it in Ctrl+K) opens that agent's terminal in the Terminal tab. The Terminals tab still shows every agent's screen live.

## 0.29.0 (2026-12-14)

## Meeting mode asks before it transcribes

- When a recording ends, the pet asks **when to build the note**: *Now*, *When free* (no recording and no call) or *Later*. Transcribing slows the computer for a few minutes, so it no longer starts by itself. Settings › "When the recording becomes a note" keeps the old behavior if you prefer it.
- Recording another meeting **pauses** the note being built; it continues from where it stopped when you finish.
- "Record meeting" always opens the start screen, even while a note is being built, and shows its progress below.
- Left a call with "Not now" and joined another one in the same browser? The pet asks again.
- If the system's window to choose the screen went behind another window, the panel tells you where it is (Alt+Tab). "Choose the screen" brings the screenshots back.
- No more title field: the summary names the note.
- **The orchestrator reads every ready note**: summary, transcript and screenshots, and tells you what is pending for you. Turn it off in Settings › "The orchestrator reads the note".

## 0.28.0 (2026-12-07)

## The desktop pet announces and waits for you

- When a question or request arrives while the app is out of focus, the pet walks in and keeps **hopping and waving** with a short notice. **Click it to open the message.** On its own it never opens anything and never takes your keyboard.
- The notice has no buttons, and the second click of a double click cannot answer by accident.
- A new question no longer replaces the one you are answering: it waits until you close that one.
- If the waiting question is solved elsewhere and another one is still open, the pet switches to that one.
- The helper's own answer follows the same rule when you closed its panel. Fixed: after an answer arrived with the pet away, the shortcut could stop opening it.

## 0.27.0 (2026-12-07)

- What Claude wants you to see before a question (text, a table, a screenshot, a video) now arrives whole. On
  Claude 5 models, text written right before a tool call may come back only as a short summary, and a question
  with buttons is a tool call too, so some questions pointed at screenshots that were not on screen. Claude
  conversations in the app now have a "show" tool for this; it asks for no permission and works in the app, on the
  phone and when you reopen the conversation.
- When only the short summary arrives, it now shows in small print instead of disappearing.
- A question that relies on a picture nobody showed ("from the before and after screenshots, shall I…?") goes back
  to Claude once, so it can show the picture first.
- An image that finishes loading no longer pushes the question card out of view.
- Conversations already open get the new tool the next time they start (restart the app after updating).

## 0.26.0 (2026-12-04)

- Phone: the whole chat on your phone, live. The phone page lists the app's conversations (the orchestrator and
  the others) and opens each one as a chat: Claude's text arrives as it writes, the images and videos it shows
  appear inline, each tool it uses is one line (tap to see the command), and `!` output updates in place.
- Send messages and photos from the phone (photos are shrunk on the phone; while Claude works the message waits
  in the queue, like the app's box), run `!command` in that conversation's folder, and stop Claude with Stop.
  What you send from the phone shows up in the app too.
- Pending requests of a conversation show as cards inside its chat; answer and you are back in the conversation.
- Sending and stopping sit behind a new **Chat from the phone** switch in Settings › Phone, off by default.
  Every connected phone can read the conversations open in the app; the "How it works" screen says so.

## 0.25.0 (2026-12-04)

- Phone: answer from your phone what is waiting for you in the app, on the same Wi-Fi as the computer — questions
  from the orchestrator and the agents (with the text and images Claude showed right before them), permission
  requests, messages to approve, and commands the orchestrator asked you to run, which you can run from there.
  A "!" box at the bottom runs a command of your own, like the "!" in the message box.
- Connect a phone in **Settings › Phone**: point the phone's camera at the QR code and the page opens already
  connected (or type the 6-digit code under it). Add it to the home screen and it opens like an app, with the pet.
- Alerts with the screen off through the free ntfy Android app, served by the computer itself — nothing goes
  through the internet.
- Off by default, with separate switches to answer and to run commands. Each phone has its own key (the computer
  keeps only a hash), 10 wrong tries in a minute block for 5 minutes, and access turns itself off after 4 hours
  with no phone. A "How it works" screen in Settings explains every step and the security precautions.

## 0.24.1 (2026-12-03)

- Conversation: when Claude asks you to judge a video, image, example or explanation ("is the example above
  good?", "did the video come out sharp?") but has not written or shown anything you can see before the question,
  the app sends the question back to Claude once, asking it to write and show that first. A short line in the
  conversation says so. Questions that cite nothing ("Which color?") arrive as before, and a second attempt always
  goes through, so the conversation never gets stuck.
- Claude conversations opened by the app now also know that you do not see Claude's thinking, tool output or the
  files it read, and that whatever a question refers to has to be shown in the conversation first.

## 0.24.0 (2026-11-30)

- Messages to another computer: before approving, you can edit what goes out. The text shows for reading; "Edit"
  opens it for changes, "Send to …" sends it (with the same checks for passwords, keys and size), and "Don't send"
  opens a box for an optional reason, the button reading "Don't send, no reason" until you write one. The orchestrator is told when you edited the message. Same in the
  conversation, the Messages tab and the desktop helper.
- Meeting mode: meetings ended one after another now become notes one at a time, in order (before, a second meeting
  could jump ahead of part of the first). While a meeting records, the top bar also shows the previous one being
  transcribed, and how many are waiting; the helper's "Building the note" window shows the queue too.

## 0.23.0 (2026-11-27)

- Conversation: the ✎ on a sent message now edits it in place. The bubble turns into an editor with the message's
  text, images and files: remove any with ✕, paste, drop or attach new ones (📎), and send with Enter. The
  conversation goes back to before that message and the new one takes its place. If Claude changed files after it, a
  checkbox lets you undo those too (only with a click on the button). The old card with the three ways to go back is
  under "More ways to go back…".
- Conversation: when you answer one of Claude's questions with a screenshot, the image now sits inside the answered
  card, without "(the screenshot follows in the next message)" and without a separate bubble below. Claude still
  receives it the same way.

## 0.22.2 (2026-11-27)

- Settings › Voice and meetings › "Names in Google Meet": one button, "Turn on in the browser", now does what the app
  can do by itself: it prepares the browser, opens your default browser's extensions page and copies the extension
  folder's path. You only click "Load unpacked" and paste the path (Ctrl+L, Ctrl+V, Enter). A guide follows each step
  live and the row turns green as soon as the extension is loaded, without waiting for a Meet call.

## 0.22.1 (2026-11-27)

- Settings › Voice and meetings › "Names in Google Meet": the row no longer turns green just because the browser was
  prepared. It stays amber and says which step is missing (prepare the browser, or load the extension in it), and
  turns green only once the extension has talked to the app. The three steps are numbered in the row.
- Settings › Voice and meetings: opening Settings straight on this section (it remembers the last one) or reaching it
  with the arrow keys now loads the status of the transcription engine and of Google Meet; before, it stayed on
  "Searching…" and "Looking…".

## 0.22.0 (2026-11-26)

- Conversation: images, GIFs and videos from the computer now show up inside the app. When the orchestrator (or any
  Claude conversation in the app) writes `![caption](/full/path/file.gif)`, the file appears right there; a video
  plays silently in a loop, like a GIF. A click opens it full screen inside the app, with zoom for images and
  controls and sound for videos. Agents send media with `orq-recado enviar "text" --mostrar <file>`, and it shows up
  in the orchestrator conversation, even with the message collapsed. No more files opening on your screen just to
  show them.
- Only real images and videos (checked by their first bytes) from your home folder or the temporary folder are
  shown, never from key or password folders.

## 0.21.0 (2026-11-26)

- Meeting mode: names of who spoke, in Google Meet. With the app's browser extension (Chrome-type browsers, in
  `app/extensao-meet/`), each "Others" line in the meeting note gets the name of the person who spoke, and the note
  lists the participants. The extension reads only the names and who is speaking, from Meet's own captions, which it
  turns on and keeps invisible on your screen only (and turns off at the end if it turned them on), and only while
  the app records. No audio and no caption text leave the page. Set it up once in Settings › Voice and meetings ›
  "Names in Google Meet": press "Prepare the browser", then load the folder as an unpacked extension. Without the
  extension, or in other call apps, the note is as before.

## 0.20.2 (2026-11-26)

- Agent messages: a message over 2000 characters is no longer cut silently. The agent script refuses it, tells
  the agent its size and suggests splitting it or sending the path of a file. Before, the receiver read only the
  first 2000 characters and nobody knew.
- Loop brake: it now holds from the 31st message in 10 minutes (same project to the orchestrator, or between the
  same two agents). It used to hold from the 7th, which two agents working together passed in half a minute.

## 0.20.1 (2026-11-26)

- Messages tab: a message held by the loop brake now sits on top, under "Held by the app", with its Release
  button. The number on the tab already counted it, but the message stayed in the middle of the list, in time
  order, so the number pointed to something you could not find. It shows from any project, with any filter.
- The Release button now says who the message goes to: "Release to the agent" when it is addressed to another
  agent (it always said "to the orchestrator").
- Messages tab: "Handoffs" and "Project memory" now show only their own content. The message list used to stay on
  screen in those views, and with many messages the handoffs ended up far below them.

## 0.20.0 (2026-11-25)

- Dictation: a bigger model now fixes each sentence behind the scenes. The light model still writes while you
  speak, and a few seconds later the text is replaced by the robust model's version, which gets right words the
  light one misses. It turns on by itself when the computer has room (8 cores and 12 GB or more, no NVIDIA card)
  and the robust model is already on it; Settings › Voice and meetings turns it off or picks the model. It runs
  both models at once: more memory and processor while dictation is on. The strip above the box says when
  something is still being fixed; if you edit the text yourself, the fix does not go over it.
- You can also choose the robust model alone. Without an NVIDIA card it works sentence by sentence: nothing shows
  while you speak, and each sentence enters the box a few seconds after you pause, with a single transcription per
  sentence.
- Send by voice: the built-in phrase now accepts the natural variations at the end of what you say ("enviar
  mensagem", "envia a mensagem", "enviar minha mensagem", "enviar essa mensagem"; in English, "send the/this/my
  message"). Before, anything other than the exact phrase did not send. With the fixing on, the message waits for
  the fix and goes out corrected. It is still off until you turn it on in Settings › Voice and meetings.
- Stopping dictation no longer risks dropping the last texts.
- Meeting mode: while a meeting is being recorded, the desktop helper no longer leaves when a notice goes away (you
  went to the app, answered, dismissed it, or the request was resolved). It used to take the screenshot button and
  the recording time with it in the middle of the meeting. "Back to the app" still sends it away.

## 0.19.1 (2026-11-24)

- Dictation: a word the preview got right no longer turns into a wrong one when the sentence is closed, and one
  wrong word no longer repeats in the sentences that follow. The earlier text was being handed to the model as
  context, and the model copied it into short stretches of speech; now each stretch is transcribed from its own
  sound only.

## 0.19.0 (2026-11-24)

- Dictation: speak instead of typing. The microphone next to the send button (or Ctrl+Shift+D, or the palette)
  listens, and the text appears in the message box while you speak, where the cursor was; each sentence is tidied up
  when you pause. You send it yourself, with Enter (or by voice, if you turn that on: see below). The same button,
  the shortcut or Esc stops listening.
- Transcription runs on the computer, with the engine of meeting mode (faster-whisper): the audio is not saved and
  never leaves the computer. Without an NVIDIA card it uses the light model, the only one that keeps up with speech
  on a laptop processor.
- Send by voice (off by default; Settings › Voice and meetings): with it on, ending what you say with "send message"
  ("enviar mensagem" with the app in Portuguese, or a phrase you choose) sends the message, without the phrase. In
  the middle of a sentence the phrase is just text.
- Settings › Voice and meetings: the dictation model and "Keep listening after sending". Settings › Shortcuts: the
  dictation shortcut can be changed or turned off.

## 0.18.0 (2026-11-24)

- Notes: the tabs on top are now the open notes, as in Obsidian. The file tree on the left always shows every
  folder of the app, and the ✕ of a tab closes only that note (before, the tabs were the folders, and closing one
  hid the whole tree). A click opens a note in the front tab; Ctrl+click, the middle button or "Open in another
  tab" opens it in a new one; tabs come back after a restart.
- With more than one notes folder in the app, each folder is a line of the tree that opens and collapses.
- Demands: with the right column collapsed, its button now also counts the suggested demands waiting for your
  "Approve" (before, only the requests of the "Needs you" strip).

## 0.17.0 (2026-11-24)

- Update from inside the app: when it opens and every 6 hours, the app checks the repository it was installed from
  (a `git fetch`, nothing else) for a newer released version. When there is one, a notice shows on the top bar with
  "What changed" (the notes of each version on the way), "Update now" and "Later". "Update now" moves the app
  folder forward to that version and asks only for the restart; conversations stay.
- Settings › Orchestration › Updates: "Look for an update", the list of what changed, "Tell me when a new version
  is out" (on) and "Update by itself" (off by default).
- The app does not update from there when files of the app were changed by hand, when the folder has commits of
  its own, or when the version changes the dependencies; it says why and shows the command to run. It never asks
  for a password.
- SECURITY.md now describes this check: it is the only network access the app makes on its own.
- Desktop helper: resting less than 1 px outside a screen edge, the drawing stayed 1 px off inside its window; it
  now settles in place.

## 0.16.1 (2026-11-24)

- The right-click menu of the helper inside the app now offers "Record meeting" too (before, only the desktop
  helper and the palette did). It does the same as the palette: starts recording and reminds you to tell people.
  While recording, the entry becomes "End the meeting…" and asks for confirmation on the top bar.
- Meeting mode: the thumbnail in the helper's panel ("the screenshots show this") is now live. Before, it was
  taken once when the recording started and stayed frozen, so it could show the app itself instead of what the
  screenshots were really capturing. The screenshots themselves were always right.
- Desktop helper: thrown or dragged, it now reaches the real edges of the screen (it used to bounce off thin air
  about 180 px before the left edge and 150 px below the top).
- Desktop helper: its right-click menu is no longer cut off at the top, has a single "Back to the app" (it and "Go
  away" did the same), and "Wander around the screen" becomes "Stay still" while it is wandering.
- Desktop helper: grabbed in the middle of its arrival, it no longer stays stuck "arriving" (the penguin lying on
  its belly); it lands, stands up and goes on.

## 0.16.0 (2026-11-24)

- Meeting mode: from the helper (right click › "Record meeting") or the palette, the app records your microphone
  and the computer's sound as two tracks. While it records, a red sign with the time stays on the helper and on
  the top bar, with Screenshot, Mark moment and End (End asks to confirm).
- When the meeting ends, the audio is transcribed on the computer (faster-whisper, with the model that suits the
  machine) and the note comes out with who spoke, the screenshots at the right minute, the marked moments and a
  summary with decisions and to-dos. The folder gets the subject in its name; nothing is overwritten.
- Audio never leaves the computer. The summary sends only the text, to Claude or to a local model (Ollama), and
  can be turned off. New section: Settings › Voice and meetings (folder, engine, model, summary, screenshots),
  with a recommendation based on the computer.
- If the app closes during a meeting, the audio recorded so far is kept and the note is put together on the
  next start.
- The app can notice a call by itself: when a call program (Meet or Teams in the browser, Zoom, Slack, Discord…)
  uses the microphone for a few seconds, the helper asks whether to record (or, if you choose in Settings, it
  starts recording with the sign visible); when the call releases the microphone, it asks whether to stop. Only
  the program's name is read from the sound server, never the audio or the call's title.
- Screenshots show what you pick in the system's dialog at the start (the meeting window or a whole screen), with a
  thumbnail to check and Change.
- Meeting folders are private (mode 700); the summary does not follow instructions spoken in the meeting.
- Throw the desktop helper: drag it and let go with speed, and it flies across the screen, bounces on the edges
  and lands.
- While recording, the helper holds a small camera with a blinking light, shows the time in a red pill, and
  has a pixel-art thought cloud with a camera above its head (above the hat, when it wears one): one click takes a
  screenshot right away, with a flash on the click and a check mark when it is saved; a click while the check
  mark is still showing takes another one.
- Attached files in your message now show as cards above the text (coloured type badge and file name), like
  image thumbnails; clicking a card shows the file in its folder.

## 0.15.1 (2026-11-23)

- The helper's question balloon (the one with "question 2 of 4") now has "‹ Back" from the second question on:
  the answer you already gave shows as selected (or in the text field, if you typed it), changing one keeps the
  others, and nothing is sent until the last question.

## 0.15.0 (2026-11-23)

- A message to another computer that you denied by mistake can still go out: in the Recados tab, the denied
  message (and the notice the orchestrator got about it) has "Send anyway…" for 7 days. It opens a confirmation
  that names who receives it, and only a real click on "Send" sends it. The orchestrator is told it went out,
  so it does not write it again.

## 0.14.0 (2026-11-23)

- Stash the draft, as in the terminal: Ctrl+S takes what you are writing out of the message box and keeps
  it; with the box empty, the same shortcut brings it back, and after you send another message it comes back
  by itself. If the box has other text, the two swap places, so nothing is lost. A marker above the box
  shows that a draft is kept. It lives in memory only, while the app is open.
- Write the message in the text editor: Ctrl+G opens the text of the message box in the computer's text
  editor, easier for a long message. Every time you save there, the text shows up in the box; the same
  shortcut or "Done" ends it. The text travels through a temporary file of the app that only you can read,
  removed when you finish, and what comes from the editor is always plain text (never a "!" command).
- Both shortcuts can be changed or turned off in Settings › Shortcuts.
- When Claude's login expires, the conversation shows one card in plain words instead of the same English error
  twice per message: "Sign in again" pastes `claude auth login` into the app's terminal (it does not run by
  itself) and "Try again" restarts Claude in that conversation. Repeated failures update the same card.

## 0.13.0 (2026-11-18)

- The message box now remembers what you wrote before. With the box empty, ↑ walks back through what you
  sent since the app opened and, before that, what you wrote in the conversations Claude keeps for the
  same folder.
- Ctrl+R in the message box opens a search over that same text; Enter puts the chosen message in the box
  (it does not send). The shortcut can be changed or turned off in Settings › Shortcuts: without an app
  shortcut on it, Ctrl+R is the stock "reload the window".
- The app stores none of this text: it is read from the end of Claude's own conversation files and shows
  only in the box and in the search.
- Fixed: the "/" suggestion list could open and close by itself when you left the message box, came
  back and typed within a tenth of a second.

## 0.12.0 (2026-11-18)

- Closing the app now keeps the side conversations in the list, paused: click one and it resumes where it
  stopped, in its folder. A conversation that never started leaves the list; the orchestrator still begins
  a new round. Settings › Orchestration has the switch to make them leave the list instead, as before.
- A reopened conversation shows its latest 600 messages; a strip at the top now says there are older ones
  and loads the previous page above, keeping the screen where you were reading, until the start of the
  conversation.
- When Claude has already deleted an old conversation, the notice explains why (its cleanupPeriodDays
  setting) and that the next message starts a new conversation in the same folder.

## 0.11.0 (2026-11-18)

- Earlier conversations: a new "Earlier…" button above the conversation list opens the conversations
  Claude keeps on this computer, newest first, with folder, size and engine. Search by name or folder and
  press Enter to reopen one in the folder it ran in; the same conversation never opens twice.
- Archive and unarchive from that window. Delete shows the cost first (how many files and how much,
  including the subagent conversations; it goes to the system trash; what stays), needs a real click, and
  refuses a conversation that is open and the orchestrator's.
- Each conversation in the list now has a ⋯ menu where the ✕ used to be: Rename (also in Claude's own
  history, with no message in the conversation), Archive (with Undo), Branch, and Terminal in this folder.
  The orchestrator shows a lock instead: its folder and place are fixed.
- The list of earlier conversations never reads a whole file (there are 100+ MB conversations): only the
  beginning and the end of each, with an index so that only a changed file is read again.

## 0.10.0 (2026-11-18)

- A conversation can now work in a folder of your choice. "+ New conversation" opens a small window to pick
  the folder (your home folder, one used lately, or another from the system's folder picker) and the engine
  (Claude or Codex). The folder does not change afterwards; the orchestrator always runs in your home folder.
- Folder trust card: the first time Claude would start in a folder that is not your home folder, the
  conversation shows what the folder configures (commands that run by themselves, MCP servers, rules that
  already allow without asking, instructions) and waits for your answer: Trust and open, Open without the
  project's settings, or Cancel. Nothing from the folder runs before that, and only a real click accepts.
  If those files change later, the card comes back showing what changed.
- The list on the left shows each conversation's folder and state on a second line.
- The folder chip in the conversation bar opens a menu: the folder, the extra folders the conversation may
  use (add or remove), and a shortcut to open a new conversation in a folder used lately.
- A folder that no longer exists is a clear error; a conversation never moves to another folder by itself.
- For a project folder with an agent in a container, the acceptance is kept in memory only: the card comes
  back each time the app opens.
- `/resume` lists the earlier conversations of the conversation's own folder.

## 0.9.1 (2026-11-18)

- Quick question has a keyboard shortcut: `Ctrl+Alt+P` opens the drawer with the keyboard in its field,
  and closes it again. It works with the conversation in front and no dialog open.
- The shortcut has its own line in Settings › Shortcuts, next to the column shortcuts: you can change it,
  turn it off, or go back to the default. It cannot repeat a shortcut the app already uses or one of the
  column shortcuts.
- The shortcut list (`? Shortcuts`) shows the combination in use.

## 0.9.0 (2026-11-17)

- Quick question (`/btw`, or ⋯ › Quick question) now opens a drawer over the right-hand column instead of
  dropping a card in the middle of the conversation. You ask about the conversation while Claude keeps
  working; the question and the answer stay out of the conversation.
- A follow-up question sees the earlier ones (the newest 20, as in the terminal). You can stop a question
  that is waiting, copy an answer as Markdown, ask a failed one again, and clear the list. The list is kept in
  memory, one per conversation, until the app closes.
- A notice that Claude Code returns in place of an answer (a sign-in error, for example) is now shown as an
  error with its detail, not as if it were the answer.
- `/btw` with no question opens the drawer on the earlier questions. Esc closes the drawer when the keyboard
  is in it; in the message box, Esc still stops the engine.
- Claude conversations only: in a Codex conversation `/btw` remains Codex's `/side`.

## 0.8.1 (2026-11-17)

- A message waiting in the queue now shows the thumbnails of the screenshots it carries
  (as many as there are) instead of an image symbol with a count. Clicking a thumbnail
  opens it enlarged, as in a sent message.

## 0.8.0 (2026-11-17)

- **Rewind with files.** The ✎ on a message now opens a card under it with three choices:
  *Conversation only* (the default; Enter confirms), *Conversation and files* and *Files only*.
  For the files, Claude is asked first what would go back (how many files, how many lines; a
  file changed after Claude's last edit is flagged). Before anything is restored the app keeps
  a copy of the files as they are now in a new folder under
  `~/.local/share/orq-app/versoes/`, and only a real click on the red button restores them.
  What commands did (files created by scripts, databases, git commits) does not come back.
  `/rewind` opens the same card. Restore points can be turned off in Settings › Advanced
  (they apply to conversations opened after this version).
- **Codex permission cards.** A command or file change from Codex offers what Codex accepts:
  *Allow this time*, *Allow in this conversation*, *Always allow…* for commands that start the
  same way (a rule Codex writes to `~/.codex/rules/default.rules`; the app keeps the current
  version of the file first), *Deny* and *Deny and stop*. Docker, ssh, network, deletion and
  `git push` never get "in this conversation" or "always".
- **Codex asking for more access** (folders outside the conversation, the network) is now a
  card listing exactly what it asks for, granted for this turn or for the conversation. A
  request the app cannot show in full can only be denied.
- **An MCP server asking for information through Codex** uses the same card as with Claude.
- Fix: the permission card said "Always allowed" when the rule had not been written because
  the copy of the settings file failed. It now says it allowed this time only.
- Fix: picking "Opus plans, Sonnet executes" in the model menu jumped to "Sonnet 5.5". Claude
  reports the model in use at the moment (Sonnet outside plan mode) and the app took that as
  the choice. The choice now stays, on screen and in what is saved.
- Fix: a message sent while Claude was answering on its own (a scheduled reminder, a background
  task that finished) went right away and its balloon showed up in the middle of the answer.
  That turn now counts as "working": the message waits in the queue, goes when Claude
  finishes, and then gets its answer.

## 0.7.0 (2026-11-17)

- `@` in the message box also mentions a request, an agent message or an
  agent: `@demanda:`, `@recado:` and `@agente:` list the ones in the panels,
  next to files, notes and workflows. Free text after `@` finds a request by
  its title, a message by its text and an agent by its name.
- What you mention goes along with the message, after your text: the
  request's data, checklist and note; the message's sender, time and text
  (marked as third-party text, to be read as information); the agent's
  project, tmux session, state and task. The balloon shows only what you
  wrote.
- The hint under the box now reads "@ mention".

## 0.6.1 (2026-11-17)

- Conversation search (Ctrl+F): closing the bar right after a new message
  arrived could leave the marks on screen. Fixed.
- An MCP server asking you for information is now a card instead of an
  immediate refusal: it says which server asks and for what, with its form
  (fields that look like secrets are masked and never kept on screen) and
  Send, Decline and Cancel. When the server asks to open a page, the card
  shows the site first and opens the browser only on your click.
- Tests: two screen tests no longer depend on where the pointer is or on a
  rerun still pending when the search bar closes.

## 0.6.0 (2026-11-17)

- Permission card with three answers: allow this time, always allow (you
  pick the reach: this conversation only, which is the default and writes
  nothing, this project, or all your projects; the card shows the rule, the
  file and how to undo it) and deny, saying what to do instead. The reason
  Claude asks is shown. "Always" is offered only when Claude suggests a rule,
  and never for commands that run other programs, docker, tmux, ssh, network
  and deletion tools, `git push`, compound commands or wildcard rules.
- Plan card: when Claude finishes planning, the plan shows up formatted, with
  three answers (approve and continue in Auto, approve and ask before each
  change, keep planning) and "Edit the plan". Once answered it folds into one
  line with "See the plan".
- A request that Claude cancels now says so, instead of "Answered".
- Number keys answer the focused card (Settings > Shortcuts turns it off).
- Search the conversation with Ctrl+F: only that conversation's messages,
  Enter and Shift+Enter move between matches, Esc closes the bar without
  stopping the engine.
- A copy button on each reply copies it as Markdown, without the tool lines;
  `/copy` copies the same.
- `@` in the message box also suggests files from the conversation's folder
  (the ones Claude Code shows in the terminal), next to notes and workflows.
- `!command` in the message box can run a command of yours on your computer,
  in the conversation's folder, as in Claude Code's terminal. It is OFF by
  default (Settings > Advanced). When on, only a `!` you typed yourself and
  sent with Enter counts. See SECURITY.md.
- The contract checker also checks the file suggestions request (Claude) and
  the user shell command request (Codex).
- Tests: the known-version capability test no longer depends on the previous
  test's timing.

## 0.5.1 (2026-11-17)

- A command that only exists in the terminal: when Claude answers that a
  command "isn't available in this environment", its text stays and the app
  adds a notice in the user's language with an "Open in the terminal"
  button, which pastes Claude with a copy of the conversation and the command
  into the app's terminal. Nothing runs until Enter is pressed there.
- History on reopen: local commands (`/rename`, `/memory`…) and their output
  come back as they looked live. They used to vanish after reopening.
- Codex: if it refuses to open the conversation (for example, an organization
  that restricts the allowed approval policies), the app no longer stays
  stuck in "working". Nothing opens, the screen says why, the typed text goes
  back to the box, and the app never retries with a looser policy.
- Connected AIs: the Cursor CLI is found behind its `agent` shortcut too, and
  only when the real file is the one in Cursor's own install folder; an
  unrelated program named `agent` is never run.
- The contract checker (`scripts/contrato-cli.js`) now also checks how the
  installed Claude CLI answers a terminal-only command.
- Tests: the external terminal test no longer reads a file before it has
  content.

## 0.5.0 (2026-11-17)

- Conversation bar redone: four chips and a ⋯ menu. Usage is one chip (a ring
  with the context; the 5-hour and 7-day windows inside, and a badge when one
  goes past 80%). A new permission mode chip switches the mode live (Ask,
  Accept edits, Auto, Plan; Ctrl+Shift+M, or Shift+Tab on an empty box), and
  asks first when the orchestrator leaves Auto. With a narrow window the
  chips keep only their icons.
- Model menu: "Opus plans, Sonnet executes", other models folded, effort on
  one line with the arrows, and a fast-mode switch on models that have it.
- Activity strip above the box: what the engine is doing now, how many tasks
  run in the background, how many messages wait, and Stop (Esc).
- Message queue: while the engine works, Enter queues your message (visible,
  with "Send now" and "Remove") and Ctrl+Enter steers. If you stop the engine
  yourself, the queue waits for you.
- Esc does one thing at a time: it closes what is on top, and only then
  interrupts the engine; never from a terminal or another field.
- Hints under the box and a shortcuts panel (Ctrl+/).
- Start and Shut down show one at a time, only in the orchestrator
  conversation; a Settings option moves them into the ⋯ menu.
- `/exit` ends only that conversation (the app stays open) and can be undone
  with "Go back to the previous session".
- `/config` popup: the keys come from the CLI's own usage text, grouped and
  searchable, with the current value where Claude reports it.
- "No questions" (Bypass) mode exists only behind a Settings option that is
  off by default, only in side conversations, with a confirmation every time
  and a red strip on screen. See SECURITY.md.
- Requests: deleting shows what is lost first (the note, files, size, where
  it goes), and only the card's Delete button deletes. The `orq-topico
  apagar` command, which the orchestrator runs, no longer deletes: it leaves
  a request on the card for you to decide.

## 0.4.3 (2026-11-17)

- Codex: `/ps` and `/stop` work. The app now declares the capability Codex
  requires for background terminals (checked against Codex 0.167.1: it only
  adds methods and optional fields) and answers the one request Codex may
  send to such clients.
- Library: reads the folders other CLIs use now (OpenCode's plural folders,
  Gemini skills and agents, Qwen Code commands in Markdown, Cursor skills),
  and a skill reached through a link is listed once.
- Tests: the rewind screen test no longer misreads a late log line when many
  screen files run at once.

## 0.4.2 (2026-11-17)

- Desktop helper: what counts is what the user can see, not where the
  keyboard is. With the app in view the warning stays inside the app, even
  while typing in another window or on another monitor; and if the helper is
  already out, it leaves once the app comes into view.
- The "Update ready. Restart the app" banner now also shows when a release
  changes only code outside the screen.
- The app records which control requests the installed Claude CLI serves, per
  CLI version. It asks only the read-only ones, and only while the
  conversation is idle. Nothing changes on screen.
- New `scripts/contrato-cli.js`: checks the app's contract with the installed
  Claude and Codex CLIs in a temporary home and without network, to run after
  each CLI update.
- Base modules for the next stages, not wired to anything yet: `apagar.js`
  (delete and overwrite only through the trash or a copy, with the cost in
  numbers and one confirmation per item) and `confianca.js` (trusted folder:
  real path plus a fingerprint of what the folder would run).
- Tests: the fake Claude CLI answers unknown requests like the real one and
  can simulate another CLI version or a missing request.
- The in-app helper's speech balloon no longer blocks clicks on what is
  under it.
- Turning the desktop pet off in Settings now holds from the moment the app
  opens.
- Tests: the screen tests draw on a virtual display and no longer depend on
  the user's own session (a locked screen used to fail them); they run in
  parallel (about 2 min 40 s instead of 7 min 40 s), delete the temporary
  folders they create, use a private tmux and never start the real CLIs.
  `npm test -- --rapido` skips the slow files.

## 0.4.1 (2026-11-16)

- Desktop helper: when it walks out with a question and the user goes
  straight to the app instead of answering it, it now leaves on its own. It
  stays if an answer had already been started there (text typed, an option
  marked, one of several questions answered) or if the user is chatting with
  it.
- Notes: the ✕ on a folder tab only closes the tab. The folder stays in the
  app and on disk, the tab stays closed after a restart, and it reopens from
  "+ Folder", from the empty screen or when one of its notes is opened.
  Removing a folder from the app stays in Settings.

## 0.4.0 (2026-11-16)

- Clean screen: the agents column (left) and the requests column (right)
  collapse, with a button at each end of the top bar or with `Ctrl+Alt+,` and
  `Ctrl+Alt+.`. Outside the Orchestrator tab they collapse on their own, so
  Notes, Workflows and the other tabs get the whole window; what the user
  reopens is remembered per tab and survives a restart. A collapsed column
  never hides something that needs the user: its button shows a counter.
- Settings has a Shortcuts section: the two column shortcuts can be changed
  or turned off, and a combination already taken by the app or by the system
  is refused.
- Wider conversation: it follows the free space up to 1200 px, with answers
  on the left and the user's messages on the right, each side leaving a
  margin for the other; running text stops at 960 px. The message box, the
  cards and the code blocks follow the same column.
- Notes: the note grows with the free space too, and the formatting bar shows
  on focus or hover and never wraps to a second line.
- The "Update ready. Restart the app" banner is now part of the top bar: it
  no longer covers buttons, at any window width.

## 0.3.1 (2026-11-16)

- orq-recado para works again: it crashed with a TypeError after the agent collector became asynchronous

## 0.3.0 (2026-11-16)

- Channel between orchestrators: images and PDFs can go as attachments
  (`orq-recado externo <contact> "text" --anexo file`, up to three; png, jpg,
  webp or pdf, checked by content). A message with an attachment always waits
  for the user's approval, with a thumbnail and a warning that the link stays
  open for a few days; approval is available in the Messages tab, in the
  conversation card and in the desktop helper. Image metadata (EXIF, GPS,
  text) is removed before sending, and the sending copy is deleted once the
  server confirms.
- Attachments that arrive are downloaded only from the channel's own server,
  checked by content and size, kept in a private folder and shown from the
  local file; the orchestrator receives only the local path, marked as data.
- Versions: the app now has a version number, a changelog, tags and releases;
  Settings shows the installed version and commit.

## 0.2.1 (2026-11-16)

- The screen only reloads by itself when the main-process code is unchanged
  since startup. When an update also changes the main process, the app keeps
  the current screen and shows "Update ready. Restart the app to apply it"
  (a new screen talking to an old main process stopped showing messages).

## 0.2.0 (2026-11-16)

- Performance: the agent collector no longer blocks the main process (worst
  stall with ten agents went from about 2 s to under 40 ms); transcripts and
  logs are read by their ends instead of whole (a 120 MB session opens in a
  few milliseconds); sends to the screen are batched (about 20 per second
  instead of one per piece of text).
- Slash commands: every Claude Code and Codex command works in the app; the
  list shows about six commands at a time, like the terminal.
- Conversation engine: model and effort switch live, the permission mode and
  the session survive a restart, `/clear` keeps the earlier session reachable.
- Links in the conversation: Ctrl+click opens web links, with the real host as
  a hint and a confirmation when the text points somewhere else; links to
  local files and folders open in the file explorer; addresses written without
  `http://` are links too.
- Security: writes into a project's `.orq` folder refuse symlinks; an agent's
  permission prompt is pinned by hash; secret answers are masked; the channel
  envelope is hardened.
- The desktop helper exits quietly when the app is gone, and no longer stands
  on the Stop button.
- Test runs no longer send desktop notifications.

## 0.1.0 (2026-11-10)

- First public alpha: an orchestrator conversation on Claude Code or Codex CLI,
  the agents column, demands, notes, workflows, the library, messages between
  orchestrators on different computers, and the desktop helper.
