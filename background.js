console.log("Student Buddy background script loaded");

let pomodoroTimer = null;
let pomodoroTime = 25 * 60;
let isBreak = false;

// Enable blocking using user-defined sites
function enableBlocking() {
  chrome.storage.sync.get(["blockedSites"], (result) => {
    const sites = result.blockedSites || [];
    const rules = sites.map((site, index) => ({
      id: index + 200,
      priority: 1,
      action: { type: "redirect", redirect: { extensionPath: "/blocked.html" } },
      condition: { urlFilter: site, resourceTypes: ["main_frame"] }
    }));

    chrome.declarativeNetRequest.updateDynamicRules(
      { addRules: rules, removeRuleIds: rules.map((r) => r.id) },
      () => console.log("Focus Mode blocking enabled:", sites)
    );
  });
}

function disableBlocking() {
  chrome.storage.sync.get(["blockedSites"], (result) => {
    const sites = result.blockedSites || [];
    const ids = sites.map((_, index) => index + 200);
    chrome.declarativeNetRequest.updateDynamicRules(
      { removeRuleIds: ids },
      () => console.log("Focus Mode blocking disabled")
    );
  });
}

// Daily streak
function updateStreak() {
  const today = new Date().toDateString();
  chrome.storage.sync.get(["streak", "streakHistory"], (result) => {
    let streak = result.streak || { count: 0, lastDate: null };
    let history = result.streakHistory || [];

    if (streak.lastDate === today) {
      // already counted today
    } else if (
      streak.lastDate &&
      new Date(today) - new Date(streak.lastDate) === 24 * 60 * 60 * 1000
    ) {
      streak.count += 1;
      streak.lastDate = today;
    } else {
      streak.count = 1;
      streak.lastDate = today;
    }

    // push to history
    history.push({ date: today, count: streak.count });
    if (history.length > 30) history.shift(); // keep last 30 days

    chrome.storage.sync.set({ streak, streakHistory: history });

    // 🎉 Milestones
    if ([7, 30, 100].includes(streak.count)) {
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icon.png",
        title: "🎉 Milestone!",
        message: `You’ve hit a ${streak.count}-day streak! Keep it up!`,
        priority: 2
      });
    }
  });
}


// In Pomodoro timer loop, track focus vs break
if (isBreak) {
  chrome.storage.sync.get(["focusBreak"], (result) => {
    let fb = result.focusBreak || { focus: 0, break: 0 };
    fb.break += 1; // increment minutes
    chrome.storage.sync.set({ focusBreak: fb });
  });
} else {
  chrome.storage.sync.get(["focusBreak"], (result) => {
    let fb = result.focusBreak || { focus: 0, break: 0 };
    fb.focus += 1;
    chrome.storage.sync.set({ focusBreak: fb });
  });
}


// Alarms
chrome.alarms.onAlarm.addListener((alarm) => {
  chrome.storage.sync.get(["stats"], (result) => {
    const stats = result.stats || { tasks: 0, reminders: 0, pomodoros: 0 };
    stats.reminders += 1;
    chrome.storage.sync.set({ stats });
  });

  chrome.notifications.create({
    type: "basic",
    iconUrl: "icon.png",
    title: "⏰ Reminder",
    message: "Time to study! (" + alarm.name + ")",
    priority: 2
  });

  chrome.runtime.sendMessage({ playSound: true });
});

// Pomodoro
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.setAlarm) {
    chrome.alarms.create(request.name, {
      delayInMinutes: request.delay || 1,
      periodInMinutes: request.repeat || undefined
    });
    sendResponse({ status: "Alarm set" });
  }

  if (request.command === "startPomodoro") {
    if (pomodoroTimer) return;
    pomodoroTime = isBreak ? 5 * 60 : 25 * 60;

    chrome.storage.sync.get(["focusMode"], (result) => {
      if (result.focusMode && !isBreak) enableBlocking();
    });

    pomodoroTimer = setInterval(() => {
      pomodoroTime--;
      chrome.runtime.sendMessage({ updatePomodoro: { time: pomodoroTime, isBreak } });
      if (pomodoroTime <= 0) {
        clearInterval(pomodoroTimer);
        pomodoroTimer = null;
        isBreak = !isBreak;
        pomodoroTime = isBreak ? 5 * 60 : 25 * 60;
        chrome.runtime.sendMessage({ playSound: true });

        chrome.storage.sync.get(["stats"], (result) => {
          const stats = result.stats || { tasks: 0, reminders: 0, pomodoros: 0 };
          stats.pomodoros += 1;
          chrome.storage.sync.set({ stats });
        });

        updateStreak(); // streak updates on Pomodoro finish
        disableBlocking();
        chrome.runtime.sendMessage({ pomodoroFinished: { isBreak } });
      }
    }, 1000);
  }

  if (request.command === "resetPomodoro") {
    clearInterval(pomodoroTimer);
    pomodoroTimer = null;
    isBreak = false;
    pomodoroTime = 25 * 60;
    disableBlocking();
    chrome.runtime.sendMessage({ updatePomodoro: { time: pomodoroTime, isBreak } });
  }

  if (request.command === "getPomodoro") {
    sendResponse({ time: pomodoroTime, isBreak });
  }

  // Task completion streak update (from popup)
  if (request.command === "taskCompleted") {
    updateStreak();
  }
});
