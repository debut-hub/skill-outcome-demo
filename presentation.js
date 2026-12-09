"use strict";

// All controls read the packaged records. They never require a server or rerun a policy.
const recordings = document.querySelectorAll("video");
const manualPauses = new Set();
const player = document.getElementById("player");
const pairedPlayer = document.getElementById("paired-player");
const frameworkImage = document.getElementById("framework-image");
const frameworkDialog = document.getElementById("framework-dialog");
const steps = window.demoRecords.steps;
let filmName = "door-model";
let cueTimes = [];
let compareOpen = false;

// The two door films are measured rerun trajectories. The two shelf films retain the archived camera frames.
const filmCases = {
  "door-model": {
    title: "门操作任务 · 我们的网络（部署价值模型）", speed: "2× 仿真回放", scene: "MuJoCo · UR5e 与 Shadow Hand",
    outcome: "严格通过", passed: true,
    pair: "door-reference", source: "14100300 / goal_0", timeScale: 2,
    cues: steps.map(step => [step.skill, step.start, step.timeout ? "超时" : ""])
  },
  "door-reference": {
    title: "门操作任务 · 原有网络（旧统一网络）", speed: "1× 仿真回放", scene: "MuJoCo · UR5e 与 Shadow Hand",
    outcome: "执行中断", passed: false,
    pair: "door-model", source: "14100300 / goal_0", timeScale: 1,
    cues: [["松手撤离", 0], ["接近把手", 5.08, "中断"]]
  },
  "shelf-deployment": {
    title: "BOSS 柜架任务 · 我们的网络（反馈训练后）", speed: "2× 仿真回放", scene: "BOSS 派生场景 · Panda 机械臂",
    outcome: "三项目标通过", passed: true,
    pair: "shelf-rule", source: "shelf:26 / composed", timeScale: 2,
    cues: [["放碗到柜顶", 0], ["开炉", 7.05], ["平底锅上架", 11.95]]
  },
  "shelf-rule": {
    title: "BOSS 柜架任务 · 原有网络（第一阶段模型）", speed: "2× 仿真回放", scene: "BOSS 派生场景 · Panda 机械臂",
    outcome: "锅未上架", passed: false,
    pair: "shelf-deployment", source: "shelf:26 / composed", timeScale: 2,
    cues: [["放碗到柜顶", 0], ["再次放碗", 7.05], ["开炉", 7.10], ["再次开炉", 12.05]]
  }
};

// Each pair uses the same task batch and denominator for both network variants.
const resultSets = [
  { title: "门操作任务", total: 62, values: [["部署价值模型", 27, "method"], ["旧统一网络", 15, "baseline"]] },
  { title: "BOSS 桌面组合", total: 32, values: [["反馈训练后", 18, "method"], ["第一阶段网络", 11, "baseline"]] }
];

/** Update a single identified text element with the supplied value, returning nothing. */
function setText(id, value) {
  document.getElementById(id).textContent = value;
}

/** Mark the selected button in one data-attribute group, returning nothing. */
function markButtons(attribute, selected) {
  document.querySelectorAll("[data-" + attribute + "]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.getAttribute("data-" + attribute) === String(selected)));
  });
}

/** Return whether a recording has enough visible height for its motion to be legible. */
function isOnScreen(video) {
  const rect = video.getBoundingClientRect();
  const visibleHeight = Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top);
  return rect.height > 0 && visibleHeight >= Math.min(rect.height, innerHeight) * 0.2;
}

/** Apply visibility and manual playback choices to one recording, returning nothing. */
function syncPlayback(video) {
  if (document.hidden || frameworkDialog.open || document.fullscreenElement === frameworkImage || !isOnScreen(video) || manualPauses.has(video)) {
    video.pause();
    return;
  }

  // Finished trials hold their final frame for inspection until the presenter restarts them.
  if (!video.paused || video.ended || !video.getAttribute("src")) return;
  video.play().catch(error => {
    if (error.name === "AbortError") return;
    if (video.id === "highlight-player") {
      setText("highlight-caption", video.getAttribute("aria-label") + " · 点击画面播放");
    } else if (video.id === "lock-player") {
      video.title = "点击画面播放指尖操作录像";
    } else {
      showPlaybackMessage("请点击录像画面播放。");
    }
  });
}

/** Resume the given recording after an explicit selection or seek, returning nothing. */
function resumeRecording(video) {
  manualPauses.delete(video);
  if (video.ended) video.currentTime = 0;
  syncPlayback(video);
}

/** Toggle a recording from a pointer or keyboard gesture and remember a manual pause. */
function toggleRecording(video) {
  if (video.paused) {
    resumeRecording(video);
  } else {
    manualPauses.add(video);
    video.pause();
  }
}

/** Highlight the playback chapter that owns the current time in the selected recording. */
function syncCue() {
  let active = 0;
  cueTimes.forEach((cue, index) => {
    if (player.currentTime + 0.001 >= cue[1]) active = index;
  });
  markButtons("cue", active);
}

/** Fill the selected route's console with measured calls. Each timestamp seeks the recording. */
function renderTrace(entry) {
  const container = document.getElementById("film-chapters");
  container.replaceChildren();
  cueTimes = [];
  setText("trace-axis", entry.timeScale ? "仿真秒" : "技能 ID");

  // Measured call boundaries link the recorded simulation clock to the encoded video.
  entry.cues.forEach(([label, value, outcome], index) => {
    const row = document.createElement(entry.timeScale ? "button" : "div");
    row.className = "trace-row";
    const time = document.createElement("span");
    time.className = "trace-time";
    time.textContent = entry.timeScale ? value.toFixed(2).padStart(5, "0") : String(value);
    const skill = document.createElement("span");
    skill.textContent = label;
    row.append(time, skill);
    if (outcome) {
      const flag = document.createElement("span");
      flag.className = outcome === "超时" ? "trace-flag timeout" : "trace-flag fail";
      flag.textContent = outcome;
      row.append(flag);
    }
    if (entry.timeScale) {
      const mediaTime = value / entry.timeScale;
      cueTimes.push([label, mediaTime]);
      row.dataset.cue = index;
      row.title = "从此调用开始播放";
      row.addEventListener("click", () => {
        player.currentTime = mediaTime;
        resumeRecording(player);
      });
    }
    container.append(row);
  });
  syncCue();
}

/** Update both replay panels and their simulation-time rates for the selected film. */
function renderComparison() {
  const primary = filmCases[filmName];
  const other = filmCases[primary.pair];
  document.getElementById("replay-grid").classList.toggle("comparing", compareOpen);
  document.getElementById("paired-viewer").hidden = !compareOpen;
  document.querySelector(".trace-console").hidden = compareOpen;
  document.getElementById("paired-actions").hidden = !compareOpen;
  const toggle = document.getElementById("compare-toggle");
  toggle.setAttribute("aria-pressed", String(compareOpen));
  toggle.textContent = compareOpen ? "返回单片" : "并排对照";

  // Use the same simulation clock for both sides during paired playback.
  player.defaultPlaybackRate = compareOpen && primary.timeScale ? 1 / primary.timeScale : 1;
  player.playbackRate = player.defaultPlaybackRate;
  const speed = compareOpen && primary.timeScale ? "1× 仿真时间" : primary.speed;
  setText("film-speed", speed);
  setText("film-scene", compareOpen ? primary.title + " · " + primary.outcome : primary.scene);
  syncPlayback(player);
  if (!compareOpen) {
    pairedPlayer.pause();
    return;
  }

  const file = primary.pair + ".mp4";
  const path = "media/" + file;
  if (pairedPlayer.getAttribute("src") !== path) {
    manualPauses.delete(pairedPlayer);
    pairedPlayer.poster = "media/" + primary.pair + ".jpg";
    pairedPlayer.src = path;
    pairedPlayer.load();
  }
  pairedPlayer.defaultPlaybackRate = other.timeScale ? 1 / other.timeScale : 1;
  pairedPlayer.playbackRate = pairedPlayer.defaultPlaybackRate;
  syncPlayback(pairedPlayer);
  setText("paired-file", file);
  setText("paired-title", other.title + " · " + other.outcome);
  setText("paired-speed", other.timeScale ? "1× 仿真时间" : other.speed);
  setText("paired-info", primary.timeScale
    ? "两段均按仿真原速播放，先结束的一侧停在末帧。"
    : "两段使用归档采样帧，从片头同时播放。");
}

/** Show the named recording with its measured route, verdict and matching reference film. */
function chooseFilm(name) {
  const entry = filmCases[name];
  if (name !== filmName) {
    manualPauses.delete(player);
    player.pause();
    player.poster = "media/" + name + ".jpg";
    player.src = "media/" + name + ".mp4";
    player.load();
  }
  filmName = name;
  markButtons("film", name);
  document.getElementById("playback-message").hidden = true;
  setText("film-file", name + ".mp4");
  setText("trace-id", entry.source);
  setText("case-outcome", entry.outcome);
  document.getElementById("case-outcome").classList.toggle("fail", !entry.passed);
  renderTrace(entry);
  renderComparison();
}

/** Return a chart track for a measured count, denominator and its comparison role. */
function resultTrack(count, total, role) {
  const track = document.createElement("div");
  track.className = "bar-track";
  track.setAttribute("aria-hidden", "true");
  const line = document.createElement("b");
  line.className = "series-line " + role;
  line.classList.toggle("empty", count === 0);
  line.style.width = (100 * count / total) + "%";
  track.append(line);
  return track;
}

/** Populate the overview with the measured success counts and denominators for both tasks. */
function renderOverviewResults() {
  const container = document.getElementById("overview-results");
  for (const result of resultSets) {
    const card = document.createElement("article");
    card.className = "metric-card";
    const title = document.createElement("h3");
    title.textContent = result.title;
    card.append(title);

    // Pair each final model with its actual predecessor and use the task denominator for the bar lengths.
    for (const [name, score, role] of result.values) {
      const percent = (100 * score / result.total).toFixed(1);
      const row = document.createElement("div");
      row.className = "metric-row " + role;
      row.innerHTML = "<strong>" + score + " / " + result.total + "</strong><small>" + name +
        "</small><span class='percent'>" + percent + "%</span>";
      row.append(resultTrack(score, result.total, role));
      card.append(row);
    }
    container.append(card);
  }
}

/** Display a local playback instruction using a visible status message; return nothing. */
function showPlaybackMessage(message) {
  setText("playback-message", message);
  document.getElementById("playback-message").hidden = false;
}

// Watch each inline player independently, including the optional second comparison recording.
const playbackObserver = new IntersectionObserver(entries => {
  for (const entry of entries) syncPlayback(entry.target);
}, { threshold: [0, 0.2, 1] });
for (const video of recordings) {
  playbackObserver.observe(video);
  video.addEventListener("click", () => toggleRecording(video));
  video.addEventListener("keydown", event => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) toggleRecording(video);
  });

  // Expose the real playback state to keyboard and screen-reader users.
  for (const name of ["play", "pause", "ended", "emptied"]) {
    video.addEventListener(name, () => video.setAttribute("aria-pressed", String(!video.paused)));
  }
}
document.addEventListener("visibilitychange", () => recordings.forEach(syncPlayback));

// Selecting a film also refreshes its trace and optional paired replay.
document.querySelectorAll("[data-film]").forEach(button => button.addEventListener("click", () => chooseFilm(button.dataset.film)));
player.addEventListener("error", () => showPlaybackMessage("浏览器未能读取本地录像。请完整解压资料包后打开网页。"));
pairedPlayer.addEventListener("error", () => showPlaybackMessage("浏览器未能读取对照录像。请完整解压资料包后打开网页。"));
document.getElementById("compare-toggle").addEventListener("click", () => {
  compareOpen = !compareOpen;
  if (compareOpen) {
    // Align paired trials at their common starting snapshot when comparison is first opened.
    player.currentTime = 0;
    pairedPlayer.currentTime = 0;
    manualPauses.delete(player);
    manualPauses.delete(pairedPlayer);
  }
  renderComparison();
});
document.getElementById("paired-play").addEventListener("click", () => {
  // Restart independently encoded movies at the same user gesture.
  player.currentTime = 0;
  pairedPlayer.currentTime = 0;
  resumeRecording(player);
  resumeRecording(pairedPlayer);
});
player.addEventListener("timeupdate", syncCue);
player.addEventListener("seeked", syncCue);
document.querySelector(".skip").addEventListener("click", event => {
  // Focus the visible article without replacing its navigation fragment.
  event.preventDefault();
  document.getElementById("main").focus();
});

/** Toggle the framework figure in place, using a viewport-sized dialog when fullscreen is unavailable. */
async function toggleFramework() {
  if (document.fullscreenElement === frameworkImage) {
    await document.exitFullscreen();
    return;
  }

  // A nested fullscreen request preserves an existing full-page presentation when the figure closes.
  if (document.fullscreenEnabled) {
    try {
      await frameworkImage.requestFullscreen();
      return;
    } catch (error) {
      if (error.name !== "TypeError" && error.name !== "NotAllowedError") throw error;
    }
  }
  frameworkDialog.showModal();
  recordings.forEach(syncPlayback);
}
frameworkImage.addEventListener("click", toggleFramework);
frameworkDialog.querySelector("button").addEventListener("click", () => frameworkDialog.close());
frameworkDialog.addEventListener("close", () => recordings.forEach(syncPlayback));

// Keep keyboard dismissal and the accessible button state aligned with native fullscreen changes.
frameworkImage.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.fullscreenElement === frameworkImage) {
    event.preventDefault();
    document.exitFullscreen();
  }
});
document.addEventListener("fullscreenchange", () => {
  const viewing = document.fullscreenElement === frameworkImage;
  frameworkImage.setAttribute("aria-pressed", String(viewing));
  frameworkImage.setAttribute("aria-label", viewing ? "退出方法框架全屏图" : "全屏查看方法框架图");
  recordings.forEach(syncPlayback);
});

const comparisonTrials = {
  boss: {
    title: "BOSS 桌面任务", goal: "把摩卡壶放上炉，再开炉",
    condition: "同一桌面起点，两套网络共用底层技能，最多调用四次。观察炉面上有没有壶。",
    ours: "部署反馈训练模型先放壶，再开炉。12.95 仿真秒时，两项目标均通过。",
    original: "第一阶段模型先开炉，随后三次放壶均超时。64.30 仿真秒时，壶仍在台面上。",
    speed: 4, root: "cookware:25"
  },
  door: {
    title: "门操作任务", goal: "重新握住把手，开到指定角度后撤手",
    condition: "两套网络都从已握门的同一快照开始。验收要求五个节点按序完成，撤手后门角保持在 0.58 ± 0.06 rad。",
    ours: "部署价值模型重新握住把手并完成撤手。41.88 仿真秒时通过 5/5 个节点，终态门角 0.622 rad。",
    original: "旧统一网络松手后重新接近把手时中断。6.28 仿真秒时只完成 1/5 个节点。",
    speed: 3, root: "14100300 · 目标 0"
  }
};
const comparisonPlayer = document.getElementById("highlight-player");
const lockPlayer = document.getElementById("lock-player");

/** Load a same-root comparison by task and display its grading criteria and source record. */
function selectTrial(name) {
  const trial = comparisonTrials[name];
  const basename = "media/" + name + "-comparison";
  if (comparisonPlayer.getAttribute("src") !== basename + ".mp4") {
    comparisonPlayer.poster = basename + ".jpg";
    comparisonPlayer.src = basename + ".mp4";
  }

  // The names in the exposition map each network to the checkpoint used in this particular domain.
  markButtons("trial", name);
  setText("trial-goal", trial.goal);
  setText("trial-condition", trial.condition);
  setText("trial-ours", trial.ours);
  setText("trial-original", trial.original);
  setText("highlight-caption", trial.root + "　·　" + trial.speed + " 倍仿真时间");
  comparisonPlayer.setAttribute("aria-label", trial.title + " · 我们的网络与原有网络");
  resumeRecording(comparisonPlayer);
}

// The final hold is encoded into both comparison movies, so seeking it shows both actual verdicts.
document.querySelectorAll("[data-trial]").forEach(button => {
  button.addEventListener("click", () => selectTrial(button.dataset.trial));
});
document.getElementById("trial-end").addEventListener("click", () => {
  manualPauses.add(comparisonPlayer);
  comparisonPlayer.pause();
  comparisonPlayer.currentTime = comparisonPlayer.duration - 0.3;
});
document.getElementById("trial-start").addEventListener("click", () => {
  comparisonPlayer.currentTime = 0;
  resumeRecording(comparisonPlayer);
});
const finalFrameButton = document.getElementById("trial-end");
finalFrameButton.disabled = true;
comparisonPlayer.addEventListener("loadstart", () => { finalFrameButton.disabled = true; });
comparisonPlayer.addEventListener("loadedmetadata", () => { finalFrameButton.disabled = false; });

// The 80 ms recording starts at simulation time 0.04 s. The cuts show the final digit
// being accepted (12.178 s), then the start of the grasp phase (18.960 s).
const segments = Array.from(document.querySelectorAll(".lock-timeline button"));
let animationFrame = 0;

/** Format a media time in seconds as a minute-and-second tooltip. */
function lockTimestamp(seconds) {
  const whole = Math.floor(seconds);
  const minutes = String(Math.floor(whole / 60)).padStart(2, "0");
  return minutes + ":" + String(whole % 60).padStart(2, "0");
}

/** Draw each segment's elapsed fraction from the media clock, including paused seeks. */
function paintLockTimeline() {
  for (const segment of segments) {
    const start = Number(segment.dataset.start);
    const length = Number(segment.dataset.length);
    if (!length) continue;
    const fraction = Math.max(0, Math.min(1, (lockPlayer.currentTime - start) / length));
    segment.style.setProperty("--remaining", (100 - fraction * 100) + "%");
    if (lockPlayer.currentTime >= start && fraction < 1) {
      segment.setAttribute("aria-current", "step");
    } else {
      segment.removeAttribute("aria-current");
    }
  }
}

/** Refresh the fill once per screen frame while this recording is actually playing. */
function animateLockTimeline() {
  cancelAnimationFrame(animationFrame);
  paintLockTimeline();
  if (!lockPlayer.paused && !lockPlayer.ended) {
    animationFrame = requestAnimationFrame(animateLockTimeline);
  }
}

/** Size the three controls using the measured clip duration and enable seeking once available. */
function sizeLockSegments() {
  for (const [index, segment] of segments.entries()) {
    const start = Number(segment.dataset.start);
    const next = segments[index + 1];
    const end = next ? Number(next.dataset.start) : lockPlayer.duration;
    segment.disabled = !Number.isFinite(lockPlayer.duration);
    if (segment.disabled) continue;
    segment.dataset.length = end - start;
    segment.style.setProperty("--duration", end - start);
    segment.dataset.time = lockTimestamp(start);
  }
  paintLockTimeline();
}

/** Attach chapter jumps, bounded pointer scrubbing and keyboard nudges to one segment. */
function bindLockSegment(segment) {
  const start = Number(segment.dataset.start);
  let pointer = null;
  let originX = 0;
  let dragged = false;

  /** Seek within this segment and keep the last sample before the next chapter boundary. */
  function seekWithin(seconds) {
    const end = start + Number(segment.dataset.length);
    lockPlayer.currentTime = Math.min(end - 0.001, Math.max(start, seconds));
    paintLockTimeline();
  }

  /** Map the pointer's horizontal position to this chapter's media interval. */
  function scrub(event) {
    const bounds = segment.getBoundingClientRect();
    const fraction = (event.clientX - bounds.left) / bounds.width;
    seekWithin(start + fraction * Number(segment.dataset.length));
    segment.dataset.time = lockTimestamp(lockPlayer.currentTime);
  }

  // A tap selects the chapter start. Horizontal movement switches that gesture to precise seeking.
  segment.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    pointer = event.pointerId;
    originX = event.clientX;
    dragged = false;
    segment.setPointerCapture(pointer);
  });
  segment.addEventListener("pointermove", event => {
    if (event.pointerId !== pointer) return;
    if (!dragged && Math.abs(event.clientX - originX) < 4) return;
    dragged = true;
    segment.dataset.dragging = "";
    scrub(event);
  });
  segment.addEventListener("pointerup", event => {
    if (event.pointerId !== pointer) return;
    if (dragged) {
      scrub(event);
      resumeRecording(lockPlayer);
    }
  });
  segment.addEventListener("lostpointercapture", () => {
    pointer = null;
    delete segment.dataset.dragging;
    segment.dataset.time = lockTimestamp(start);
  });
  segment.addEventListener("click", event => {
    if (!dragged || event.detail === 0) {
      seekWithin(start);
      resumeRecording(lockPlayer);
    }
    dragged = false;
  });

  // Native Enter/Space activation selects a chapter. Arrow keys fine-tune without a pointer.
  segment.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 0.25 : -0.25;
    seekWithin(lockPlayer.currentTime + step);
    resumeRecording(lockPlayer);
  });
}

segments.forEach(bindLockSegment);
sizeLockSegments();
lockPlayer.addEventListener("durationchange", sizeLockSegments);
for (const name of ["playing", "pause", "ended"]) {
  lockPlayer.addEventListener(name, animateLockTimeline);
}
for (const name of ["timeupdate", "seeked"]) {
  lockPlayer.addEventListener(name, paintLockTimeline);
}

// Initialize from the task selected in the markup so the first poster and playback agree.
selectTrial(document.querySelector('[data-trial][aria-pressed="true"]').dataset.trial);
renderOverviewResults();
chooseFilm(filmName);
