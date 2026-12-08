import type { Metadata } from "next";
import { NO_SIGNAL_TITLE, NoSignalView } from "./error-pieces";
import "./error.css";

export const metadata: Metadata = {
  title: NO_SIGNAL_TITLE,
};

export default function NotFound() {
  return <NoSignalView />;
}
