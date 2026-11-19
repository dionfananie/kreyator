# Kreyator: Use Cases

| Field | Value |
|---|---|
| Version | 0.1 (draft) |
| Date | 2026-11-18 |
| Parent doc | [PRD.md](PRD.md) |
| Status | Draft. Waiting for Product Designer's screens and flows (§6) to align names and steps |

## 1. Basis

These use cases describe the pipeline the team **already runs by hand** for the "bang oppia" faceless finance-education channel. The app turns each manual step into a screen and a job. Evidence from existing production files:

| Step today | Real artifact | Where it lives |
|---|---|---|
| Topic list, numbered series (#16, #17, …) | `16-…md`, `17-…md` | Shared/Video Content Creator |
| Storyboard per scene + fact check | `storyboard.md` (scene table, sources, production notes) | Transfers |
| VO script + pronunciation notes | `vo-script.md` | Transfers |
| Scene stills + storyboard sheet | `scene_01_01-hook.jpg` … `scene_08_08-cta.jpg`, `storyboard-sheet.jpg`, `contact-sheet.png` | Transfers |
| Whiteboard motion preview | `whiteboard-test.mp4`, `preview.mp4`, motion-graphics skill | Transfers |
| Subtitles | `subs.srt` | Transfers |
| Final render + cover | `final.mp4` (1080×1920, 30 fps, H.264+AAC), `cover-0045.jpg` | Transfers |
| Per-platform caption & metadata | `caption-metadata.md` | Transfers |
| Publish | Tebar → YouTube, TikTok, Facebook, Instagram | Tebar |

**Channel rules seen in the real files (become product rules):**
- Language: Indonesian. Format: 9:16, 1080×1920, ~60-70 s, whiteboard-explainer style.
- Voice: ElevenLabs voice "Jefry", warm conversational tempo, pauses after hook and before CTA.
- Mandatory CTA at the end: "Mau tau hal-hal menarik lainnya? follow bang oppia".
- Every number has a source (e.g. BPS) with date; facts, simulations and opinions are labelled separately; no claims beyond what the source says.
- On-screen text safe area: y 300-1280; burned-in subtitles: y ≈ 1320-1520.
- Readability check on fonts (e.g. "Rp1" rendered as "RPI" in a marker font → use full number).
- Publish options: YouTube `made_for_kids=false`, AI-content label on, public; Instagram Reel + share to feed; Facebook Reel; TikTok privacy level **asked every time**, no default.

## 2. Actors

| Actor | Description |
|---|---|
| **Owner / Creator** | Runs the channel, approves topics and final videos, connects social accounts. Primary user. |
| **Reviewer** (P1) | Checks facts and video before publishing. Can be the Owner in MVP. |
| **AI Assistant** (system) | Generates ideas, research summaries, storyboards, scripts, captions. |
| **Media Workers** (system) | TTS, image generation, motion render, subtitle alignment, final encode. |
| **Publisher** (system) | Uploads and schedules to platforms via platform APIs or a publishing service (e.g. Tebar). |
| **Social Platforms** (external) | YouTube, TikTok, Instagram, Facebook. |
| **Data Sources** (external) | Official statistics and news sources used for fact-checking (e.g. BPS). |

## 3. Use case map

```mermaid
flowchart LR
  O((Owner)) --- UC01[UC-01 Set up channel & brand rules]
  O --- UC02[UC-02 Connect social accounts]
  O --- UC03[UC-03 Generate & approve topics]
  O --- UC04[UC-04 Research & fact-check]
  O --- UC05[UC-05 Build storyboard]
  O --- UC06[UC-06 Write VO script]
  O --- UC07[UC-07 Generate voiceover]
  O --- UC08[UC-08 Generate scene visuals]
  O --- UC09[UC-09 Animate & preview]
  O --- UC10[UC-10 Subtitles]
  O --- UC11[UC-11 Final render & cover]
  O --- UC12[UC-12 Captions & metadata]
  R((Reviewer)) --- UC13[UC-13 Review & approve]
  O --- UC13
  O --- UC14[UC-14 Publish / schedule]
  O --- UC15[UC-15 Track status & retry]
  O --- UC16[UC-16 Analytics → next topics]
  O --- UC17[UC-17 Content library & series]
  UC14 --- P((Social platforms))
  UC04 --- D((Data sources))
```

## 4. Project lifecycle (state machine)

```mermaid
stateDiagram-v2
  [*] --> Idea
  Idea --> Approved: Owner approves topic
  Idea --> Rejected
  Approved --> Researched: facts verified
  Researched --> Storyboarded
  Storyboarded --> Voiced: VO generated
  Voiced --> Animated: visuals + motion synced to VO
  Animated --> Rendered: final.mp4 + cover + subs
  Rendered --> Captioned
  Captioned --> InReview
  InReview --> Storyboarded: changes requested
  InReview --> ReadyToPublish: approved
  ReadyToPublish --> Scheduled
  ReadyToPublish --> Publishing
  Scheduled --> Publishing: time reached
  Publishing --> Published: all targets live
  Publishing --> PartiallyPublished: some targets failed
  PartiallyPublished --> Publishing: retry
  Published --> [*]
```

Any step can go back one state when the user edits an upstream artifact. Downstream artifacts are then marked **stale** (e.g. editing the VO script marks voiceover, subtitles and render as stale).

## 5. Use case specifications

Priority follows the PRD: **P0** = MVP, **P1** = next, **P2** = later.

---

### UC-01 Set up channel & brand rules (P0)
- **Actor:** Owner
- **Goal:** Save the rules every video must follow, so they are not re-typed per video.
- **Preconditions:** Signed in.
- **Main flow:**
  1. Owner creates a channel (name, language, niche, audience, e.g. "Indonesian 24+, middle income").
  2. Sets format defaults: aspect ratio, resolution, fps, target duration, visual style (whiteboard explainer).
  3. Sets voice defaults: TTS provider, voice, tempo, pause rules.
  4. Sets brand: logo, colors, fonts, mandatory CTA text, handle per platform.
  5. Sets layout rules: text safe area, subtitle zone.
  6. Sets content rules: "every number needs a source + date", "label fact / simulation / opinion", banned claims.
  7. System saves the channel profile; new projects inherit it.
- **Alternate:** 2a. Owner picks a preset ("Shorts 9:16 60 s whiteboard").
- **Postconditions:** Channel profile used by UC-03 … UC-14.
- **PRD:** WS-3, WS-4.

### UC-02 Connect social accounts (P0)
- **Actor:** Owner, Publisher
- **Main flow:**
  1. Owner opens Connections and picks a platform.
  2. System starts OAuth; Owner signs in on the platform.
  3. System stores the token encrypted, shows account name/handle.
  4. Owner maps accounts to the channel (e.g. YouTube, TikTok, Facebook Page, Instagram).
- **Exceptions:**
  - Instagram account is not Business/Creator → show how to switch, block connect.
  - Platform app not yet approved/audited → allow connect but mark "private/draft only".
  - Token near expiry → notify Owner (also before any scheduled post).
- **PRD:** PB-1, PB-8.

### UC-03 Generate & approve topics (P0)
- **Actor:** Owner, AI Assistant
- **Main flow:**
  1. Owner asks for N topic ideas (optionally with a theme or trend links).
  2. AI returns ideas, each with: working title, hook question, angle, format, why now, data needed.
  3. Owner approves, edits, or rejects each idea.
  4. Approved ideas get the next series number (#18, #19, …) and appear on the board as **Approved**.
- **Alternate:** 1a. Owner types their own topic → AI only fills hook/angle.
- **Business rules:** No duplicate topics in the series (AI checks the library, UC-17).
- **PRD:** ID-1 … ID-4.

### UC-04 Research & fact-check (P0)
- **Actor:** AI Assistant, Owner, Data Sources
- **Main flow:**
  1. System proposes claims and numbers the video needs.
  2. AI searches sources and returns each claim with: value, unit, period, source link, release date.
  3. Each item is tagged **Fact / Simulation / Opinion**; simulations show their formula and are recalculated by the system.
  4. Owner marks each item Verified or Rejected.
  5. System writes "verification notes before publish" (what must not be changed or overstated).
- **Exceptions:**
  - No reliable source → claim is blocked or rewritten as non-numeric (example: #17 avoids a rupiah "rich" threshold).
  - Source is newer than the data used → warn Owner.
- **Postconditions:** Project moves to **Researched**; facts list is locked for the storyboard.
- **PRD:** new requirement **RS-1 … RS-4** (to add to PRD §6).

### UC-05 Build storyboard (P0)
- **Actor:** AI Assistant, Owner
- **Main flow:**
  1. AI drafts scenes from the topic + verified facts + channel rules.
  2. Each scene has: time range, goal, visual, motion, on-screen text, VO outline, transition, asset/reference.
  3. System checks: total duration within target, mandatory CTA is the last scene, every number on screen has a verified fact.
  4. Owner edits inline, reorders, splits/merges scenes, or regenerates one scene.
  5. Owner exports a storyboard sheet (image grid) for quick review.
- **Postconditions:** **Storyboarded**.
- **PRD:** SC-1 … SC-3.

### UC-06 Write VO script (P0)
- **Actor:** AI Assistant, Owner
- **Main flow:**
  1. AI writes the full narration from the scene VO outlines.
  2. System adds pronunciation notes (numbers written as spoken words, e.g. "Rp1.500.556" → "satu juta lima ratus ribu lima ratus lima puluh enam rupiah").
  3. Owner edits; system shows estimated spoken duration per scene.
- **PRD:** SC-1, SC-3, AS-1.

### UC-07 Generate voiceover (P0)
- **Actor:** Media Workers, Owner
- **Main flow:**
  1. System sends each scene's narration to TTS with the channel voice.
  2. Owner listens per scene; regenerates a single scene if needed.
  3. System merges audio and measures real timings.
  4. Scene timings in the storyboard are re-synced to the final VO.
- **Exceptions:** TTS quota/credit exhausted → stop, show remaining credits, no partial charge surprise.
- **PRD:** AS-1, BL-2.

### UC-08 Generate scene visuals (P0)
- **Actor:** Media Workers, Owner
- **Main flow:**
  1. System generates a still per scene in the channel style (or Owner uploads / picks stock).
  2. Owner approves or regenerates per scene; contact sheet shows all scenes.
  3. System checks text is inside the safe area and is readable (font check).
- **PRD:** AS-2, AS-3, AS-8.

### UC-09 Animate & preview (P0)
- **Actor:** Media Workers, Owner
- **Main flow:**
  1. System applies motion per scene (e.g. hand-drawn reveal, counters, bars, camera pans, eraser transitions) timed to the VO.
  2. Browser preview plays the full video with audio.
  3. Owner adjusts motion timing or transition per scene.
- **PRD:** ED-1, ED-4.

### UC-10 Subtitles (P0)
- **Actor:** Media Workers, Owner
- **Main flow:**
  1. System aligns narration to audio and creates SRT (word-level timing).
  2. Owner fixes spelling; subtitle style comes from the channel profile.
  3. Subtitles are burned in inside the subtitle zone; SRT is kept for platforms that accept it.
- **PRD:** AS-5, ED-2.

### UC-11 Final render & cover (P0)
- **Actor:** Media Workers, Owner
- **Main flow:**
  1. System renders the final MP4 (1080×1920, 30 fps, H.264+AAC) and validates duration/size.
  2. System suggests 3 cover frames; Owner picks one or uploads a cover.
  3. Render is versioned; earlier renders stay available.
- **Exceptions:** Render fails → retry once automatically, then show the error per scene.
- **PRD:** ED-5, ED-6, ED-7.

### UC-12 Captions & metadata (P0)
- **Actor:** AI Assistant, Owner
- **Main flow:**
  1. AI writes a caption per platform from the script and verified facts (Instagram, TikTok, Facebook) and for YouTube: 3 title options, description with sources, hashtags.
  2. System checks length limits per platform and that the CTA and source line are present.
  3. System suggests posting times (general estimate until own analytics exist; labelled as estimate).
  4. Owner edits and picks the YouTube title.
- **PRD:** PB-3, PB-4, PB-9.

### UC-13 Review & approve (P1, Owner self-approve in P0)
- **Actor:** Reviewer, Owner
- **Main flow:**
  1. Owner sends the project to review.
  2. Reviewer watches the video with the facts list and verification notes side by side.
  3. Reviewer approves, or requests changes with time-stamped comments.
  4. On approval, project is **ReadyToPublish**; any later edit resets approval.
- **PRD:** RV-1 … RV-3.

### UC-14 Publish / schedule (P0)
- **Actor:** Owner, Publisher, Social Platforms
- **Main flow:**
  1. Owner picks target accounts (default: all accounts of the channel).
  2. System pre-fills per-platform options from channel rules:
     - YouTube: title, description, `made_for_kids=false`, AI-content label on, public.
     - Instagram: Reel, share to feed, cover.
     - Facebook: Reel.
     - TikTok: **privacy level must be chosen by the Owner** (no default).
  3. System validates video specs, caption limits and required fields.
  4. Owner chooses **Publish now** or a date/time (Asia/Jakarta by default).
  5. System shows a final summary (video, caption per account, time) and the Owner confirms.
  6. Publisher sends one job per target account.
- **Exceptions:**
  - A required field is missing → block confirm, highlight the field.
  - Platform still unaudited → post as private/draft, tell Owner.
  - Paid platform (e.g. X) → show the cost before confirm.
- **Business rules:** Nothing is published without the Owner's confirm in step 5. No automatic re-post.
- **PRD:** PB-3 … PB-7.

### UC-15 Track status & retry (P0)
- **Actor:** Owner, Publisher
- **Main flow:**
  1. System shows status per target: queued → processing → live (with link) / failed (with reason).
  2. Owner retries a failed target only; successful targets are never re-posted.
- **PRD:** PB-7.

### UC-16 Analytics → next topics (P1/P2)
- **Actor:** Owner, AI Assistant
- **Main flow:**
  1. System pulls views, likes, comments, shares per post per platform.
  2. Dashboard ranks videos by series, topic and hook.
  3. (P2) AI proposes new topics similar to the best performers and updates posting-time suggestions from real data.
- **PRD:** AN-1 … AN-3, ID-6.

### UC-17 Content library & series (P1)
- **Actor:** Owner
- **Main flow:**
  1. Owner browses all projects by series number, status, topic, platform.
  2. Owner reuses assets (scenes, icons, CTA end card) across videos.
  3. Owner duplicates a past project as a template.
- **PRD:** AS-6, ID-3.

## 6. Pending input from Product Designer

The Product Designer has been asked for: the screen list, main flows, roles assumed, changes from the PRD, and wireframe files/links. When received, this section will map each use case to a screen.

| Use case | Screen (to fill) |
|---|---|
| UC-01 | |
| UC-02 | |
| UC-03 | |
| UC-04 to UC-06 | |
| UC-07 to UC-11 | |
| UC-12 | |
| UC-13 | |
| UC-14 to UC-15 | |
| UC-16 to UC-17 | |

## 7. New requirements found (to add to PRD)

| ID | Requirement | Priority |
|---|---|---|
| RS-1 | Fact list per project: claim, value, unit, period, source URL, release date, Verified flag | P0 |
| RS-2 | Tag each statement Fact / Simulation / Opinion; simulations store their formula and are recalculated | P0 |
| RS-3 | Block render/publish when an on-screen number has no verified fact | P0 |
| RS-4 | Auto "verification notes before publish" per project | P1 |
| BR-1 | Mandatory end CTA per channel, checked in storyboard and caption | P0 |
| BR-2 | Safe-area and subtitle-zone checks per scene | P0 |
| BR-3 | Pronunciation dictionary per channel (numbers, brand names) | P1 |
| PL-1 | Stale-artifact tracking: upstream edit marks downstream outputs stale | P0 |
| PL-2 | Per-platform default publish options per channel; TikTok privacy never defaulted | P0 |
