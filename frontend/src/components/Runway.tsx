import { PlaneMark } from "./Logo";

/** Progress toward "Cleared" drawn as a plane rolling down a runway, leaving its contrail. */
export function Runway({ progressBps, cleared }: { progressBps: number; cleared: boolean }) {
  const percent = Math.min(100, Math.max(0, progressBps / 100));
  return (
    <div
      className={`runway${cleared ? " cleared" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      aria-label="Progress toward Cleared"
    >
      <div className="track" />
      <div className="trail" style={{ width: `${percent}%` }} />
      <div className="plane" style={{ left: `calc(17px + (100% - 34px) * ${percent / 100})` }}>
        <PlaneMark size={34} angle={90} />
      </div>
    </div>
  );
}
