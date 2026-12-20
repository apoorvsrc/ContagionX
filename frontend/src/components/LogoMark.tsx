interface LogoMarkProps {
  size?: number;
}

export function LogoMark({ size = 20 }: LogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="3" fill="#12151B" />
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="2.25" stroke="#252A34" strokeWidth="1.5" />
      <path
        d="M9 9L13.5 13.5M18.5 18.5L23 23M23 9L18.5 13.5M13.5 18.5L9 23"
        stroke="#E8EAEF"
        strokeWidth="2"
        strokeLinecap="square"
      />
      <rect x="14.25" y="14.25" width="3.5" height="3.5" fill="#4F86C6" />
    </svg>
  );
}
