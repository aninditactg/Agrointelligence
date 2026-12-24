import { redirect } from "next/navigation";

/** Keep the old reference URL inside the actual AgroIntelligence application. */
export default function LegacyReferenceRedirect() {
  redirect("/");
}
