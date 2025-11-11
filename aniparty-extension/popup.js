document.addEventListener("DOMContentLoaded", () => {
    const serverUrlInput = document.getElementById("serverUrl");
    const roomIdInput = document.getElementById("roomId");
    const connectBtn = document.getElementById("connectBtn");
    const statusEl = document.getElementById("status");
  
    // Load saved values
    chrome.storage.sync.get(["serverUrl", "roomId"], (data) => {
      if (data.serverUrl) serverUrlInput.value = data.serverUrl;
      if (data.roomId) roomIdInput.value = data.roomId;
    });
  
    connectBtn.addEventListener("click", () => {
      const serverUrl = serverUrlInput.value.trim();
      const roomId = roomIdInput.value.trim();
  
      if (!serverUrl || !roomId) {
        statusEl.textContent = "Enter server URL and Room ID.";
        statusEl.style.color = "red";
        return;
      }
  
      chrome.storage.sync.set({ serverUrl, roomId });
  
      statusEl.textContent = "Connecting...";
      statusEl.style.color = "orange";
  
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs[0]) return;
        chrome.tabs.sendMessage(tabs[0].id, {
          type: "ANIPARTY_CONNECT",
          serverUrl,
          roomId,
        });
      });
  
      // We don't know for sure if it succeeded; overlay will show real status
      setTimeout(() => {
        statusEl.textContent = "Check overlay for status.";
        statusEl.style.color = "#ccc";
      }, 2000);
    });
  });
  