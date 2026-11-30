export const isOnline = (s) => s.online || s.status === "online" || s.state === "running"
export const isFavorite = (s) => Boolean(s.is_favorite || s.favorite)
