/** Heartbeats arrive every minute while the scanner answers. */
export function workerStatus(lastSeen: string | null | undefined, now = Date.now()): string {
  if (!lastSeen) return "No scanning worker has reported yet, so nothing is being processed.";
  const minutes = Math.floor((now - Date.parse(lastSeen)) / 60_000);
  return minutes < 5 ? "The scanning worker is running." : `The scanning worker has not reported for ${minutes} minutes.`;
}
