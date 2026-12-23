export function Brand() {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        color: "#101014",
        fontSize: 23,
        fontWeight: 750,
        letterSpacing: "-1.05px",
        lineHeight: 1.2,
      }}
    >
      <svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true">
        <path
          fill="#6c3bff"
          d="M2 6c9 7 17 1 23 8 5-6 10-3 11 1l4 1-4 2c-2 10-11 16-23 13l-9 5 3-10C4 24 2 21 1 17l9 2C5 16 3 11 2 6Z"
        />
        <path fill="white" d="M7 12q8 6 19 6-6 10-19-6" />
        <circle cx="31" cy="15.5" r="1.35" fill="white" />
      </svg>
      Nudgelark
    </span>
  );
}
