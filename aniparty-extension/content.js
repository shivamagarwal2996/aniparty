(() => {
  if (window.__anipartyInitialized) return;
  window.__anipartyInitialized = true;

  const OVERLAY_ID = "aniparty-overlay";
  const SEEK_TOLERANCE = 0.4;
  const SHARE_PARAM_SERVER = "anipartyServer";
  const SHARE_PARAM_ROOM = "anipartyRoom";

  let socket = null;
  let currentServer = null;
  let currentRoom = null;
  let videoEl = null;
  let suppressLocalEvents = false;
  let queuedRemoteEvents = [];

  let chatLog, chatInput, sendBtn, statusText, shareBtn;

  const log = (...args) => console.log("[AniParty]", ...args);

  function ensureOverlay() {
    if (document.getElementById(OVERLAY_ID)) return;
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", ensureOverlay, { once: true });
      return;
    }

    const overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    Object.assign(overlay.style, {
      position: "fixed",
      right: "20px",
      top: "20px",
      width: "280px",
      height: "300px",
      background: "linear-gradient(170deg, rgba(10,10,24,0.95), rgba(56,39,133,0.92))",
      color: "#fff",
      zIndex: "2147483647",
      fontFamily: "system-ui, sans-serif",
      fontSize: "12px",
      borderRadius: "14px",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
      border: "1px solid rgba(255,255,255,0.12)",
      boxShadow: "0 16px 40px rgba(0,0,0,0.55)",
      backdropFilter: "blur(6px)",
    });

    const header = document.createElement("div");
    Object.assign(header.style, {
      padding: "10px 14px",
      background: "rgba(255,255,255,0.06)",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      fontWeight: "600",
      fontSize: "13px",
      letterSpacing: "0.02em",
      gap: "10px",
    });

    const title = document.createElement("div");
    title.textContent = "AniParty";
    header.appendChild(title);

    const headerRight = document.createElement("div");
    Object.assign(headerRight.style, {
      display: "flex",
      alignItems: "center",
      gap: "6px",
    });

    statusText = document.createElement("span");
    Object.assign(statusText.style, {
      fontSize: "10px",
      color: "orange",
    });
    statusText.textContent = "Not connected";
    headerRight.appendChild(statusText);

    shareBtn = document.createElement("button");
    shareBtn.textContent = "Share";
    Object.assign(shareBtn.style, {
      border: "none",
      background: "rgba(255,255,255,0.18)",
      color: "#fff",
      fontSize: "11px",
      padding: "4px 8px",
      borderRadius: "999px",
      cursor: "pointer",
    });
    shareBtn.addEventListener("click", copyShareLink);
    headerRight.appendChild(shareBtn);

    header.appendChild(headerRight);
    overlay.appendChild(header);

    chatLog = document.createElement("div");
    Object.assign(chatLog.style, {
      flex: "1",
      padding: "10px",
      overflowY: "auto",
      gap: "6px",
      display: "flex",
      flexDirection: "column",
      background: "rgba(0,0,0,0.2)",
    });
    overlay.appendChild(chatLog);

    const inputRow = document.createElement("div");
    Object.assign(inputRow.style, {
      display: "flex",
      padding: "10px",
      background: "rgba(255,255,255,0.05)",
      gap: "8px",
    });

    chatInput = document.createElement("input");
    Object.assign(chatInput.style, {
      flex: "1",
      borderRadius: "6px",
      border: "1px solid rgba(255,255,255,0.2)",
      background: "rgba(0,0,0,0.3)",
      color: "#fff",
      padding: "7px",
      fontSize: "12px",
    });
    chatInput.placeholder = "Say something...";
    chatInput.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter") {
        evt.preventDefault();
        sendChat();
      }
    });
    inputRow.appendChild(chatInput);

    sendBtn = document.createElement("button");
    sendBtn.textContent = "Send";
    Object.assign(sendBtn.style, {
      border: "none",
      borderRadius: "6px",
      padding: "7px 12px",
      background: "linear-gradient(135deg, #a855f7, #6366f1)",
      color: "#fff",
      cursor: "pointer",
      fontWeight: "600",
      boxShadow: "0 6px 18px rgba(99,102,241,0.4)",
    });
    sendBtn.addEventListener("click", sendChat);
    inputRow.appendChild(sendBtn);

    overlay.appendChild(inputRow);
    document.body.appendChild(overlay);
  }

  function setStatus(message, color = "orange") {
    ensureOverlay();
    if (statusText) {
      statusText.textContent = message;
      statusText.style.color = color;
    }
  }

  function appendChatLine(text, variant = "remote") {
    ensureOverlay();
    const line = document.createElement("div");
    line.textContent = text;
    line.style.fontSize = "12px";
    line.style.maxWidth = "92%";
    line.style.padding = "6px 9px";
    line.style.borderRadius = "12px";
    line.style.lineHeight = "1.4";

    if (variant === "me") {
      line.style.alignSelf = "flex-end";
      line.style.background = "rgba(124, 88, 255, 0.6)";
      line.style.boxShadow = "0 4px 12px rgba(124,88,255,0.35)";
    } else if (variant === "system") {
      line.style.alignSelf = "center";
      line.style.background = "transparent";
      line.style.color = "#d9dcff";
      line.style.fontSize = "11px";
      line.style.padding = "2px 0";
    } else {
      line.style.alignSelf = "flex-start";
      line.style.background = "rgba(255,255,255,0.12)";
    }

    chatLog.appendChild(line);
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  function buildShareLink() {
    const baseUrl = new URL(location.href);
    if (currentServer) baseUrl.searchParams.set(SHARE_PARAM_SERVER, encodeURIComponent(currentServer));
    if (currentRoom) baseUrl.searchParams.set(SHARE_PARAM_ROOM, encodeURIComponent(currentRoom));
    return baseUrl.toString();
  }

  async function copyShareLink() {
    if (!currentServer || !currentRoom) {
      appendChatLine("Connect before sharing.", "system");
      return;
    }
    const link = buildShareLink();
    try {
      await navigator.clipboard.writeText(link);
      appendChatLine("Invite link copied!", "system");
    } catch (err) {
      appendChatLine("Copy failed. Link logged.", "system");
      log("AniParty invite link:", link, err);
    }
  }

  function normalizeWsUrl(raw) {
    if (!raw) return "";
    const url = raw.trim();
    if (!url) return "";
    if (/^wss?:\/\//i.test(url)) return url;
    if (/^https?:\/\//i.test(url)) return url.replace(/^http/i, "ws");
    return `wss://${url.replace(/^\/+/, "")}`;
  }

  function teardownSocket(code = 1000, reason = "AniParty reconnect") {
    if (socket) {
      try {
        socket.close(code, reason);
      } catch (_err) {
        /* ignore */
      }
    }
    socket = null;
  }

  function sendChat() {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const text = chatInput.value.trim();
    if (!text) return;
    const payload = { type: "chat", roomId: currentRoom, text };
    socket.send(JSON.stringify(payload));
    appendChatLine(text, "me");
    chatInput.value = "";
  }

  function sendPlayback(event, time) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(
      JSON.stringify({
        type: "playback",
        roomId: currentRoom,
        event,
        time,
      })
    );
  }

  function applyRemotePlayback({ event, time }) {
    const target = videoEl;
    if (!target) {
      queuedRemoteEvents.push({ event, time });
      log("Queued playback event", event);
      return;
    }

    suppressLocalEvents = true;
    if (typeof time === "number" && Math.abs(target.currentTime - time) > SEEK_TOLERANCE) {
      target.currentTime = time;
    }

    if (event === "play") {
      target.play().catch(() => {});
    } else if (event === "pause") {
      target.pause();
    } else if (event === "seek") {
      target.currentTime = time;
    }

    setTimeout(() => {
      suppressLocalEvents = false;
    }, 250);
  }

  function handleSocketMessage(message) {
    let data;
    try {
      data = JSON.parse(message.data);
    } catch (err) {
      log("Failed to parse message", err);
      return;
    }

    if (data.type === "chat" && typeof data.text === "string") {
      appendChatLine(data.text, "remote");
      return;
    }

    if (data.type === "playback" && data.event) {
      applyRemotePlayback(data);
    }
  }

  function connect(serverRaw, roomRaw) {
    ensureOverlay();

    const normalizedServer = normalizeWsUrl(serverRaw || "");
    const trimmedRoom = (roomRaw || "").trim();

    if (!normalizedServer || !trimmedRoom) {
      setStatus("Set server + room", "orange");
      return;
    }

    if (
      socket &&
      socket.readyState === WebSocket.OPEN &&
      normalizedServer === currentServer &&
      trimmedRoom === currentRoom
    ) {
      setStatus(`Connected: ${trimmedRoom}`, "lightgreen");
      return;
    }

    teardownSocket();
    currentServer = normalizedServer;
    currentRoom = trimmedRoom;
    queuedRemoteEvents = [];

    setStatus("Connecting...", "orange");
    log("Connecting to", normalizedServer, "room", trimmedRoom);

    try {
      socket = new WebSocket(normalizedServer);
    } catch (err) {
      setStatus("Invalid URL", "red");
      log("WebSocket error", err);
      return;
    }

    socket.addEventListener("open", () => {
      setStatus(`Connected: ${trimmedRoom}`, "lightgreen");
      appendChatLine(`Joined room ${trimmedRoom}`, "system");
      socket.send(JSON.stringify({ type: "join", roomId: trimmedRoom }));
    });

    socket.addEventListener("message", handleSocketMessage);
    socket.addEventListener("close", () => {
      setStatus("Disconnected", "red");
    });
    socket.addEventListener("error", (err) => {
      console.error("[AniParty] Socket error", err);
      setStatus("Error", "red");
    });
  }

  function deepFindVideo(root) {
    const stack = [root];
    const visitedDocs = new WeakSet();

    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;

      if (node instanceof HTMLVideoElement) return node;

      if (node instanceof Element) {
        if (node.shadowRoot && !visitedDocs.has(node.shadowRoot)) {
          visitedDocs.add(node.shadowRoot);
          stack.push(node.shadowRoot);
        }

        if (node.tagName === "IFRAME") {
          try {
            const doc = node.contentDocument;
            if (doc && !visitedDocs.has(doc)) {
              visitedDocs.add(doc);
              stack.push(doc);
            }
          } catch (_err) {
            /* ignore cross-origin frames */
          }
        }

        for (let i = 0; i < node.children.length; i++) {
          stack.push(node.children[i]);
        }
      } else if (node instanceof Document || node instanceof DocumentFragment) {
        if (visitedDocs.has(node)) continue;
        visitedDocs.add(node);
        const children = node.children || node.childNodes;
        for (let i = 0; i < children.length; i++) {
          stack.push(children[i]);
        }
      }
    }
    return null;
  }

  function attachVideoListeners(video) {
    videoEl = video;
    log("Video attached successfully.");
    appendChatLine("Video synced.", "system");

    const emit = (event) => {
      if (suppressLocalEvents) return;
      sendPlayback(event, videoEl.currentTime);
    };

    video.addEventListener("play", () => emit("play"));
    video.addEventListener("pause", () => emit("pause"));
    video.addEventListener("seeked", () => emit("seek"));

    queuedRemoteEvents.forEach((evt) => applyRemotePlayback(evt));
    queuedRemoteEvents = [];
  }

  function watchForVideo() {
    const check = () => {
      if (!videoEl || !videoEl.isConnected) {
        const candidate = deepFindVideo(document);
        if (candidate && candidate !== videoEl) {
          attachVideoListeners(candidate);
        }
      }
    };
    check();
    setInterval(check, 1500);
  }

  function maybeConnectFromUrl() {
    try {
      const url = new URL(location.href);
      const serverParam = url.searchParams.get(SHARE_PARAM_SERVER);
      const roomParam = url.searchParams.get(SHARE_PARAM_ROOM);
      if (serverParam && roomParam) {
        const decodedServer = decodeURIComponent(serverParam);
        const decodedRoom = decodeURIComponent(roomParam);
        chrome.storage.sync.set({ serverUrl: decodedServer, roomId: decodedRoom });
        connect(decodedServer, decodedRoom);
        return true;
      }
    } catch (err) {
      log("Failed to parse share params", err);
    }
    return false;
  }

  function restoreSavedSession() {
    chrome.storage.sync.get(["serverUrl", "roomId"], (data) => {
      if (data.serverUrl && data.roomId) {
        connect(data.serverUrl, data.roomId);
      }
    });
  }

  function setupStorageListeners() {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      const server = changes.serverUrl?.newValue ?? currentServer;
      const room = changes.roomId?.newValue ?? currentRoom;
      if (changes.serverUrl || changes.roomId) {
        connect(server, room);
      }
    });
  }

  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === "ANIPARTY_CONNECT") {
        connect(msg.serverUrl, msg.roomId);
      }
    });
  }

  function init() {
    ensureOverlay();
    watchForVideo();
    const loadedFromUrl = maybeConnectFromUrl();
    if (!loadedFromUrl) restoreSavedSession();
    setupStorageListeners();
    setupMessageListener();
  }

  init();
})();
