export const rate = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB/s` : b >= 1024 ? `${Math.round(b / 1024)} KB/s` : b > 0 ? `${Math.round(b)} B/s` : "0")

export const CHART_COLORS = {
  cpu: "#00d8d6",
  network: "#10b981",
  upload: "#f59e0b",
  memory: "#a855f7",
}

export const PIE_COLORS = ["#a855f7", "#22c55e", "#3b82f6", "#f59e0b", "#ec4899"]

export const glass =
  "border border-border bg-card"

export const tooltipStyle = {
  backgroundColor: "#121217",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: "0.75rem",
  fontSize: "12px",
  color: "#f3f4f6",
}
