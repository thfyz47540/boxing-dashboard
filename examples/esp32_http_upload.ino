#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "你的WiFi名称";
const char* WIFI_PASSWORD = "你的WiFi密码";

const char* SERVER_URL = "https://your-boxing-dashboard.example.com/api/hit";
const char* INGEST_TOKEN = "";

void setup() {
  Serial.begin(115200);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println();
  Serial.println("WiFi connected");
}

void loop() {
  // TODO: Replace these demo values with ADS1234 + IMU real outputs.
  float f1 = 42.0;
  float f2 = 61.0;
  float f3 = 39.0;
  float f4 = 88.0;
  float total = f1 + f2 + f3 + f4;
  float x = (f2 + f4 - f1 - f3) / total;
  float y = (f3 + f4 - f1 - f2) / total;

  String line =
    "F1:" + String(f1, 1) +
    ",F2:" + String(f2, 1) +
    ",F3:" + String(f3, 1) +
    ",F4:" + String(f4, 1) +
    ",X:" + String(x, 2) +
    ",Y:" + String(y, 2) +
    ",TYPE:hook,QUALITY:good";

  uploadHit(line);
  delay(1000);
}

void uploadHit(const String& line) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi disconnected");
    return;
  }

  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "text/plain");

  if (strlen(INGEST_TOKEN) > 0) {
    http.addHeader("X-Ingest-Token", INGEST_TOKEN);
  }

  int code = http.POST(line);
  Serial.printf("POST %d: %s\n", code, line.c_str());
  http.end();
}
