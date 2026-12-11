const skyPhases = [
  { hour: 21, name: "night" },
  { hour: 19, name: "blue-hour" },
  { hour: 18, name: "sunset" },
  { hour: 16, name: "golden-hour" },
  { hour: 8, name: "daylight" },
  { hour: 5, name: "dawn" },
];

export function startDaylightTheme() {
  const root = document.documentElement;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

  function updateTheme() {
    const hour = new Date().getHours();
    const phase = skyPhases.find((phase) => hour >= phase.hour)?.name ?? "night";
    if (phase === root.dataset.skyPhase) return;

    root.dataset.skyPhase = phase;
    if (themeColor) {
      themeColor.content = getComputedStyle(root).getPropertyValue("--bg-app").trim();
    }
  }

  function scheduleUpdate() {
    updateTheme();
    window.setTimeout(scheduleUpdate, 60_000 - (Date.now() % 60_000));
  }

  scheduleUpdate();
  document.addEventListener("visibilitychange", updateTheme);
  window.addEventListener("focus", updateTheme);
}
