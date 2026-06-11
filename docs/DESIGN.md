# DESIGN.md — UI/UX Specifications

---

## Core design principles

- Mobile-first: 375px minimum viewport, all layouts work on phone
- Clean and calm: language learning requires focus — no visual noise
- The app is used daily: familiar, fast, no surprises
- Chinese text always looks good: generous line-height, appropriate font sizing

---

## Colour palette

Use Tailwind CSS utility classes throughout. The palette:

```
Primary blue:     blue-600 / blue-100 (info/action)
Success green:    green-600 / green-100 (correct, saved, mastered)
Warning amber:    amber-600 / amber-100 (corrections, peek, needs practice)
Error red:        red-600 / red-100 (wrong answer, error)
Purple:           purple-600 / purple-100 (HSK level, assessment)
Neutral:          gray-50 through gray-900 (surfaces, borders, text)

Background:       white (light) / gray-950 (dark)
Surface:          gray-50 (light) / gray-900 (dark)
Border:           gray-200 (light) / gray-800 (dark)
Text primary:     gray-900 (light) / gray-50 (dark)
Text secondary:   gray-500 (light) / gray-400 (dark)
Text tertiary:    gray-400 (light) / gray-600 (dark)
```

Dark mode is implemented via Tailwind's `dark:` classes using `prefers-color-scheme`. It is automatic — no toggle needed.

---

## Typography

```css
/* Chinese characters */
font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;

/* UI / Latin text */
font-family: 'Inter', system-ui, sans-serif;
```

Load Noto Sans SC from Google Fonts — weights 400 and 500.

**Chinese text sizes:**
- Story body text: `text-xl` (20px), `leading-loose` (2.0)
- Flashcard question: `text-5xl` (48px), `font-medium`
- Chat bubble text: `text-base` (16px), `leading-relaxed`
- Pinyin ruby text: `text-[10px]`, colour `text-purple-500`

---

## Layout

### App shell
```
┌─────────────────────┐
│     Screen content  │
│     (scrollable)    │
│                     │
│                     │
│                     │
└─────────────────────┘
│  Journal │ Stories │ │
│ Flashcards│ Chat   │ │
│         Progress   │ │
└─────────────────────┘
  Fixed bottom nav
```

Bottom nav: `fixed bottom-0 left-0 right-0`, `h-16`, white background with top border. Five equal-width tabs.

Safe area: `pb-safe` (iOS notch padding) using `env(safe-area-inset-bottom)`.

### Screen width
Content is full-width on mobile. On desktop (if ever opened in a browser), max-width 430px centred. This is a phone app — don't try to make it a desktop app.

---

## Component specifications

### Bottom navigation tab
```jsx
// Active: icon + label in blue-600
// Inactive: icon + label in gray-400
// No animation on tab switch — instant
<button className="flex flex-col items-center justify-center flex-1 h-full gap-1">
  <Icon size={24} strokeWidth={1.5} />
  <span className="text-[10px] font-medium">Label</span>
</button>
```

### Story word (with pinyin)
```jsx
// Ruby text above each character when pinyin mode is active
<ruby className="inline-flex flex-col-reverse items-center">
  <span 
    className="cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950 rounded-sm px-px"
    onClick={() => showWordPopup(word)}
  >
    {word.text}
  </span>
  <rt className="text-[10px] text-purple-500 leading-tight font-normal">
    {word.pinyin}
  </rt>
</ruby>
```

Word underline colours:
- New word (not in glossary): `border-b-2 border-blue-400`
- Saved word (in glossary): `border-b-2 border-green-400`
- Grammar note: `border-b-2 border-dashed border-amber-400`

### Word popup
Appears inline in the document flow (not an overlay), anchored below the message or paragraph where the word was tapped.

```
┌──────────────────────────────┐
│  安静                         │
│  ānjìng                      │
│  Quiet; peaceful; calm       │
│  [Save to vocabulary]        │
└──────────────────────────────┘
```

### Correction card
Appears below the student's chat message or within the journal feedback view.

```
│ ← amber left border (2px)
│
│  SMALL CORRECTION
│  聊了很多时间  ← strikethrough
│  聊了很长时间 · hěn cháng shíjiān  ← correct form
│  
│  很多时间 is quantity; 很长时间 describes duration.
│
│  [Save chip: 很长时间]
```

### Flashcard input
```
┌──────────────────────[Peek][→]┐
│ Type your answer…             │
└───────────────────────────────┘
```
Peek button: `text-xs font-medium px-2 py-1 rounded-md bg-gray-100 text-gray-500`
Submit arrow: `text-gray-400 text-xl`

Input border states:
- Default: `border-gray-300`
- Correct: `border-green-500 bg-green-50`
- Wrong: `border-red-500 bg-red-50`
- Focused: `border-blue-400 ring-1 ring-blue-400`

### SRS queue indicator row (below flashcard)
```
● 6 new   ● 8 review   ● 4 retry
```
Dots: blue / green / red. Font size `text-xs`. Muted gray text values.

### Chat bubble
```
AI message (left aligned):
┌──────────────────────────────┐
│ 你好！今天怎么样？             │  ← white bg, border
└──────────────────────────────┘
[Pinyin]  9:37 AM

Student message (right aligned):
                ┌─────────────┐
                │ 今天我去了   │  ← blue-100 bg
                └─────────────┘
                        9:38 AM
```

### Suggested reply chip (always shows pinyin)
```
┌──────────────────────────┐
│ kāfēi hěn hǎo hē        │  ← text-[10px] text-purple-500
│ 咖啡很好喝               │  ← text-sm text-gray-900
└──────────────────────────┘
```

### Progress hero section
```
┌──────────────────────────────────────┐
│  ┌──────────┐  HSK 2.4              │
│  │ [image]  │                       │
│  │  [badge] │  Last assessed today  │
│  └──────────┘                       │
│               [=======---] 40%      │
│               Progress to HSK 3     │
└──────────────────────────────────────┘
```

Character image: `https://i.imgur.com/omQwSjj.jpeg`  
Image dimensions: 110×130px  
Level badge: `absolute top-0 left-1/2 -translate-x-1/2`, blue pill  
Background: `bg-gray-50 dark:bg-gray-900`

### HSK readiness bar
```
HSK 2  [==================--------]  71%  249/350
```
Each level has its own colour:
- HSK 1: `bg-green-500`
- HSK 2: `bg-blue-500`
- HSK 3: `bg-purple-500`
- HSK 4: `bg-amber-500`

### Activity heatmap cell
35 cells (5 weeks × 7 days), `aspect-square`, `rounded-sm`
```
Intensity 0: bg-gray-100 dark:bg-gray-800
Intensity 1: bg-teal-200
Intensity 2: bg-teal-400
Intensity 3: bg-teal-600
```

---

## Screen-by-screen component checklist

### Journal — Today tab
- [ ] Date header
- [ ] Textarea (auto-resize to content)
- [ ] Character count
- [ ] Hint text
- [ ] "Get feedback →" button (blue, full width)

### Journal — Feedback tab
- [ ] Entry header with date + correction/word count summary
- [ ] Annotated entry with tappable corrections
- [ ] Correction explanation cards (tappable, one open at a time)
- [ ] Overall feedback card with four score bars
- [ ] Vocabulary chips section with "Save all" button

### Journal — Past entries tab
- [ ] Month group headers
- [ ] Entry rows with date, preview, badges

### Story library
- [ ] Search bar
- [ ] Filter chips (scrollable horizontal row)
- [ ] Featured card (larger, with "Best match" tag)
- [ ] Story list rows
- [ ] "Generate a story" CTA at bottom

### Story reader
- [ ] Top bar with progress bar
- [ ] Story body with ruby annotation support
- [ ] Pinyin toggle button per paragraph or per story
- [ ] Word popup (inline, not overlay)
- [ ] Legend

### Flashcards — Pre-session
- [ ] Queue counts (new / review / retry)
- [ ] Mode toggle
- [ ] Start button

### Flashcards — Session
- [ ] Progress bar
- [ ] Card front (large character or English phrase)
- [ ] Flip card animation (rotateY, 420ms)
- [ ] Card back (pinyin + meaning + example)
- [ ] Input with Peek button
- [ ] Feedback row after answering
- [ ] Next card button
- [ ] Queue indicator row

### Chat
- [ ] Persona selector row (scrollable)
- [ ] Top bar with active persona name and status
- [ ] Correction mode toggle (three chips)
- [ ] Message list (scrollable, newest at bottom)
- [ ] AI message with Pinyin button
- [ ] Word popup when pinyin active + character tapped
- [ ] Correction cards below student messages
- [ ] Suggested reply chips with pinyin
- [ ] Input bar

### Progress
- [ ] Period toggle (Week / Month / All)
- [ ] Hero with character image + HSK level badge + progress bar
- [ ] Level breakdown card (five dimensions)
- [ ] AI insights card (three blocks)
- [ ] Study streak card with 7-day dots
- [ ] HSK vocabulary coverage card
- [ ] Activity heatmap card

---

## Animation guidelines

Keep animations minimal and purposeful:

- **Card flip (flashcards):** `transform: rotateY(180deg)`, `transition: transform 420ms cubic-bezier(0.4, 0, 0.2, 1)`. Use `perspective-1000` on parent.
- **Bottom sheet / word popup:** `translateY` from 100% to 0, 200ms ease-out.
- **XP/progress bar fill:** `transition: width 700ms ease` on mount.
- **Correction card expand:** height animation, 200ms.
- **No bounce, no spring physics, no particle effects.**

Respect `prefers-reduced-motion` — wrap all animations:
```css
@media (prefers-reduced-motion: no-preference) {
  .flip-card { transition: transform 420ms cubic-bezier(0.4, 0, 0.2, 1); }
}
```

---

## Icons

Use `lucide-react` throughout. Stroke width 1.5 for all icons. Size 20px inline, 24px in navigation.

Key icon mappings:
```
Journal:     BookOpen
Stories:     Library
Flashcards:  Layers
Chat:        MessageCircle
Progress:    BarChart2
Search:      Search
Filter:      SlidersHorizontal
Bookmark:    Bookmark
Check:       Check
X:           X
Eye:         Eye (Peek button)
ArrowRight:  ArrowRight (submit)
ChevronDown: ChevronDown
Clock:       Clock
Star:        Star
Sparkles:    Sparkles
```
