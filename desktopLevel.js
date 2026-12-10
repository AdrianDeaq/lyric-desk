// The riskiest part of the project, kept in one file on purpose.
// pinToDesktopLevel(win) puts the window ABOVE the wallpaper/desktop icons
// but BELOW every normal window, while keeping it clickable.

let winPin = null;
let macPin = null;

function pinToDesktopLevel(win) {
  try {
    if (process.platform === 'win32') {
      winPin = winPin || makeWindowsPin();
      winPin(win);
    } else if (process.platform === 'darwin') {
      macPin = macPin || makeMacPin();
      macPin(win);
    }
  } catch (err) {
    console.error('[desktopLevel] failed:', err);
  }
}

// ---------- Windows: SetWindowPos(HWND_BOTTOM) ----------
function makeWindowsPin() {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const SetWindowPos = user32.func(
    'bool __stdcall SetWindowPos(intptr_t hWnd, intptr_t after, int x, int y, int cx, int cy, uint32 flags)'
  );
  const HWND_BOTTOM = 1;
  const SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10;

  return (win) => {
    const buf = win.getNativeWindowHandle();
    const hwnd = Number(buf.length >= 8 ? buf.readBigUInt64LE(0) : buf.readUInt32LE(0));
    SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
  };
}

// ---------- macOS: NSWindow.setLevel(desktop-icon level + 1) ----------
// Electron has no API for this level, so we call the Objective-C runtime
// directly through koffi. UNTESTED: verify on a real Mac (see README).
function makeMacPin() {
  const koffi = require('koffi');
  const objcA = koffi.load('/usr/lib/libobjc.A.dylib');
  const objcB = koffi.load('/usr/lib/libobjc.A.dylib');
  const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');

  const sel = objcA.func('void *sel_registerName(const char *name)');
  const msgPtr = objcA.func('void *objc_msgSend(void *self, void *sel)');           // returns object
  const msgSetLevel = objcB.func('void objc_msgSend(void *self, void *sel, long level)'); // setLevel:
  const levelForKey = cg.func('int CGWindowLevelForKey(int key)');
  const kCGDesktopIconWindowLevelKey = 18;

  const selWindow = sel('window');
  const selSetLevel = sel('setLevel:');

  return (win) => {
    const buf = win.getNativeWindowHandle();      // this is an NSView*
    const nsView = koffi.decode(buf, 'void *');
    const nsWindow = msgPtr(nsView, selWindow);
    msgSetLevel(nsWindow, selSetLevel, levelForKey(kCGDesktopIconWindowLevelKey) + 1);
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  };
}

module.exports = { pinToDesktopLevel };
