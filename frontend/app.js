const BACKEND_HTTP = "http://localhost:3000";
const BACKEND_WS = "http://localhost:3000";

const backendStatusEl = document.getElementById("backendStatus");
const deviceListEl = document.getElementById("deviceList");
const eventListEl = document.getElementById("eventList");

const metricTotalEl = document.getElementById("metricTotal");
const metricRunningEl = document.getElementById("metricRunning");
const metricStoppedEl = document.getElementById("metricStopped");
const metricOfflineEl = document.getElementById("metricOffline");

const devices = new Map();
const markers = new Map();

let map;

function initMap() {
  map = L.map("map").setView([-28.3868324, -53.9292122], 13);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);
}

function markerColor(device) {
  if (!device.online) return "#f59e0b";
  return device.operating ? "#22c55e" : "#ef4444";
}

function stateText(device) {
  if (!device.online) return "OFFLINE";
  return device.operating ? "OPERANDO" : "DESLIGADO";
}

function badgeClass(device) {
  if (!device.online) return "badge badge-offline";
  return device.operating ? "badge badge-on" : "badge badge-off";
}

function updateMarker(device) {
  let marker = markers.get(device.id);

  if (!marker) {
    marker = L.circleMarker([device.lat, device.lon], {
      radius: 12,
      color: "#ffffff",
      weight: 2,
      fillColor: markerColor(device),
      fillOpacity: 0.95
    }).addTo(map);

    markers.set(device.id, marker);
  }

  marker.setLatLng([device.lat, device.lon]);
  marker.setStyle({
    fillColor: markerColor(device)
  });

  marker.bindPopup(`
    <div style="min-width:220px">
      <b>${device.name}</b><br>
      Estado: ${stateText(device)}<br>
      IP: ${device.ip}<br>
      Pino: ${device.pin}<br>
      Raw: ${device.raw}<br>
      Último contato: ${new Date(device.lastSeen).toLocaleString("pt-BR")}
    </div>
  `);
}

function renderDevices() {
  const list = Array.from(devices.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR")
  );

  deviceListEl.innerHTML = "";

  let running = 0;
  let stopped = 0;
  let offline = 0;

  for (const device of list) {
    if (!device.online) {
      offline++;
    } else if (device.operating) {
      running++;
    } else {
      stopped++;
    }

    updateMarker(device);

    const el = document.createElement("div");
    el.className = "device-item";
    el.innerHTML = `
      <div class="device-header">
        <div>
          <div class="device-name">${device.name}</div>
          <div class="device-meta">${device.id}</div>
        </div>
        <div class="${badgeClass(device)}">${stateText(device)}</div>
      </div>
      <div class="device-meta">IP: ${device.ip}</div>
      <div class="device-meta">Pino: ${device.pin} | Raw: ${device.raw}</div>
      <div class="device-meta">Lat/Lon: ${device.lat.toFixed(5)}, ${device.lon.toFixed(5)}</div>
      <div class="device-meta">Último contato: ${new Date(device.lastSeen).toLocaleString("pt-BR")}</div>
    `;

    el.addEventListener("click", () => {
      map.setView([device.lat, device.lon], 16);
      const marker = markers.get(device.id);
      if (marker) marker.openPopup();
    });

    deviceListEl.appendChild(el);
  }

  metricTotalEl.textContent = String(list.length);
  metricRunningEl.textContent = String(running);
  metricStoppedEl.textContent = String(stopped);
  metricOfflineEl.textContent = String(offline);
}

function renderEvents(events) {
  eventListEl.innerHTML = "";

  for (const event of events.slice(0, 50)) {
    const el = document.createElement("div");
    el.className = "event-item";
    el.innerHTML = `
      <div><strong>${event.name}</strong></div>
      <div>${event.message}</div>
      <div class="event-time">${new Date(event.timestamp).toLocaleString("pt-BR")}</div>
    `;

    eventListEl.appendChild(el);
  }
}

async function loadInitialState() {
  const res = await fetch(`${BACKEND_HTTP}/api/devices`, {
    cache: "no-store"
  });
  const data = await res.json();

  for (const device of data.devices) {
    devices.set(device.id, device);
  }

  renderDevices();

  const evRes = await fetch(`${BACKEND_HTTP}/api/events`, {
    cache: "no-store"
  });
  const evData = await evRes.json();
  renderEvents(evData.events);
}

function connectSocket() {
  const socket = io(BACKEND_WS, {
    transports: ["websocket", "polling"]
  });

  socket.on("connect", () => {
    backendStatusEl.textContent = "Backend online";
    backendStatusEl.className = "pill pill-ok";
  });

  socket.on("disconnect", () => {
    backendStatusEl.textContent = "Backend desconectado";
    backendStatusEl.className = "pill pill-err";
  });

  socket.on("devices_snapshot", (payload) => {
    for (const device of payload.devices) {
      devices.set(device.id, device);
    }
    renderDevices();
    renderEvents(payload.events || []);
  });

  socket.on("device_update", (payload) => {
    devices.set(payload.device.id, payload.device);
    renderDevices();
  });

  socket.on("device_event", async () => {
    const evRes = await fetch(`${BACKEND_HTTP}/api/events`, {
      cache: "no-store"
    });
    const evData = await evRes.json();
    renderEvents(evData.events);
  });
}

async function main() {
  initMap();
  await loadInitialState();
  connectSocket();
}

main().catch((err) => {
  console.error(err);
  backendStatusEl.textContent = "Erro de inicialização";
  backendStatusEl.className = "pill pill-err";
});