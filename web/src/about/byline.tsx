import Link from "next/link";
import { AUTHOR_NAME, AUTHOR_PATH } from "./author";

export function AuthorByline({ className = "" }: { className?: string }) {
  return (
    <p
      className={`font-mono text-base tracking-[0.12em] text-muted ${className}`}
    >
      By{" "}
      <Link href={AUTHOR_PATH} className="hover:text-amber">
        {AUTHOR_NAME}
      </Link>
    </p>
  );
}
