# Boxing Dashboard

智能拳击沙袋实时数据显示网页。

## 本地运行

```powershell
npm start
```

打开：

```text
http://localhost:8080/
```

测试上传一条击打数据：

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/hit -ContentType text/plain -Body "F1:42,F2:61,F3:39,F4:88,TYPE:hook,QUALITY:good"
```

## 公网部署

部署方案见：

```text
CLOUD_DEPLOY.md
```

ESP32 上传示例见：

```text
examples/esp32_http_upload.ino
```

