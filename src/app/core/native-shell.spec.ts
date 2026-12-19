import { detectNativeShell, isEmbeddedApp } from './native-shell';

describe('native shell', () => {
  it('detects the Capacitor app and the Play TWA', () => {
    expect(detectNativeShell('Mozilla/5.0 ... OdivonApp', '', false)).toBeTrue();
    expect(detectNativeShell('Mozilla/5.0', 'android-app://com.odivon.school', false)).toBeTrue();
    expect(detectNativeShell('Mozilla/5.0', 'https://google.com', false)).toBeFalse();
    expect(detectNativeShell('Mozilla/5.0', '', true)).toBeTrue();
  });

  it('detects only the React Native app as embedded', () => {
    expect(isEmbeddedApp('Mozilla/5.0 ... OdivonApp OdivonMobile')).toBeTrue();
    expect(isEmbeddedApp('Mozilla/5.0 ... OdivonApp')).toBeFalse();
    expect(isEmbeddedApp('Mozilla/5.0 Chrome')).toBeFalse();
  });
});
