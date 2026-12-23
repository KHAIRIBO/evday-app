import app from '../../app.json';

/** What this phone runs. The server names the newest one (see AppState.update). */
export const APP_VERSION: string = app.expo.version;
export const APP_BUILD: number = app.expo.android.versionCode;
