#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <U8g2lib.h>
#include <InfluxDbClient.h>
#include <InfluxDbCloud.h>
// =========================
// CONFIG
// =========================
const char* WIFI_SSID = "abc123";
const char* WIFI_PASS = "abc112233";

const char* BACKEND_URL = "http://192.168.132.231:3000/api/update";

const char* DEVICE_ID   = "esp32c3-HOSPITAL";
const char* DEVICE_NAME = "ESP32-C3-HOSPITAL";
const double LATITUDE  = -28.38501;
const double LONGITUDE = -53.93034;
/*
const char* DEVICE_ID   = "esp32c3-EFA";
const char* DEVICE_NAME = "ESP32-C3-EFA";
const double LATITUDE  = -28.38781;
const double LONGITUDE = -53.92769;
*/

// =========================
// OLED
// =========================
// HW_I2C: (rotation, reset, clock, data)
U8G2_SSD1306_72X40_ER_F_HW_I2C u8g2(
    U8G2_R0,
    U8X8_PIN_NONE,
    6,   // SCL
    5    // SDA
);

// =========================
// STATE
// =========================
bool wifiConnected = false;
bool simulatedOperating = false;
int lastHttpCode = 0;

unsigned long lastSendMs = 0;
unsigned long lastToggleMs = 0;
unsigned long nextToggleIntervalMs = 3000;

const unsigned long SEND_INTERVAL_MS = 3000;
const unsigned long WIFI_RETRY_MS = 5000;

// =========================
// DISPLAY
// =========================
String ipToString(IPAddress ip) {
    return String(ip[0]) + "." + String(ip[1]) + "." + String(ip[2]) + "." + String(ip[3]);
}

void drawScreen() {
    u8g2.clearBuffer();
    u8g2.setFont(u8g2_font_5x8_tr);

    u8g2.drawStr(0, 7, "ESP32-C3");

    if (wifiConnected) {
        u8g2.drawStr(0, 15, "WiFi: OK");
        String ip = ipToString(WiFi.localIP());
        u8g2.drawStr(0, 23, ip.c_str());
    } else {
        u8g2.drawStr(0, 15, "WiFi: FAIL");
        u8g2.drawStr(0, 23, "sem IP");
    }

    u8g2.drawStr(0, 31, simulatedOperating ? "ST: ON" : "ST: OFF");

    char buf[24];
    snprintf(buf, sizeof(buf), "HTTP:%d", lastHttpCode);
    u8g2.drawStr(0, 39, buf);

    u8g2.sendBuffer();
}

// =========================
// WIFI
// =========================
void connectWiFi() {
    Serial.println("Conectando WiFi...");
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASS);

    unsigned long t0 = millis();
    while (WiFi.status() != WL_CONNECTED && (millis() - t0 < WIFI_RETRY_MS)) {
        delay(250);
        Serial.print(".");
    }
    Serial.println();

    wifiConnected = (WiFi.status() == WL_CONNECTED);

    if (wifiConnected) {
        Serial.print("WiFi conectado. IP: ");
        Serial.println(WiFi.localIP());
    } else {
        Serial.println("Falha no WiFi");
    }

    drawScreen();
}

// =========================
// RANDOM TOGGLE
// =========================
void updateRandomState() {
    if (millis() - lastToggleMs >= nextToggleIntervalMs) {
        simulatedOperating = (random(0, 2) == 1);
        lastToggleMs = millis();
        nextToggleIntervalMs = random(2000, 8000);

        Serial.print("Novo estado: ");
        Serial.println(simulatedOperating ? "ON" : "OFF");

        drawScreen();
    }
}

// =========================
// HTTP SEND
// =========================
bool sendStatus() {
    if (WiFi.status() != WL_CONNECTED) {
        wifiConnected = false;
        lastHttpCode = 0;
        drawScreen();
        return false;
    }

    wifiConnected = true;

    WiFiClient client;
    HTTPClient http;

    if (!http.begin(client, BACKEND_URL)) {
        Serial.println("http.begin falhou");
        lastHttpCode = -1;
        drawScreen();
        return false;
    }

    http.addHeader("Content-Type", "application/json");

    int fakeRaw = simulatedOperating ? 1 : 0;

    String json = "{";
    json += "\"id\":\"" + String(DEVICE_ID) + "\",";
    json += "\"name\":\"" + String(DEVICE_NAME) + "\",";
    json += "\"lat\":" + String(LATITUDE, 6) + ",";
    json += "\"lon\":" + String(LONGITUDE, 6) + ",";
    json += "\"pin\":0,";
    json += "\"raw\":" + String(fakeRaw) + ",";
    json += "\"operating\":" + String(simulatedOperating ? "true" : "false");
    json += "}";

    Serial.println("Enviando:");
    Serial.println(json);

    int httpCode = http.POST(json);
    lastHttpCode = httpCode;

    String response = http.getString();

    Serial.print("HTTP code: ");
    Serial.println(httpCode);
    Serial.print("Response: ");
    Serial.println(response);

    http.end();
    drawScreen();

    return (httpCode > 0 && httpCode < 300);
}

// =========================
// SETUP / LOOP
// =========================
void setup() {
    Serial.begin(115200);
    delay(1000);
    Serial.println("Boot");

    u8g2.begin();
    u8g2.setContrast(255);

    randomSeed((uint32_t)micros());
    simulatedOperating = (random(0, 2) == 1);
    nextToggleIntervalMs = random(2000, 8000);

    drawScreen();
    connectWiFi();

    sendStatus();
    lastSendMs = millis();
    lastToggleMs = millis();
}

void loop() {
    if (WiFi.status() != WL_CONNECTED) {
        wifiConnected = false;
        static unsigned long lastRetry = 0;
        if (millis() - lastRetry >= WIFI_RETRY_MS) {
            lastRetry = millis();
            connectWiFi();
        }
    } else {
        wifiConnected = true;
    }

    updateRandomState();

    if (millis() - lastSendMs >= SEND_INTERVAL_MS) {
        sendStatus();
        lastSendMs = millis();
    }

    delay(50);
}