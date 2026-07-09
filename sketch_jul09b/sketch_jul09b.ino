void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("ESP32-S3 compile test");
}

void loop() {
  Serial.println("OK");
  delay(1000);
}
