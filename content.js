chrome.runtime.onMessage.addListener((request) => {
  if (request.playSound) {
    const audio = new Audio(chrome.runtime.getURL("ding.mp3"));
    audio.play().catch(err => console.error("Audio play failed:", err));
  }
});
