// Two settings of macOS that `pkg/ui` does not report. Asking here takes no time; `defaults` is a program to start.
#include <stdint.h>

#ifdef __APPLE__
#include <CoreFoundation/CoreFoundation.h>

// Settings are booleans, numbers or texts, depending on what wrote them.
static uint32_t is_on(CFStringRef key, CFStringRef app) {
  CFTypeRef v = CFPreferencesCopyAppValue(key, app);
  if (!v) return 0;
  int n = 0;
  if (CFGetTypeID(v) == CFBooleanGetTypeID()) n = CFBooleanGetValue(v);
  else if (CFGetTypeID(v) == CFNumberGetTypeID()) CFNumberGetValue(v, kCFNumberIntType, &n);
  else if (CFGetTypeID(v) == CFStringGetTypeID()) n = CFStringGetIntValue(v);
  CFRelease(v);
  return n != 0;
}

static uint32_t is_text(CFStringRef key, CFStringRef app, CFStringRef want) {
  CFTypeRef v = CFPreferencesCopyAppValue(key, app);
  if (!v) return 0;
  uint32_t same = CFEqual(v, want);
  CFRelease(v);
  return same;
}

// Bit 0: "Reduce motion" is on. Bit 1: windows are dark.
uint32_t diffglass_mac_settings(void) {
  return is_on(CFSTR("reduceMotion"), CFSTR("com.apple.universalaccess")) |
         is_text(CFSTR("AppleInterfaceStyle"), kCFPreferencesAnyApplication, CFSTR("Dark")) << 1;
}
#else
uint32_t diffglass_mac_settings(void) { return 0; }
#endif
