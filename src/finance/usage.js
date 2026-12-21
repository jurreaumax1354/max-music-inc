export function usage(t,release,day) {
  return t.usage.filter(event=>event.release===release && event.day===day);
}
