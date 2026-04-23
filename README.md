# 天气预报移动端网页

这是一个移动端优先的天气页面，界面风格参考了你提供的截图。

## 功能

- 首次进入弹出定位权限说明
- 允许定位后按经纬度请求天气
- 页面常驻时每 15 分钟自动刷新
- 切回页面时如果数据过旧会自动补刷新
- MSN 接口不可用时自动显示演示数据，不会出现空白页面

## 运行方式

1. 在当前目录打开终端。
2. 设置 MSN 凭据：

```powershell
$env:MSN_API_KEY="你的 apiKey"
$env:MSN_OCID="你的 ocid"
```

3. 如果你的 MSN 上游地址与默认格式不同，可以额外设置：

```powershell
$env:MSN_UPSTREAM_TEMPLATE="https://api.msn.com/weather/overview?apikey=xxx&ocid=xxx&lat={lat}&lon={lon}&locale=zh-cn&units=metric"
```

4. 启动本地服务：

```powershell
node .\server.js
```

5. 浏览器打开：

```text
http://127.0.0.1:3000
```

## 说明

- 浏览器端不能稳定直接抓取 `https://www.msn.com/zh-cn/weather/forecast/` 这个展示页，所以这里加了一个本地代理。
- 当前 `server.js` 默认会尝试请求 `https://api.msn.com/weather/overview`。如果你的 MSN 实际接入地址不同，优先使用 `MSN_UPSTREAM_TEMPLATE`。
- 若不配置 MSN 凭据，页面仍能展示演示效果，方便你先看界面。
