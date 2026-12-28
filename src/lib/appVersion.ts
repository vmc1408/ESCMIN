import { useEffect, useState } from 'react';

const rawVersion = typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__
  ? __APP_VERSION__
  : '2.0.1';

export const APP_VERSION = rawVersion;
export const APP_VERSION_LABEL = `V${rawVersion}`;

export const APP_BUILD_TIME = typeof __APP_BUILD_TIME__ !== 'undefined' && __APP_BUILD_TIME__
  ? __APP_BUILD_TIME__
  : '';

export const APP_FULL_VERSION_LABEL = APP_BUILD_TIME
  ? `${APP_VERSION_LABEL} • ${APP_BUILD_TIME}`
  : APP_VERSION_LABEL;

export function useAppVersion() {
  const [version, setVersion] = useState(APP_VERSION);
  const [buildTime, setBuildTime] = useState(APP_BUILD_TIME);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let active = true;
    fetch('/api/version', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (typeof data.version === 'string' && data.version.trim()) {
          setVersion(data.version.trim());
        }
        if (typeof data.updatedAt === 'string' && data.updatedAt.trim()) {
          setBuildTime(data.updatedAt.trim());
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const versionLabel = `V${version}`;
  const fullVersionLabel = buildTime ? `${versionLabel} • ${buildTime}` : versionLabel;

  return { version, versionLabel, buildTime, fullVersionLabel };
}
