const REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const STALE_THRESHOLD_MS = 5 * 60 * 1000;
const STORAGE_KEYS = {
  promptSeen: "weather-app-prompt-seen",
  position: "weather-app-last-position",
};

const appState = {
  loading: false,
  lastFetchAt: 0,
  currentPosition: null,
  refreshTimer: null,
  demoMode: false,
};

const dom = {
  permissionModal: document.querySelector("#permissionModal"),
  grantPermission: document.querySelector("#grantPermission"),
  dismissPermission: document.querySelector("#dismissPermission"),
  locateButton: document.querySelector("#locateButton"),
  refreshNow: document.querySelector("#refreshNow"),
  locationName: document.querySelector("#locationName"),
  todayLabel: document.querySelector("#todayLabel"),
  pm25Value: document.querySelector("#pm25Value"),
  uvSummary: document.querySelector("#uvSummary"),
  conditionText: document.querySelector("#conditionText"),
  tempRange: document.querySelector("#tempRange"),
  currentTemp: document.querySelector("#currentTemp"),
  feelsLike: document.querySelector("#feelsLike"),
  lastUpdated: document.querySelector("#lastUpdated"),
  hourlyList: document.querySelector("#hourlyList"),
  hourlyLine: document.querySelector("#hourlyLine"),
  hourlyArea: document.querySelector("#hourlyArea"),
  forecastList: document.querySelector("#forecastList"),
  metricFeels: document.querySelector("#metricFeels"),
  metricFeelsSummary: document.querySelector("#metricFeelsSummary"),
  heatBarIndicator: document.querySelector("#heatBarIndicator"),
  windArrow: document.querySelector("#windArrow"),
  windSpeed: document.querySelector("#windSpeed"),
  windScale: document.querySelector("#windScale"),
  windDirection: document.querySelector("#windDirection"),
  humidityValue: document.querySelector("#humidityValue"),
  humiditySummary: document.querySelector("#humiditySummary"),
  uvValue: document.querySelector("#uvValue"),
  uvLevel: document.querySelector("#uvLevel"),
  uvBarIndicator: document.querySelector("#uvBarIndicator"),
  visibilityValue: document.querySelector("#visibilityValue"),
  visibilitySummary: document.querySelector("#visibilitySummary"),
  pressureValue: document.querySelector("#pressureValue"),
  pressureSummary: document.querySelector("#pressureSummary"),
  pressureNeedle: document.querySelector("#pressureNeedle"),
  aqiRing: document.querySelector("#aqiRing"),
  aqiValue: document.querySelector("#aqiValue"),
  aqiLevel: document.querySelector("#aqiLevel"),
  pollutantList: document.querySelector("#pollutantList"),
  sunriseValue: document.querySelector("#sunriseValue"),
  sunsetValue: document.querySelector("#sunsetValue"),
  moonriseValue: document.querySelector("#moonriseValue"),
  moonsetValue: document.querySelector("#moonsetValue"),
  sunMarker: document.querySelector("#sunMarker"),
  sunSummary: document.querySelector("#sunSummary"),
  statusMessage: document.querySelector("#statusMessage"),
};

const templateRefs = {
  hourly: document.querySelector("#hourlyItemTemplate"),
  forecast: document.querySelector("#forecastItemTemplate"),
  pollutant: document.querySelector("#pollutantTemplate"),
};

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  renderWeather(createDemoWeather("正在准备天气面板"));
  boot();
});

function bindEvents() {
  dom.grantPermission.addEventListener("click", async () => {
    hidePermissionModal();
    localStorage.setItem(STORAGE_KEYS.promptSeen, "true");
    await requestLocationAndRefresh({ forcePrompt: true });
  });

  dom.dismissPermission.addEventListener("click", () => {
    hidePermissionModal();
    localStorage.setItem(STORAGE_KEYS.promptSeen, "true");
    renderStatus("你可以稍后点击“重新定位”获取当前位置天气。");
  });

  dom.locateButton.addEventListener("click", async () => {
    await requestLocationAndRefresh({ forcePrompt: true });
  });

  dom.refreshNow.addEventListener("click", async () => {
    await refreshWeather({ forceLocation: false });
  });

  document.addEventListener("visibilitychange", async () => {
    if (document.hidden) {
      return;
    }

    if (Date.now() - appState.lastFetchAt > STALE_THRESHOLD_MS) {
      await refreshWeather({ forceLocation: false });
    }
  });
}

async function boot() {
  const savedPosition = loadStoredPosition();
  if (savedPosition) {
    appState.currentPosition = savedPosition;
  }

  dom.todayLabel.textContent = formatDateLabel(new Date());
  scheduleRefresh();

  if (!localStorage.getItem(STORAGE_KEYS.promptSeen)) {
    showPermissionModal();
    if (savedPosition) {
      await fetchAndRenderWeather(savedPosition);
    }
    return;
  }

  await refreshWeather({ forceLocation: !savedPosition });
}

async function refreshWeather({ forceLocation }) {
  if (appState.loading) {
    return;
  }

  if (forceLocation || !appState.currentPosition) {
    await requestLocationAndRefresh({ forcePrompt: false });
    return;
  }

  await fetchAndRenderWeather(appState.currentPosition);
}

async function requestLocationAndRefresh({ forcePrompt }) {
  renderStatus("正在获取当前位置...");

  try {
    const position = await getCurrentPosition({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    const coords = {
      lat: round(position.coords.latitude, 4),
      lon: round(position.coords.longitude, 4),
    };
    appState.currentPosition = coords;
    savePosition(coords);
    await fetchAndRenderWeather(coords);
  } catch (error) {
    if (forcePrompt) {
      showPermissionModal();
    }
    handleLocationFailure(error);
  }
}

async function fetchAndRenderWeather({ lat, lon }) {
  appState.loading = true;
  dom.refreshNow.disabled = true;
  dom.locateButton.disabled = true;
  renderStatus("正在同步天气数据...");

  try {
    const response = await fetch(`/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, {
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const failure = await safeParseJson(response);
      throw new Error(failure.error || "天气服务暂时不可用");
    }

    const raw = await response.json();
    const normalized = normalizeWeatherPayload(raw, { lat, lon });
    renderWeather(normalized);
    appState.lastFetchAt = Date.now();
    appState.demoMode = false;
    renderStatus(`已根据定位更新天气 · ${lat}, ${lon}`);
  } catch (error) {
    appState.demoMode = true;
    const demo = createDemoWeather(error.message);
    renderWeather(demo);
    renderStatus(`当前展示演示数据：${error.message}`);
  } finally {
    appState.loading = false;
    dom.refreshNow.disabled = false;
    dom.locateButton.disabled = false;
  }
}

function handleLocationFailure(error) {
  const messageMap = {
    1: "你拒绝了定位权限，请点击“重新定位”再次授权。",
    2: "无法获取当前位置，请检查定位服务是否开启。",
    3: "定位超时，请稍后重试。",
  };
  const message = messageMap[error.code] || "定位失败，请稍后重试。";
  renderStatus(message);
}

function renderWeather(data) {
  dom.locationName.textContent = data.locationName;
  dom.todayLabel.textContent = data.todayLabel;
  dom.pm25Value.textContent = data.air.pm25Text;
  dom.uvSummary.textContent = data.uv.summary;
  dom.conditionText.textContent = data.current.condition;
  dom.tempRange.textContent = `${formatTemp(data.current.low)} ~ ${formatTemp(data.current.high)}`;
  dom.currentTemp.textContent = Math.round(data.current.temp);
  dom.feelsLike.textContent = formatTemp(data.current.feelsLike);
  dom.lastUpdated.textContent = `更新于 ${data.lastUpdatedLabel}`;

  dom.metricFeels.textContent = formatTemp(data.current.feelsLike);
  dom.metricFeelsSummary.textContent = data.current.feelsSummary;
  dom.heatBarIndicator.style.left = `${clamp(((data.current.feelsLike + 10) / 50) * 100, 4, 96)}%`;

  dom.windSpeed.textContent = `${Math.round(data.wind.speed)}`;
  dom.windScale.textContent = `${data.wind.scale}级`;
  dom.windDirection.textContent = data.wind.direction;
  dom.windArrow.style.transform = `translateX(-50%) rotate(${data.wind.angle}deg)`;

  dom.humidityValue.textContent = `${Math.round(data.humidity.value)}%`;
  dom.humiditySummary.textContent = data.humidity.summary;

  dom.uvValue.textContent = `${data.uv.index}级`;
  dom.uvLevel.textContent = data.uv.summary;
  dom.uvBarIndicator.style.left = `${clamp((data.uv.index / 12) * 100, 4, 96)}%`;

  dom.visibilityValue.textContent = `${Math.round(data.visibility.value)} km`;
  dom.visibilitySummary.textContent = data.visibility.summary;

  dom.pressureValue.textContent = `${Math.round(data.pressure.value)} hPa`;
  dom.pressureSummary.textContent = data.pressure.summary;
  dom.pressureNeedle.style.transform = `translateX(-50%) rotate(${mapRange(data.pressure.value, 960, 1045, -80, 80)}deg)`;

  renderHourly(data.hourly);
  renderForecast(data.daily);
  renderAirQuality(data.air);
  renderSun(data.sun);
}

function renderHourly(hourlyItems) {
  dom.hourlyList.innerHTML = "";

  const points = hourlyItems.map((item, index) => {
    const x = hourlyItems.length === 1 ? 160 : (index / (hourlyItems.length - 1)) * 300 + 10;
    const temps = hourlyItems.map((entry) => entry.temp);
    const min = Math.min(...temps);
    const max = Math.max(...temps);
    const y = max === min ? 46 : 70 - ((item.temp - min) / (max - min)) * 44;
    return { x, y };
  });

  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L310 92 L10 92 Z`;

  dom.hourlyLine.setAttribute("d", linePath);
  dom.hourlyArea.setAttribute("d", areaPath);

  hourlyItems.forEach((item) => {
    const fragment = templateRefs.hourly.content.cloneNode(true);
    fragment.querySelector(".hourly-time").textContent = item.timeLabel;
    fragment.querySelector(".hourly-icon").textContent = conditionIcon(item.condition);
    fragment.querySelector(".hourly-temp").textContent = formatTemp(item.temp);
    dom.hourlyList.appendChild(fragment);
  });
}

function renderForecast(dailyItems) {
  dom.forecastList.innerHTML = "";

  dailyItems.forEach((item) => {
    const fragment = templateRefs.forecast.content.cloneNode(true);
    fragment.querySelector(".forecast-date").textContent = item.dateLabel;
    fragment.querySelector(".forecast-weekday").textContent = item.weekday;
    fragment.querySelector(".forecast-icon").textContent = conditionIcon(item.condition);
    fragment.querySelector(".forecast-condition").textContent = item.condition;
    fragment.querySelector(".forecast-range").textContent = `${formatTemp(item.low)} ${formatTemp(item.high)}`;
    dom.forecastList.appendChild(fragment);
  });
}

function renderAirQuality(air) {
  const circumference = 289;
  const ratio = clamp(air.aqi / 150, 0, 1);
  dom.aqiRing.style.strokeDashoffset = `${circumference * (1 - ratio)}`;
  dom.aqiValue.textContent = Math.round(air.aqi);
  dom.aqiLevel.textContent = air.summary;

  dom.pollutantList.innerHTML = "";
  air.pollutants.forEach((item) => {
    const fragment = templateRefs.pollutant.content.cloneNode(true);
    fragment.querySelector(".pollutant-label").textContent = item.label;
    fragment.querySelector(".pollutant-value").textContent = String(item.value);
    fragment.querySelector(".pollutant-bar span").style.width = `${clamp((item.value / item.max) * 100, 6, 100)}%`;
    dom.pollutantList.appendChild(fragment);
  });
}

function renderSun(sun) {
  dom.sunriseValue.textContent = sun.sunrise;
  dom.sunsetValue.textContent = sun.sunset;
  dom.moonriseValue.textContent = sun.moonrise;
  dom.moonsetValue.textContent = sun.moonset;
  dom.sunSummary.textContent = sun.summary;

  const progress = clamp(sun.progress, 0, 1);
  const x = 18 + progress * 252;
  const arcHeight = 76;
  const peak = 18;
  const y = peak + Math.sin(Math.PI * progress) * arcHeight;
  dom.sunMarker.style.left = `${x}px`;
  dom.sunMarker.style.top = `${96 - y}px`;
  dom.sunMarker.textContent = progress > 0.15 && progress < 0.85 ? "☀" : "☾";
}

function normalizeWeatherPayload(raw, coords) {
  const source = raw.data || raw.weather || raw;
  const current = pickFirstObject(
    raw.current,
    raw.currentWeather,
    raw.currentConditions,
    source.current,
    source.currentWeather,
    source.currentConditions,
    source.observation
  );
  const daily = pickFirstArray(raw.dailyForecasts, raw.daily, raw.forecasts, source.dailyForecasts, source.daily, source.forecasts);
  const hourly = pickFirstArray(raw.hourlyForecasts, raw.hourly, source.hourlyForecasts, source.hourly);
  const air = pickFirstObject(raw.airQuality, raw.air, source.airQuality, source.air);
  const astronomy = pickFirstObject(raw.astronomy, raw.sunMoon, source.astronomy, source.sunMoon);
  const location = pickFirstObject(raw.location, source.location, source.place) || {};

  const today = daily[0] || {};
  const now = current || today;
  const updatedAt = new Date(pickFirstValue(raw.updatedAt, raw.lastUpdated, source.updatedAt, source.lastUpdated, Date.now()));

  return {
    locationName: pickFirstValue(location.name, location.displayName, raw.city, `${coords.lat}, ${coords.lon}`),
    todayLabel: formatDateLabel(updatedAt),
    lastUpdatedLabel: formatTime(updatedAt),
    current: {
      condition: normalizeCondition(pickFirstValue(now.phrase, now.condition, now.summary, today.condition, "多云")),
      temp: numberOr(now.temperature, now.temp, now.currentTemp, 12),
      feelsLike: numberOr(now.feelsLike, now.apparentTemperature, now.realFeel, 10),
      high: numberOr(today.high, today.max, today.maxTemp, now.high, 15),
      low: numberOr(today.low, today.min, today.minTemp, now.low, 9),
      feelsSummary: describeFeelsLike(numberOr(now.feelsLike, 10)),
    },
    hourly: normalizeHourly(hourly),
    daily: normalizeDaily(daily),
    wind: {
      speed: numberOr(now.windSpeed, now.windKph, 3),
      scale: windScale(numberOr(now.windSpeed, now.windKph, 3)),
      direction: pickFirstValue(now.windDirection, now.windDir, "东北风"),
      angle: windAngle(pickFirstValue(now.windDirection, now.windDir, "东北风")),
    },
    humidity: {
      value: numberOr(now.humidity, 84),
      summary: describeHumidity(numberOr(now.humidity, 84)),
    },
    uv: {
      index: numberOr(now.uvIndex, air.uv, 1),
      summary: uvSummary(numberOr(now.uvIndex, air.uv, 1)),
    },
    visibility: {
      value: numberOr(now.visibility, 30),
      summary: describeVisibility(numberOr(now.visibility, 30)),
    },
    pressure: {
      value: numberOr(now.pressure, now.pressureMb, 1007),
      summary: describePressure(numberOr(now.pressure, now.pressureMb, 1007)),
    },
    air: {
      aqi: numberOr(air.aqi, air.index, 29),
      summary: airSummary(numberOr(air.aqi, air.index, 29)),
      pm25Text: String(numberOr(air.pm25, 9)),
      pollutants: normalizePollutants(air),
    },
    sun: normalizeSun(astronomy, updatedAt),
  };
}

function normalizeHourly(hourly) {
  const safeHourly = Array.isArray(hourly) && hourly.length ? hourly.slice(0, 5) : [];
  if (!safeHourly.length) {
    return createDemoWeather().hourly;
  }

  return safeHourly.map((item, index) => {
    const rawTime = pickFirstValue(item.time, item.validTime, item.dateTime, new Date(Date.now() + index * 7200000).toISOString());
    const date = new Date(rawTime);
    return {
      timeLabel: Number.isNaN(date.getTime()) ? `${index * 2}:00` : formatHour(date),
      condition: normalizeCondition(pickFirstValue(item.phrase, item.condition, item.summary, "晴")),
      temp: numberOr(item.temperature, item.temp, 12 + index),
    };
  });
}

function normalizeDaily(daily) {
  const safeDaily = Array.isArray(daily) && daily.length ? daily.slice(0, 7) : [];
  if (!safeDaily.length) {
    return createDemoWeather().daily;
  }

  return safeDaily.map((item, index) => {
    const rawDate = pickFirstValue(item.date, item.validDate, item.time, new Date(Date.now() + index * 86400000).toISOString());
    const date = new Date(rawDate);
    return {
      dateLabel: formatDay(date),
      weekday: weekdayLabel(index, date),
      condition: normalizeCondition(pickFirstValue(item.phrase, item.condition, item.summary, "多云")),
      low: numberOr(item.low, item.min, item.minTemp, 9 + index),
      high: numberOr(item.high, item.max, item.maxTemp, 15 + index),
    };
  });
}

function normalizePollutants(air) {
  return [
    { label: "PM2.5", value: numberOr(air.pm25, 9), max: 75 },
    { label: "PM10", value: numberOr(air.pm10, 26), max: 150 },
    { label: "SO₂", value: numberOr(air.so2, 6), max: 50 },
    { label: "CO", value: numberOr(air.co, 0.6), max: 10 },
  ];
}

function normalizeSun(astronomy, now) {
  const sunrise = pickFirstValue(astronomy.sunrise, astronomy.sunRise, "05:29");
  const sunset = pickFirstValue(astronomy.sunset, astronomy.sunSet, "18:40");
  const moonrise = pickFirstValue(astronomy.moonrise, astronomy.moonRise, "10:21");
  const moonset = pickFirstValue(astronomy.moonset, astronomy.moonSet, "01:06");
  const progress = daylightProgress(now, sunrise, sunset);

  return {
    sunrise,
    sunset,
    moonrise,
    moonset,
    summary: progress > 0 && progress < 1 ? "白天进行中" : "夜间时段",
    progress,
  };
}

function createDemoWeather(reason = "MSN 天气接口尚未配置，当前为演示数据。") {
  const now = new Date();
  return {
    locationName: "雨山区",
    todayLabel: formatDateLabel(now),
    lastUpdatedLabel: formatTime(now),
    current: {
      condition: "多云",
      temp: 12,
      feelsLike: 10,
      high: 15,
      low: 9,
      feelsSummary: "微凉",
    },
    hourly: [
      { timeLabel: "现在", condition: "多云", temp: 12 },
      { timeLabel: "00:00", condition: "晴", temp: 11 },
      { timeLabel: "02:00", condition: "晴", temp: 10 },
      { timeLabel: "04:00", condition: "晴", temp: 10 },
      { timeLabel: "05:28", condition: "日出", temp: 10 },
    ],
    daily: [
      { dateLabel: "04/23", weekday: "今天", condition: "小雨", low: 9, high: 15 },
      { dateLabel: "04/24", weekday: "明天", condition: "晴", low: 12, high: 23 },
      { dateLabel: "04/25", weekday: "周六", condition: "多云", low: 13, high: 25 },
      { dateLabel: "04/26", weekday: "周日", condition: "晴", low: 18, high: 27 },
      { dateLabel: "04/27", weekday: "周一", condition: "多云", low: 17, high: 28 },
      { dateLabel: "04/28", weekday: "周二", condition: "阵雨", low: 15, high: 23 },
      { dateLabel: "04/29", weekday: "周三", condition: "阵雨", low: 15, high: 23 },
    ],
    wind: {
      speed: 1,
      scale: 1,
      direction: "西北风",
      angle: 315,
    },
    humidity: {
      value: 84,
      summary: "潮湿",
    },
    uv: {
      index: 1,
      summary: "最弱",
    },
    visibility: {
      value: 30,
      summary: "好",
    },
    pressure: {
      value: 1007,
      summary: "平均",
    },
    air: {
      aqi: 29,
      summary: "优",
      pm25Text: "9",
      pollutants: [
        { label: "PM2.5", value: 9, max: 75 },
        { label: "PM10", value: 26, max: 150 },
        { label: "SO₂", value: 6, max: 50 },
        { label: "CO", value: 0, max: 10 },
      ],
    },
    sun: {
      sunrise: "05:29",
      sunset: "18:40",
      moonrise: "10:21",
      moonset: "明天 01:06",
      summary: reason,
      progress: 0.84,
    },
  };
}

function showPermissionModal() {
  dom.permissionModal.classList.remove("hidden");
}

function hidePermissionModal() {
  dom.permissionModal.classList.add("hidden");
}

function renderStatus(message) {
  dom.statusMessage.textContent = message;
}

function scheduleRefresh() {
  clearInterval(appState.refreshTimer);
  appState.refreshTimer = setInterval(() => {
    refreshWeather({ forceLocation: false });
  }, REFRESH_INTERVAL_MS);
}

function loadStoredPosition() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.position);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function savePosition(coords) {
  localStorage.setItem(STORAGE_KEYS.position, JSON.stringify(coords));
}

function getCurrentPosition(options) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("当前浏览器不支持定位。"));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function safeParseJson(response) {
  return response
    .json()
    .catch(() => ({ error: `${response.status} ${response.statusText}` }));
}

function pickFirstValue(...values) {
  return values.find((item) => item !== undefined && item !== null && item !== "");
}

function pickFirstObject(...values) {
  return values.find((item) => item && typeof item === "object" && !Array.isArray(item));
}

function pickFirstArray(...values) {
  return values.find((item) => Array.isArray(item));
}

function numberOr(...values) {
  for (const value of values) {
    const number = Number.parseFloat(value);
    if (Number.isFinite(number)) {
      return number;
    }
  }
  return 0;
}

function normalizeCondition(value) {
  const text = String(value).trim();
  if (!text) {
    return "多云";
  }
  return text;
}

function conditionIcon(condition) {
  if (/雷/.test(condition)) return "⛈";
  if (/雪/.test(condition)) return "❄";
  if (/雨/.test(condition)) return "🌧";
  if (/雾|霾/.test(condition)) return "🌫";
  if (/云|阴/.test(condition)) return "☁";
  if (/日出/.test(condition)) return "🌅";
  if (/夜|月/.test(condition)) return "🌙";
  return "☀";
}

function formatTemp(value) {
  return `${Math.round(value)}°`;
}

function formatDateLabel(date) {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  return formatter.format(date).replace(/\//g, "/");
}

function formatTime(date) {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatHour(date) {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatDay(date) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function weekdayLabel(index, date) {
  if (index === 0) return "今天";
  if (index === 1) return "明天";
  return new Intl.DateTimeFormat("zh-CN", { weekday: "short" }).format(date);
}

function windScale(speedKph) {
  return clamp(Math.round(speedKph / 5), 0, 12);
}

function windAngle(direction) {
  const map = {
    北风: 0,
    东北风: 45,
    东风: 90,
    东南风: 135,
    南风: 180,
    西南风: 225,
    西风: 270,
    西北风: 315,
  };
  return map[direction] ?? 45;
}

function describeFeelsLike(value) {
  if (value <= 5) return "偏冷";
  if (value <= 15) return "微凉";
  if (value <= 26) return "舒适";
  if (value <= 32) return "偏热";
  return "闷热";
}

function describeHumidity(value) {
  if (value < 35) return "干燥";
  if (value < 65) return "适中";
  return "潮湿";
}

function describeVisibility(value) {
  if (value < 5) return "较差";
  if (value < 15) return "一般";
  return "好";
}

function describePressure(value) {
  if (value < 985) return "偏低";
  if (value > 1025) return "偏高";
  return "平均";
}

function uvSummary(value) {
  if (value <= 2) return "最弱";
  if (value <= 5) return "较弱";
  if (value <= 7) return "中等";
  if (value <= 10) return "较强";
  return "很强";
}

function airSummary(aqi) {
  if (aqi <= 50) return "优";
  if (aqi <= 100) return "良";
  if (aqi <= 150) return "轻度污染";
  if (aqi <= 200) return "中度污染";
  return "重度污染";
}

function daylightProgress(now, sunriseText, sunsetText) {
  const sunrise = parseClockTime(sunriseText, now);
  const sunset = parseClockTime(sunsetText, now);

  if (!sunrise || !sunset || sunset <= sunrise) {
    return 0.5;
  }

  if (now <= sunrise) return 0;
  if (now >= sunset) return 1;
  return (now - sunrise) / (sunset - sunrise);
}

function parseClockTime(value, baseDate) {
  const match = String(value).match(/(\d{1,2}):(\d{2})/);
  if (!match) {
    return null;
  }
  const parsed = new Date(baseDate);
  parsed.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return parsed;
}

function mapRange(value, inMin, inMax, outMin, outMax) {
  const ratio = clamp((value - inMin) / (inMax - inMin), 0, 1);
  return outMin + ratio * (outMax - outMin);
}

function round(value, precision) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
