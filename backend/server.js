const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = 3000;
const OFFLINE_TIMEOUT_MS = 10000;

app.use(cors());
app.use(express.json());

const devices = new Map();
const events = [];

function nowIso() {
  return new Date().toISOString();
}

function computeOnline(lastSeen) {
  return Date.now() - lastSeen <= OFFLINE_TIMEOUT_MS;
}

function pushEvent(ev) {
  events.unshift(ev);
  if (events.length > 100) {
    events.pop();
  }
}

function serializeDevice(device) {
  return {
    ...device,
    online: computeOnline(device.lastSeen)
  };
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    timestamp: nowIso(),
    totalDevices: devices.size
  });
});

app.get("/api/devices", (req, res) => {
  res.json({
    timestamp: nowIso(),
    devices: Array.from(devices.values()).map(serializeDevice)
  });
});

app.get("/api/events", (req, res) => {
  res.json({
    timestamp: nowIso(),
    events
  });
});

app.post("/api/update", (req, res) => {
  const body = req.body;

  if (
    typeof body.id !== "string" ||
    typeof body.name !== "string" ||
    typeof body.lat !== "number" ||
    typeof body.lon !== "number" ||
    typeof body.pin !== "number" ||
    typeof body.raw !== "number" ||
    typeof body.operating !== "boolean"
  ) {
    return res.status(400).json({
      ok: false,
      error: "payload invalido"
    });
  }

  const ip =
    req.headers["x-forwarded-for"]?.toString().split(",")[0].trim() ||
    req.socket.remoteAddress ||
    "unknown";

  const prev = devices.get(body.id);

  const device = {
    id: body.id,
    name: body.name,
    lat: body.lat,
    lon: body.lon,
    pin: body.pin,
    raw: body.raw,
    operating: body.operating,
    ip,
    lastSeen: Date.now()
  };

  devices.set(body.id, device);

  if (!prev || prev.operating !== device.operating) {
    const event = {
      timestamp: nowIso(),
      type: device.operating ? "START" : "STOP",
      deviceId: device.id,
      name: device.name,
      message: device.operating
        ? `${device.name} entrou em operacao`
        : `${device.name} desligou`
    };

    pushEvent(event);
    io.emit("device_event", event);
  }

  io.emit("device_update", {
    timestamp: nowIso(),
    device: serializeDevice(device)
  });

  res.json({
    ok: true,
    timestamp: nowIso()
  });
});

setInterval(() => {
  for (const [id, device] of devices.entries()) {
    const online = computeOnline(device.lastSeen);
    const oldOnline = device.online ?? true;

    device.online = online;

    if (oldOnline !== online) {
      const event = {
        timestamp: nowIso(),
        type: online ? "ONLINE" : "OFFLINE",
        deviceId: id,
        name: device.name,
        message: online
          ? `${device.name} voltou online`
          : `${device.name} ficou offline`
      };

      pushEvent(event);

      io.emit("device_event", event);
      io.emit("device_update", {
        timestamp: nowIso(),
        device: serializeDevice(device)
      });
    }
  }
}, 1000);

io.on("connection", (socket) => {
  socket.emit("devices_snapshot", {
    timestamp: nowIso(),
    devices: Array.from(devices.values()).map(serializeDevice),
    events
  });
});

server.listen(PORT, () => {
  console.log(`Backend rodando em http://localhost:${PORT}`);
});