
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

const navItems = [
  { label: "Dashboard", to: "/" },
  { label: "Analytics", to: "#" },
  { label: "Cash Tickets", to: "/cash-tickets" },
  { label: "Attendees", to: "#" },
];

const settingsItems = [
  { label: "Account", to: "#" },
  { label: "Billing", to: "#" },
];

export function Sidebar() {
  const loc = useLocation();

  return (
    <aside className="flex flex-col justify-between h-screen bg-[#181A1B] w-64 px-6 py-6 text-sm">
      {/* Main nav */}
      <div>
        <nav>
          <span className="text-xs uppercase text-muted-foreground font-semibold mb-2 block">Main</span>
          <ul>
            {navItems.map((item) => (
              <li key={item.label}>
                <Link
                  to={item.to}
                  className={cn(
                    "flex items-center gap-3 py-2 px-3 rounded-lg font-medium mb-1 transition-colors",
                    loc.pathname === item.to
                      ? "bg-cyan-900 text-cyan-300"
                      : "text-white hover:bg-cyan-800/50 hover:text-cyan-200"
                  )}
                  aria-current={loc.pathname === item.to ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {/* Divider */}
        <div className="my-6 border-t border-sidebar-border" />
        <nav>
          <span className="text-xs uppercase text-muted-foreground font-semibold mb-2 block">Settings</span>
          <ul>
            {settingsItems.map((item) => (
              <li key={item.label}>
                <Link
                  to={item.to}
                  className="flex items-center gap-3 py-2 px-3 rounded-lg font-medium mb-1 text-white hover:bg-cyan-800/50 hover:text-cyan-200 transition-colors"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {/* Footer user */}
      <div className="flex items-center gap-2 mt-6">
        <img
          src="https://i.pravatar.cc/40?img=10"
          alt="user"
          className="w-8 h-8 rounded-full border border-cyan-700"
        />
        <div>
          <div className="font-medium text-white">Event Organizer</div>
          <div className="text-xs text-muted-foreground">organizer1@example.com</div>
        </div>
      </div>
    </aside>
  );
}
