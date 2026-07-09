# 智能拳击沙袋输出显示

这是一个无需安装前端依赖的本地网页仪表盘，用于显示 ESP32/ADS1234/IMU 系统输出。

## 运行

本地纯前端预览：

```powershell
python -m http.server 8080
```

然后用 Chrome 或 Edge 打开：

```text
http://localhost:8080/dashboard/
```

串口读取使用浏览器的 Web Serial API，需要 `localhost` 或 HTTPS 环境。

如果要使用方案B的云端实时通道，请在 `E:\PLC` 下运行：

```powershell
npm start
```

然后打开：

```text
http://localhost:8080/
```

云端部署和硬件上传接口见根目录的 `CLOUD_DEPLOY.md`。

## 支持的数据格式

每行一条数据，支持键值格式：

```text
F1:42,F2:61,F3:39,F4:88,TYPE:hook,QUALITY:good
F:126.5,X:-0.22,Y:0.31,TYPE:straight,QUALITY:pass
```

也支持 JSON：

```json
{"f":[18,44,27,36],"punch":"uppercut","quality":"bad"}
```

字段说明：

```text
F1/F2/F3/F4  四个力传感器，F1左下，F2右下，F3左上，F4右上
F 或 TOTAL    总力
X/Y           打击点坐标，X右为正，Y上为正
TYPE/PUNCH    拳种：straight/hook/uppercut 或 直拳/摆拳/上勾拳
QUALITY       good/pass/bad 或 优秀/合格/需改进
```

如果只有 `F1-F4`，网页会自动计算总力、X、Y、偏心距。  
如果只有 `F + X + Y`，网页会估算四点力值用于显示。
