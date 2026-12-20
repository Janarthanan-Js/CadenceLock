
"use strict";

/* =========================================
   CADENCELOCK - SCRIPT WARS MISSION 01
   Vanilla JavaScript only
========================================= */

const CONFIG = {
  samplesRequired: 3,
  minLength: 6,
  maxLength: 64,
  passMark: 70,
  minGap: 1,
  minReferenceGap: 80,
  maxGap: 3000,
  maxHistory: 5,
  storageProfile: "cadencelock_profile_v1",
  storageSettings: "cadencelock_settings_v1",
  storageHistory: "cadencelock_history_v1"
};

const DEFAULT_SETTINGS = {
  tolerance: 60,
  normalized: false
};

/* =========================================
   DOM ELEMENTS
========================================= */

const $ = (selector) => document.querySelector(selector);

const elements = {
  form: $("#auth-form"),
  input: $("#passphrase"),
  submit: $("#submit-btn"),
  clear: $("#clear-btn"),
  reset: $("#reset-profile-btn"),

  enrollTab: $("#tab-enroll"),
  unlockTab: $("#tab-unlock"),

  modeLabel: $("#mode-label"),
  title: $("#panel-title"),
  help: $("#panel-help"),
  stepLabel: $("#step-label"),
  dots: $("#step-dots"),

  result: $("#result"),

  tolerance: $("#tolerance"),
  toleranceValue: $("#tolerance-value"),
  normalized: $("#normalized"),

  cadence: $("#cadence"),
  cadenceEmpty: $("#cadence-empty"),

  history: $("#history"),
  historyEmpty: $("#history-empty")
};

/* =========================================
   STATE
========================================= */

const state = {
  mode: "enroll",
  text: "",
  timestamps: [],
  corrected: false,
  enrollmentPassphrase: null,
  samples: [],
  profile: null,
  settings: { ...DEFAULT_SETTINGS },
  history: [],
  lastIntervals: []
};

/* =========================================
   STORAGE HELPERS
========================================= */

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);

    if (raw === null) {
      return fallback;
    }

    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeStorage(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function loadSettings() {
  const saved = readStorage(CONFIG.storageSettings, null);

  if (
    !saved ||
    typeof saved !== "object" ||
    Array.isArray(saved)
  ) {
    return { ...DEFAULT_SETTINGS };
  }

  const tolerance = Number(saved.tolerance);

  return {
    tolerance: Number.isFinite(tolerance)
      ? Math.min(150, Math.max(20, Math.round(tolerance / 5) * 5))
      : DEFAULT_SETTINGS.tolerance,

    normalized: saved.normalized === true
  };
}

function loadProfile() {
  const saved = readStorage(CONFIG.storageProfile, null);

  if (
    !saved ||
    typeof saved !== "object" ||
    Array.isArray(saved) ||
    typeof saved.passphrase !== "string" ||
    saved.passphrase.length < CONFIG.minLength ||
    saved.passphrase.length > CONFIG.maxLength ||
    !Array.isArray(saved.intervals)
  ) {
    return null;
  }

  const expectedCount = saved.passphrase.length - 1;

  if (
    saved.intervals.length !== expectedCount ||
    !saved.intervals.every(
      (gap) =>
        Number.isFinite(gap) &&
        gap >= CONFIG.minGap &&
        gap <= CONFIG.maxGap
    )
  ) {
    return null;
  }

  return {
    passphrase: saved.passphrase,
    intervals: saved.intervals
  };
}

function loadHistory() {
  const saved = readStorage(CONFIG.storageHistory, []);

  if (!Array.isArray(saved)) {
    return [];
  }

  return saved
    .filter(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof item.ok === "boolean" &&
        Number.isFinite(item.score) &&
        typeof item.date === "string" &&
        Number.isFinite(Date.parse(item.date))
    )
    .slice(0, CONFIG.maxHistory)
    .map((item) => ({
      ok: item.ok,
      score: Math.max(0, Math.min(100, item.score)),
      date: item.date
    }));
}

/* =========================================
   TIMING UTILITIES
========================================= */

function getIntervals(timestamps) {
  const intervals = [];

  for (let i = 1; i < timestamps.length; i++) {
    intervals.push(timestamps[i] - timestamps[i - 1]);
  }

  return intervals;
}

function averageIntervals(samples) {
  if (!samples.length) {
    return [];
  }

  const gapCount = samples[0].length;

  return Array.from({ length: gapCount }, (_, index) => {
    const total = samples.reduce(
      (sum, sample) => sum + sample[index],
      0
    );

    return total / samples.length;
  });
}

function validateIntervals(intervals, expectedCount) {
  if (
    !Array.isArray(intervals) ||
    intervals.length !== expectedCount
  ) {
    return false;
  }

  return intervals.every(
    (gap) =>
      Number.isFinite(gap) &&
      gap >= CONFIG.minGap &&
      gap <= CONFIG.maxGap
  );
}

/* =========================================
   RHYTHM SCORING
========================================= */

function gapScore(expected, actual, tolerance) {
  if (
    !Number.isFinite(expected) ||
    !Number.isFinite(actual) ||
    expected <= 0 ||
    actual <= 0 ||
    !Number.isFinite(tolerance) ||
    tolerance <= 0
  ) {
    return 0;
  }

  const relativeError =
    Math.abs(actual - expected) /
    Math.max(expected, CONFIG.minReferenceGap);

  return Math.max(0, 1 - relativeError / (tolerance / 100));
}

function normalizeIntervals(expected, actual) {
  const expectedTotal = expected.reduce((a, b) => a + b, 0);
  const actualTotal = actual.reduce((a, b) => a + b, 0);

  if (
    !Number.isFinite(expectedTotal) ||
    !Number.isFinite(actualTotal) ||
    expectedTotal <= 0 ||
    actualTotal <= 0
  ) {
    return actual;
  }

  const scale = expectedTotal / actualTotal;

  return actual.map((gap) => gap * scale);
}

function getTempoRatio(expected, actual) {
  const expectedTotal = expected.reduce((a, b) => a + b, 0);
  const actualTotal = actual.reduce((a, b) => a + b, 0);

  if (expectedTotal <= 0 || actualTotal <= 0) {
    return Infinity;
  }

  return actualTotal / expectedTotal;
}

function scoreAttempt(expected, actual, tolerance, normalized) {
  if (!Array.isArray(expected) || !Array.isArray(actual)) {
    return {
      score: 0,
      gaps: [],
      missing: 0,
      extra: 0
    };
  }

  const total = Math.max(expected.length, actual.length);
  const overlap = Math.min(expected.length, actual.length);

  if (total === 0) {
    return {
      score: 0,
      gaps: [],
      missing: 0,
      extra: 0
    };
  }

  let comparedActual = actual.slice();

  if (
    normalized &&
    expected.length === actual.length &&
    overlap > 0
  ) {
    comparedActual = normalizeIntervals(expected, actual);
  }

  let points = 0;
  const gaps = [];

  for (let i = 0; i < overlap; i++) {
    const value = gapScore(
      expected[i],
      comparedActual[i],
      tolerance
    );

    points += value;

    gaps.push({
      expected: expected[i],
      actual: actual[i],
      compared: comparedActual[i],
      score: value
    });
  }

  const missing = Math.max(0, expected.length - actual.length);
  const extra = Math.max(0, actual.length - expected.length);

  const percentage = (points / total) * 100;

  return {
    score: Math.max(0, Math.min(100, percentage)),
    gaps,
    missing,
    extra
  };
}

/* =========================================
   INPUT MANAGEMENT
========================================= */

function syncInput() {
  elements.input.value = state.text;

  try {
    elements.input.setSelectionRange(
      state.text.length,
      state.text.length
    );
  } catch {
    // Some input implementations may not support selection ranges.
  }
}

function resetInput() {
  state.text = "";
  state.timestamps = [];
  state.corrected = false;
  state.lastIntervals = [];

  syncInput();
  clearCadence();
}

function addCharacter(character, timestamp) {
  if (state.text.length >= CONFIG.maxLength) {
    showResult("Maximum passphrase length reached.", "error");
    return;
  }

  state.text += character;
  state.timestamps.push(timestamp);

  syncInput();
  updateCadence();
}

function handleBackspace() {
  if (!state.text.length) {
    return;
  }

  state.text = state.text.slice(0, -1);
  state.timestamps.pop();

  state.corrected = true;

  syncInput();
  clearCadence();

  showResult(
    "Backspace detected. This attempt has been marked as corrected. Clear and start again.",
    "error"
  );
}

function handleKeyDown(event) {
  const now = performance.now();

  if (
    event.isComposing ||
    event.key === "Dead" ||
    event.key === "Unidentified"
  ) {
    event.preventDefault();
    return;
  }

  if (event.key === "Tab") {
    return;
  }

  if (event.repeat) {
    event.preventDefault();
    return;
  }

  if (event.key === "Enter") {
    event.preventDefault();
    elements.form.requestSubmit();
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    resetInput();
    showResult("Input cleared.", "info");
    return;
  }

  if (event.key === "Backspace") {
    event.preventDefault();

    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      elements.input.selectionStart !== elements.input.selectionEnd
    ) {
      state.corrected = true;
      resetInput();
      state.corrected = true;

      showResult(
        "Bulk editing detected. Please start a fresh attempt.",
        "error"
      );
      return;
    }

    handleBackspace();
    return;
  }

  if (event.key === "Delete") {
    event.preventDefault();
    state.corrected = true;

    showResult(
      "Delete is disabled. Clear and restart your attempt.",
      "error"
    );
    return;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    if (
      ["a", "A", "c", "C", "v", "V", "x", "X"].includes(event.key)
    ) {
      event.preventDefault();

      if (event.key.toLowerCase() === "a") {
        elements.input.setSelectionRange(0, state.text.length);
      }
    }

    return;
  }

  if (event.key.length === 1) {
    event.preventDefault();
    addCharacter(event.key, now);
  }
}

/* =========================================
   CADENCE VISUALIZATION
========================================= */

function createGapElement(gap, index, expectedMaximum) {
  const container = document.createElement("div");
  container.className = "gap";

  const expectedBar = document.createElement("div");
  expectedBar.className = "bar expected";

  const actualBar = document.createElement("div");
  actualBar.className = "bar actual";

  const bars = document.createElement("div");
  bars.className = "bars";

  const expected = gap.expected;
  const actual = gap.actual;

  const scale = Math.max(expectedMaximum, 1);

  expectedBar.style.setProperty(
    "--h",
    `${Math.min(100, (expected / scale) * 100)}%`
  );

  actualBar.style.setProperty(
    "--h",
    `${Math.min(100, (actual / scale) * 100)}%`
  );

  bars.append(expectedBar, actualBar);

  const label = document.createElement("span");
  label.className = "gap-label";
  label.textContent = `#${index + 1}`;

  const flag = document.createElement("span");
  flag.className = "gap-flag";

  let status = "miss";
  let statusText = "OFF";

  if (gap.score >= 0.8) {
    status = "match";
    statusText = "MATCH";
  } else if (gap.score > 0) {
    status = "close";
    statusText = "CLOSE";
  }

  container.dataset.state = status;
  flag.textContent = statusText;

  container.append(bars, label, flag);

  container.setAttribute(
    "aria-label",
    `Gap ${index + 1}: expected ${Math.round(expected)} milliseconds, actual ${Math.round(actual)} milliseconds, ${statusText}`
  );

  return container;
}

function updateCadence() {
  if (!state.profile || state.timestamps.length < 2) {
    clearCadence();
    return;
  }

  const actual = getIntervals(state.timestamps);
  const expected = state.profile.intervals;

  const result = scoreAttempt(
    expected,
    actual,
    state.settings.tolerance,
    state.settings.normalized
  );

  renderCadence(result, expected);
}

function renderCadence(result, expected) {
  elements.cadence.replaceChildren();

  if (!result.gaps.length) {
    clearCadence();
    return;
  }

  const maximum = Math.max(
    ...expected,
    ...result.gaps.map((gap) => gap.actual),
    100
  );

  result.gaps.forEach((gap, index) => {
    elements.cadence.appendChild(
      createGapElement(gap, index, maximum)
    );
  });

  for (let i = 0; i < result.missing; i++) {
    const missing = document.createElement("div");
    missing.className = "gap";
    missing.dataset.state = "miss";
    missing.textContent = "MISSING";
    elements.cadence.appendChild(missing);
  }

  for (let i = 0; i < result.extra; i++) {
    const extra = document.createElement("div");
    extra.className = "gap";
    extra.dataset.state = "extra";
    extra.textContent = "EXTRA";
    elements.cadence.appendChild(extra);
  }

  elements.cadenceEmpty.hidden = true;

  elements.cadence.setAttribute(
    "aria-label",
    `Overall similarity ${result.score.toFixed(1)} percent. ${result.missing} missing gaps and ${result.extra} extra gaps.`
  );
}

function clearCadence() {
  elements.cadence.replaceChildren();
  elements.cadenceEmpty.hidden = false;
}

/* =========================================
   RESULT MESSAGES
========================================= */

function showResult(message, type = "info") {
  elements.result.textContent = message;
  elements.result.dataset.state = type;
}

function formatScore(score) {
  return `${score.toFixed(1)}%`;
}

/* =========================================
   ENROLLMENT
========================================= */

function submitEnrollment() {
  const text = state.text;

  if (state.corrected) {
    showResult(
      "Corrected attempts cannot be enrolled. Clear the input and try again.",
      "error"
    );
    return;
  }

  if (
    text.length < CONFIG.minLength ||
    text.length > CONFIG.maxLength
  ) {
    showResult(
      `Passphrase must contain ${CONFIG.minLength} to ${CONFIG.maxLength} characters.`,
      "error"
    );
    return;
  }

  if (
    state.enrollmentPassphrase !== null &&
    text !== state.enrollmentPassphrase
  ) {
    showResult(
      "Your passphrase does not match the previous sample.",
      "error"
    );
    return;
  }

  const intervals = getIntervals(state.timestamps);

  if (!validateIntervals(intervals, text.length - 1)) {
    showResult(
      "Invalid timing data. Please type the passphrase again without long pauses.",
      "error"
    );
    return;
  }

  if (state.samples.length === 0) {
    state.enrollmentPassphrase = text;
  }

  state.samples.push(intervals);

  updateProgress();

  if (state.samples.length < CONFIG.samplesRequired) {
    const nextSample = state.samples.length + 1;

    showResult(
      `Sample ${state.samples.length} saved. Type the same passphrase again for sample ${nextSample}.`,
      "ok"
    );

    resetInput();
    return;
  }

  const profile = {
    passphrase: state.enrollmentPassphrase,
    intervals: averageIntervals(state.samples),
    createdAt: new Date().toISOString()
  };

  state.profile = profile;

  const saved = writeStorage(CONFIG.storageProfile, profile);

  state.samples = [];
  state.enrollmentPassphrase = null;

  showResult(
    saved
      ? "Enrollment complete! Your rhythm profile has been saved."
      : "Enrollment complete for this session, but browser storage is unavailable. Your profile may not survive a reload.",
    "ok"
  );

  resetInput();
  updateProgress();
  switchMode("unlock");
}

function updateProgress() {
  const completed = state.samples.length;

  elements.stepLabel.textContent =
    state.mode === "enroll"
      ? `Sample ${Math.min(completed + 1, 3)} of 3`
      : "Profile ready";

  [...elements.dots.children].forEach((dot, index) => {
    const done = index < completed;

    dot.classList.toggle("done", done);

    dot.setAttribute(
      "aria-label",
      `Sample ${index + 1} ${done ? "completed" : "pending"}`
    );
  });

  elements.submit.textContent =
    state.mode === "enroll"
      ? `Save sample ${Math.min(completed + 1, 3)}`
      : "Verify identity";
}

/* =========================================
   UNLOCK / AUTHENTICATION
========================================= */

function recordAttempt(ok, score) {
  state.history.unshift({
    ok,
    score,
    date: new Date().toISOString()
  });

  state.history = state.history.slice(0, CONFIG.maxHistory);

  writeStorage(CONFIG.storageHistory, state.history);
  renderHistory();
}

function submitUnlock() {
  if (!state.profile) {
    showResult(
      "No enrolled profile found. Please enroll first.",
      "error"
    );

    switchMode("enroll");
    return;
  }

  if (state.corrected) {
    showResult(
      "Corrected attempts are not accepted. Clear and type again.",
      "error"
    );
    return;
  }

  if (state.text !== state.profile.passphrase) {
    recordAttempt(false, 0);

    showResult(
      "Access denied. The passphrase does not match.",
      "denied"
    );

    resetInput();
    return;
  }

  const actual = getIntervals(state.timestamps);
  const expected = state.profile.intervals;

  if (!validateIntervals(actual, expected.length)) {
    showResult(
      "Invalid timing profile. Check your typing and try again.",
      "error"
    );
    return;
  }

  const result = scoreAttempt(
    expected,
    actual,
    state.settings.tolerance,
    state.settings.normalized
  );

  const tempoRatio = getTempoRatio(expected, actual);

  const tempoValid =
    !state.settings.normalized ||
    (tempoRatio >= 0.25 && tempoRatio <= 4);

  const authenticated =
    result.score >= CONFIG.passMark && tempoValid;

  recordAttempt(authenticated, result.score);

  if (authenticated) {
    showResult(
      `Access granted! Similarity: ${formatScore(result.score)}. Your typing rhythm matches.`,
      "ok"
    );
  } else {
    const reason = !tempoValid
      ? "Typing tempo is outside the allowed normalized range."
      : `Similarity ${formatScore(result.score)} is below the ${CONFIG.passMark}% required score.`;

    showResult(`Access denied. ${reason}`, "denied");
  }

  resetInput();
}

/* =========================================
   MODE SWITCHING
========================================= */

function switchMode(mode) {
  state.mode = mode;
  resetInput();

  const enrolled = Boolean(state.profile);

  elements.enrollTab.setAttribute(
    "aria-pressed",
    String(mode === "enroll")
  );

  elements.unlockTab.setAttribute(
    "aria-pressed",
    String(mode === "unlock")
  );

  if (mode === "enroll") {
    elements.modeLabel.textContent = "CREATE YOUR PROFILE";
    elements.title.textContent = "Train your typing rhythm";

    elements.help.textContent =
      "Type the same passphrase three times. We will learn the timing between your keystrokes.";

    elements.input.placeholder = "Type your passphrase...";
    elements.input.disabled = false;
    elements.submit.disabled = false;

    updateProgress();

    if (enrolled) {
      showResult(
        "A profile already exists. Enrolling again will replace it after three successful samples.",
        "info"
      );
    }
  } else {
    elements.modeLabel.textContent = "VERIFY YOUR IDENTITY";
    elements.title.textContent = "Unlock with your rhythm";

    elements.help.textContent =
      "Enter your enrolled passphrase using your usual typing rhythm.";

    elements.input.placeholder = "Enter your enrolled passphrase...";
    elements.input.disabled = !enrolled;
    elements.submit.disabled = !enrolled;

    elements.stepLabel.textContent = enrolled
      ? "Profile ready"
      : "No profile";

    if (!enrolled) {
      showResult(
        "Enroll first to create a rhythm profile.",
        "error"
      );
    } else {
      showResult(
        "Your profile is ready. Type to verify your identity.",
        "info"
      );
    }
  }

  updateProgress();
}

function renderHistory() {
  elements.history.replaceChildren();

  elements.historyEmpty.hidden = state.history.length > 0;

  state.history.forEach((item) => {
    const li = document.createElement("li");

    const badge = document.createElement("span");
    badge.className = `badge ${item.ok ? "ok" : "denied"}`;
    badge.textContent = item.ok ? "GRANTED" : "DENIED";

    const score = document.createElement("span");
    score.className = "score";
    score.textContent = formatScore(item.score);

    const when = document.createElement("span");
    when.className = "when";
    when.textContent = new Date(item.date).toLocaleString();

    li.append(badge, score, when);
    elements.history.appendChild(li);
  });
}

/* =========================================
   SETTINGS
========================================= */

function saveSettings() {
  state.settings.tolerance = Number(elements.tolerance.value);
  state.settings.normalized = elements.normalized.checked;

  elements.toleranceValue.textContent =
    `${state.settings.tolerance}%`;

  writeStorage(CONFIG.storageSettings, state.settings);

  updateCadence();
}

/* =========================================
   EVENT LISTENERS
========================================= */

// Existing desktop keyboard support.
elements.input.addEventListener("keydown", handleKeyDown);

// Block paste, copy, cut, and drag/drop.
["paste", "copy", "cut", "drop"].forEach((eventName) => {
  elements.input.addEventListener(eventName, (event) => {
    event.preventDefault();

    showResult(
      "Clipboard and drag/drop actions are disabled.",
      "error"
    );
  });
});

/*
  MOBILE KEYBOARD SUPPORT

  Mobile virtual keyboards may use beforeinput
  instead of normal keydown events.

  Accept one printable character and record its
  timestamp using performance.now().
*/

elements.input.addEventListener("beforeinput", (event) => {

  // Accept normal mobile keyboard character input.
  if (event.inputType === "insertText") {
    event.preventDefault();

    if (
      event.isComposing ||
      typeof event.data !== "string" ||
      event.data.length !== 1
    ) {
      return;
    }

    addCharacter(event.data, performance.now());
    return;
  }

  // Handle mobile keyboard Backspace.
  if (event.inputType === "deleteContentBackward") {
    event.preventDefault();
    handleBackspace();
    return;
  }

  // Continue blocking unwanted modifications.
  if (
    event.inputType === "insertFromPaste" ||
    event.inputType === "insertFromDrop" ||
    event.inputType === "deleteByCut" ||
    event.inputType === "deleteContentForward" ||
    event.inputType === "insertReplacementText"
  ) {
    event.preventDefault();
  }
});

// Restore the controlled input if an unexpected edit occurs.
elements.input.addEventListener("input", () => {
  const currentValue = elements.input.value;

  // No unexpected modification.
  // This also prevents duplicate character recording.
  if (currentValue === state.text) {
    return;
  }

  // Mobile keyboard inserted exactly one character.
  if (
    currentValue.length === state.text.length + 1 &&
    currentValue.startsWith(state.text)
  ) {
    const character = currentValue.slice(-1);

    addCharacter(character, performance.now());
    return;
  }

  // Mobile keyboard Backspace.
  if (
    currentValue.length === state.text.length - 1 &&
    state.text.startsWith(currentValue)
  ) {
    handleBackspace();
    return;
  }

  // Reject paste, replacement, selection editing, etc.
  state.corrected = true;
  syncInput();

  showResult(
    "Unsupported input modification detected. Clear and start again.",
    "error"
  );
});

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();

  if (state.mode === "enroll") {
    submitEnrollment();
  } else {
    submitUnlock();
  }
});

elements.clear.addEventListener("click", () => {
  resetInput();

  showResult(
    "Input cleared. You can start a fresh attempt.",
    "info"
  );
});

elements.enrollTab.addEventListener("click", () => {
  switchMode("enroll");
});

elements.unlockTab.addEventListener("click", () => {
  switchMode("unlock");
});

elements.tolerance.addEventListener("input", saveSettings);
elements.normalized.addEventListener("change", saveSettings);

elements.reset.addEventListener("click", () => {
  const confirmed = window.confirm(
    "Delete your enrolled profile and attempt history?"
  );

  if (!confirmed) {
    return;
  }

  state.profile = null;
  state.samples = [];
  state.enrollmentPassphrase = null;
  state.history = [];

  removeStorage(CONFIG.storageProfile);
  removeStorage(CONFIG.storageHistory);

  resetInput();
  renderHistory();
  updateProgress();
  switchMode("enroll");

  showResult(
    "Profile and attempt history deleted. Your settings were preserved.",
    "ok"
  );
});

/* =========================================
   INITIALIZATION
========================================= */

function initialize() {
  state.settings = loadSettings();
  state.profile = loadProfile();
  state.history = loadHistory();

  elements.tolerance.value = state.settings.tolerance;
  elements.normalized.checked = state.settings.normalized;

  elements.toleranceValue.textContent =
    `${state.settings.tolerance}%`;

  renderHistory();

  switchMode(state.profile ? "unlock" : "enroll");

  if (state.profile) {
    showResult(
      "Welcome back. Your enrolled profile is ready for verification.",
      "info"
    );
  }
}

initialize();
