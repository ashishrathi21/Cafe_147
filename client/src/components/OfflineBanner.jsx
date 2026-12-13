import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

// Shows a strip while the browser is offline so staff know that saved changes
// will not reach the server until the connection returns.
export default function OfflineBanner() {
  const [offline, setOffline] = useState(
    () => typeof navigator !== "undefined" && navigator.onLine === false,
  );

  useEffect(() => {
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950"
      role="status"
    >
      <WifiOff size={16} />
      <span>You are offline — changes cannot be saved until the connection returns.</span>
    </div>
  );
}
