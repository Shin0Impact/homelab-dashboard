import React, { useState, useEffect, useRef } from "react";
import { useLogoPlate } from "../lib/logoTone";
import {
  Bot,
  Cctv,
  Clapperboard,
  Container,
  Download,
  Image as ImageIcon,
  Music,
  ScanSearch,
  ShieldCheck,
  Workflow,
} from "lucide-react";

export const ICONS = {
  container: Container,
  image: ImageIcon,
  cctv: Cctv,
  shield: ShieldCheck,
  workflow: Workflow,
  bot: Bot,
  music: Music,
  search: ScanSearch,
  download: Download,
  video: Clapperboard,
};

export const CATEGORY_STYLES = {
  AI: "bg-chart-3/20 text-chart-3 border-chart-3/30",
  Media: "bg-chart-5/20 text-chart-5 border-chart-5/30",
  Infra: "bg-chart-1/20 text-chart-1 border-chart-1/30",
  Network: "bg-chart-2/20 text-chart-2 border-chart-2/30",
  Automation: "bg-chart-4/20 text-chart-4 border-chart-4/30",
  Downloads: "bg-chart-2/20 text-chart-2 border-chart-2/30",
  "Files & Photos": "bg-chart-3/20 text-chart-3 border-chart-3/30",
  Security: "bg-destructive/15 text-destructive border-destructive/30",
  "Smart Home": "bg-chart-4/20 text-chart-4 border-chart-4/30",
  Monitoring: "bg-chart-1/20 text-chart-1 border-chart-1/30",
  Productivity: "bg-chart-5/20 text-chart-5 border-chart-5/30",
  Tools: "bg-chart-2/20 text-chart-2 border-chart-2/30",
};

export const glass =
  "border border-border bg-card";

// The icon library does not have every app. When the guessed logo is missing, the same
// name is tried in the larger selfh.st collection before the plain icon is shown.
export function iconCandidates(url) {
  if (!url) return [];
  const m = /homarr-labs\/dashboard-icons\/(png|svg)\/([^/?#]+)\.(?:png|svg)$/.exec(url);
  return m ? [url, `https://cdn.jsdelivr.net/gh/selfhst/icons/${m[1]}/${m[2]}.${m[1]}`] : [url];
}

export function ServiceIcon({ service, className = "h-9 w-9" }) {
  const [step, setStep] = useState(0);
  const FallbackIcon = ICONS[service?.icon] || Container;
  const src = iconCandidates(service?.iconUrl)[step];

  useEffect(() => { setStep(0); }, [service?.iconUrl]);
  const plate = useLogoPlate(src);

  if (src) {
    return (
      <img
        src={src}
        alt={service.name}
        className={`${className} object-contain ${plate?.border ? "box-border" : "p-0.5"}`}
        style={plate}
        onError={() => setStep((n) => n + 1)}
      />
    );
  }

  return <FallbackIcon className={className} />;
}

// A logo from the icon CDN, with the same contrast plate as ServiceIcon.
// When neither collection has a logo for the app, a letter tile stands in.
export function StoreLogo({ src: first, name = "", className = "h-9 w-9" }) {
  const [step, setStep] = useState(0);
  const src = iconCandidates(first)[step];
  const plate = useLogoPlate(src);
  useEffect(() => { setStep(0); }, [first]);
  if (!src) {
    return (
      <span className={`${className} flex shrink-0 items-center justify-center rounded-lg bg-primary/15 text-sm font-semibold text-primary`}>
        {name.charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className={`${className} shrink-0 rounded-lg object-contain`}
      style={plate}
      onError={() => setStep((n) => n + 1)}
    />
  );
}

// A status LED: lit green when up, red when down. No pulsing animation.
export function StatusDot({ online }) {
  return (
    <span
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${
        online
          ? "bg-chart-2 shadow-[0_0_6px_var(--color-chart-2)]"
          : "bg-destructive/80"
      }`}
    />
  );
}

export function CategoryTag({ category }) {
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-1.5 py-px text-xs font-medium ${
        CATEGORY_STYLES[category] || "bg-secondary/80 text-foreground border-border"
      }`}
    >
      {category}
    </span>
  );
}

export function useDynamicPolling(callback) {
  const [intervalTime, setIntervalTime] = useState(() => {
    return (Number(localStorage.getItem("homelab_refresh")) || 10) * 1000;
  });

  useEffect(() => {
    const handleSettingsChange = () => {
      const savedRefresh = Number(localStorage.getItem("homelab_refresh")) || 10;
      setIntervalTime(savedRefresh * 1000);
    };

    window.addEventListener("homelab_settings_updated", handleSettingsChange);
    return () => window.removeEventListener("homelab_settings_updated", handleSettingsChange);
  }, []);

  // Keep the latest callback in a ref. Using it as an effect dependency
  // restarted the timer on every render, so polling could silently stall.
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (callbackRef.current) callbackRef.current();
    }, intervalTime);
    return () => clearInterval(timer);
  }, [intervalTime]);
}