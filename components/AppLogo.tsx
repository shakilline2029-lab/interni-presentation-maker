// ইন্টারনি প্রেজেন্টেশন মেকার — the app's own logo, drawn in code (inline
// SVG, no image file, no upload — it can never break in deployment).
//
// Design: a deep-green rounded badge with a gold edge, holding a white
// presentation screen — a heading line, a gold underline, and three
// ascending chart bars (a slide with data) — on a gold stand, with a small
// gold sparkle. Green + gold, the app's professional identity.
//
// NOTE: this is the APP brand only. The Bangladesh government logo and the
// Department of Agricultural Extension logo are NOT used here — they belong
// to the student presentation itself (cover slide / preview / demo PPTX),
// where they are still shown from /govt-logo.png and /dae-logo.png.

export default function AppLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      role="img"
      aria-label="ইন্টারনি প্রেজেন্টেশন মেকার"
    >
      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="12"
        fill="#1B5E20"
        stroke="#C9A227"
        strokeWidth="1.5"
      />
      {/* presentation screen */}
      <rect x="10" y="10" width="28" height="19" rx="2.5" fill="#FFFFFF" />
      {/* heading line + gold underline */}
      <rect x="13.5" y="13.5" width="13" height="2.6" rx="1.3" fill="#1B5E20" />
      <rect x="13.5" y="18.2" width="8" height="2.4" rx="1.2" fill="#C9A227" />
      {/* ascending chart bars on the slide */}
      <rect x="24" y="22.5" width="3.4" height="4" rx="1" fill="#1B5E20" />
      <rect x="28.6" y="20" width="3.4" height="6.5" rx="1" fill="#C9A227" />
      <rect x="33.2" y="17" width="3.4" height="9.5" rx="1" fill="#1B5E20" />
      {/* stand + base */}
      <rect x="22.6" y="29" width="2.8" height="4.6" rx="1.4" fill="#FFFFFF" />
      <rect x="17" y="33.6" width="14" height="2.8" rx="1.4" fill="#C9A227" />
      {/* sparkle */}
      <path
        d="M40 6.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"
        fill="#C9A227"
      />
    </svg>
  );
}
