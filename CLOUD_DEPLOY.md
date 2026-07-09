# 方案B：公网网页 + 云端实时数据

本项目现在可以按下面的数据链路运行：

```text
ESP32 / PC调试脚本
        |
        | HTTP POST /api/hit
        v
公网 Node 服务器
        |
        | SSE /events
        v
浏览器网页仪表盘
```

## 本地验证

在 `E:\PLC` 目录运行：

```powershell
npm start
```

打开：

```text
http://localhost:8080/
```

另开一个 PowerShell，模拟硬件上传：

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/hit -ContentType text/plain -Body "F1:42,F2:61,F3:39,F4:88,TYPE:hook,QUALITY:good"
```

网页会实时刷新总力、坐标、热力图、拳种和质量。

## 部署到公网

选择任意支持 Node.js 的云平台即可。部署参数一般填：

```text
Build Command: npm install
Start Command: npm start
Port: 使用平台自动注入的 PORT 环境变量
```

本项目没有第三方依赖，`npm install` 只是让平台识别 Node 项目。

部署成功后，你会得到公网地址，例如：

```text
https://your-boxing-dashboard.example.com/
```

浏览器打开这个地址即可查看仪表盘。硬件端上传地址为：

```text
https://your-boxing-dashboard.example.com/api/hit
```

## 上传数据格式

推荐每次击打一行文本：

```text
F1:42,F2:61,F3:39,F4:88,X:0.18,Y:0.22,TYPE:hook,QUALITY:good
```

也可以发送 JSON 字符串：

```json
{"f":[42,61,39,88],"punch":"hook","quality":"good"}
```

字段兼容：

```text
F1/F2/F3/F4  四个力传感器
F 或 TOTAL    总力
X/Y           打击点坐标
TYPE/PUNCH    straight/hook/uppercut 或 直拳/摆拳/上勾拳
QUALITY       good/pass/bad 或 优秀/合格/需改进
```

如果只上传 `F1-F4`，网页会自动计算总力、X、Y、偏心距。

## 安全 token

公网接口默认任何人知道地址都能上传测试数据。正式展示时建议设置环境变量：

```text
INGEST_TOKEN=自定义一串密码
```

设置后，上传请求必须带请求头：

```text
X-Ingest-Token: 自定义一串密码
```

PowerShell 示例：

```powershell
Invoke-RestMethod -Method Post -Uri https://your-boxing-dashboard.example.com/api/hit -Headers @{"X-Ingest-Token"="自定义一串密码"} -ContentType text/plain -Body "F1:42,F2:61,F3:39,F4:88,TYPE:hook,QUALITY:good"
```

## 静态网页和云端分开部署

如果网页部署在 GitHub Pages，云端 API 部署在另一个地址，可以这样打开网页：

```text
https://你的用户名.github.io/boxing-dashboard/?api=https://your-api.example.com
```

网页会使用 `api` 参数指定的服务器接收实时数据。
