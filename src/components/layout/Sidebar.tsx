
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

const navItems = [
  { label: "Dashboard", to: "/" },
  { label: "Analytics", to: "/analytics" },
  { label: "Cash Tickets", to: "/cash-tickets" },
  { label: "Attendees", to: "/attendees" },
];

const settingsItems = [
  { label: "Account", to: "/account" },
  { label: "Billing", to: "/billing" },
];

export function Sidebar() {
  const location = useLocation();

  return (
    <aside className="flex flex-col h-screen bg-[#1a1a1a] w-64 px-4 py-6 border-r border-gray-700">
      {/* Logo/Brand */}
      <div className="mb-8">
        <h1 className="text-white text-lg font-medium">Main</h1>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1">
        <ul className="space-y-1">
          {navItems.map((item) => (
            <li key={item.label}>
              <Link
                to={item.to}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  location.pathname === item.to
                    ? "bg-cyan-900 text-cyan-400"
                    : "text-gray-300 hover:bg-gray-800 hover:text-white"
                )}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        {/* Settings Section */}
        <div className="mt-8">
          <h3 className="text-gray-500 text-xs uppercase font-medium mb-3">Settings</h3>
          <ul className="space-y-1">
            {settingsItems.map((item) => (
              <li key={item.label}>
                <Link
                  to={item.to}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>

      {/* User Profile */}
      <div className="flex items-center gap-3 mt-auto pt-4 border-t border-gray-700">
        <img
          src="https://i.pravatar.cc/32?img=10"
          alt="User"
          className="w-8 h-8 rounded-full"
        />
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-medium">Event Organizer</p>
          <p className="text-gray-400 text-xs truncate">organizer@example.com</p>
        </div>
      </div>
    </aside>
  );
}
