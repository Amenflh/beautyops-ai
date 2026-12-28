/** Remounted at each change of page: the content fades in while the menu tile slides. */
export default function PageTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
