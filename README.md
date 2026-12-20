# CadenceLock.js — Keystroke Rhythm Authenticator

A browser-based keystroke dynamics authentication system that verifies a user through both their passphrase and typing rhythm.

Built for **Script Wars 2026 — Mission 1: CADENCE_LOCK.JS** using pure HTML, CSS, and JavaScript.

## Live Demo

**Live Website:** [Add your deployed URL here]

**GitHub Repository:** [Add your public GitHub repository URL here]

## Screenshots

Add your screenshots to the `docs/` folder in this repository.

### Enrollment
![Enrollment](docs/enrollment.png)

### Successful Authentication
![Unlocked](docs/unlocked.png)

### Failed Authentication
![Denied](docs/denied.png)

### Responsive Mobile View
![Mobile View](docs/mobile.png)

## Features

- **Three-sample enrollment:** The user types the same passphrase three times to create a typing-rhythm profile.
- **Local storage:** The enrolled profile is saved in the browser using `localStorage`.
- **Keystroke timing:** Uses `performance.now()` to measure high-resolution intervals between consecutive key presses.
- **Rhythm authentication:** Compares the current typing pattern with the enrolled average.
- **Configurable tolerance:** A slider lets users adjust how much timing variation is accepted.
- **Live cadence visualization:** Displays expected and actual typing intervals for comparison.
- **Input protection:** Blocks copy, paste, cut, and unwanted text insertion.
- **Backspace handling:** Removes the corresponding character and timestamp together. Corrected attempts must be retried.
- **Repeated-key protection:** Ignores repeated `keydown` events.
- **Normalized rhythm mode:** Optionally compares relative rhythm while accounting for overall typing speed.
- **Attempt history:** Displays the most recent five authentication attempts.
- **Responsive design:** Supports desktop and mobile screen sizes.
- **Keyboard accessibility:** Supports keyboard navigation and accessible authentication feedback.

## How It Works

### 1. Enrollment

1. Enter a passphrase.
2. Type the same passphrase three consecutive times.
3. The application records the interval between consecutive characters.
4. It calculates the average interval for each position.
5. The resulting profile is saved in browser local storage.

For a passphrase containing five characters, four timing intervals are recorded.

### 2. Authentication

1. Enter the enrolled passphrase.
2. Type it naturally.
3. The application records the new timing intervals.
4. It compares the actual intervals against the stored profile.
5. Authentication succeeds only when the passphrase matches and the similarity score reaches the configured pass threshold.

### 3. Cadence Visualization

The visualization compares:

- **Expected:** Average timing intervals from enrollment.
- **Actual:** Timing intervals from the current attempt.

This makes differences in typing rhythm visible.

## Similarity Algorithm

For each timing interval:

**Relative error**

`relativeError = |actual - expected| / max(expected, 80)`

**Gap score**

`gapScore = max(0, 1 - relativeError / tolerance)`

The final similarity score is calculated by averaging the gap scores and converting the result into a percentage.

The application uses a minimum expected-gap reference of 80 ms to avoid unstable calculations for very short intervals.

**Authentication condition:**

- Passphrase must match exactly.
- Similarity score must be at least 70%.

### Example

Suppose:

- Expected interval = 200 ms
- Actual interval = 300 ms
- Relative error = 100 / 200 = 0.5

At 60% tolerance:

`gapScore = 1 - (0.5 / 0.6)`

`gapScore = 0.1667`

Therefore, the similarity for this interval is approximately **16.67%**.

## Tolerance Slider

The tolerance setting controls how much timing variation is accepted.

| Tolerance | Similarity for 200 ms vs 300 ms |
|---:|---:|
| 20% | 0% |
| 50% | 0% |
| 60% | 16.67% |
| 100% | 50% |
| 150% | 66.67% |

A lower tolerance makes authentication stricter. A higher tolerance accepts greater timing differences.

## Normalized Rhythm Mode

Normalized mode adjusts the overall timing scale of an attempt before comparing the intervals.

This helps compare relative typing rhythm when a user types faster or slower than during enrollment.

Strict mode compares the original timing intervals without this adjustment.

## Input Handling

- `performance.now()` is used instead of `Date.now()` for more precise timing.
- Repeated keydown events are ignored.
- Modifier keys such as Shift are not recorded as characters.
- Backspace removes the corresponding character and timestamp.
- Corrected attempts are rejected and must be entered again.
- Copy, paste, cut, and unwanted text insertion are blocked.

## Technologies Used

- HTML5
- CSS3
- Vanilla JavaScript
- Browser Local Storage
- Performance API

No frontend frameworks or external UI libraries are used.

## Project Structure

```text
CadenceLock/
├── index.html
├── style.css
├── script.js
├── README.md
└── docs/
    ├── enrollment.png
    ├── unlocked.png
    ├── denied.png
    └── mobile.png
```

## Running Locally

1. Clone the repository:

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

2. Open the project folder.

3. Open `index.html` in your browser, or use the VS Code Live Server extension.

No build tools or dependency installation are required for the application.

## Mission Questions

### 1. How does the keydown handler keep timestamps synchronized after typing five letters, pressing Backspace twice, and then holding Shift for a capital letter?

The handler maintains separate character and timestamp arrays.

- Each accepted printable character adds one character and one timestamp.
- Backspace removes the most recent character and its corresponding timestamp.
- Shift is ignored because it is a modifier key, not a printable character.
- The capital letter is recorded when its own keydown event occurs.
- Repeated keydown events are ignored using `event.repeat`.
- A corrected attempt is rejected so the user must retry without editing the passphrase.

This keeps the character and timestamp arrays synchronized.

### 2. If the saved gap is 200 ms and the actual gap is 300 ms, what is the similarity score and how does the tolerance slider affect it?

The relative error is:

`|300 - 200| / 200 = 0.5`

The gap score is:

`max(0, 1 - 0.5 / tolerance)`

Examples:

- At 20% tolerance: 0%
- At 50% tolerance: 0%
- At 60% tolerance: 16.67%
- At 100% tolerance: 50%
- At 150% tolerance: 66.67%

Increasing tolerance makes the comparison more forgiving. Decreasing tolerance makes it stricter.

## Author

**Janarthanan JS**

ECE Student | Embedded Systems & Software Developer

[GitHub](https://github.com/Janarthanan-Js) · [LinkedIn](https://linkedin.com/in/janarthanan-js-4aa9b237b/)

---

**Built for Script Wars 2026 — Mission 1: CADENCE_LOCK.JS**