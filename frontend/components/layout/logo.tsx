export function Logo({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#0F766E" />
      <path d="M12.5 6.500h7M14 6.500v6.200L8.600 22a2.600 2.600 0 0 0 2.200 4h10.400a2.600 2.600 0 0 0 2.200-4L18 12.700V6.500" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.800 20.500c2-1.200 3.600 1.100 5.500 0s3.200-1 4.900 0l1.500 2.700c.4.700-.1 1.600-.9 1.600H10.300c-.8 0-1.300-.9-.9-1.600z" fill="#DDEBE5" />
    </svg>
  );
}
