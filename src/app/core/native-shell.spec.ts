import { detectNativeShell } from './native-shell';

describe('native shell', () => {
  it('detects the Capacitor app and the Play TWA', () => {
    expect(detectNativeShell('Mozilla/5.0 ... OdivonApp', '', false)).toBeTrue();
    expect(detectNativeShell('Mozilla/5.0', 'android-app://com.odivon.school', false)).toBeTrue();
    expect(detectNativeShell('Mozilla/5.0', 'https://google.com', false)).toBeFalse();
    expect(detectNativeShell('Mozilla/5.0', '', true)).toBeTrue();
  });
});
