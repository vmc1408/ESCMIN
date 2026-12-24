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
