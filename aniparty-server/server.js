const WebSocket = require("ws");

const PORT = process.env.PORT || 8080;
const wss = new WebSocket.Server({ port: PORT });

/**
 * We keep track of which client is in which room.
 * Map: WebSocket -> { roomId: string }
 */
const clients = new Map();

wss.on("connection", (ws) => {
  console.log("Client connected");

  ws.on("message", (msg) => {
    let data;
    try {
      data = JSON.parse(msg.toString());
    } catch (e) {
      console.warn("Invalid JSON from client");
      return;
    }

    if (data.type === "join") {
      const roomId = String(data.roomId || "").trim();
      if (!roomId) return;
      clients.set(ws, { roomId });
      console.log("Client joined room:", roomId);
      return;
    }

    const meta = clients.get(ws);
    if (!meta || !meta.roomId) {
      // ignore messages until they join a room
      return;
    }

    // Broadcast to all other clients in the same room
    for (const [client, info] of clients.entries()) {
      if (
        client !== ws &&
        info.roomId === meta.roomId &&
        client.readyState === WebSocket.OPEN
      ) {
        client.send(JSON.stringify(data));
      }
    }
  });

  ws.on("close", () => {
    clients.delete(ws);
    console.log("Client disconnected");
  });
});

console.log(`AniParty WebSocket server listening on port ${PORT}`);
