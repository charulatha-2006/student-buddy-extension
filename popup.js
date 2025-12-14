// ---------------- Tab Switching ----------------
document.querySelectorAll(".tab-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab-button").forEach((btn) => btn.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((tab) => tab.classList.add("hidden"));
    button.classList.add("active");
    document.getElementById(button.dataset.tab).classList.remove("hidden");
  });
});

// ---------------- Dark Mode Toggle ----------------
const darkToggle = document.getElementById("darkModeToggle");
chrome.storage.sync.get(["darkMode"], (result) => {
  if (result.darkMode) {
    document.body.classList.add("dark");
    darkToggle.checked = true;
  }
});
darkToggle.addEventListener("change", () => {
  const enabled = darkToggle.checked;
  document.body.classList.toggle("dark", enabled);
  chrome.storage.sync.set({ darkMode: enabled });
});

// ---------------- To-Do List ----------------
const taskInput = document.getElementById("taskInput");
const addTaskBtn = document.getElementById("addTask");
const taskList = document.getElementById("taskList");

function addTaskToDOM(task) {
  const li = document.createElement("li");
  li.textContent = task;

  const btns = document.createElement("div");
  btns.style.display = "flex";
  btns.style.gap = "6px";

  const doneBtn = document.createElement("button");
  doneBtn.textContent = "Done";
  doneBtn.onclick = () => {
    chrome.storage.sync.get(["stats", "tasks"], (result) => {
      const stats = result.stats || { tasks: 0, reminders: 0, pomodoros: 0 };
      stats.tasks += 1;
      const tasks = (result.tasks || []).filter((t) => t !== task);
      chrome.storage.sync.set({ stats, tasks }, () => {
        loadTasksAndStats();
      });
    });
    li.remove();
    chrome.runtime.sendMessage({ command: "taskCompleted" }); // streak update
  };

  const delBtn = document.createElement("button");
  delBtn.textContent = "❌";
  delBtn.onclick = () => {
    li.remove();
    deleteTask(task);
  };

  btns.appendChild(doneBtn);
  btns.appendChild(delBtn);
  li.appendChild(btns);
  taskList.appendChild(li);
}

function saveTask(task) {
  chrome.storage.sync.get(["tasks"], (result) => {
    const tasks = result.tasks || [];
    tasks.push(task);
    chrome.storage.sync.set({ tasks });
  });
}

function deleteTask(taskToDelete) {
  chrome.storage.sync.get(["tasks"], (result) => {
    const tasks = result.tasks || [];
    const updated = tasks.filter((task) => task !== taskToDelete);
    chrome.storage.sync.set({ tasks: updated });
  });
}

function loadTasksAndStats() {
  chrome.storage.sync.get(["tasks"], (result) => {
    taskList.innerHTML = "";
    (result.tasks || []).forEach((t) => addTaskToDOM(t));
  });
  loadStats();
}

chrome.storage.sync.get(["tasks"], (result) => {
  (result.tasks || []).forEach((task) => addTaskToDOM(task));
});

addTaskBtn.addEventListener("click", () => {
  const task = taskInput.value.trim();
  if (!task) return;
  addTaskToDOM(task);
  saveTask(task);
  taskInput.value = "";
});

// ---------------- Notes ----------------
const noteArea = document.getElementById("noteArea");
const saveNoteBtn = document.getElementById("saveNote");

chrome.storage.sync.get(["note"], (result) => {
  if (result.note) noteArea.value = result.note;
});

saveNoteBtn.addEventListener("click", () => {
  chrome.storage.sync.set({ note: noteArea.value });
});

// ---------------- Reminders ----------------
const reminderInput = document.getElementById("reminderInput");
const reminderTime = document.getElementById("reminderTime");
const setReminderBtn = document.getElementById("setReminder");
const reminderList = document.getElementById("reminderList");
const repeatSelect = document.getElementById("repeatInterval");

setReminderBtn.addEventListener("click", () => {
  const text = reminderInput.value.trim();
  const time = reminderTime.value;
  const interval = parseInt(repeatSelect.value);

  if (!text || !time) return;

  const li = document.createElement("li");
  li.textContent = `${text} at ${new Date(time).toLocaleString()} (${interval === 0 ? "One-time" : `Repeats every ${interval} min`})`;
  reminderList.appendChild(li);

  const delayMinutes = Math.max(1, Math.floor((new Date(time).getTime() - Date.now()) / 60000));

  chrome.runtime.sendMessage(
    {
      setAlarm: true,
      name: text,
      delay: delayMinutes,
      repeat: interval === 0 ? undefined : interval
    },
    (response) => {
      if (response && response.status === "Alarm set") {
        alert("Reminder set successfully!");
      } else {
        alert("Failed to set reminder.");
      }
    }
  );

  reminderInput.value = "";
  reminderTime.value = "";
});

// ---------------- Pomodoro (UI; logic runs in background) ----------------
const timerDisplay = document.getElementById("timerDisplay");
const startBtn = document.getElementById("startPomodoro");
const resetBtn = document.getElementById("resetPomodoro");
const statusText = document.getElementById("pomodoroStatus");
const progressCircle = document.getElementById("progressCircle");
const FULL_CIRCUMFERENCE = 2 * Math.PI * 54;

function updateDisplay(time, isBreakFlag) {
  const minutes = Math.floor(time / 60);
  const seconds = time % 60;
  timerDisplay.textContent = `${minutes}:${seconds.toString().padStart(2, "0")}`;
  const totalTime = isBreakFlag ? 5 * 60 : 25 * 60;
  const progress = (time / totalTime) * FULL_CIRCUMFERENCE;
  progressCircle.style.strokeDashoffset = FULL_CIRCUMFERENCE - progress;
  statusText.textContent = isBreakFlag ? "Break time! Relax 🛋️" : "Focus time! 📚";

  // 🔥 Update streak badge color
  const streakBadge = document.querySelector(".streak-badge");
  if (isBreakFlag) {
    streakBadge.classList.remove("focus");
    streakBadge.classList.add("break");
  } else {
    streakBadge.classList.remove("break");
    streakBadge.classList.add("focus");
  }
}

// When Pomodoro finishes, also adjust streak badge
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.updatePomodoro) {
    updateDisplay(msg.updatePomodoro.time, msg.updatePomodoro.isBreak);
  }
  if (msg.pomodoroFinished) {
    statusText.textContent = msg.pomodoroFinished.isBreak
      ? "Break finished! Back to work 💪"
      : "Focus finished! Take a break 🛋️";

    const streakBadge = document.querySelector(".streak-badge");
    if (msg.pomodoroFinished.isBreak) {
      streakBadge.classList.remove("focus");
      streakBadge.classList.add("break");
    } else {
      streakBadge.classList.remove("break");
      streakBadge.classList.add("focus");
    }
  }
});

startBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ command: "startPomodoro" });
});

resetBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ command: "resetPomodoro" });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.updatePomodoro) {
    updateDisplay(msg.updatePomodoro.time, msg.updatePomodoro.isBreak);
  }
  if (msg.pomodoroFinished) {
    statusText.textContent = msg.pomodoroFinished.isBreak
      ? "Break finished! Back to work 💪"
      : "Focus finished! Take a break 🛋️";
  }
});

chrome.runtime.sendMessage({ command: "getPomodoro" }, (response) => {
  if (response) updateDisplay(response.time, response.isBreak);
});

// ---------------- Focus Mode Toggle ----------------
const focusToggle = document.getElementById("focusModeToggle");
chrome.storage.sync.get(["focusMode"], (result) => {
  focusToggle.checked = !!result.focusMode;
});
focusToggle.addEventListener("change", () => {
  chrome.storage.sync.set({ focusMode: focusToggle.checked });
});

// ---------------- Blocked Sites Editor ----------------
const blockSiteInput = document.getElementById("blockSiteInput");
const addBlockedSiteBtn = document.getElementById("addBlockedSite");
const blockedSitesList = document.getElementById("blockedSitesList");

function renderBlockedSites() {
  chrome.storage.sync.get(["blockedSites"], (result) => {
    blockedSitesList.innerHTML = "";
    const sites = result.blockedSites || [];
    sites.forEach((site) => {
      const li = document.createElement("li");
      li.textContent = site;

      const actions = document.createElement("div");
      actions.style.display = "inline-flex";
      actions.style.gap = "6px";
      actions.style.marginLeft = "8px";

      const delBtn = document.createElement("button");
      delBtn.textContent = "❌";
      delBtn.title = "Remove";
      delBtn.onclick = () => {
        const updated = sites.filter((s) => s !== site);
        chrome.storage.sync.set({ blockedSites: updated }, renderBlockedSites);
      };

      actions.appendChild(delBtn);
      li.appendChild(actions);
      blockedSitesList.appendChild(li);
    });
  });
}

addBlockedSiteBtn.addEventListener("click", () => {
  const raw = blockSiteInput.value.trim();
  if (!raw) return;
  chrome.storage.sync.get(["blockedSites"], (result) => {
    const sites = result.blockedSites || [];
    if (!sites.includes(raw)) {
      sites.push(raw);
      chrome.storage.sync.set({ blockedSites: sites }, renderBlockedSites);
    }
  });
  blockSiteInput.value = "";
});

renderBlockedSites();

// ---------------- Stats Dashboard + Header Streak Badge ----------------
function loadStats() {
  chrome.storage.sync.get(["stats", "streak"], (result) => {
    const stats = result.stats || { tasks: 0, reminders: 0, pomodoros: 0 };
    document.getElementById("statsTasks").textContent = stats.tasks;
    document.getElementById("statsReminders").textContent = stats.reminders;
    document.getElementById("statsPomodoros").textContent = stats.pomodoros;

    const streak = result.streak || { count: 0 };
    document.getElementById("statsStreak").textContent = streak.count;
    const headerStreakEl = document.getElementById("headerStreak");
    if (headerStreakEl) headerStreakEl.textContent = streak.count;
  });
}

document.getElementById("resetStats").addEventListener("click", () => {
  chrome.storage.sync.set(
    {
      stats: { tasks: 0, reminders: 0, pomodoros: 0 },
      streak: { count: 0, lastDate: null }
    },
    () => {
      loadStats();
    }
  );
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && (changes.stats || changes.streak)) {
    loadStats();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  loadStats();
  loadTasksAndStats();
});
// ---------------- Stats Dashboard + Header Streak Badge ----------------
function loadStats() {
  chrome.storage.sync.get(["stats", "streakHistory", "streak", "focusBreak"], (result) => {
    const stats = result.stats || { tasks: 0, reminders: 0, pomodoros: 0 };
    document.getElementById("statsTasks").textContent = stats.tasks;
    document.getElementById("statsReminders").textContent = stats.reminders;
    document.getElementById("statsPomodoros").textContent = stats.pomodoros;

    const streak = result.streak || { count: 0 };
    document.getElementById("statsStreak").textContent = streak.count;
    document.getElementById("headerStreak").textContent = streak.count;

    const fb = result.focusBreak || { focus: 0, break: 0 };
    document.getElementById("focusBreakRatio").textContent =
      `${fb.focus} min focus / ${fb.break} min break`;

    // Bar chart
    if (window.statsChart) window.statsChart.destroy();
    const ctx = document.getElementById("statsChart").getContext("2d");
    window.statsChart = new Chart(ctx, {
      type: "bar",
      data: {
        labels: ["Tasks", "Reminders", "Pomodoros"],
        datasets: [{
          label: "Weekly Stats",
          data: [stats.tasks, stats.reminders, stats.pomodoros],
          backgroundColor: ["#22c55e", "#2563eb", "#f97316"]
        }]
      }
    });

    // Line chart for streak history
    const history = result.streakHistory || [];
    const streakCtx = document.getElementById("streakChart").getContext("2d");
    if (window.streakChart) window.streakChart.destroy();
    window.streakChart = new Chart(streakCtx, {
      type: "line",
      data: {
        labels: history.map(h => h.date),
        datasets: [{
          label: "Streak Progress",
          data: history.map(h => h.count),
          borderColor: "#ff4d4d",
          backgroundColor: "rgba(255,77,77,0.2)",
          fill: true,
          tension: 0.3
        }]
      }
    });
  });
}


// Export settings
document.getElementById("exportBtn").addEventListener("click", () => {
  chrome.storage.sync.get(null, (data) => {
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "student-buddy-settings.json";
    a.click();
  });
});

// Import settings
document.getElementById("importFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      chrome.storage.sync.set(data, () => {
        alert("✅ Settings imported successfully!");
        loadStats(); // refresh dashboard
      });
    } catch (err) {
      alert("❌ Invalid file format. Please select a valid JSON settings file.");
    }
  };
  reader.readAsText(file);
});
