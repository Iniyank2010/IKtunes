export interface IKtunesDesktopAuthBridge {
  startGoogleSignIn: () => Promise<string>;
}

declare global {
  interface Window {
    iktunesDesktopAuth?: IKtunesDesktopAuthBridge;
  }
}

export {};
