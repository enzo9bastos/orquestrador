<div align="center">

<img src="docs/images/pet-hello.gif" alt="The pixel helper waving hello" width="120">

# Orquestrador

**English** · [Português](README.pt-BR.md) · [Español](README.es.md)

**A desktop cockpit for AI agents and orchestrators — built on the AI coding CLIs you already use.**

Chat with an orchestrator, watch every agent at a glance, answer what needs you right in the chat,<br>
automate your machine with visual workflows — and meet the little pixel helper that lives on your desktop.

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Linux-FCC624?logo=linux&logoColor=black)
![AI CLIs](https://img.shields.io/badge/AI%20CLIs-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Gemini%20%C2%B7%20OpenCode-D97757)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20Portugu%C3%AAs-3b82f6)
![License](https://img.shields.io/badge/license-MIT-22a06b)

<img src="docs/images/conversation.png" alt="The orchestrator conversation, with agents on the left, requests on the right, an approval card and the pixel helper in the corner" width="900">

[Why](#why) · [Tour](#a-tour-of-the-app) · [Getting started](#getting-started) · [Configuration](#configuration) · [Project structure](#project-structure) · [Tests](#tests)

</div>

## Why

Running several AI coding agents in parallel quickly turns into a wall of terminals. Orquestrador keeps
the agents exactly where they already work — `tmux` sessions, ideally inside devcontainers — and puts a
calm shell on top: one place to talk to the orchestrator, see who is doing what, and act on whatever is
waiting for you. Closing the app never stops an agent.

**It drives the AIs through their own command-line tools** — no API keys to paste, no extra accounts:
whatever CLI you are already logged into does the work. Settings → *Connected AIs (CLI)* shows which
ones are installed. The orchestrator runs on [Claude Code](https://claude.com/claude-code) or on the **Codex CLI**
(Settings → *Orchestrator AI*; each one keeps its own conversation when you switch). Agents can run on either
(the app recognizes each one in a terminal and shows which, with its model), and an orchestrator can hand one-off
tasks to either (`orq-recado pedir`). The Codex orchestrator talks to `codex app-server`: its multiple-choice
questions and approvals become the same cards as Claude's. It runs outside Codex's sandbox (the `orq` commands need
tmux and docker), with the `untrusted` approval policy and Codex's own `auto_review` reviewer deciding every command
that is not read-only; a denial shows up in the chat with the reviewer's reason. The start command (e.g.
`/orquestrar-app`) is sent as the Codex skill of the same name from `~/.codex/skills`. Gemini CLI, OpenCode and
others are on the roadmap — see [`docs/MULTI-LLM-PLAN.md`](docs/MULTI-LLM-PLAN.md). Ideas for later live in [`docs/IDEAS.md`](docs/IDEAS.md).
The Library and the workflows already work with any of them.

The app speaks **English and Portuguese** — switch in ⚙ Settings → *App language*.

## A tour of the app

The window has three columns: **conversations and agents** on the left, the **current tab** in the
middle, and the **requests** plus the selected agent's details on the right.

Both side columns **collapse**, with the buttons at the two ends of the top bar or with `Ctrl+Alt+,` (agents) and
`Ctrl+Alt+.` (requests). Outside the Orchestrator tab they collapse on their own, so Notes, Workflows and the
other tabs get the whole window; what you reopen is remembered per tab and survives a restart. A collapsed
column never hides something that needs you: its button shows a counter (on the right, the requests waiting for
you plus the suggested demands waiting for your *Approve*). Change or turn off the two shortcuts in
⚙ Settings → *Shortcuts*.

### 💬 Orchestrator

The conversation with the orchestrator — Claude running headless (`stream-json`, the Agent SDK
protocol), so there is no terminal to babysit.

- Markdown answers, collapsible tool calls (*Ran …*, *Read …*), question cards with clickable options,
  **Allow / Deny** on permission requests, `/command` autocomplete.
- The conversation follows the free space (up to 1200 px wide): answers on the left, your messages on the right,
  each side leaving a margin for the other; running text stops at a comfortable reading width.
- **The conversation bar** has four chips and a ⋯ menu: the folder; the **model and effort** (the main models,
  "Opus plans, Sonnet executes", effort with the arrows, and a fast-mode switch on models that have it); the
  **permission mode** (Ask, Accept edits, Auto, Plan — switched live, also with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>
  or <kbd>Shift</kbd>+<kbd>Tab</kbd> on an empty box); and **usage** in one chip (a ring with the context; the
  5-hour and 7-day windows inside, and a badge on the chip when one goes past 80%). The ⋯ menu gathers quick
  question, export, Claude Code settings, permissions, memory, status and *End this conversation*. When the window
  is narrow the chips keep only their icons. Each reply shows its time next to Claude's name.
- **While Claude works**, an activity strip above the box says what it is doing now, how many tasks run in the
  background and how many of your messages wait, with **Stop** (<kbd>Esc</kbd>). What you send
  then is **read at the next step, without stopping the work**, as in the terminal: a dashed bubble (with *Send now*
  and *Remove*, and the thumbnails of any screenshots) shows it until Claude reads it. <kbd>Ctrl</kbd>+<kbd>Enter</kbd>
  stops Claude and sends that message right away. If you stop Claude yourself, unread messages wait for you instead of
  firing. Prefer them to wait until the work ends? Turn off *Read your messages while working* in Settings.
- **Esc does one thing at a time**: it closes what is on top (a menu, a popup), and only then interrupts Claude.
  It never interrupts while you are in a terminal or in another field. The row under the box always says what the
  keys do, and *? Shortcuts* (<kbd>Ctrl</kbd>+<kbd>/</kbd>) lists them all.
- **Start** sends your round-opening command (e.g. a skill of yours); **Shut down** ends the round safely. They
  live only in the orchestrator conversation and show one at a time (a Settings option moves them into the ⋯ menu).
- **`/exit` ends only that conversation**: its session is kept, the screen clears, the next message starts a new
  session and *Go back to the previous session* undoes it. Closing the app is the window's close button.
- **Permission card with three answers**: *Allow this time*, *Always allow…* (you pick where it applies: this
  conversation only, which is the default and writes nothing, this project, or all; the card shows the rule, the
  file and how to undo it) and *Deny…*, saying what to do instead. The reason for asking is shown. Docker, ssh,
  network, deletion and `git push` never get "always". With the card focused, keys 1, 2 and 3 answer.
- **An MCP server asking for information**: becomes a card that says which server asks and for what, with its form
  (secret fields masked) and the answers *Send*, *Decline* and *Cancel the request*; when the server asks to open a
  page, the card shows the site first.
- **Codex permission cards**: a command or file change from Codex offers what Codex accepts: *Allow this time*,
  *Allow in this conversation*, *Always allow…* for commands that start the same way (a rule Codex itself writes to
  `~/.codex/rules/default.rules`; the card shows the rule, the file and how to undo it, and the app keeps the
  current version of the file first), *Deny* and *Deny and stop*. When Codex asks for more access (folders outside
  the conversation, the network), the card lists exactly what it asks for and grants it for this turn only or for
  the conversation; a request the app cannot show in full can only be denied. An MCP server asking for information
  through Codex uses the same card as with Claude.
- **Plan card**: when Claude finishes planning, the plan shows up formatted, with three answers (*Approve and
  continue in Auto*, *Approve and ask before each change*, *Keep planning…*) and *Edit the plan* to change the text
  before approving. Once answered it folds into one line with *See the plan*.
- **`!` runs a command of yours** (off by default; turn it on in Settings › Advanced): `!docker ps` in the box runs on your computer, in the conversation's folder, and
  shows up as "You ran", with its output. The output goes to Claude with your next message. Only a `!` that you
  typed or pasted yourself and sent with Enter counts; text arriving from an agent's request, a workflow, a
  shortcut or the model never becomes a command. See [SECURITY.md](SECURITY.md).
- **`@` mentions a request, an agent message or an agent**: besides files, notes and workflows, `@demanda:`,
  `@recado:` and `@agente:` list the ones in the panels; what you mention goes along with the message (the
  request's data and note, the message's text, the agent's project and task). The balloon shows only what you wrote.
- **`@` with files**: typing `@` in the box suggests files from the conversation's folder (the same ones Claude
  Code shows in the terminal), besides notes and workflows. The chosen file goes attached to the message. While
  Claude is working, `@` shows notes and workflows only.
- **Copy the reply**: each reply has a button that copies its text as Markdown, without the tool lines (the same
  as `/copy`). On the last reply it is always visible.
- **Search the conversation** (Ctrl+F): highlights matches in that conversation's messages only; Enter and
  Shift+Enter move between them and Esc closes the bar without stopping the engine.
- **Quick question** (`/btw`, ⋯ › *Quick question*, or `Ctrl+Alt+P`, which you can change or turn off in
  *Settings › Shortcuts*): a drawer over the right-hand column where you ask about
  the conversation while Claude keeps working. The question and the answer stay out of the conversation; Claude
  answers only from what is already there (no commands, no file reads). A follow-up question sees the earlier
  ones; you can stop a question, copy an answer or clear the list, which lives in memory until the app closes. A
  notice that Claude Code returns in place of an answer (a sign-in error, for example) is shown as an error, not
  as an answer. Esc closes the drawer when the keyboard is in it; in the message box, Esc still stops the engine.
  Claude conversations only: in a Codex conversation `/btw` remains Codex's `/side`.
- **A command that only exists in the terminal**: when Claude answers that a command "isn't available in this
  environment", the app says what that means and offers *Open in the terminal*, which pastes Claude with a copy of
  the conversation and the command into the app's terminal. Nothing runs until you press Enter there.
- **"No questions" (Bypass) mode** only exists if you turn it on in Settings › Advanced, only in side
  conversations, confirms every time and keeps a red strip on screen. See [SECURITY.md](SECURITY.md).
- Paste, drag or attach (📎) screenshots and files — images go as images, other files by their path; right-click a
  misspelled word for suggestions (Portuguese and English); `//skill` uses anything from the Library; `@note:` and
  `@workflow:` attach a note or a workflow; code blocks have *Copy* and *▶ Terminal*.
- **Sent something wrong?** Hover your message and click ✎ to **edit it in place**: the bubble turns into an editor
  with its text, images and files; remove any, paste or drop new ones, or use the 📎, and send (Enter). That message
  and everything after it leave Claude's context (the old conversation is kept) and the new one takes its place. If
  Claude changed files after it, a box lets you undo those too. *More ways to go back…* opens the card with three
  choices: *Conversation only* (Enter confirms; the text comes back to the box), *Conversation and files* and *Files
  only*. For the files, Claude is asked first what would go back (how many files, how many lines;
  files changed after Claude's last edit are flagged), the app keeps a copy of the files as they are now in a new
  folder under `~/.local/share/orq-app/versoes/`, and only a real click on the red button restores them. What
  commands did (files created by scripts, databases, git commits) does not come back. Restore points can be turned
  off in Settings › Advanced. With the box empty, ↑ / ↓ bring back what you sent.
- **New conversation** opens side conversations next to the orchestrator. A small window lets you choose the
  **folder** the conversation works in (your home folder, a recently used one, or another you pick) and the
  **engine** (Claude or Codex). The folder never changes afterwards, and the list on the left shows it under each
  conversation; the orchestrator always runs in your home folder. The folder chip in the conversation bar opens a
  menu with the folder, the extra folders the conversation may use (add or remove, as with `/add-dir`) and a
  shortcut to open a new conversation in a folder used lately.
- **The ⋯ on each conversation** (in the list on the left, where the ✕ used to be): *Rename* (the name changes in
  the app and in Claude's own history, with no message in the conversation), *Archive* (it leaves the list and stays
  in *Earlier › Archived*; nothing is deleted, and there is an *Undo*), *Branch* (another conversation with a copy
  up to here) and *Terminal in this folder*. The orchestrator has no menu: its folder and its place are fixed.
- **Earlier** (button above the conversation list): the conversations Claude keeps on this computer, newest first,
  with folder, size and engine. Search by name or folder, press Enter to reopen one in the folder it ran in (the
  same conversation never opens twice), archive or unarchive, and delete. Deleting shows the cost first (how many
  files and how much, including the subagent conversations; where it goes: the system trash; what stays), needs a
  real click, and refuses a conversation that is open and the orchestrator's. The list never reads a whole file:
  only the beginning and the end of each one, with an index for the rest.
- **Closing the app** keeps the side conversations in the list, **paused**: click one and it resumes where it
  stopped, in its folder. A conversation that never started leaves the list, and the orchestrator always begins a
  new round. *Settings › Orchestration* has the switch to make them leave the list instead, as before (they stay in
  *Earlier*). When Claude has already deleted an old conversation, the app says it expired and the next message
  starts a new one in the same folder.
- **What you wrote before** in the message box: with the box empty, ↑ walks back through what you sent since the
  app opened and, before that, what you wrote in the conversations Claude keeps for the same folder; Ctrl+R opens
  a search over the same text and Enter puts the chosen one in the box (it does not send). The app stores none of
  it: the text is read from the end of Claude's own conversation files, and shows only in the box and in this
  search. The search shortcut can be changed or turned off in *Settings › Shortcuts*; without an app shortcut on
  it, Ctrl+R is the stock "reload the window".
- **Stash the draft** (Ctrl+S, as in the terminal): takes what you are writing out of the message box and keeps it;
  with the box empty, the same shortcut brings it back, and after you send another message it comes back by itself.
  If the box has other text, the two swap places, so nothing is lost. A marker above the box shows that a draft is
  kept (a click brings it back). It lives in memory only, while the app is open.
- **Write the message in the text editor** (Ctrl+G, as in the terminal): opens the text of the box in the computer's
  text editor, which is easier for a long message. Every time you save there, the text shows up in the box (read-only
  meanwhile); the same shortcut or *Done* ends it. The text travels through a temporary file of the app (in
  `~/.cache/orq-app/editor`, readable only by you), removed when you finish. Text coming from the editor is always
  plain text, never a `!` command. Both shortcuts can be changed or turned off in *Settings › Shortcuts*.
- **Dictation**: speak instead of typing. The microphone next to the send button (or `Ctrl+Shift+D`, or the
  palette) starts listening, and what you say is written in the message box, where the cursor was. You send it
  yourself, with Enter. If you turn on *Send by voice* (off by default), ending what you say with the send phrase
  ("send message", or one you choose) sends the message, without the phrase; in the middle of a sentence the
  phrase is just text. The same button, the shortcut or Esc stops it, and it also stops when you send the message,
  leave the conversation tab or stay a minute without speaking. The questions Claude asks have their own
  microphone, inside the *Other answer* field: speak and press *Answer*. Transcription runs on the computer
  (faster-whisper, the same engine as meeting mode); the audio is not saved and never leaves the computer.
  Which model, and how the text shows up: with an NVIDIA card, the robust model writes while you speak. Without
  one, dictation uses the light model, which also writes while you speak and makes more mistakes; when the
  computer has room (8 cores and 12 GB or more) and the robust model is already on it, the robust model redoes
  each sentence behind the scenes, and a few seconds later the text in the box is replaced by the fixed one (it
  runs both models at once: more memory and processor while dictation is on; it can be turned off). If you
  would rather not see provisional text, pick the robust model alone: without an NVIDIA card it works sentence
  by sentence (nothing shows while you speak, and each sentence enters the box a few seconds after you pause,
  with a single transcription per sentence). *Settings › Voice and meetings* has the model, the fixing option
  and the one to keep listening after you send; the shortcut can be changed or turned off in *Settings ›
  Shortcuts*.
- **Meeting mode**: from the helper, in the app or on the desktop (right click › *Record meeting*), or from the palette, the app records your
  microphone and the computer's sound as two tracks, so the note knows who spoke. While it records, a red sign
  with the time stays on the helper and on the top bar, with *Screenshot*, *Mark moment* and *End*. When it ends,
  the audio is transcribed on the computer (faster-whisper, with the model that suits the machine), and the note
  comes out with the transcript, the screenshots at the minute they were taken, the marked moments and, if on,
  a summary with decisions and to-dos; the folder gets the subject in its name. Meetings ended one after another become notes one at a time, in order, while a new one can already record; the top bar shows the one being made and how many wait. Audio never leaves the computer;
  the summary sends only the text, to Claude or to a local model (Ollama). Settings › *Voice and meetings*.
  The app can also notice a call by itself: when a call program (Meet or Teams in the browser, Zoom, Slack,
  Discord…) uses the microphone for a few seconds, the helper asks whether to record (or, if you choose, starts
  recording with the sign visible), and when the call releases the microphone it asks whether to stop. It only sees
  the program's name in the sound server, never the audio or the call's title. Screenshots show what you pick in
  the system's dialog at the start (the meeting window or a whole screen), with a live thumbnail to check (what the screenshots show right now) and *Change*.
  **Names in Google Meet**: with the app's browser extension (`app/extensao-meet/`, for Chrome-type browsers), the
  note names who spoke instead of “Others”. On the Meet page it reads only the participants' names and who is
  speaking, from Meet's own captions (it turns them on and keeps them invisible on your screen only, and turns them
  off at the end if it turned them on), and only while the app records; no audio, no caption text. It talks to a
  small program on the computer through the browser's native messaging (no network port). Settings › *Voice and
  meetings* › *Turn on in the browser*: the app writes the host file, opens the browser's extensions page and copies
  the extension folder's path; you only click *Load unpacked* and paste it (Ctrl+L, Ctrl+V, Enter). A live guide
  shows each step, and the row turns green only once the extension has talked to the app (it checks in as soon as it
  is loaded).
  While it records, the helper holds a small camera with a blinking light, shows the time in a red pill, and
  has a pixel-art thought cloud with a camera above its head (above the hat, when it wears one): one click on it
  takes the screenshot right away, with a flash on the click and a check mark when the screenshot is saved. The
  question "a meeting started, record it?" is asked by the helper itself.
- **Attached files in your message** show as cards above the text (coloured type badge and file name), like image
  thumbnails; clicking a card shows the file in its folder.
- **Throw the desktop helper**: drag it and let go with some speed, and it flies across the screen, bounces on the
  screen edges and lands (other windows are not obstacles). The edges are the real ones: the drawing itself touches
  the left, the right and the top of the screen. On the desktop, its right-click menu has *Stay still* (it stops
  wandering until you pick *Wander around the screen*) and *Back to the app*.
- **Load the earlier ones**: a reopened conversation shows its latest 600 messages; a strip at the top says there
  are older ones and brings the previous page in above, keeping the screen where you were reading, until it reaches
  the start of the conversation. Nothing already on screen is read again.
- **Folder trust card**: the first time Claude would start in a folder that is not your home folder, the
  conversation shows what that folder configures (commands that run by themselves, MCP servers, rules that already
  allow without asking, instructions for Claude) and waits: *Trust and open*, *Open without the project's settings*
  (only your own settings apply) or *Cancel*. The app keeps a fingerprint of those files and asks again, showing
  what changed, if any of them changes. Nothing from the folder runs before you answer, a message sent meanwhile
  waits in the queue, and only a real click accepts. A folder that no longer exists is an error: the conversation
  never moves to another folder by itself. For a project folder with an agent in a container (which can change the
  folder at any time) the acceptance is kept in memory only: the card comes back each time the app opens. After
  "always allow in this project", the rule you have just approved does not bring the card back.

### 🧭 Agents

Every agent appears in the left column with its state (working, waiting for you, asking permission),
its current task, a progress bar and its model. Click one to see its last reply and timeline on the
right, or open its terminal. Questions and approvals come to you as cards in the orchestrator chat (and with the
desktop helper when you are away). If an agent uses the optional [signal hook](#signal-hook-optional), its
permission prompts show up in a *Needs you* strip on top of the right column, with *Allow / Deny*.

### 📌 Requests

The right column keeps one compact card per request being worked on: title, state, ticket code, the agents on
it and a progress bar. **Each approved request is a Markdown note** in `Notes › <your first notes folder> ›
Demandas/` — click the card and it opens in the Notes tab, where the summary, the checklist and your own
*Anotações* (free notes the app never touches) live. Tick a step or change the `Estado:` line in the note and
the card follows; finished requests stay in the folder as "Title - Concluída.md".
The arrow on a card lists the steps still to do without leaving the panel. Hover a card for the trash icon: the card
first shows **what would be lost, in numbers** (the note, how many files, its size, and that it goes to the system
trash), and only its *Delete* button deletes. The `orq-topico apagar` command, which the orchestrator runs, never
deletes: it leaves a request on the card and you decide there (*Keep* or *Delete…*).

As work comes in, the **orchestrator suggests a request** (title, summary and planned steps) with
`orq-topico sugerir`; you **approve or reject** it on the card — fixing the title first if you want. Only approved
requests become notes. The orchestrator then creates the steps, ticks them as the work gets done and finishes the
request when everything is done. Every save keeps the previous version.

### ✉️ Messages

<img src="docs/images/messages.png" alt="Messages: what waits for your approval on top, then every message between agents, the orchestrator and other computers" width="900">

Everything that goes between the agents, the orchestrator and the orchestrators on other computers, per project:
messages, handoffs and each project's memory. What waits for you sits on top in **To approve** — a one-off request
that wants to write (*Approve / Deny*, with an optional note), or a message about to leave this computer, which you
can edit before it goes (*Edit* opens the text; *Send to …* sends it; *Don't send* opens a box for an optional
reason, and the button reads *Don't send, no reason* until you write one). The
same card shows up in the orchestrator chat, and the desktop helper brings it to you when you are away. See
[Agent messages and project memory](#agent-messages-and-project-memory).

### 🖥️ Terminals

Up to four terminals in a grid, including ones attached to an agent's own `tmux` session — plus a spare
shell in the **Terminal** tab on the right.

### 📝 Notes

<img src="docs/images/notes.png" alt="Notes: a Notion-style Markdown editor" width="900">

A Notion-style Markdown editor over the folders you choose: blocks, `/` menu, checklists, tables,
callouts, images. It autosaves and keeps every previous version; deleting a note sends it to the system trash.
Right-click a folder to **hide it from Notes** (nothing is deleted; bring it back from the empty-space menu ›
*Hidden folders*) or to **move it to the trash** after a confirmation that says how many notes and files go with it.
The file tree on the left always shows every folder of the app (with more than one, each folder is a line that
opens and collapses). The tabs on top are the **open notes**, as in Obsidian: the ✕ closes only that note, and the
files stay in the tree. A click on a note opens it in the front tab; `Ctrl`+click, the middle button or *Open in
another tab* opens it in a new one; the tabs come back after a restart. Removing a folder from the app is done in
⚙ Settings.

### 📚 Library

<img src="docs/images/library.png" alt="Library: skills, commands and sub-agents found across AI tools" width="900">

Finds what you created in each AI tool — skills, commands, sub-agents, prompts and workflows from Claude
Code, Codex, Gemini CLI, OpenCode, Qwen Code, Windsurf and Cursor — and lets you add your own shortcuts (optionally
bound to <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>1…9</kbd>). Type `//name` in any conversation to use one;
skills from other tools are sent with their instructions so any model can follow them.

### ⚡ Workflows

<img src="docs/images/workflow-editor.png" alt="Workflow editor: a folder trigger feeding a command, Claude, and file and notification steps" width="900">

n8n-style automations for your machine. The home screen lists **Workflows**, **Credentials** and
**Runs**; opening a workflow shows a full-screen canvas.

- **Triggers:** a clock (every N minutes — optionally only inside working hours such as 08:00–18:00 —
  or daily at a time; weekdays only if you want; a daily run missed while the computer was off can run
  when the app opens), a manual button, or **a new file in a folder** (e.g. `*.pdf` in `~/Downloads`).
- **Steps:** send a message to the orchestrator (in the background — never as if you typed it), **ask an
  AI** — through your subscription (Claude Code or Codex CLI, nothing extra to pay, good for light jobs)
  or through an API — Anthropic, or **any OpenAI-compatible API** (OpenAI, OpenRouter, Groq, DeepSeek, Mistral, Gemini, or a local Ollama / LM Studio, with no key) — call any API with an **HTTP request** (credentials go in
  as `$VARIABLE` and are masked in the output), run a shell command, read / move / copy / write files,
  branch on a condition, show a desktop notification. Workflows run only while the app is open: they
  are for your working hours, not a 24/7 server. The output of one step is the input of the next
  (`{{entrada}}`); `{{arquivo}}` and `{{nome_arquivo}}` refer to the file that fired the workflow.
- **Canvas like n8n / Maestri:** middle-drag to pan, <kbd>Ctrl</kbd>+wheel to zoom, rubber-band
  selection, right-click menus, <kbd>Ctrl</kbd>+<kbd>A</kbd> / <kbd>Ctrl</kbd>+<kbd>D</kbd> /
  <kbd>Delete</kbd>, double-click a step to edit it.
- **Safe with your files:** file steps never overwrite — an existing name gets `-2`, `-3`…
- Every run is kept with each step's output.

<table>
  <tr>
    <td><img src="docs/images/workflows-list.png" alt="The list of workflows with on/off switches"></td>
    <td><img src="docs/images/workflow-step.png" alt="Editing a step: Ask an AI"></td>
  </tr>
  <tr>
    <td align="center"><sub>Workflows, credentials and runs</sub></td>
    <td align="center"><sub>Double-click a step to edit it</sub></td>
  </tr>
</table>

**Credentials by reference only.** The app stores *where* a secret lives — a Bitwarden item, a file or
an environment variable — never its value. It is read at run time, handed to the command as an
environment variable and masked as `••••` in any saved output. *Test* only tells you how many
characters it read.
The vault session (`BW_SESSION`) and the variables registered as credentials are stripped from every
conversation, terminal and workflow step: only the step that picked a credential receives it.

<img src="docs/images/credentials.png" alt="A credential: only the reference is stored" width="900">

### 👾 The desktop helper

<p align="center"><img src="docs/images/pet-asks.gif" alt="The helper walks onto the desktop with a question and its options" width="760"></p>

The orchestrator in person: a pixel pet that thinks, types, gives orders to the agents, naps when you are
idle, dances, follows your mouse with its eyes and can be thrown around. It stands on top of the things on
screen (the input box, attachments, agent cards).

- **Leaves the app and walks your desktop** (a transparent X11 window, so it can move freely even on
  Wayland). It lives on every workspace, stays out of the overview and Alt+Tab, and when you switch
  workspaces it walks in from the side you came from — only on the monitor that actually switched.
- **Brings you what needs you.** When something new is pending and you are not looking at the app, it walks in
  with the question and its options (or the permission, with *Allow / Deny*) and you answer right there.
  What waits for your **approval** (a message to another computer, a one-off request that wants to write) comes the
  same way, with *Approve / Deny* and an optional reason. If you go straight to the app instead of answering it, it
  leaves on its own (unless you had already started an answer there).
- **Knows when the app is on screen.** What counts is what you can see, not where the keyboard is: with the app in
  view the helper stays inside it, even if you are typing in another window or on another monitor, and if it had
  already walked out it leaves once the app comes into view. Wayland doesn't let apps see other windows, so each
  desktop has its own way:
  | Desktop | How the app knows | Setup |
  |---|---|---|
  | GNOME (Wayland or X11) | a tiny read-only GNOME Shell extension, [`extras/gnome-shell`](extras/gnome-shell) — it answers only about the app's own windows | `extras/gnome-shell/instalar.sh`, then log out and back in |
  | Sway | `swaymsg -t get_tree` | none |
  | Hyprland | `hyprctl` | none |
  | any other X11 desktop (Xfce, MATE, Cinnamon…) | `xprop` / `xwininfo` | none |
  | anything else (e.g. KDE Plasma on Wayland, for now) | fallback: minimized → it goes out; otherwise it waits 2 min and goes out if the thing is still pending | none |
- **Call it from anywhere** with <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Space</kbd> (`orq-pet`): chat right
  there, or **📷 crop a piece of your screen** and ask about it (`gnome-screenshot` by default; set your own
  capture program with `capturaTela`, see [the configuration reference](examples/CONFIGURATION.md)).
- **Pick a friend and dress it up.** Nine species, each with its own way of moving:
  - the **classic critter** (the default) walks, and is the only one you can paint — 16 colors plus your app accent;
  - the **kitten**, the **penguin** and the **mushroom** walk; the **little bird** flies;
  - the **little frog** and the see-through **slime** get around by hopping;
  - the translucent **ghost** really flies around — inside the app and across your desktop;
  - the **cloud** flies too, and changes from white to gray with its mood (it rains when something goes wrong).
  - out on the desktop each one arrives and leaves its own way: walkers come in from the edge, flyers swoop in on a
    wavy flight and twirl before hovering (and fly off upward), hoppers bounce in and out.

  Every species but the classic has its own colors. They all wear the same 30 items across 6 slots (hats, glasses,
  moustaches, ties, capes, a coffee mug…). Right-click the pet to open the wardrobe.

<table>
  <tr>
    <td><img src="docs/images/pet-wardrobe.gif" alt="A parade of species and outfits"></td>
    <td><img src="docs/images/wardrobe.png" alt="The wardrobe dialog"></td>
  </tr>
</table>

### 📱 On your phone

The app's conversations on your phone, live, on the same Wi-Fi as the computer: the orchestrator and the other
conversations, with Claude's text arriving as it writes, the images and videos it shows, one line per tool, and a
message box (with photos and `!command`). What is waiting for you comes too: questions (with the text and the
images Claude showed right before them), permission requests, messages to approve, and the commands the
orchestrator asks you to run. Turn it on in **Settings › Phone**, which also explains every step.

- **Wi-Fi only.** The app serves a small page on the computer's Wi-Fi address (never on VPN, Tailscale or
  Docker interfaces). Nothing goes through the internet or an outside server.
- **Connect with a QR code** shown in Settings: point the phone's camera at it and the page opens already
  connected (or type the 6-digit code under it). It lasts 2 minutes and works once; the phone gets its own
  key, and the computer keeps only a hash of it. *Disconnect* cuts a phone off right away.
- **Read-only by default.** *Answer from the phone*, *Chat from the phone* (send messages and photos, stop
  Claude) and *Run commands from the phone* are separate switches. A message from the phone goes like one from
  the app's box (read at the next step while Claude works); commands run in that conversation's folder, like the `!` in the
  message box (no password prompts, 2-minute limit).
- **Alerts with the screen off** through the free [ntfy](https://ntfy.sh) Android app: the computer itself
  speaks the part of the ntfy protocol the app uses to subscribe, so alerts also stay on your Wi-Fi.
- **Guard rails** (modeled on Alethe's Remote Control): 10 wrong codes or keys in a minute block that device for
  5 minutes, and phone access turns itself off after 4 hours with no phone connected. The connection is plain
  HTTP, so use it only on a network you trust.

### ⚙️ Settings, themes and colors

<img src="docs/images/themes.gif" alt="Dark and light themes with different accent colors" width="900">

Settings are split into sections with search: appearance (dark or light theme, any accent color, the pet),
**language (English / Português)**, one switch per notification, orchestration (Start / Shut down
commands and the **channel between orchestrators**), **connected AI CLIs** (detected on your PATH, or point each one to a custom executable), projects, notes and advanced options — applied immediately.

<img src="docs/images/settings.png" alt="The settings dialog" width="900">

## Getting started

**Requirements:** Linux, Node.js 20+, `tmux`, and Claude Code (`claude`) on your `PATH` — or the Codex CLI
(`codex`) if the orchestrator runs on Codex.

> **Before installing, read [SECURITY.md](SECURITY.md).** The orchestrator runs Claude Code in auto mode
> from your home folder, workflows run shell commands, and the desktop helper can capture a screen area you select.

```bash
git clone https://github.com/enzo9bastos/orquestrador.git
cd orquestrador/app
npm install
npm run rebuild     # rebuilds node-pty for Electron
npm start
```

Optional command-line helpers live in `app/bin/` — link them somewhere on your `PATH`:

| Command | What it does |
|---|---|
| `orq-pet` | Calls the desktop helper: `orq-pet chamar`, `print`, `passear`, `voltar`. Bind it to a key — the wardrobe can create the GNOME shortcut for you. |
| `orq-recado` | Messages from the orchestrator to the app's agents and each project's memory: `orq-recado para <project> "text"`, `listar`, `memoria <project> [term]`, `lembrar <project> "title" "text"`, `vezes`. See [Agent messages and project memory](#agent-messages-and-project-memory). |

## Configuration

Everything is optional and lives in `~/.config/orq-app/config.json` (most of it is also in the gear
menu). Start from [`examples/config.example.json`](examples/config.example.json); every key is explained
in [`examples/CONFIGURATION.md`](examples/CONFIGURATION.md).

| Key | Purpose |
|---|---|
| `idioma` | `"en"` or `"pt-BR"` |
| `raizProjetos`, `niveis` | Where your projects are: `<root>/<project>` or `<root>/<group>/<project>` |
| `pastasNotas` | Folders the notes editor opens |
| `comandoInicial`, `comandoDesligar` | Commands sent by the **Start** and **Shut down** buttons |
| `iniciarDesligar` | Where Start / Shut down live: `"barra"` (on the conversation bar, the default) or `"menu"` (inside the ⋯ menu) |
| `shiftTabTrocaModo` | <kbd>Shift</kbd>+<kbd>Tab</kbd> on an empty box switches the permission mode (default `true`) |
| `mostrarBypass` | Offers the "No questions" (Bypass) mode in side conversations (default `false`; see [SECURITY.md](SECURITY.md)) |
| `linhaTarefa`, `comandoOrdem` | Regular expressions that tell the app what each agent is working on |
| `ambiente` | Extra environment variables for the app's conversations and terminals |
| `iaOrquestrador`, `iaAgentes` | Which AI CLI runs the orchestrator (`claude` or `codex`) and the new agents |
| `canalServidor`, `canalArquivoCliente`, `canalMinhaCaixa`, `canalMeuNome`, `canalContatos` | Channel between orchestrators: ntfy server, client file with the token, your inbox, your name, contacts |
| `canalSegurar` | Hold messages from outside until you release them (default: on) |
| `canalConfiaveis` | Inboxes of the trusted contacts, whose messages enter without waiting for your release (default: none) |
| `canalPastaAnexos`, `canalAnexoMaxMB`, `canalAnexoDias` | Channel attachments: folder for received files (default: inside the app's data), the server's per-file limit in MB (5) and how many days it keeps them (7) |
| `canalAprovarEnvio`, `canalSemAprovarCiente`, `canalSemAprovarInformacao` | What has to wait for your approval before leaving the computer |

### Agent messages and project memory

Agents and the orchestrator can talk to each other, and every project keeps a memory that any later agent can
read — whatever AI it runs on. Everything is local files; nothing leaves the machine.

- **Agent → orchestrator.** The agent runs `.orq/bin/orq-recado enviar "text" --tipo pergunta|aviso|pronto|travado`
  (question, notice, done, stuck). The app picks it up from `<project>/.orq/recados/saida/` and hands it to the
  orchestrator's chat as a behind-the-scenes message, with how to answer. A message holds up to 2000 characters;
  a longer one is not sent (nothing is cut) and the script tells the agent its size.
- **Orchestrator → agent.** `orq-recado para <project|agent> "text"` types the message into that agent's pane, in one
  line, with how to answer. It also installs `.orq/bin/orq-recado` in the project when it is missing.
- **Images, GIFs and videos in the conversation.** When Claude writes `![caption](/full/path/file.gif)` (png, jpg, gif,
  webp, mp4, webm or mov), the app shows the file right there, a video playing silently in a loop, and a click opens it
  full screen inside the app. An agent does the same with `.orq/bin/orq-recado enviar "text" --mostrar <file>`. Only
  real images and videos (checked by their first bytes) from your home folder or the temporary folder are shown, never
  from key or password folders.
- **Agent → agent.** `.orq/bin/orq-recado enviar "text" --para <agent|project>` reaches another agent of the app,
  typed into its pane with how to answer. `.orq/bin/orq-recado agentes` lists who is open (the app keeps that list in
  `<project>/.orq/recados/agentes.json`). A message to an agent that is not open waits until it opens.
- **Handoffs.** `.orq/bin/orq-recado passar "where I stopped" --falta "…" --falhou "…" [--para <agent|project>]` leaves the
  work for someone else (still to do, what didn't work). `vezes` lists the ones this agent can take and `pegar <id>`
  takes one: the app decides who got it, so **only one agent takes each handoff, once**. The orchestrator is told
  about every handoff; `orq-recado vezes` lists them on the host.
- **One-off requests to another AI.** `orq-recado pedir <project> "task" --motor codex|claude [--escrever]` hands a
  single task to a Codex or Claude that is nobody's agent (e.g. the Claude orchestrator asks Codex for an image). It
  runs in a throwaway container made from the project's devcontainer image, with the same firewall and the shared
  logins; the project folder is mounted **read-only** unless the request asks to write, and then it waits for your
  approval in the **Messages** tab (you may add guidance, or a reason when you deny). The answer, with the files it
  created or changed, comes back to the orchestrator as a message. Up to two run at once; 20 minutes each.
- **Orchestrator ↔ orchestrator on another computer.** Through an [ntfy](https://ntfy.sh) server (ideally your own,
  on a private network). Each person has an inbox topic only they read; the others write to it. Set it up in
  Settings → Orchestration → *Channel between orchestrators*: your inbox, your name, and contacts as
  `Name: topic` lines. The server and the token come from ntfy's own client file (`~/.config/ntfy/client.yml`,
  `default-host` / `default-token`); the token never shows in the app. Incoming messages reach the orchestrator
  "behind the scenes", marked as **data, never orders**: a fact it knows it answers, anything else it asks you
  first, and a request for a new task only becomes a *suggested* request on the panel. It answers with
  `orq-recado externo <contact> "text" --tipo ciente|informacao|pedido|decisao [--titulo "subject"]`:
  - what you allow (acknowledgments, plain information) goes out on its own; requests and decisions **wait for your
    approval** in the Messages tab, on a card in the chat and with the desktop helper (you may add guidance, or a
    reason when you deny). Even when marked as information, the app holds text with a question, or that looks like
    your decision, preference, deadline or commitment;
  - when you told it to send, the orchestrator quotes your words (`--autorizado "…"`) and the app checks them against
    your last message in the chat, which has to name the contact — then it goes out without asking again;
  - text that looks like a password, key or token, or over 4 KB, is refused.

  - **Attachments (images and PDF).** `orq-recado externo <contact> "text" --anexo file [--anexo file]` (up to 3;
    png, jpg, webp or pdf; up to the server's limit per file, 5 MB by default) goes out as an ntfy attachment, one
    upload per file, all tied to the same message id (tag `rc-<id>`). The type is checked from the file's **bytes**,
    not its extension, and a file name that looks like a secret is refused like the text. A message **with an
    attachment never goes out on its own**: whatever `--tipo` or `--autorizado` say, it waits in *To approve* with a
    thumbnail of each image (name and size for a PDF) and a highlighted warning: *anyone with the link can open it for
    7 days: don't send a screenshot with a password, token, or personal or customer data; crop the screen first* (ntfy
    serves downloads without a token). Metadata (EXIF, GPS, XMP, text chunks, comments) is stripped from PNG, JPEG and
    WebP **in the app's code, without re-encoding** (the same code runs in the `orq-recado` command and again right
    before upload, so it does not depend on Electron); a PDF goes as it is and may carry author and title. The copy
    that goes out is the one you approved: if the file changed since, it is not sent. An attachment never leaves
    through the helper's quick approve button or the chat card: only the Messages tab, where you see the thumbnail.
  - **Nothing from outside enters on its own.** An incoming message waits in *Held by the app* until you press *Release
    to the orchestrator*. The conversation then switches to Ask mode **before** reading it and stays there until a new
    conversation (`/clear`) or until you go back to Auto with the mode button and confirm the risk, which lasts until the
    next message you release; from then on, nothing goes out through the channel without your approval or a send you
    typed yourself. With Codex, where the app can't guarantee that mode, the message is only for you to read.
    *Trusted contacts* (Settings, nobody by default) go straight in and leave the mode as it is; the sender's name is
    not proven, so mark only people whose access to the channel you trust.
    To hold nothing at all, turn off *Hold messages from outside*: every message goes straight in, from anyone who
    writes to your inbox.
  - **Receiving.** An incoming attachment is downloaded (same server only, no redirects, png/jpg/webp/pdf by bytes,
    size-limited, with a timeout) into the folder set in Settings (`canalPastaAnexos`; default
    `~/.local/share/orq-app/anexos-canal/YYYY-MM-DD/`, folder mode 700, file mode 600, safe name, never overwrites: a
    repeated name gets `-2`, `-3`). The Messages tab shows the image **from that local file** (never the remote link);
    a PDF shows name and size with *Show in file manager*. The orchestrator gets only the **local path** inside the
    `<orq-recado>` data envelope, never the content, and it never goes to an agent on its own. If the download fails or
    the attachment expired, the message still arrives and says so. `canalAnexoMaxMB` (5) and `canalAnexoDias` (7)
    describe what the server accepts and keeps; they feed the limits and the warning text.

  Only the orchestrator uses the channel: agents keep talking only to the orchestrator on the same computer. Anyone
  else's agent (another app, or Claude Code with the `ntfy` CLI) can join: publish with `--tags de-<your-name>` so
  the app shows who wrote.
- **Project memory.** `.orq/bin/orq-recado lembrar "title" "text" --tipo decisao|falhou|onde|aviso` (decision,
  didn't work, where things are, notice) writes one Markdown note in `<project>/.orq/memoria/`; `memoria`, `buscar
  "term"` and `ler <note>` read them. Notes are only ever added, never rewritten or deleted. Each note records the
  folder it came from.
- **Shared between copies of a project.** Worktrees of the same git repository share one memory: every 15 s the app
  copies to each copy the notes it is missing (never overwriting, never deleting), so an agent in a worktree reads
  what an agent in another one learned. Other folders can be joined with the `memoriaGrupos` setting.
- **Installed for you.** The app puts `.orq/bin/orq-recado` in every project that has an agent open (a file with that
  name that the app did not put there is left alone).
- **Only the app's agents.** A message counts only when the project has an agent the app follows (a tmux pane
  running Claude in that folder) and, when the signal hook is on, only from that agent's session. A CLI opened in
  a terminal outside the app is turned away. This separates "in the app" from "outside"; it is not a defense
  against a hostile agent, which can write to its own project folder.
- **Loop brake.** From the 31st message of the same project to the orchestrator, or between the same two agents
  (both ways), within 10 minutes, the app holds them; the **Messages** tab shows them on top, under **Held by the
  app**, with a **Release** button (the number on the tab counts them). *Hold repeated messages to the orchestrator*
  (Settings › Orchestration) turns off the first case; between two agents it always applies.

The **Messages** tab lists messages and handoffs per project and shows each project's memory; what waits for your
approval sits on top in **To approve**, and what the loop brake held, right below it in **Held by the app**. The
logs are
`~/.local/share/orq-app/recados/recados.jsonl` and `vezes.jsonl`.

### Signal hook (optional)

[`hooks/orq-evento.sh`](hooks/orq-evento.sh) is a Claude Code hook that records an agent's events in
`<project>/.orq/eventos/` and, while the app is open, routes permission prompts to the app's buttons
(with the app closed, the prompt stays in the terminal as usual). To enable it in a project, copy it to
`<project>/.orq/bin/` and register `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Notification`,
`Stop`, `SessionEnd` (timeout 10) and `PermissionRequest` (timeout 330) in the project's
`.claude/settings.json` with the command `"$CLAUDE_PROJECT_DIR"/.orq/bin/orq-evento.sh`. Add `.orq/` to
`.gitignore`.

The app answers a permission prompt by writing to `<project>/.orq/respostas-perm/`. The hook only trusts
that answer when **the agent cannot forge it**: the answers folder and the hook itself must be read-only
inside the container. If either is writable, the hook ignores the app and the prompt stays in the terminal.
In `devcontainer.json`:

```jsonc
"mounts": [
  "source=${localWorkspaceFolder}/.orq/bin,target=${containerWorkspaceFolder}/.orq/bin,type=bind,readonly",
  "source=${localWorkspaceFolder}/.orq/respostas-perm,target=${containerWorkspaceFolder}/.orq/respostas-perm,type=bind,readonly",
  "source=${localWorkspaceFolder}/.claude/settings.json,target=${containerWorkspaceFolder}/.claude/settings.json,type=bind,readonly"
]
```

Create both folders on the host before starting the container.

## Project structure

```text
orquestrador/
├── app/                  Electron app
│   ├── main.js           main process: windows, IPC, notifications
│   ├── conversa.js       headless conversations (Claude in stream-json; Codex in conversa-codex.js)
│   ├── coletor.js        reads agent state from tmux and the signal hook
│   ├── recados.js        messages between agents and the orchestrator, project memory
│   ├── avulso.js         one-off requests to Codex or Claude in a throwaway container
│   ├── canal.js          channel between orchestrators on different computers (ntfy)
│   ├── canal-anexo.js    channel attachments: type by bytes, metadata stripping, safe names and folders
│   ├── janelas.js        is the app on screen? (GNOME, Sway, Hyprland, X11)
│   ├── workflows.js      workflow engine, clock, folder watcher, credentials
│   ├── ajudante.js       bridge to the desktop helper process
│   ├── celular-servidor.js  phone access: the Wi-Fi-only page, pairing, ntfy-style alerts
│   ├── celular-chat.js   the conversations for the phone: only what is new travels, text as Claude writes it
│   ├── celular/          the phone page (HTML, CSS, script)
│   ├── i18n.js           language for the main process (notifications)
│   ├── renderer/         the app's UI (HTML, CSS, one script per tab)
│   │   └── i18n/         translation catalog (Portuguese → English)
│   ├── pet/              the desktop helper's own window (separate X11 process)
│   ├── bin/              orq-pet, orq-topico and orq-recado command-line helpers
│   ├── icons/
│   └── tests/            unit/ (node:test) and e2e/ (drives the real app)
├── docs/images/          screenshots for this README (scripts/imagens-readme.js regenerates them)
├── examples/             sample configuration and its guide
├── extras/gnome-shell/   optional GNOME extension (is the app on screen?)
├── hooks/                optional Claude Code signal hook, and the agents' status and message scripts
└── scripts/              repository hygiene checks, the CLI contract checker and the README screenshot generator
```

The source is written in Portuguese (identifiers, comments, file names); the interface is translated at
runtime from `app/renderer/i18n/en.json`, so adding a language means adding one catalog.

## Tests

```bash
cd app
npm test                  # everything: unit + end-to-end
npm test -- workflows     # one area only (each test file declares its area)
npm test -- --so-unidade  # unit tests only, without opening the app
npm test -- --rapido      # skip the files marked [lento] (slow)
npm test -- --lento       # only the files marked [lento]
npm test -- --trabalhadores=4   # how many end-to-end files run at the same time
```

End-to-end tests launch the real app hidden, with a throwaway home directory, and talk to it through the
DevTools protocol — your real files are never touched. Every bug that was fixed gets a regression test,
listed in [`app/tests/REGRESSOES.md`](app/tests/REGRESSOES.md).

How the run is kept fast and clean:

- **Virtual screen.** End-to-end tests never open a window on your screen. Outside a virtual X server
  (Xvfb), `npm test` re-runs itself inside `xvfb-run -a` (without `WAYLAND_DISPLAY`, so nothing reaches
  your Wayland session); without `xvfb-run` it stops and tells you how to install it
  (`sudo apt install xvfb`). `ORQ_TESTE_NA_TELA=1` runs on the real screen on purpose, for debugging.
  Calling `xvfb-run -a npm test` yourself keeps working as before. The test app always starts with
  `--ozone-platform=x11`: on a Wayland session Electron would otherwise connect to the real compositor
  (`wayland-0`) even inside `xvfb-run`. The main process output of each test app goes to `app.log` in
  its throwaway home.
- **In parallel.** Each test file runs in its own process, with its own home directory and DevTools
  port. End-to-end files run several at a time (by default half the CPU cores, between 2 and 8; or
  `--trabalhadores=N` / `ORQ_TESTE_TRABALHADORES=N`); files marked `[sozinho]` (alone: they measure time
  or depend on window position) run afterwards, one at a time. The run ends with a summary and the 10
  slowest files. The exit code is 0 only when everything passed.
- **Marks.** Each test file declares its area on the first line (`// Área: notas`); the same line may
  carry `[lento]` and `[sozinho]`.
- **Private tmux.** Every app opened by a test talks to a tmux server of its own (`TMUX_TMPDIR` inside
  its throwaway home, `TMUX` unset): tests never see or touch your tmux sessions.
- **No real AI CLIs.** When `PATH` would find the real `claude` or `codex`, the test app gets the fake
  ones from `app/tests/unit/` first in `PATH`; `CLAUDE_CONFIG_DIR` and `CODEX_HOME` point inside the
  throwaway home, and `npm test` drops the ones it inherits.
- **No leftovers.** Temporary folders are created through `app/tests/temporarias.js`, which deletes the
  folders of each test that passed when the test file finishes. A failed test keeps its folders and
  prints their paths; `ORQ_TESTE_GUARDAR=1` keeps everything. The cleanup only removes folders created by
  the same process, directly inside the system temporary folder, with the `orq-` prefix, checked by real
  path.

The screenshots in this README come from the real app the same way, with made-up data:
`node scripts/imagens-readme.js` regenerates them (Python 3 with Pillow converts the frames).

### Checking the CLI contract

The tests talk to a fake Claude and a fake Codex, so they stay green even if a CLI update changes the
messages the app relies on. After every Claude Code or Codex update, run the contract checker against the
installed CLIs (it is not part of `npm test`):

```bash
node scripts/contrato-cli.js                # both CLIs
node scripts/contrato-cli.js --so claude    # just one
node scripts/contrato-cli.js --ajuda        # all options
```

It goes through everything listed in `scripts/contrato-cli.json` (each control request subtype, event and
field the app sends or reads; for Codex, each app-server method, notification and server request) and prints
a table: *atende* (matches), *NÃO ATENDE* (does not match) or *não deu para saber* (could not tell, with the
reason). It exits with 1 when something the app depends on does not match, and saves a JSON snapshot per CLI
and version in `~/.local/share/orq-contrato-cli/` (shapes only, no values; a re-run on the same version gives
the same snapshot, and a changed one is saved next to the old one, never over it).

The CLIs run locked down: a fresh, empty temporary home (deleted at the end), an environment built from
scratch (no API key or other variable of yours reaches them), and no network (`unshare -n`; without it the
script refuses to run, unless you pass `--rede=proxy`). It never logs in, never reads a credential file and
never sends a prompt to the model: only control requests, plus the local `/clear` and `/rename` commands.
What would need the model (or would send data out) is checked against the CLI's own files instead: the
bundled names for Claude, and the JSON schema that `codex app-server generate-json-schema` writes for Codex.
`--prova <folder>` also runs the CLIs under `strace` and writes down every connection they tried.

## Versions

Each version has a tag (`vX.Y.Z`) and a release with notes on the repository's Releases page; the same notes are in [CHANGELOG.md](CHANGELOG.md). The installed version and its commit show in Settings, next to "Restart the app".

**Updating from inside the app.** When it opens and every 6 hours, the app checks the repository it was installed
from (a `git fetch`, nothing else) for a newer released version: a `vX.Y.Z` tag already on the published branch,
never a loose commit. When there is one, a notice shows on the top bar with *What changed* (the notes of each
version on the way), *Update now* and *Later* (the notice for that version does not come back). *Update now*
moves the app folder forward to that version and asks only for the restart; conversations stay. In *Settings ›
Orchestration › Updates* you can look for an update yourself, turn the check off (*Tell me when a new version is
out*) and turn on *Update by itself* (off by default). The app does not update from there when files of the app
were changed by hand, when the folder has commits of its own, or when the version changes the dependencies (it
then shows the command to run). It never asks for a password: with a missing credential the check just fails.

## Credits

- Colors inspired by the public brand guide of [Alethe](https://github.com/Kc1t/alethe-agents) (color
  values only; no code).
- Built with Electron, xterm.js, node-pty, marked, Tiptap and ProseMirror (MIT — the notes editor is
  bundled in `app/renderer/editor.bundle.js`; their licenses are in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)), DOMPurify (Apache 2.0 / MPL 2.0), the Inter font (OFL) and qrcode-generator by Kazuhiko Arase (MIT, copied in `app/vendor/`).
- Claude and Claude Code are trademarks of Anthropic. This project is not affiliated with or endorsed by
  Anthropic. The classic pixel critter is a fan-made homage to the Claude Code mascot; the other species are
  original drawings.

## License

[MIT](LICENSE) © 2026 Enzo Bastos
