// The standalone image harness has no Next router; only pathname-based dismissal
// needs a stable route. All editor, popover and pointer implementations are real.
export function usePathname() { return "/image-interaction"; }
